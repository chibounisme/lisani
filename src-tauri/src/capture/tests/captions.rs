use super::*;

#[test]
#[ignore = "uses the local synthetic voice fixture and downloaded test model"]
fn local_audio_keeps_live_words_through_a_pause_and_a_new_utterance() {
    let input = crate::speech::synthetic_voice();
    let model = crate::model::fixture_path();
    let missing = tempfile::tempdir().unwrap();
    let engine = Recognizer::default();
    let meter = Meter::default();
    let poll = |path: &std::path::Path| meter.caption(&engine, path);
    let mut monitor = Monitor::new(RATE).unwrap();
    let mut samples = Vec::new();
    let mut speech = false;
    for chunk in input[..3 * RATE].chunks(FRAME * 5) {
        samples.extend_from_slice(chunk);
        monitor.update(&samples, &meter).unwrap();
        speech |= meter.status(1).unwrap().speech;
    }
    assert!(speech);
    assert!(poll(&missing.path().join("absent")).is_err());
    let first = poll(&model).unwrap();
    assert!(!first.text.is_empty());
    assert!(poll(&model).unwrap().text == first.text);
    samples.extend_from_slice(&input[3 * RATE..]);
    samples.extend(vec![0.; RATE]);
    monitor.update(&samples, &meter).unwrap();
    let complete = poll(&model).unwrap();
    assert!(complete.text.to_ascii_lowercase().contains("thursday"));
    assert!(complete.text.to_ascii_lowercase().contains("customers"));
    assert!(complete.text.starts_with(&complete.stable) && !complete.stable.is_empty());
    samples.extend(vec![0.; 15 * RATE]);
    monitor.update(&samples, &meter).unwrap();
    assert!(!meter.status(1).unwrap().speech);
    assert!(poll(&model).unwrap().text == complete.text);
    samples.extend_from_slice(&input[..2 * RATE]);
    monitor.update(&samples, &meter).unwrap();
    let resumed = poll(&model).unwrap();
    assert!(resumed.text.starts_with(&complete.text));
    assert!(resumed.text.len() > complete.text.len());
    samples.extend_from_slice(&input[2 * RATE..]);
    monitor.update(&samples, &meter).unwrap();
    let next = poll(&model).unwrap();
    assert!(next.text.starts_with(&complete.text));
    assert!(next.text.to_ascii_lowercase().matches("thursday").count() == 2);
    assert!(meter.snapshot(0, 0).unwrap().unwrap().samples.len() <= 12 * RATE);
    meter.cancel_preview();
    assert!(poll(&model).is_err());
}
