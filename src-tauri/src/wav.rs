use crate::audio::{Clip, RATE};
#[cfg(any(test, feature = "smoke"))]
use std::io::Cursor;

const INVALID: &str = "Couldn’t read or write this recording.";

#[cfg(any(test, feature = "smoke"))]
pub fn as_wav(samples: &[f32]) -> Result<Vec<u8>, &'static str> {
    let mut data = Cursor::new(Vec::with_capacity(samples.len() * 2 + 44));
    let mut writer = hound::WavWriter::new(
        &mut data,
        hound::WavSpec {
            channels: 1,
            sample_rate: RATE as u32,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )
    .map_err(|_| INVALID)?;
    for sample in samples {
        writer
            .write_sample((sample.clamp(-1.0, 1.0) * i16::MAX as f32).round() as i16)
            .map_err(|_| INVALID)?;
    }
    writer.finalize().map_err(|_| INVALID)?;
    Ok(data.into_inner())
}

pub fn from_wav(bytes: &[u8]) -> Result<Clip, &'static str> {
    let reader = hound::WavReader::new(bytes).map_err(|_| INVALID)?;
    let spec = reader.spec();
    if spec.channels != 1
        || spec.sample_rate != RATE as u32
        || spec.bits_per_sample != 16
        || reader.duration() as usize > bytes.len() / 2
    {
        return Err(INVALID);
    }
    let samples = reader
        .into_samples::<i16>()
        .map(|v| v.map(|s| f32::from(s) / 32768.0))
        .collect::<Result<Vec<_>, _>>()
        .map_err(|_| INVALID)?;
    Clip::from_input(samples, RATE, false)
}
