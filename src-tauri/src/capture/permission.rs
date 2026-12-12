use super::NO_DEVICE;
use std::{sync::mpsc, time::Duration};

pub(super) const DENIED: &str =
    "Allow Lisani in System Settings → Privacy & Security → Microphone, then try again.";

pub(super) fn authorize() -> Result<(), &'static str> {
    use block2::RcBlock;
    use objc2::runtime::Bool;
    use objc2_av_foundation::{AVAuthorizationStatus as Status, AVCaptureDevice, AVMediaTypeAudio};

    // Only AVMediaTypeAudio is passed. AVFoundation copies the completion block.
    unsafe {
        let audio = AVMediaTypeAudio.ok_or(NO_DEVICE)?;
        match AVCaptureDevice::authorizationStatusForMediaType(audio) {
            Status::Authorized => Ok(()),
            Status::NotDetermined => {
                let (tx, rx) = mpsc::channel();
                let callback = RcBlock::new(move |granted: Bool| {
                    let _ = tx.send(granted.as_bool());
                });
                AVCaptureDevice::requestAccessForMediaType_completionHandler(audio, &callback);
                match rx.recv_timeout(Duration::from_secs(120)) {
                    Ok(true) => Ok(()),
                    _ => Err(DENIED),
                }
            }
            _ => Err(DENIED),
        }
    }
}
