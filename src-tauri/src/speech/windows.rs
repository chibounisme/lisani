use super::{Abort, Segment, UNAVAILABLE};
use std::time::{Duration, Instant};
use windows::{
    Win32::{
        Media::{Audio::WAVEFORMATEX, Speech::*},
        System::Com::{StructuredStorage::CreateStreamOnHGlobal, *},
    },
    core::{Error, GUID, HRESULT, Interface, PCWSTR, PWSTR, Result, w},
};

// SPDFID_WaveFormatEx is missing from the Win32 metadata for ISpStream.
const WAVE_FORMAT: GUID = GUID::from_u128(0xc31adbae_527f_4ff5_a230_f62bb61ff70c);

struct Apartment;

impl Apartment {
    fn enter() -> Result<Self> {
        // All speech objects stay on this worker and drop before its apartment.
        unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok()? }
        Ok(Self)
    }
}

impl Drop for Apartment {
    fn drop(&mut self) {
        // Every successful CoInitializeEx, including S_FALSE, requires one release.
        unsafe { CoUninitialize() }
    }
}

fn input(samples: &[i16]) -> Result<ISpStream> {
    let format = WAVEFORMATEX {
        wFormatTag: 1,
        nChannels: 1,
        nSamplesPerSec: 16_000,
        nAvgBytesPerSec: 32_000,
        nBlockAlign: 2,
        wBitsPerSample: 16,
        cbSize: 0,
    };
    let len = u32::try_from(size_of_val(samples)).map_err(|_| Error::empty())?;
    // IStream copies the bounded PCM slice into its own storage and frees it on release.
    unsafe {
        let data = CreateStreamOnHGlobal(Default::default(), true)?;
        let mut written = 0;
        data.Write(samples.as_ptr().cast(), len, Some(&mut written))
            .ok()?;
        if written != len {
            return Err(Error::empty());
        }
        data.Seek(0, STREAM_SEEK_SET, None)?;
        let stream: ISpStream = CoCreateInstance(&SpStream, None, CLSCTX_INPROC_SERVER)?;
        stream.SetBaseStream(&data, &WAVE_FORMAT, &format)?;
        Ok(stream)
    }
}

fn english(samples: &[i16]) -> Result<(ISpRecoContext, ISpRecoGrammar)> {
    // Use an installed Microsoft desktop engine with an explicit stream. The
    // shared recognizer could listen to the default microphone instead.
    unsafe {
        let category: ISpObjectTokenCategory =
            CoCreateInstance(&SpObjectTokenCategory, None, CLSCTX_INPROC_SERVER)?;
        category.SetId(SPCAT_RECOGNIZERS, false)?;
        let token = [
            w!("Vendor=Microsoft;Language=409"),
            w!("Vendor=Microsoft;Language=809"),
        ]
        .into_iter()
        .find_map(|filter| {
            category
                .EnumTokens(filter, PCWSTR::null())
                .ok()?
                .Item(0)
                .ok()
        })
        .ok_or_else(Error::empty)?;
        let recognizer: ISpRecognizer =
            CoCreateInstance(&SpInprocRecognizer, None, CLSCTX_INPROC_SERVER)?;
        recognizer.SetRecognizer(&token)?;
        recognizer.SetInput(&input(samples)?, true)?;
        let context = recognizer.CreateRecoContext()?;
        let grammar = context.CreateGrammar(1)?;
        grammar.LoadDictation(PCWSTR::null(), SPLO_STATIC)?;
        Ok((context, grammar))
    }
}

pub(super) fn status(_: bool) -> &'static str {
    let Ok(_apartment) = Apartment::enter() else {
        return "unavailable";
    };
    if english(&[0; 320]).is_ok() {
        "ready"
    } else {
        "unavailable"
    }
}

fn phrase(result: ISpRecoResult) -> Result<Segment> {
    let mut timing = SPRECORESULTTIMES::default();
    let mut text = PWSTR::null();
    // SAPI allocates a null-terminated string using the COM task allocator.
    let words = unsafe {
        result.GetResultTimes(&mut timing)?;
        result.GetText(0, u32::MAX, true, &mut text, None)?;
        if text.is_null() {
            return Err(Error::empty());
        }
        let words = text.to_string();
        CoTaskMemFree(Some(text.0.cast()));
        words.map_err(|_| Error::empty())?
    };
    Ok(Segment {
        start_ms: (timing.ullStart / 10_000) as usize,
        end_ms: (timing.ullStart.saturating_add(timing.ullLength) / 10_000) as usize,
        text: words,
    })
}

fn recognize(samples: &[i16], abort: &Abort) -> Result<Vec<Segment>> {
    let _apartment = Apartment::enter()?;
    let (context, grammar) = english(samples)?;
    // SPFEI requires both reserved bits. Only RECOGNITION carries an owned COM pointer.
    let events = (1u64 << SPEI_RESERVED1.0)
        | (1 << SPEI_RESERVED2.0)
        | (1 << SPEI_RECOGNITION.0)
        | (1 << SPEI_END_SR_STREAM.0);
    unsafe {
        context.SetNotifyWin32Event()?;
        context.SetInterest(events, events)?;
        grammar.SetDictationState(SPRS_ACTIVE)?;
    }
    let start = Instant::now();
    let mut phrases = vec![];
    while !abort.requested() && start.elapsed() < Duration::from_secs(60) {
        let mut event = SPEVENT::default();
        let mut fetched = 0;
        // The output buffer and count live until this one-event read completes.
        unsafe {
            context.GetEvents(1, &mut event, &mut fetched)?;
            if fetched == 0 {
                context.WaitForNotifyEvent(50)?;
                continue;
            }
        }
        let kind = SPEVENTENUM(event._bitfield & 0xffff);
        if kind == SPEI_END_SR_STREAM {
            HRESULT(event.lParam.0 as i32).ok()?;
            return Ok(phrases);
        }
        if kind != SPEI_RECOGNITION
            || event._bitfield >> 16 != SPET_LPARAM_IS_OBJECT.0
            || event.lParam.0 == 0
        {
            return Err(Error::empty());
        }
        // GetEvents transfers a reference to the recognition result, released after use.
        let result = unsafe { ISpRecoResult::from_raw(event.lParam.0 as *mut _) };
        phrases.push(phrase(result)?);
    }
    Err(Error::empty())
}

pub(super) fn decode(
    samples: &[i16],
    abort: &Abort,
) -> std::result::Result<Vec<Segment>, &'static str> {
    recognize(samples, abort).map_err(|_| UNAVAILABLE)
}
