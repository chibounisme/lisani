use super::{Finding, Request, Video};
use crate::{
    audio::FRAME_MS,
    reviewer::request::{merge, subtract},
};

impl Finding {
    pub(super) fn speech(&self, req: &Request, video: &Video) -> bool {
        let (start, end) = (self.start_ms, self.end_ms);
        let mut quiet = Vec::new();
        let mut speech = Vec::new();
        for m in &req.measurements {
            if m.start_ms >= end || m.end_ms <= start {
                continue;
            }
            match m.kind.as_str() {
                "clipping" | "overlap" | "mute" | "gap" => return false,
                "cameraOff" if self.kind == "movement" => return false,
                "speech" => speech.push([m.start_ms.max(start), m.end_ms.min(end)]),
                "pause" | "silence" => quiet.push([m.start_ms, m.end_ms]),
                _ => {}
            }
        }
        // A restart can straddle a pause. Exclude sub-frame tails and count each sample once.
        let mut active = subtract(&merge(speech), &merge(quiet));
        active.retain(|[a, b]| b - a >= FRAME_MS as u64);
        let voiced = active.iter().map(|[a, b]| b - a).sum::<u64>();
        if voiced * 3 < end - start {
            return false;
        }
        if self.kind != "movement" {
            return true;
        }
        req.video
            && matches!(
                self.movement.as_str(),
                "lip_contact" | "lip_opening" | "jaw"
            )
            && video
                .changes
                .iter()
                .any(|&[first, last]| active.iter().any(|&[a, b]| a <= first && b > last))
    }
}

#[cfg(test)]
mod tests {
    use super::{Finding, Video};
    use crate::reviewer::{
        request::Measurement,
        tests::{request, response},
    };

    fn observation(kind: &str, masks: &[(&str, u64, u64)]) -> bool {
        let mut req = request();
        for &(kind, start_ms, end_ms) in masks {
            req.measurements.push(Measurement {
                kind: kind.into(),
                start_ms,
                end_ms,
            });
        }
        let mut f: Finding = serde_json::from_value(response()["findings"][0].take()).unwrap();
        f.kind = kind.into();
        f.start_ms = 100;
        f.end_ms = 600;
        if kind == "movement" {
            f.movement = "jaw".into();
        }
        let video = Video::changing([100, 300, 500]);
        f.speech(&req, &video)
    }

    #[test]
    fn combined_silence_cannot_substantiate_an_audio_event() {
        for masks in [
            [("pause", 300, 650), ("silence", 50, 300)],
            [("pause", 50, 400), ("pause", 300, 600)],
        ] {
            assert!(!observation("restart", &masks));
        }
        assert!(observation("restart", &[("pause", 250, 500)]));
    }

    #[test]
    fn very_short_or_duplicate_speech_intervals_are_not_enough() {
        for kind in ["repeat", "movement"] {
            assert!(!observation(kind, &[("pause", 101, 600)]));
            assert!(!observation(
                kind,
                &[("pause", 200, 600), ("speech", 100, 200)]
            ));
            assert!(!observation(kind, &[("pause", 266, 600)]));
        }
        assert!(observation("repeat", &[("pause", 267, 600)]));
    }

    #[test]
    fn the_tail_next_to_a_pause_must_be_at_least_one_frame() {
        assert!(!observation("repeat", &[("pause", 119, 452)]));
        assert!(observation("repeat", &[("pause", 120, 453)]));
    }

    #[test]
    fn the_camera_mask_applies_only_to_movement_and_stops_at_its_boundary() {
        let camera_off = [("cameraOff", 200, 220)];
        assert!(!observation("movement", &camera_off));
        assert!(observation("repeat", &camera_off));
        assert!(observation("movement", &[("cameraOff", 50, 100)]));
    }
}
