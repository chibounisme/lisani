use super::{MODEL, Phase, Session, SharedStudio, studio};
use crate::history::usage::{self, Kind, Metrics};
use tauri::{AppHandle, Emitter, Manager};

fn metrics(preview: bool, active: u32, video: u32, answers: u32, recorded: u32) -> Metrics {
    let video = if preview { 0 } else { video.min(active) };
    let recorded = if preview || answers == 0 {
        0
    } else {
        recorded.min(active).min(answers.saturating_mul(120_000))
    };
    // The initial WebRTC charge covers the first 15 seconds of voice.
    // Actual provider billing can differ from this local clock and frame estimate.
    let cost = (0.05 * f64::from(active.max(15_000)) + 0.02 * f64::from(video)) / 60_000.;
    Metrics {
        model: MODEL.into(),
        kind: if preview { Kind::Test } else { Kind::Live },
        duration_ms: recorded as usize,
        cost_usd: Some(cost),
        tokens: None,
        active_ms: Some(active),
        video_ms: Some(video),
        answers: Some(if preview { 0 } else { answers }),
    }
}

pub(super) async fn initialize(app: &AppHandle, id: u32) -> Result<Option<i64>, &'static str> {
    let preview = {
        let state = app.state::<SharedStudio>();
        let mut studio = studio::lock(&state)?;
        Session::current(&mut studio, id)?.preview
    };
    let handle = app.clone();
    let saved = usage::record(app.clone(), None, metrics(preview, 0, 0, 0, 0), move || {
        let state = handle.state::<SharedStudio>();
        let mut studio = studio::lock(&state)?;
        Session::current(&mut studio, id).map(|_| ())
    })
    .await;
    if saved.is_err() {
        let state = app.state::<SharedStudio>();
        let mut studio = studio::lock(&state)?;
        Session::current(&mut studio, id)?;
        drop(studio);
        let _ = app.emit_to("main", "usage-error", ());
    }
    Ok(saved.ok())
}

pub(super) async fn finish(
    app: AppHandle,
    session: Session,
    video: u32,
    answers: u32,
    recorded: u32,
) {
    if let Phase::Active {
        started,
        usage_id: Some(id),
    } = session.phase
    {
        let active = u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX);
        let usage = metrics(
            session.preview,
            active,
            if session.video_submitted { video } else { 0 },
            answers.min(session.answers),
            recorded,
        );
        if usage::finish(app.clone(), id, usage).await.is_err() {
            let _ = app.emit_to("main", "usage-error", ());
        }
    }
}

#[test]
fn mute_cycles_never_count_more_recorded_time_than_completed_answers_allow() {
    for (answers, duration) in [(0, 0), (1, 120_000), (2, 180_000), (u32::MAX, 180_000)] {
        let session = metrics(false, 240_000, 135_000, answers, 180_000);
        assert_eq!(session.duration_ms, duration);
        assert_eq!(session.video_ms, Some(135_000));
    }
}

#[test]
fn bounds_time_and_prices_only_active_video_without_token_charges() {
    let trial = metrics(true, 2000, 1000, 1, 1000);
    assert_eq!(trial.cost_usd, Some(0.0125));
    assert_eq!(trial.video_ms, Some(0));
    assert_eq!(trial.answers, Some(0));
    assert_eq!(trial.duration_ms, 0);
    let session = metrics(false, 60_000, 30_000, 2, 180_000);
    assert_eq!(session.cost_usd, Some(0.06));
    assert_eq!(session.duration_ms, 60_000);
    assert_eq!(session.answers, Some(2));
    assert!(session.tokens.is_none());
    let video = metrics(false, 60_000, 120_000, 1, 10_000);
    assert_eq!(video.cost_usd, Some(0.07));
    assert_eq!(video.video_ms, Some(60_000));
}
