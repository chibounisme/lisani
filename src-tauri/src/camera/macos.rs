use super::{Frame, UNAVAILABLE};
use std::{ffi::c_void, ptr::NonNull};

const LIVE_FRAME_BYTES: usize = 128 * 1024;

type Append = unsafe extern "C" fn(*mut c_void, u32, *const u8, usize);

unsafe extern "C" {
    fn lisani_camera_request() -> i32;
    fn lisani_camera_open(frame_bytes: usize) -> *mut c_void;
    fn lisani_camera_latest(
        handle: *mut c_void,
        origin_ms: u64,
        context: *mut c_void,
        append: Append,
    ) -> bool;
    fn lisani_camera_close(handle: *mut c_void);
}

pub(super) fn request() -> &'static str {
    match unsafe { lisani_camera_request() } {
        0 => "ready",
        1 => "granted",
        -1 => "denied",
        _ => "unavailable",
    }
}

pub(super) struct Stream(NonNull<c_void>);

// One owner controls the session. AVFoundation delivers images on a private serial queue.
unsafe impl Send for Stream {}

impl Stream {
    pub(super) fn open() -> Result<Self, &'static str> {
        let ptr = unsafe { lisani_camera_open(LIVE_FRAME_BYTES) };
        Ok(Self(NonNull::new(ptr).ok_or(UNAVAILABLE)?))
    }

    pub(super) fn latest(&mut self, origin_ms: u64) -> Result<Option<Frame>, &'static str> {
        let mut frame: Option<Frame> = None;
        // The retained session stays owned here. Swift borrows it and appends synchronously.
        let ok = unsafe {
            lisani_camera_latest(self.0.as_ptr(), origin_ms, (&raw mut frame).cast(), append)
        };
        ok.then_some(frame).ok_or(UNAVAILABLE)
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        unsafe { lisani_camera_close(self.0.as_ptr()) };
    }
}

unsafe extern "C" fn append(context: *mut c_void, at_ms: u32, jpeg: *const u8, len: usize) {
    // Both pointers are borrowed for this call only. Copy before Swift releases Data.
    let frame = unsafe { &mut *context.cast::<Option<Frame>>() };
    if (1..=LIVE_FRAME_BYTES).contains(&len) {
        let jpeg = unsafe { std::slice::from_raw_parts(jpeg, len) }.to_vec();
        *frame = Some(Frame { at_ms, jpeg });
    }
}
