use super::*;
use crate::delivery::{Signal, measure};

#[test]
fn recognition_refuses_an_unverified_or_discarded_clip() {
    let clip = Clip::from_input(vec![0.0; RATE], RATE, false).unwrap();
    let engine = Recognizer::default();
    assert!(engine.transcribe(&clip).is_err());
    clip.speech_verified.store(true, Ordering::Release);
    clip.cancelled.store(true, Ordering::Release);
    assert_eq!(
        engine.transcribe(&clip).err(),
        Some("This recording has ended.")
    );
}

#[test]
#[ignore = "uses a synthetic voice and an installed system recognizer"]
fn system_audio_uses_installed_recognizer() {
    let file = std::env::var_os("LISANI_TEST_WAV").expect("run npm run test:speech");
    let clip = crate::wav::from_wav(&std::fs::read(file).unwrap()).unwrap();
    assert_eq!(measure(&clip).unwrap().signal, Signal::Usable);
    let meter = Meter::default();
    let mut monitor = Monitor::new(RATE).unwrap();
    let mut samples = clip.samples.clone();
    samples.extend(vec![0.; RATE]);
    monitor.update(&samples, &meter).unwrap();
    assert!(meter.snapshot(0, 0).unwrap().is_some());
    let status = tauri::async_runtime::block_on(crate::speech::speech_status());
    if status != "ready" {
        eprintln!("Skipped system recognition ({status}). Synthetic speech detection passed.");
        return;
    }
    let engine = Recognizer::default();
    let live = meter.caption(&engine).unwrap();
    assert!(!live.text.trim().is_empty());
    samples.extend(vec![0.; 15 * RATE]);
    monitor.update(&samples, &meter).unwrap();
    assert!(meter.caption(&engine).unwrap().text == live.text);
    samples.extend_from_slice(&clip.samples);
    monitor.update(&samples, &meter).unwrap();
    let resumed = meter.caption(&engine).unwrap();
    assert!(resumed.text.starts_with(&live.text) && resumed.text.len() > live.text.len());
    meter.cancel_preview();
    assert!(meter.caption(&engine).is_err());

    clip.speech_verified.store(true, Ordering::Release);
    let phrases = engine.transcribe(&clip).unwrap();
    assert!(
        phrases
            .iter()
            .all(|s| s.start_ms < s.end_ms && s.end_ms <= clip.duration_ms())
    );
    let words = crate::speech::Transcript::new(phrases).words.to_lowercase();
    assert!(words.contains("thursday") && words.contains("customers"));
    eprintln!(
        "System recognition passed for live captions, a long pause, cancellation and final words."
    );
}
