use super::{Insertion, Session, Signal};

#[test]
fn appearance_lasts_for_one_dictation_and_accepts_only_display_preferences() {
    use super::Appearance;
    use serde_json::json;
    let mut session = Session::default();
    let dark = json!({"theme":"dark","largeText":true});
    let (id, _) = session
        .begin(serde_json::from_value(dark.clone()).unwrap())
        .unwrap();
    for phase in ["opening", "recording", "finishing"] {
        session.update(phase, &[], false, Insertion::Live);
        assert_eq!(
            serde_json::to_value(&session.frame).unwrap()["appearance"],
            dark
        );
    }
    session.end(id);
    session.begin(Appearance::default()).unwrap();
    assert_eq!(
        serde_json::to_value(&session.frame).unwrap()["appearance"],
        json!({"theme":"system","largeText":false})
    );
    for invalid in [
        json!({"theme":"invalid","largeText":true}),
        json!({"theme":"dark","largeText":true,"voice":"local"}),
    ] {
        assert!(serde_json::from_value::<Appearance>(invalid).is_err());
    }
}

#[test]
fn only_an_active_recording_can_stop_and_finishing_can_still_be_cancelled() {
    let mut session = Session::default();
    assert!(session.action(false).is_err());
    assert!(session.action(true).is_err());
    let (id, _) = session.begin(Default::default()).unwrap();
    assert!(session.begin(Default::default()).is_err());
    assert!(session.action(false).is_err());
    assert_eq!(session.action(true), Ok("dictation-cancel"));
    session.update("recording", &[0.75], true, Insertion::Live);
    assert!(session.frame.as_ref().unwrap().clipping);
    assert_eq!(session.action(false), Ok("dictation-stop"));
    session.update("finishing", &[0.75], true, Insertion::Live);
    session.update("recording", &[0.75], false, Insertion::Live);
    assert!(session.action(false).is_err());
    assert_eq!(session.action(true), Ok("dictation-cancel"));
    let frame = session.frame.as_ref().unwrap();
    assert_eq!(frame.writing, Insertion::Off);
    assert!(frame.levels.is_empty() && !frame.clipping);
    session.end(id);
    session.update("recording", &[1.0], false, Insertion::Live);
    assert!(session.frame.is_none());
    assert!(session.action(true).is_err());
}

#[test]
fn closing_the_old_window_does_not_end_a_later_dictation() {
    let mut session = Session::default();
    let (first, _) = session.begin(Default::default()).unwrap();
    session.presented(first, true);
    session.update("recording", &[1.], false, Insertion::Live);
    assert!(session.end(first));
    let (second, mut ready) = session.begin(Default::default()).unwrap();
    session.presented(first, true);
    session.presented(first, false);
    assert!(!ready.has_changed().unwrap());
    session.presented(second, true);
    ready.borrow_and_update();
    assert!(!session.end(first));
    session.signal(Signal::Frame);
    assert!(ready.has_changed().unwrap());
    assert_eq!(session.action(true), Ok("dictation-cancel"));
    assert!(session.frame.unwrap().levels.is_empty());
}

#[test]
fn the_indicator_receives_only_appearance_status_and_signal() {
    let mut session = Session::default();
    session.begin(Default::default()).unwrap();
    session.update("recording", &[0.5], false, Insertion::Live);
    assert_eq!(
        serde_json::to_value(&session.frame).unwrap(),
        serde_json::json!({
            "appearance": {"theme": "system", "largeText": false},
            "phase": "recording",
            "levels": [0.5],
            "clipping": false,
            "writing": "live"
        })
    );
}

#[test]
fn the_display_bounds_the_signal_without_moving_a_band() {
    let mut session = Session::default();
    session.begin(Default::default()).unwrap();
    let mut samples = vec![f32::NAN, -0.2, 1.1];
    samples.extend([0.25; 100]);
    session.update("recording", &samples, false, Insertion::Live);
    let frame = session.frame.as_ref().unwrap();
    assert_eq!(frame.levels.len(), crate::capture::BANDS);
    assert!(frame.levels.starts_with(&[0.0, 0.0, 1.0, 0.25]));
    session.update("recording", &[], false, Insertion::Live);
    assert!(session.frame.unwrap().levels.is_empty());
}

