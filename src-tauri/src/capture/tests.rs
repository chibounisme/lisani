use super::*;

#[test]
fn lost_audio_is_flagged_and_the_remaining_sound_is_preserved() {
    let (mut frames, receiver) = RingBuffer::new(4800);
    let meter = Meter::default();
    for _ in 0..100 {
        meter.feed(&mut frames, &[0.2_f32; 96], 2);
    }
    assert!(!meter.interrupted.load(Ordering::Acquire));
    meter.feed(&mut frames, &[0.2_f32; 80], 2);
    drop(frames);
    let state = meter.status();
    assert!(state.interrupted);
    assert!(state.level > 0.0);
    let saved = drain(receiver, &meter);
    assert_eq!(saved.len(), 4800);
    assert!(saved.iter().all(|s| *s == 0.2));
}

#[test]
fn distinguish_busy_disconnected_and_denied_inputs() {
    use cpal::{Error, ErrorKind};
    let message = |kind| input_error(Error::new(kind));
    assert_eq!(message(ErrorKind::DeviceNotAvailable), NO_DEVICE);
    assert!(message(ErrorKind::DeviceBusy).contains("busy"));
    let denied = message(ErrorKind::PermissionDenied);
    #[cfg(target_os = "macos")]
    assert!(denied.contains("System Settings"));
    #[cfg(windows)]
    {
        assert!(denied.contains("desktop apps"));
        assert!(message(ErrorKind::BackendError).contains("Microphone"));
    }
    #[cfg(target_os = "linux")]
    assert!(denied.contains("access"));
}
