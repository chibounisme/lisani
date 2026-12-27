use crate::reviewer::tests::request;
use serde_json::json;

#[test]
fn retrying_middle_window_requires_all_other_windows_for_verdicts() {
    let mut req = request();
    req.duration_ms = 1_300_000;
    req.start_ms = 600_000;
    req.end_ms = 1_200_000;
    let mut meta = json!({
        "status":"complete","review":{"checked":[[0,600000]]},"measures":[],"gaps":[],
        "ranges":{"you":[[500,1000]],"camera":[[600100,600200]]},
        "recoveredRanges":{"you":[[500,1000]]}
    });
    req.protect_media(&meta).unwrap();
    assert!(!req.complete);
    req.complete = true;
    meta["review"]["checked"] = json!([[1200000, 1300000], [0, 600000]]);
    req.protect_media(&meta).unwrap();
    assert!(req.complete);
    meta["recoveredRanges"]["you"] = json!([[500, 700], [720, 1000]]);
    req.protect_media(&meta).unwrap();
    assert!(!req.complete);
}

#[test]
fn mask_archived_mutes_gaps_and_camera_off_even_when_missing_from_request() {
    let mut req = request();
    let meta = json!({
        "review":{"checked":[]},
        "measures":[{"kind":"mute","startMs":310,"endMs":360}],
        "gaps":[{"track":"you","startMs":440,"endMs":500}],
        "ranges":{"you":[[0,1000]],"camera":[[25,140],[500,650]]},
        "recoveredRanges":{"you":[[0,1000]]}
    });
    req.protect_media(&meta).unwrap();
    assert!(!req.complete);
    let spans: Vec<_> = req
        .measurements
        .iter()
        .map(|m| (m.kind.as_str(), m.start_ms, m.end_ms))
        .collect();
    assert_eq!(
        spans,
        [
            ("mute", 310, 360),
            ("gap", 440, 500),
            ("cameraOff", 0, 25),
            ("cameraOff", 140, 500),
            ("cameraOff", 650, 2000)
        ]
    );
}

use super::{Model, STALE};
use serde_json::Value;

fn complete_meta() -> Value {
    json!({
        "status":"complete",
        "review":{"checked":[],"missing":[[0,2000]],"audioRanges":[]},
        "measures":[{"kind":"mute","startMs":910,"endMs":1100}],
        "gaps":[],
        "ranges":{"you":[[0,1900]],"partner":[[1000,1650]],"camera":[[200,600]]},
        "recoveredRanges":{"you":[[0,1900]],"partner":[[1000,1650]]}
    })
}

#[test]
fn only_whole_verified_microphone_intervals_count_and_luna_never_needs_audio() {
    let mut req = request();
    let meta = complete_meta();
    let coverage = req.protect_media(&meta).unwrap();
    assert_eq!(coverage.excluded(&req), [[910, 1100], [1900, 2000]]);
    assert!(coverage.complete(&req, &[[0, 910], [1100, 1900]]));
    assert!(!coverage.complete(&req, &[[0, 909], [1100, 1900]]));
    assert!(!coverage.complete(&req, &[]));
    req.video = false;
    req.model = Model::Luna;
    assert!(coverage.complete(&req, &[]));
}

#[test]
fn confirmed_playback_can_fill_a_context_window_but_never_a_missing_reply() {
    let mut req = request();
    req.end_ms = 1000;
    let mut meta = complete_meta();
    for key in ["ranges", "recoveredRanges"] {
        meta[key]["you"] = json!([[0, 2000]]);
    }
    meta["playbackMatches"] = json!([[1100, 2000]]);
    let coverage = req.protect_media(&meta).unwrap();
    assert!(coverage.complete(&req, &[[0, 910]]));
    let mut missing = meta.clone();
    missing["recoveredRanges"]["you"] = json!([[0, 1900]]);
    let mut truncated = request();
    let coverage = truncated.protect_media(&missing).unwrap();
    assert!(!coverage.complete(&truncated, &[[0, 910]]));
    req.turns[0].end_ms = 1001;
    req.protect_media(&meta).unwrap();
    assert!(!req.complete);
    meta["playbackMatches"] = json!([[1100, 2001]]);
    assert!(matches!(request().protect_media(&meta), Err(STALE)));
}

#[test]
fn resumed_analysis_needs_the_previously_reviewed_audio_not_just_a_checked_window() {
    let mut meta = complete_meta();
    meta["review"]["checked"] = json!([[0, 960]]);
    meta["review"]["missing"] = json!([[960, 2000]]);
    for (prior, expected) in [
        (json!([]), false),
        (json!([[0, 909]]), false),
        (json!([[0, 910]]), true),
    ] {
        let mut req = request();
        req.start_ms = 960;
        meta["review"]["audioRanges"] = prior;
        let coverage = req.protect_media(&meta).unwrap();
        assert_eq!(coverage.complete(&req, &[[1100, 1900]]), expected);
    }
}

