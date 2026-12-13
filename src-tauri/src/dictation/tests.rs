use super::controls::Action;
use super::*;
use std::time::Instant;

const WRITE: Consent = Consent {
    insertion: Insertion::Final,
    review: true,
};
const PREVIEW: Consent = Consent {
    insertion: Insertion::Off,
    review: false,
};

#[test]
fn capture_requires_one_fresh_native_gesture() {
    let mut pending: Option<Gesture<&str>> = None;
    assert!(Gesture::take(&mut pending, Some(WRITE)).is_err());
    pending = Some(Gesture {
        expires_at: Instant::now(),
        field: Some("old"),
        anchor: Default::default(),
        consent: WRITE,
    });
    assert!(Gesture::take(&mut pending, Some(WRITE)).is_err());
    let mut focus = "draft";
    pending = Some(Gesture::at_press(None, WRITE, || Some(focus)));
    focus = "chat";
    let reserved = Gesture::take(&mut pending, Some(WRITE)).unwrap();
    assert_ne!(reserved.field, Some(focus));
    assert_eq!(reserved.field, Some("draft"));
    assert!(Gesture::take(&mut pending, Some(WRITE)).is_err());
}

#[test]
fn disabling_insertion_or_pushing_twice_during_startup_requires_preview() {
    let first = Gesture::at_press(None, WRITE, || Some("one"));
    let second = Gesture::at_press(Some(first), WRITE, || panic!());
    assert!(second.field.is_none());
    let disabled = Gesture::<&str>::at_press(None, PREVIEW, || panic!());
    assert!(disabled.field.is_none());
}

fn opening() -> Gate {
    Gate {
        hold: true,
        active: Some(Run {
            target: None,
            session: studio::Session::default(),
            consent: WRITE,
            started: false,
            finishing: false,
        }),
        ..Gate::default()
    }
}

#[test]
fn a_busy_screen_can_decline_a_new_gesture_but_cannot_stop_a_started_take() {
    let mut gate = Gate {
        pressed: Some(Gesture::at_press(None, PREVIEW, || None)),
        ..Default::default()
    };
    assert!(gate.decline());
    assert!(!gate.decline());
    assert!(Gesture::take(&mut gate.pressed, Some(WRITE)).is_err());
    let mut gate = opening();
    assert!(!gate.decline());
    assert!(gate.active.unwrap().session.check().is_ok());
}

#[test]
fn release_revokes_a_pending_gesture_and_prevents_a_late_microphone_start() {
    let mut gate = Gate {
        hold: true,
        pressed: Some(Gesture::at_press(None, PREVIEW, || None)),
        ..Gate::default()
    };
    gate.stop("dictation-release");
    assert!(Gesture::take(&mut gate.pressed, Some(WRITE)).is_err());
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
fn a_hold_release_leaves_an_unrelated_toggle_alone() {
    let mut gate = opening();
    gate.hold = false;
    assert!(matches!(gate.stop("dictation-release"), Action::Forward));
    assert!(gate.active.as_ref().unwrap().session.check().is_ok());
}

#[test]
fn disabled_prevents_new_presses_but_preserves_active_stop_and_cancel() {
    let mut gate = Gate::default();
    assert!(matches!(gate.press("dictate", true, None), Action::Ignore));
    assert!(matches!(
        gate.press("dictate-hold", false, None),
        Action::Ignore
    ));
    assert!(gate.pressed.is_none());

    let mut gate = opening();
    gate.active.as_mut().unwrap().started = true;
    gate.restrict(None);
    assert!(matches!(
        gate.press("dictate", false, None),
        Action::Stop(_)
    ));
    assert!(matches!(gate.stop("dictation-cancel"), Action::Cancel));
}

#[test]
fn disabling_dictation_revokes_pending_gestures_even_after_reenabling() {
    let mut gate = Gate::default();
    assert!(matches!(
        gate.press("dictate", true, Some(WRITE)),
        Action::Forward
    ));
    assert!(gate.pressed.as_ref().unwrap().field.is_none());
    gate.restrict(None);
    gate.restrict(Some(WRITE));
    assert!(Gesture::take(&mut gate.pressed, Some(WRITE)).is_err());
    let mut pending = Some(Gesture::at_press(None, WRITE, || Some("draft")));
    assert!(Gesture::take(&mut pending, None).is_err());
    assert!(pending.is_none());
}

#[test]
fn review_requires_consent_at_press_start_and_completion() {
    for press in [WRITE, PREVIEW] {
        for start in [WRITE, PREVIEW] {
            let mut pending = Some(Gesture::at_press(None, press, || Some("draft")));
            let gesture = Gesture::take(&mut pending, Some(start)).unwrap();
            assert_eq!(gesture.field.is_some(), press == WRITE && start == WRITE);
            let mut gate = opening();
            gate.active.as_mut().unwrap().consent = gesture.consent;
            assert!(!gate.can_review(None));
            assert!(!gate.can_review(Some(PREVIEW)));
            assert_eq!(gate.can_review(Some(WRITE)), press.review && start.review);
        }
    }
}

#[test]
fn relaxing_settings_never_restores_revoked_consent_for_an_old_take() {
    let mut gate = Gate::default();
    gate.press("dictate", true, Some(WRITE));
    gate.restrict(Some(PREVIEW));
    gate.restrict(Some(WRITE));
    assert_eq!(
        Gesture::take(&mut gate.pressed, Some(WRITE))
            .unwrap()
            .consent,
        PREVIEW
    );

    let mut gate = opening();
    gate.restrict(Some(PREVIEW));
    gate.restrict(Some(WRITE));
    assert!(!gate.can_review(Some(WRITE)));
    assert_eq!(gate.active.unwrap().consent.insertion, Insertion::Off);
}
