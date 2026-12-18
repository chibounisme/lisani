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

#[cfg(feature = "smoke")]
fn fixture(request: bool) -> &'static str {
    use std::sync::atomic::{AtomicBool, Ordering};
    static ALLOWED: AtomicBool = AtomicBool::new(false);
    if request {
        ALLOWED.store(true, Ordering::Relaxed);
    }
    describe(Some(if ALLOWED.load(Ordering::Relaxed) {
        Status::Authorized
    } else {
        Status::NotDetermined
    }))
}

pub fn access() -> &'static str {
    #[cfg(feature = "smoke")]
    return fixture(false);
    #[cfg(not(feature = "smoke"))]
    describe(status())
}

pub fn request() -> Result<&'static str, &'static str> {
    #[cfg(feature = "smoke")]
    return Ok(fixture(true));
    #[cfg(not(feature = "smoke"))]
    decide(status()).map(|permission| describe(Some(permission)))
}

pub(super) fn authorize() -> Result<(), &'static str> {
    match decide(status())? {
        Status::Authorized => Ok(()),
        Status::Denied => Err(DENIED),
        Status::Restricted => Err("Microphone access is restricted on this Mac."),
        _ => Err(NO_DEVICE),
    }
}

fn decide(current: Option<Status>) -> Result<Status, &'static str> {
    use block2::RcBlock;
    use objc2::runtime::Bool;

    let current = current.ok_or(NO_DEVICE)?;
    if current != Status::NotDetermined {
        return Ok(current);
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
        Ok(true) => Ok(Status::Authorized),
        Ok(false) => Ok(Status::Denied),
        Err(_) => Err("Microphone request timed out. Try again when you’re ready."),
    }
}

#[test]
fn requesting_an_existing_decision_never_opens_another_prompt() {
    for decision in [Status::Authorized, Status::Denied, Status::Restricted] {
        assert_eq!(decide(Some(decision)), Ok(decision));
    }
    assert_eq!(decide(None), Err(NO_DEVICE));
}

#[test]
fn access_states_preserve_the_difference_between_refusal_and_restriction() {
    assert_eq!(describe(Some(Status::Authorized)), "granted");
    assert_eq!(describe(Some(Status::NotDetermined)), "prompt");
    assert_eq!(describe(Some(Status::Denied)), "denied");
    assert_eq!(describe(Some(Status::Restricted)), "restricted");
    assert_eq!(describe(None), "unknown");
}
