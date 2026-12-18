use super::{Clip, Partner, Reply, Session, SharedStudio, Turn, studio};
use crate::history::usage::{self, Kind, Metrics};
use tauri::{AppHandle, Emitter, Manager};

pub(super) async fn record(
    app: &AppHandle,
    id: u32,
    turn: Turn,
    partner: &Partner,
    clip: Option<&Clip>,
    result: &Result<Reply, &'static str>,
) -> Result<(), &'static str> {
    let Ok(reply) = result else {
        return Ok(());
    };
    let state = app.state::<SharedStudio>();
    let (session_id, kind) = {
        let mut studio = studio::lock(&state)?;
        let session = Session::current(&mut studio, id)?;
        let kind = match turn {
            Turn::Opening {} if session.preview => Kind::Test,
            Turn::Opening {} => Kind::Opening,
            Turn::Audio { .. } => Kind::Answer,
            Turn::Feedback {} => Kind::Feedback,
        };
        (session.usage_id, kind)
    };
    let metrics = Metrics {
        model: partner.setup.model.clone(),
        kind,
        duration_ms: clip.map_or(0, Clip::duration_ms),
        cost_usd: reply.cost_usd,
        tokens: reply.tokens,
    };
    let handle = app.clone();
    let saved = usage::record(app.clone(), session_id, metrics, move || {
        let state = handle.state::<SharedStudio>();
        let mut studio = studio::lock(&state)?;
        Session::current(&mut studio, id).map(|_| ())
    })
    .await;
    let mut studio = studio::lock(&state)?;
    let session = Session::current(&mut studio, id)?;
    match saved {
        Ok(first) => session.usage_id = Some(first),
        Err(_) => {
            drop(studio);
            let _ = app.emit_to("main", "usage-error", ());
        }
    }
    Ok(())
}
