use super::NO_DEVICE;
use objc2_av_foundation::{AVAuthorizationStatus as Status, AVCaptureDevice, AVMediaTypeAudio};
use std::{sync::mpsc, time::Duration};

pub(super) const DENIED: &str =
    "Allow Lisani in System Settings → Privacy & Security → Microphone, then try again.";

fn status() -> Option<Status> {
    // The status query only reads the system's audio media type and never requests access.
    unsafe { AVMediaTypeAudio.map(|audio| AVCaptureDevice::authorizationStatusForMediaType(audio)) }
}

fn describe(status: Option<Status>) -> &'static str {
    match status {
        Some(Status::Authorized) => "granted",
        Some(Status::NotDetermined) => "prompt",
        Some(Status::Denied) => "denied",
        Some(Status::Restricted) => "restricted",
        _ => "unknown",
    }
}

pub fn access() -> &'static str {
    describe(status())
}

pub(super) fn authorize() -> Result<(), &'static str> {
    use block2::RcBlock;
    use objc2::runtime::Bool;

    match status() {
        Some(Status::Authorized) => return Ok(()),
        Some(Status::Denied) => return Err(DENIED),
        Some(Status::Restricted) => return Err("Microphone access is restricted on this Mac."),
        Some(Status::NotDetermined) => {}
        _ => return Err(NO_DEVICE),
    }
    let (tx, rx) = mpsc::channel();
    let callback = RcBlock::new(move |granted: Bool| {
        let _ = tx.send(granted.as_bool());
    });
    // AVFoundation copies the completion block and receives only the audio media type.
    unsafe {
        let audio = AVMediaTypeAudio.ok_or(NO_DEVICE)?;
        AVCaptureDevice::requestAccessForMediaType_completionHandler(audio, &callback);
    }
    match rx.recv_timeout(Duration::from_secs(120)) {
        Ok(true) => Ok(()),
        Ok(false) => Err(DENIED),
        Err(_) => Err("Microphone request timed out. Try again when you’re ready."),
    }
}

#[test]
fn access_states_preserve_the_difference_between_refusal_and_restriction() {
    assert_eq!(describe(Some(Status::Authorized)), "granted");
    assert_eq!(describe(Some(Status::NotDetermined)), "prompt");
    assert_eq!(describe(Some(Status::Denied)), "denied");
    assert_eq!(describe(Some(Status::Restricted)), "restricted");
    assert_eq!(describe(None), "unknown");
}
