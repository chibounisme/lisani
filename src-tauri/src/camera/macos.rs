use super::{Frame, MAX_CLIP_BYTES, MAX_FRAME_BYTES, MAX_FRAMES, UNAVAILABLE};
use std::{ffi::c_void, ptr::NonNull};

type Append = unsafe extern "C" fn(*mut c_void, u32, *const u8, usize);

unsafe extern "C" {
    fn lisani_camera_request() -> bool;
    fn lisani_camera_open(frames: usize, frame_bytes: usize, total: usize) -> *mut c_void;
    fn lisani_camera_latest(
        handle: *mut c_void,
        origin_ms: u64,
        context: *mut c_void,
        append: Append,
    ) -> bool;
    fn lisani_camera_close(
        handle: *mut c_void,
        origin_ms: u64,
        context: *mut c_void,
        append: Option<Append>,
    );
}

pub(super) fn request() -> bool {
    // No capture session is created by the permission request.
    unsafe { lisani_camera_request() }
}

pub(super) struct Stream(Option<NonNull<c_void>>);

// One owner controls the session. AVFoundation delivers images on a private serial queue.
unsafe impl Send for Stream {}

impl Stream {
    pub(super) fn open() -> Result<Self, &'static str> {
        // Swift returns a retained session, released exactly once below.
        let ptr = unsafe { lisani_camera_open(MAX_FRAMES, MAX_FRAME_BYTES, MAX_CLIP_BYTES) };
        Ok(Self(Some(NonNull::new(ptr).ok_or(UNAVAILABLE)?)))
    }

    pub(super) fn latest(&mut self, origin_ms: u64) -> Result<Vec<Frame>, &'static str> {
        let handle = self.0.ok_or(UNAVAILABLE)?;
        let mut frames = Vec::<Frame>::new();
        // The retained session stays owned here. Swift borrows it and appends synchronously.
        let ok = unsafe {
            lisani_camera_latest(handle.as_ptr(), origin_ms, (&raw mut frames).cast(), append)
        };
        ok.then_some(frames).ok_or(UNAVAILABLE)
    }

    pub(super) fn stop(mut self, origin_ms: u64) -> Vec<Frame> {
        let mut frames = Vec::<Frame>::new();
        if let Some(ptr) = self.0.take() {
            // Swift detaches its delegate and drains the queue before appending synchronously.
            unsafe {
                lisani_camera_close(
                    ptr.as_ptr(),
                    origin_ms,
                    (&raw mut frames).cast(),
                    Some(append),
                );
            }
        }
        frames
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        if let Some(ptr) = self.0.take() {
            // Opening failed or was abandoned. Close without exporting frames.
            unsafe { lisani_camera_close(ptr.as_ptr(), 0, std::ptr::null_mut(), None) };
        }
    }
}

unsafe extern "C" fn append(context: *mut c_void, at_ms: u32, jpeg: *const u8, len: usize) {
    // Both pointers are borrowed for this call only. Copy before Swift releases Data.
    let frames = unsafe { &mut *context.cast::<Vec<Frame>>() };
    if frames.len() < MAX_FRAMES && (1..=MAX_FRAME_BYTES).contains(&len) {
        let jpeg = unsafe { std::slice::from_raw_parts(jpeg, len) }.to_vec();
        frames.push(Frame { at_ms, jpeg });
    }
}
