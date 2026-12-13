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
fn preview_failure_stops_only_its_own_live_writes_and_keeps_the_draft_for_stop() {
    let mut writer = writer();
    let live = writer.accept(12, 30).unwrap();
    writer.preview_failed(11);
    assert!(live.check().is_ok());
    assert!(writer.accept(12, 50).is_some());
    *writer.target.lock().unwrap() = "verified draft";
    writer.preview_failed(12);
    assert!(live.check().is_err());
    assert!(writer.accept(12, 70).is_none());
    assert!(writer.open.check().is_ok());
    assert_eq!(*writer.target.lock().unwrap(), "verified draft");
}

#[test]
fn cancellation_reclaims_a_live_field_even_if_a_worker_is_finishing() {
    for state in ["ready", "no draft", "pending", "rex"] {
        let mut writer = writer();
        let open = writer.open.clone();
        let live = writer.live.clone().unwrap();
        if state != "no draft" {
            writer.accept(12, 30).unwrap();
        }
        writer.rex = state == "rex";
        let worker = (state == "pending").then(|| writer.target.clone());
        let rollback = writer.cancel();
        assert_eq!(rollback.is_some(), matches!(state, "ready" | "pending"));
        if let Some(ref worker) = worker {
            *worker.lock().unwrap() = "confirmed draft";
            assert_eq!(*rollback.unwrap().lock().unwrap(), "confirmed draft");
        }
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
