use super::{Abort, Segment, UNAVAILABLE};
use std::ffi::{CStr, c_char, c_void};

unsafe extern "C" {
    fn lisani_speech_status(request: bool) -> i32;
    fn lisani_transcribe(
        samples: *const i16,
        count: usize,
        context: *mut c_void,
        stopped: unsafe extern "C" fn(*const c_void) -> bool,
        append: unsafe extern "C" fn(*mut c_void, f64, f64, *const c_char),
    ) -> bool;
}

pub(super) fn status(request: bool) -> &'static str {
    // The Swift bridge returns a value, never an object owned by a framework.
    match unsafe { lisani_speech_status(request) } {
        1 => "ready",
        2 => "permission",
        3 => "denied",
        _ => "unavailable",
    }
}

struct Request<'a> {
    abort: &'a Abort<'a>,
    phrases: Vec<Segment>,
}

unsafe extern "C" fn stopped(context: *const c_void) -> bool {
    // The Swift worker polls on the calling thread while the request is borrowed.
    unsafe { (*context.cast::<Request>()).abort.requested() }
}

unsafe extern "C" fn append(context: *mut c_void, start: f64, end: f64, text: *const c_char) {
    // withCString supplies UTF-8 until this callback returns. No callbacks overlap.
    let request = unsafe { &mut *context.cast::<Request>() };
    let text = unsafe { CStr::from_ptr(text) };
    request.phrases.push(Segment {
        start_ms: (start * 1000.).round() as usize,
        end_ms: (end * 1000.).round() as usize,
        text: text.to_string_lossy().into_owned(),
    });
}

pub(super) fn decode(samples: &[i16], abort: &Abort) -> Result<Vec<Segment>, &'static str> {
    let mut request = Request {
        abort,
        phrases: vec![],
    };
    // Swift copies the audio before asynchronous work. Only this synchronous call
    // has access to the request and the slice.
    let ok = unsafe {
        lisani_transcribe(
            samples.as_ptr(),
            samples.len(),
            std::ptr::from_mut(&mut request).cast(),
            stopped,
            append,
        )
    };
    ok.then_some(request.phrases).ok_or(UNAVAILABLE)
}
