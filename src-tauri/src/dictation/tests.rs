use super::controls::Action;
use super::*;
use std::time::Instant;

#[test]
fn external_capture_requires_one_fresh_native_gesture() {
    let mut pending: Option<Gesture<&str>> = None;
    assert!(Gesture::take(&mut pending, true).is_err());
    pending = Some(Gesture {
        expires_at: Instant::now(),
        field: Some("old"),
        anchor: Default::default(),
        insertion: Insertion::Final,
    });
    assert!(Gesture::take(&mut pending, true).is_err());
    let mut focus = "draft";
    pending = Some(Gesture::at_press(None, Insertion::Final, || Some(focus)));
    focus = "chat";
    let reserved = Gesture::take(&mut pending, true).unwrap().unwrap();
    assert_ne!(reserved.field, Some(focus));
    assert_eq!(reserved.field, Some("draft"));
    assert!(Gesture::take(&mut pending, true).is_err());
    assert!(Gesture::take(&mut pending, false).unwrap().is_none());
}

#[test]
fn disabling_insertion_or_pushing_twice_during_startup_requires_preview() {
    let first = Gesture::at_press(None, Insertion::Final, || Some("one"));
    let second = Gesture::at_press(Some(first), Insertion::Final, || panic!());
    assert!(second.field.is_none());
    let disabled = Gesture::<&str>::at_press(None, Insertion::Off, || panic!());
    assert!(disabled.field.is_none());
}

fn opening() -> Gate {
    Gate {
        hold: true,
        active: Some(Run {
            target: None,
            session: studio::Session::default(),
            external: true,
            started: false,
            finishing: false,
        }),
        ..Gate::default()
    }
}

#[test]
fn a_busy_screen_can_decline_a_new_gesture_but_cannot_stop_a_started_take() {
    let mut gate = Gate {
        pressed: Some(Gesture::at_press(None, Insertion::Off, || None)),
        ..Default::default()
    };
    assert!(gate.decline());
    assert!(!gate.decline());
    assert!(Gesture::take(&mut gate.pressed, true).is_err());
    let mut gate = opening();
    assert!(!gate.decline());
    assert!(gate.active.unwrap().session.check().is_ok());
}

#[test]
fn release_revokes_a_pending_gesture_and_prevents_a_late_microphone_start() {
    let mut gate = Gate {
        hold: true,
        pressed: Some(Gesture::at_press(None, Insertion::Off, || None)),
        ..Gate::default()
    };
    gate.stop("dictation-release");
    assert!(Gesture::take(&mut gate.pressed, true).is_err());
    for event in ["dictation-release", "dictate"] {
        let mut gate = opening();
        let request = gate.active.as_ref().unwrap().session.clone();
        assert!(matches!(gate.stop(event), Action::Cancel));
        assert!(request.check().is_err());
    }
}

#[test]
fn stop_keeps_an_active_take_but_cancel_revokes_insertion_even_during_transcription() {
    let mut gate = opening();
    let run = gate.active.as_mut().unwrap();
    run.started = true;
    let attempt = run.session.clone();
    assert!(matches!(gate.stop("dictation-release"), Action::Stop(_)));
    assert!(matches!(gate.stop("dictate"), Action::Stop(_)));
    assert!(attempt.check().is_ok());
    gate.active.as_mut().unwrap().finishing = true;
    assert!(matches!(gate.stop("dictation-cancel"), Action::Cancel));
    assert!(attempt.check().is_err());
}

#[test]
fn a_hold_release_leaves_an_unrelated_toggle_or_manual_start_alone() {
    let mut gate = opening();
    gate.hold = false;
    assert!(matches!(gate.stop("dictation-release"), Action::Forward));
    assert!(gate.active.as_ref().unwrap().session.check().is_ok());
    gate.active.as_mut().unwrap().external = false;
    assert!(matches!(gate.stop("dictate"), Action::Forward));
    assert!(gate.active.as_ref().unwrap().session.check().is_ok());
}
