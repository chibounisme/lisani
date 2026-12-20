use crate::{capture::Status, studio::Studio};

#[cfg(test)]
mod tests;

const ENDED: &str = "This recording has ended.";

pub(super) fn poll(
    studio: &mut Studio,
    call: u32,
    recording_id: u32,
) -> Result<Status, &'static str> {
    studio.session.check()?;
    if !studio.in_practice || studio.pending.is_some() || studio.recording_id != recording_id {
        return Err(ENDED);
    }
    let partner = studio.conversation.as_mut().ok_or(ENDED)?;
    if !partner.can_record() || partner.live_id != Some(call) || partner.recording.is_some() {
        return Err(ENDED);
    }
    // Only a live take has a queue. The studio lock prevents mute, switch or reload
    // from replacing this input between the checks and the drain.
    let recording = studio.recording.as_mut().ok_or(ENDED)?;
    let status = recording.live_status(recording_id, partner.camera())?;
    if !studio
        .watchdog
        .as_mut()
        .is_some_and(|timer| timer.renew(std::time::Instant::now()))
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
