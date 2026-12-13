use super::*;
use crate::audio::RATE;
use tauri::async_runtime::block_on;

fn sample() -> Clip {
    Clip::from_input(vec![0.12; RATE], RATE, false).unwrap()
}

fn finished(studio: &mut Studio) -> u32 {
    studio.begin().unwrap();
    studio.capture_before = Some(Instant::now() + Duration::from_secs(4));
    studio.prepare_capture().unwrap();
    studio.pending = false;
    studio.insert(sample()).unwrap().id
}

fn park(studio: &mut Studio, expires: Instant) -> (u32, oneshot::Receiver<()>) {
    let id = finished(studio);
    studio.allow_dictation_review(id);
    (id, studio.keep_review(id, expires).unwrap())
}

#[test]
fn the_take_leaves_the_active_session_and_opens_once_with_its_original_id() {
    let mut studio = Studio::default();
    let id = finished(&mut studio);
    let original = studio.clip(id).unwrap();
    let session = studio.session.clone();
    studio.allow_dictation_review(id);
    let mut end = studio.keep_review(id, Instant::now() + LIFETIME).unwrap();
    assert!(studio.idle() && studio.clip(id).is_err());
    assert!(session.check().is_err());
    assert!(studio.capture_before.is_none());
    let opened = studio.open_review(id, Instant::now()).unwrap();
    assert!(Arc::ptr_eq(&opened, &original));
    assert!(Arc::ptr_eq(&studio.clip(id).unwrap(), &original));
    assert!(studio.in_practice && studio.session.check().is_ok());
    assert!(end.try_recv().is_ok());
    assert!(!studio.forget_review(id));
    assert!(!original.cancelled.load(Ordering::Acquire));
    assert!(studio.keep_review(id, Instant::now() + LIFETIME).is_err());
    studio.clear();
    assert!(original.cancelled.load(Ordering::Acquire));
    assert!(studio.open_review(id, Instant::now()).is_err());
}

#[test]
fn only_an_authorized_external_take_can_be_kept() {
    let mut studio = Studio::default();
    let expires = Instant::now() + LIFETIME;
    studio.begin().unwrap();
    let practice = studio.insert(sample()).unwrap().id;
    studio.allow_dictation_review(practice);
    assert!(studio.keep_review(practice, expires).is_err());
    assert!(studio.clip(practice).is_ok());
    studio.clear();

    let id = finished(&mut studio);
    assert!(studio.keep_review(id, expires).is_err());
    studio.allow_dictation_review(id);
    assert!(studio.keep_review(practice, expires).is_err());
    studio.prepare_capture().unwrap();
    assert_eq!(studio.keep_review(id, expires).err(), Some(BUSY));
    studio.pending = false;
    assert!(studio.keep_review(id, expires).is_err());
    assert!(studio.clip(id).is_ok());
    studio.clear();

    let id = finished(&mut studio);
    studio.allow_dictation_review(id);
    studio.session.cancel();
    assert!(studio.keep_review(id, expires).is_err());
    studio.clear_cancelled();
    assert!(studio.idle() && studio.review.is_none());
}

#[test]
fn a_new_take_ends_the_previous_review_and_refuses_late_requests() {
    let mut studio = Studio::default();
    let expires = Instant::now() + LIFETIME;
    let (old, end) = park(&mut studio, expires);
    let old_clip = studio.review.as_ref().unwrap().clip.clone();
    let (new, _new_end) = park(&mut studio, expires);
    assert_ne!(old, new);
    assert!(old_clip.cancelled.load(Ordering::Acquire));
    let state = SharedStudio::new(studio);
    assert!(block_on(expired(&state, old, Instant::now(), end)));
    let mut studio = lock(&state).unwrap();
    assert!(!studio.forget_review(old));
    assert!(studio.open_review(old, Instant::now()).is_err());
    assert!(studio.open_review(new, Instant::now()).is_ok());
}

#[test]
fn a_busy_studio_never_loses_an_existing_take_to_review() {
    let mut studio = Studio::default();
    let (id, _end) = park(&mut studio, Instant::now() + LIFETIME);
    let other = studio.insert(sample()).unwrap().id;
    assert_eq!(studio.open_review(id, Instant::now()).err(), Some(BUSY));
    assert!(studio.clip(other).is_ok());
    assert!(studio.forget_review(id));
    assert!(studio.clip(other).is_ok());
    assert!(!studio.forget_review(id));
}

#[test]
fn at_the_deadline_the_take_is_unavailable_even_before_the_timer_runs() {
    let mut studio = Studio::default();
    let now = Instant::now();
    let (id, _end) = park(&mut studio, now + LIFETIME);
    let clip = studio.review.as_ref().unwrap().clip.clone();
    assert_eq!(
        studio.open_review(id, now + Duration::from_secs(120)).err(),
        Some(GONE)
    );
    assert!(studio.forget_review(id));
    assert!(clip.cancelled.load(Ordering::Acquire));
    assert!(studio.idle());
}

#[test]
fn the_timer_releases_audio_without_the_main_window_and_never_cancels_an_open_take() {
    let state = SharedStudio::default();
    let now = Instant::now();
    let (id, end) = park(&mut lock(&state).unwrap(), now);
    let clip = Arc::downgrade(&lock(&state).unwrap().review.as_ref().unwrap().clip);
    assert!(block_on(expired(&state, id, now, end)));
    assert!(clip.upgrade().is_none());

    let (id, end) = park(&mut lock(&state).unwrap(), now + LIFETIME);
    lock(&state).unwrap().open_review(id, now).unwrap();
    assert!(!block_on(expired(&state, id, now + LIFETIME, end)));
    assert!(lock(&state).unwrap().clip(id).is_ok());
}

#[test]
fn a_reload_drops_the_parked_clip_and_wakes_its_timer() {
    let mut studio = Studio::default();
    let (id, mut end) = park(&mut studio, Instant::now() + LIFETIME);
    let clip = Arc::downgrade(&studio.review.as_ref().unwrap().clip);
    studio.clear();
    assert!(clip.upgrade().is_none());
    assert_eq!(end.try_recv(), Err(oneshot::error::TryRecvError::Closed));
    assert!(studio.open_review(id, Instant::now()).is_err());
}
