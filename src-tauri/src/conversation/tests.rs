use super::*;

impl Session {
    pub(crate) fn test_active(camera: bool) -> Box<Self> {
        Box::new(Self {
            id: 1,
            camera: Some(if camera {
                Choice::On(1)
            } else {
                Choice::Off(0)
            }),
            video_submitted: false,
            phase: Phase::Active {
                started: Instant::now(),
                usage_id: None,
            },
        })
    }
}

fn config() -> Config {
    Config {
        voice: "marin".into(),
        revision: 1,
        greeting: "Greet the caller.".into(),
        instructions: "Ask one question.".into(),
    }
}

fn begin(studio: &mut Studio) -> Result<u32, &'static str> {
    Session::begin(studio, config())
}

#[test]
fn a_session_needs_practice_and_only_one_offer_can_start() {
    let mut studio = Studio::default();
    assert!(begin(&mut studio).is_err());
    studio.in_practice = true;
    let id = begin(&mut studio).unwrap();
    assert!(begin(&mut studio).is_err());
    let session = Session::current(&mut studio, id).unwrap();
    assert!(!session.can_record() && session.camera.is_none());
    let (_, mut done) = session.connect().unwrap();
    assert!(session.busy());
    assert!(session.connect().is_err());
    assert!(!session.can_record());
    assert!(matches!(
        done.try_recv(),
        Err(oneshot::error::TryRecvError::Empty)
    ));
    studio.clear();
    assert!(matches!(
        done.try_recv(),
        Err(oneshot::error::TryRecvError::Closed)
    ));
    assert!(Session::current(&mut studio, id).is_err());
}

#[test]
fn old_id_cannot_close_a_new_session_or_access_its_camera() {
    let mut studio = Studio::default();
    studio.in_practice = true;
    let id = begin(&mut studio).unwrap();
    Session::end(&mut studio, id).unwrap();
    let current = begin(&mut studio).unwrap();
    assert_ne!(id, current);
    let session = Session::current(&mut studio, current).unwrap();
    session.connect().unwrap();
    session.activate(Instant::now(), None, true);
    assert!(session.connect().is_err());
    assert!(Session::camera_choice(&mut studio, id).is_none());
    assert!(Session::camera_choice(&mut studio, current).is_some());
    assert!(Session::end(&mut studio, id).unwrap().is_none());
    assert!(Session::current(&mut studio, current).is_ok());
}

#[test]
fn a_negotiated_video_track_requires_consent_per_call_and_preserves_submitted_usage() {
    let mut studio = Studio::default();
    studio.in_practice = true;
    for video in [true, false, true] {
        let id = begin(&mut studio).unwrap();
        assert!(Session::camera_choice(&mut studio, id).is_none());
        Session::current(&mut studio, id)
            .unwrap()
            .connect()
            .unwrap();
        assert!(Session::camera_choice(&mut studio, id).is_none());
        let session = Session::current(&mut studio, id).unwrap();
        session.activate(Instant::now(), None, video);
        assert!(!matches!(session.camera, Some(Choice::On(_))));
        assert!(session.can_record());
        assert_eq!(Session::camera_choice(&mut studio, id).is_some(), video);
        if video {
            *Session::camera_choice(&mut studio, id).unwrap() = Choice::On(1);
            let session = Session::current(&mut studio, id).unwrap();
            session.video_submitted = true;
            session.stop_video();
        }
        let ended = Session::end(&mut studio, id).unwrap().unwrap();
        assert!(!matches!(ended.camera, Some(Choice::On(_))));
        assert_eq!(ended.video_submitted, video);
        assert!(Session::camera_choice(&mut studio, id).is_none());
    }
}