#[test]
fn no_verdict_on_truncated_archives_unavailable_transcripts_or_missing_user_and_partner_audio() {
    for (path, value) in [
        ("/status", json!("partial")),
        ("/recoveredRanges/you", json!([])),
        ("/recoveredRanges/partner", json!([[1010, 1650]])),
        (
            "/gaps",
            json!([{"track":"partner","startMs":920,"endMs":930}]),
        ),
        ("/gaps", json!([{"track":"you","startMs":920,"endMs":930}])),
        (
            "/measures",
            json!([{"kind":"gap","startMs":920,"endMs":930}]),
        ),
    ] {
        let mut meta = complete_meta();
        *meta.pointer_mut(path).unwrap() = value;
        let mut req = request();
        let coverage = req.protect_media(&meta).unwrap();
        assert!(!coverage.complete(&req, &[[0, 1900]]), "{path}");
    }
    for i in 0..2 {
        let mut req = request();
        req.turns[i].text = " \n ".into();
        req.protect_media(&complete_meta()).unwrap();
        assert!(!req.complete);
    }
    let mut req = request();
    req.turns.pop();
    req.protect_media(&complete_meta()).unwrap();
    assert!(!req.complete);
}

#[test]
fn stale_missing_or_replayed_coverage_does_not_start_another_request() {
    for (field, value) in [
        ("audioRanges", json!([[0, 1]])),
        ("missing", json!([[1, 2000]])),
        ("checked", json!([[0, 2000]])),
        ("checked", json!([[10, 2]])),
        ("checked", json!([[0, 2010]])),
        ("missing", json!("not a range")),
    ] {
        let mut meta = complete_meta();
        meta["review"][field] = value;
        assert!(
            matches!(request().protect_media(&meta), Err(STALE)),
            "{field}"
        );
    }
}

#[test]
fn private_notes_and_retry_tracks_cannot_change_coverage_but_new_mutes_and_trim_can() {
    let req = request();
    let before = complete_meta();
    let mut after = before.clone();
    after["reflection"] = json!("Private notes");
    after["recoveredRanges"]["retry-1"] = json!([[0, 2000]]);
    assert!(req.unchanged(&before, &after));
    after["measures"] = json!([]);
    assert!(!req.unchanged(&before, &after));
    let mut after = before.clone();
    after["playbackMatches"] = json!([[1100, 1200]]);
    assert!(!req.unchanged(&before, &after));
    let mut after = before.clone();
    after["ranges"]["camera"] = json!([]);
    assert!(!req.unchanged(&before, &after));
    let mut after = before.clone();
    after["turns"] = json!([{"fragments":[{"startMs":50,"endMs":400,"text":"Thursday"}]}]);
    assert!(!req.unchanged(&before, &after));
}

#[test]
fn camera_gaps_block_camera_uploads_but_do_not_imply_a_mic_gap() {
    let mut req = request();
    let mut meta = complete_meta();
    meta["gaps"] = json!([{"track":"camera","startMs":300,"endMs":470}]);
    let coverage = req.protect_media(&meta).unwrap();
    assert!(coverage.complete(&req, &[[0, 910], [1100, 1900]]));
    assert!(
        req.measurements
            .iter()
            .any(|m| m.kind == "cameraOff" && m.start_ms == 300 && m.end_ms == 470)
    );
}

#[test]
fn a_window_without_a_recording_needs_verified_context() {
    for (muted, partner, end, valid) in [
        (true, false, 1000, true),
        (false, true, 1000, true),
        (false, false, 1000, false),
        (false, true, 1100, false),
        (true, true, 1100, true),
    ] {
        let mut req = request();
        req.end_ms = 1000;
        let mut meta = complete_meta();
        for key in ["ranges", "recoveredRanges"] {
            meta[key]["you"] = json!([[0, end]]);
            if partner {
                meta[key]["partner"] = json!([[1000, 2000]]);
            }
        }
        meta["measures"] = json!([]);
        if muted {
            meta["measures"] = json!([{"kind":"mute","startMs":1000,"endMs":2000}]);
        }
        req.protect_media(&meta).unwrap();
        assert_eq!(req.complete, valid);
        let mut turn = request();
        turn.end_ms = 1000;
        turn.turns[0].end_ms = 1001;
        turn.protect_media(&meta).unwrap();
        assert!(!turn.complete);
    }
}
