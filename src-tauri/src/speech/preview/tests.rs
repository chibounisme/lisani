use super::*;
use crate::audio::RATE;
use std::sync::atomic::AtomicUsize;

#[test]
fn a_slow_paste_only_proceeds_if_newer_captions_keep_the_settled_words() {
    let preview = Preview::default();
    let proposed = "Meet on Friday";
    for (text, expected) in [
        ("Meet on Friday", true),
        ("Meet on Friday morning", true),
        ("Meet on Fridays", false),
        ("Meet on Thursday", false),
        ("Meet on", false),
    ] {
        preview.progress.lock().unwrap().shown.text = text.into();
        assert_eq!(preview.retains(proposed), expected);
    }
    preview.cancelled.store(true, Ordering::Release);
    assert!(!preview.retains("Meet"));
}

fn snapshot(_: usize, _: usize) -> Result<Option<Window>, &'static str> {
    Ok(Some(Window {
        samples: vec![0.03; RATE],
        start: 0,
        end: 50,
        paused: false,
    }))
}

#[test]
fn the_shared_prefix_ends_before_the_corrected_day() {
    let mut progress = Progress::default();
    let mut window = snapshot(0, 0).unwrap().unwrap();
    let first = Segment {
        start_ms: 0,
        end_ms: 1000,
        text: "Meet me Tuesday".into(),
    };
    progress.apply(&window, &[first]);
    assert!(progress.shown.stable.is_empty());
    let next = Segment {
        start_ms: 0,
        end_ms: 2000,
        text: "Meet me Thursday afternoon.".into(),
    };
    window.end = 100;
    progress.apply(&window, &[next]);
    assert_eq!(progress.shown.stable, "Meet me");
    assert_eq!(progress.shown.text, "Meet me Thursday afternoon.");
}

#[test]
fn a_trimmed_window_replaces_its_overlapping_tail_and_keeps_earlier_words() {
    let mut progress = Progress::default();
    let mut window = snapshot(0, 0).unwrap().unwrap();
    window.end = 450;
    let segment = |start_ms, end_ms, text: &str| Segment {
        start_ms,
        end_ms,
        text: text.to_string(),
    };
    progress.apply(
        &window,
        &[
            segment(0, 3500, "Please confirm."),
            segment(5000, 9000, "Thursday morning"),
        ],
    );
    assert_eq!(progress.shown.stable, "Please confirm.");
    assert_eq!(progress.start, 3500 / FRAME_MS);
    window.start = 4800 / FRAME_MS;
    window.end = 10_000 / FRAME_MS;
    progress.apply(&window, &[segment(200, 5200, "Thursday afternoon.")]);
    assert_eq!(progress.shown.text, "Please confirm. Thursday afternoon.");
    assert_eq!(progress.shown.stable, "Please confirm. Thursday");
    window.start = 30_000 / FRAME_MS;
    window.end = 31_000 / FRAME_MS;
    window.paused = true;
    progress.apply(&window, &[segment(0, 1000, "Thanks.")]);
    assert_eq!(
        progress.shown.text,
        "Please confirm. Thursday afternoon. Thanks."
    );
    assert_eq!(progress.shown.stable, progress.shown.text);
}

#[test]
fn a_cancelled_poll_cannot_publish_a_late_caption() {
    let engine = Recognizer::default();
    let preview = Preview::default();
    let missing = tempfile::tempdir().unwrap();
    let late = preview.poll(&engine, missing.path(), |start, last| {
        preview.cancelled.store(true, Ordering::Release);
        snapshot(start, last)
    });
    assert_eq!(late.err(), Some("This recording has ended."));
    assert!(
        preview
            .poll(&engine, missing.path(), |_, _| panic!())
            .is_err()
    );
    assert!(preview.progress.lock().unwrap().shown.text.is_empty());
}

#[test]
fn a_busy_recognizer_does_not_queue_live_polls() {
    let engine = Recognizer::default();
    let preview = Preview::default();
    let missing = tempfile::tempdir().unwrap();
    let _lock = engine.context.lock().unwrap();
    let result = preview.poll(&engine, missing.path(), snapshot).unwrap();
    assert!(result.text.is_empty());
    assert_eq!(preview.progress.lock().unwrap().last, 0);
}

#[test]
#[ignore = "uses the local synthetic voice fixture and downloaded test model"]
fn local_audio_keeps_final_words_after_cancelling_a_live_decode() {
    let engine = Recognizer::default();
    let preview = Preview::default();
    let model = crate::model::fixture_path();
    let clip =
        crate::audio::Clip::from_input(super::super::synthetic_voice(), RATE, false).unwrap();
    let words = engine.transcribe(&model, &clip).unwrap();
    assert!(!words.is_empty());
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::scope(|scope| {
        let worker = scope.spawn(|| {
            preview.poll(&engine, &model, |_, _| {
                tx.send(()).unwrap();
                Ok(Some(Window {
                    samples: clip.samples.clone(),
                    start: 0,
                    end: clip.duration_ms() / FRAME_MS,
                    paused: false,
                }))
            })
        });
        rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap();
        let progress = preview.progress.lock().unwrap();
        assert!(progress.busy);
        preview.cancelled.store(true, Ordering::Release);
        drop(progress);
        assert!(worker.join().unwrap().is_err());
    });
    assert!(preview.progress.lock().unwrap().shown.text.is_empty());
    assert!(engine.transcribe(&model, &clip).unwrap() == words);
}

#[test]
fn only_previews_yield_to_the_final_transcript_or_the_deadline() {
    let waiting = AtomicUsize::new(0);
    let cancelled = AtomicBool::new(false);
    let mut live = Abort {
        cancelled: &cancelled,
        preview: Some((&waiting, Instant::now())),
    };
    let final_pass = Abort {
        cancelled: &cancelled,
        preview: None,
    };
    assert!(!live.requested());
    waiting.store(1, Ordering::Release);
    assert!(live.requested());
    assert!(!final_pass.requested());
    waiting.store(0, Ordering::Release);
    live.preview = Some((&waiting, Instant::now() - std::time::Duration::from_secs(6)));
    assert!(live.requested());
    cancelled.store(true, Ordering::Release);
    assert!(final_pass.requested());
}
