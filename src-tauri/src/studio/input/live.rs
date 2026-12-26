use crate::{
    capture::{Playback, Status},
    studio::Studio,
};
use std::time::Instant;

#[cfg(test)]
mod tests;

const ENDED: &str = "This recording has ended.";

fn check(studio: &Studio, call: u32, recording_id: u32) -> Result<(), &'static str> {
    studio.session.check()?;
    let partner = studio.conversation.as_ref().ok_or(ENDED)?;
    if !studio.in_practice
        || !studio.continuous()
        || studio.recording_id != recording_id
        || !partner.can_record()
        || partner.id != call
    {
        return Err(ENDED);
    }
    Ok(())
}

pub(super) fn poll(
    studio: &mut Studio,
    call: u32,
    recording_id: u32,
    playback: Option<Vec<Playback>>,
) -> Result<Status, &'static str> {
    check(studio, call, recording_id)?;
    let recording = studio.recording.as_mut().ok_or(ENDED)?;
    if let Some(parts) = playback {
        recording.meter.playback(parts);
    }
    let status = recording.live_status(recording_id)?;
    if !studio
        .watchdog
        .as_mut()
        .is_some_and(|timer| timer.renew(Instant::now()))
    {
        studio.end_capture();
        return Err(ENDED);
    }
    Ok(status)
}

#[tauri::command]
pub async fn stop_live_input(
    state: tauri::State<'_, crate::studio::SharedStudio>,
    live_id: u32,
    recording_id: u32,
    playback: Option<Vec<Playback>>,
) -> Result<crate::capture::Pcm, &'static str> {
    let (recording, session) = {
        let mut studio = crate::studio::lock(&state)?;
        check(&studio, live_id, recording_id)?;
        if let Some(parts) = playback {
            studio
                .recording
                .as_ref()
                .ok_or(ENDED)?
                .meter
                .playback(parts);
        }
        (studio.end_capture().ok_or(ENDED)?, studio.session.clone())
    };
    let tail = tauri::async_runtime::spawn_blocking(move || recording.finish_stream())
        .await
        .map_err(|_| ENDED)??;
    session.check()?;
    Ok(tail)
}