#[cfg(target_os = "macos")]
mod tracking {
    use super::super::{
        Anchor, Display, Rect,
        macos::{WindowId, attach},
        placement,
        window::{HEIGHT, WIDTH},
    };
    use std::time::{Duration, Instant};

    const ORIGINAL: WindowId = WindowId { pid: 31, number: 9 };
    const OTHER: WindowId = WindowId { pid: 31, number: 7 };

    fn start() -> (Display, u64, Anchor) {
        let display = Display::default();
        let mut session = display.0.lock().unwrap();
        let (id, _) = session.begin(Default::default()).unwrap();
        let window = Rect::new(100., 100., 1000., 800.).unwrap();
        let focused = Anchor {
            window: Some(window),
            input: Rect::new(200., 300., 100., 80.),
            ..Default::default()
        };
        let front = Rect::new(110., 110., 800., 600.).unwrap();
        session.anchor = attach(focused, [(OTHER, front), (ORIGINAL, window)]);
        let anchor = session.anchor;
        drop(session);
        (display, id, anchor)
    }

    #[test]
    fn quartz_uses_the_front_window_only_when_accessibility_has_no_window() {
        let window = Rect::new(100., 100., 1000., 800.).unwrap();
        let front = Rect::new(110., 110., 800., 600.).unwrap();
        let rows = [(OTHER, front), (ORIGINAL, window)];
        let fallback = attach(Anchor::default(), rows);
        assert_eq!(fallback.window, Some(front));
        assert!(fallback.tracked.is_some());
        let focused = Anchor {
            window: Some(window),
            ..Default::default()
        };
        let unmatched = attach(focused, [(OTHER, front)]);
        assert_eq!(unmatched.window, Some(window));
        assert!(unmatched.tracked.is_none());
        let ambiguous = attach(focused, [(OTHER, window), (ORIGINAL, window)]);
        assert!(ambiguous.tracked.is_none());
    }

    #[test]
    fn moving_and_resizing_keep_the_bar_on_the_original_inputs_display() {
        let (display, id, anchor) = start();
        let moved = Rect::new(-600., 100., 1500., 600.).unwrap();
        let next = display
            .track(id, anchor, Instant::now(), |window| {
                assert_eq!(window, ORIGINAL);
                Some((window, moved))
            })
            .unwrap();
        assert_eq!(next.input, Rect::new(-450., 250., 150., 60.));
        let screens = [
            Rect::new(0., 25., 1512., 927.).unwrap(),
            Rect::new(-1920., 25., 1920., 1010.).unwrap(),
        ];
        assert_eq!(
            placement::position(next, &screens, WIDTH, HEIGHT, 16.),
            Some((-380., 648.))
        );
    }

    #[test]
    fn unchanged_windows_and_frequent_frames_do_not_request_a_move() {
        let (display, id, anchor) = start();
        let now = Instant::now();
        let original = anchor.window.unwrap();
        let same = display.track(id, anchor, now, |window| Some((window, original)));
        assert!(same.is_none());
        let current = display.0.lock().unwrap().anchor;
        let early = now + Duration::from_millis(90);
        assert!(
            display
                .track(id, current, early, |_| panic!("queried too early"))
                .is_none()
        );
        let later = now + Duration::from_millis(270);
        let moved = Rect {
            x: 1400.,
            ..original
        };
        assert!(
            display
                .track(id, current, later, |window| Some((window, moved)))
                .is_some()
        );
    }

    #[test]
    fn losing_the_window_or_ending_the_session_never_redirects_the_bar() {
        for window in [
            None,
            Some(OTHER),
            Some(WindowId {
                pid: 32,
                ..ORIGINAL
            }),
        ] {
            let (display, id, anchor) = start();
            let moved = Rect::new(1550., 10., 500., 600.).unwrap();
            assert!(
                display
                    .track(id, anchor, Instant::now(), |_| window.map(|w| (w, moved)))
                    .is_none()
            );
            assert_eq!(display.0.lock().unwrap().anchor.window, anchor.window);
        }
        let (display, id, anchor) = start();
        assert!(
            display
                .track(id, anchor, Instant::now(), |window| {
                    let mut session = display.0.lock().unwrap();
                    session.end(id);
                    session.begin(Default::default()).unwrap();
                    Some((window, Rect::new(1550., 10., 500., 600.).unwrap()))
                })
                .is_none()
        );
        assert!(display.0.lock().unwrap().anchor.window.is_none());
    }
}
