use super::*;

#[test]
fn a_discarded_take_cannot_be_replayed_or_finish_analysis_on_a_new_answer() {
    let mut studio = Studio::default();
    let old = studio
        .insert(Clip::from_input(vec![0.25; RATE], RATE, false).unwrap())
        .unwrap();
    let in_flight = studio.clip(old.id).unwrap();
    studio.clear();
    let new = studio
        .insert(Clip::from_input(vec![0.12; RATE], RATE, false).unwrap())
        .unwrap();
    assert!(in_flight.cancelled.load(Ordering::Acquire));
    assert!(studio.clip(old.id).is_err());
    assert_eq!(studio.clip(new.id).unwrap().duration_ms(), 1000);
}

#[test]
fn permission_arriving_after_a_reload_cannot_start_capture() {
    let mut studio = Studio::default();
    assert!(studio.prepare_capture().is_err());
    studio.begin().unwrap();
    let permission = studio.prepare_capture().unwrap();
    assert!(studio.prepare_capture().is_err());
    studio.clear();
    assert!(studio.idle());
    studio.begin().unwrap();
    let new_request = studio.prepare_capture().unwrap();
    assert!(permission.check().is_err());
    assert!(new_request.check().is_ok());
    assert!(studio.pending);
}

#[test]
fn an_installation_blocks_new_practice_and_history_playback() {
    let mut studio = Studio {
        installing: true,
        ..Studio::default()
    };
    assert!(!studio.idle());
    assert_eq!(studio.begin(), Err(INSTALLING));
    let clip = Clip::from_input(vec![0.0; RATE], RATE, false).unwrap();
    assert_eq!(studio.insert(clip).err(), Some(INSTALLING));
    studio.clear();
    assert!(studio.installing);
    studio.installing = false;
    studio.begin().unwrap();
}
