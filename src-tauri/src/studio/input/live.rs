use crate::{audio::Take, capture::Status, studio::Studio};
use std::time::Instant;

#[cfg(test)]
mod tests;

const ENDED: &str = "This recording has ended.";

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Boundary {
    live_id: u32,
    recording_id: u32,
    through_ms: usize,
}

fn check(studio: &Studio, call: u32, recording_id: u32) -> Result<(), &'static str> {
    studio.session.check()?;
    let partner = studio.conversation.as_ref().ok_or(ENDED)?;
    if !studio.in_practice
        || !studio.streaming()
        || studio.recording_id != recording_id
        || !partner.can_record()
        || partner.live_id != Some(call)
    {
        return Err(ENDED);
    }
    Ok(())
}

pub(super) fn finish(studio: &mut Studio, boundary: Boundary) -> Result<Take, &'static str> {
    check(studio, boundary.live_id, boundary.recording_id)?;
    if studio
        .conversation
        .as_ref()
        .ok_or(ENDED)?
        .recording
        .is_some()
    {
        return Err(ENDED);
    }
    let now = Instant::now();
    let watch = studio.watchdog.as_mut().ok_or(ENDED)?;
    if !watch.renew(now) {
        studio.end_capture();
        return Err(ENDED);
    }
    let clip = studio
        .recording
        .as_mut()
        .ok_or(ENDED)?
        .live_answer(boundary.through_ms)?;
    let take = studio.insert(clip)?;
    studio.conversation.as_mut().ok_or(ENDED)?.recording = Some(take.id);
    studio.watchdog = Some(super::super::watchdog::Watchdog::new(now));
    Ok(take)
}

pub(super) fn poll(
    studio: &mut Studio,
    call: u32,
    recording_id: u32,
) -> Result<Status, &'static str> {
    check(studio, call, recording_id)?;
    let partner = studio.conversation.as_mut().ok_or(ENDED)?;
    // Only a live take has a queue. The studio lock prevents mute, switch or reload
    // from replacing this input between the checks and the drain.
    let recording = studio.recording.as_mut().ok_or(ENDED)?;
    let status = recording.live_status(recording_id, partner.camera())?;
    if !studio
        .watchdog
        .as_mut()
        .is_some_and(|timer| timer.renew(Instant::now()))
    {
        studio.end_capture();
        return Err(ENDED);
    }
    partner.video_submitted |= status
        .live
        .as_ref()
        .is_some_and(|media| !media.frames.is_empty());
    Ok(status)
}
