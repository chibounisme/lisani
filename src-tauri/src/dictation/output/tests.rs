use super::*;

fn writer() -> Writer<&'static str> {
    Writer {
        rex: false,
        target: Arc::new(Mutex::new("field")),
        recording: 12,
        take: 9,
        revision: 0,
        latest: 0,
        live: Some(Session::default()),
        open: Session::default(),
        done: false,
    }
}

#[test]
fn live_insertion_requires_explicit_permission_at_press_and_start() {
    for insert in [true, false] {
        for configured in [None, Some(false), Some(true)] {
            for requested in [None, Some(false), Some(true)] {
                let at_press = Insertion::requested(insert, configured);
                let start = Insertion::requested(insert, requested);
                let granted = at_press.min(start);
                assert_eq!(
                    granted == Insertion::Live,
                    insert && configured == Some(true) && requested == Some(true)
                );
                assert_eq!(granted == Insertion::Off, !insert);
                assert_eq!(granted.min(Insertion::Off), Insertion::Off);
            }
        }
    }
}

#[test]
fn old_or_busy_previews_never_queue_and_stop_revokes_an_active_write() {
    let mut writer = writer();
    assert!(writer.accept(11, 500).is_none());
    let preview = writer.accept(12, 30).unwrap();
    assert!(writer.accept(12, 30).is_none());
    let busy = writer.target.clone();
    assert!(writer.accept(12, 80).is_none());
    drop(busy);
    assert!(writer.accept(12, 50).is_none());
    assert!(writer.accept(12, 80).is_some());
    writer.stop();
    assert!(writer.accept(12, 90).is_none());
    assert!(preview.check().is_err());
    assert!(writer.open.check().is_ok());
}

#[test]
fn cancellation_only_releases_an_idle_unfinished_field_for_rollback() {
    for state in ["ready", "no draft", "pending", "done", "rex"] {
        let mut writer = writer();
        let open = writer.open.clone();
        let live = writer.live.clone().unwrap();
        if state != "no draft" {
            writer.accept(12, 30).unwrap();
        }
        writer.rex = state == "rex";
        writer.done = state == "done";
        let worker = (state == "pending").then(|| writer.target.clone());
        assert_eq!(writer.cancel().is_some(), state == "ready");
        assert!(open.check().is_err() && live.check().is_err());
        drop(worker);
    }
}

#[test]
fn a_new_gesture_invalidates_an_unfinished_rollback() {
    let permit = Session::default();
    let mut gate = Gate {
        rollback: Some(permit.clone()),
        ..Gate::default()
    };
    gate.end_rollback();
    assert!(permit.check().is_err());
}
