use super::{MODEL, Phase, Session, SharedStudio, studio};
use crate::history::usage::{self, Kind, Metering, Metrics};
use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Report {
    elapsed_ms: u32,
    snapshot: Option<Metering>,
}

fn billable(active: u32, video: u32, snapshot: Option<Metering>) -> Metering {
    let last = snapshot.filter(Metering::valid);
    if let Some(report) = last {
        if report.reported {
            return report;
        }
        // A running update is a lower bound when the final report was lost.
        let total = active.max(15_000).max(report.voice_ms + report.standby_ms);
        return Metering {
            voice_ms: total - report.standby_ms,
            video_ms: video.max(report.video_ms),
            ..report
        };
    }
    Metering {
        voice_ms: active.max(15_000),
        video_ms: video,
        standby_ms: 0,
        reported: false,
    }
}

fn metrics(active: u32, video: u32, recorded: u32, snapshot: Option<Metering>) -> Metrics {
    let video = video.min(active);
    let recorded = recorded.min(active);
    let meter = billable(active, video, snapshot);
    let cost = (0.05 * f64::from(meter.voice_ms)
        + 0.02 * f64::from(meter.standby_ms)
        + 0.02 * f64::from(meter.video_ms))
        / 60_000.;
    Metrics {
        model: MODEL.into(),
        kind: Kind::Live,
        duration_ms: recorded as usize,
        cost_usd: Some(cost),
        tokens: None,
        metering: Some(meter),
        active_ms: Some(active),
        video_ms: Some(video),
        answers: Some(0),
    }
}

pub(super) async fn initialize(app: &AppHandle, id: u32) -> Result<Option<i64>, &'static str> {
    let handle = app.clone();
    let saved = usage::record(app.clone(), None, metrics(0, 0, 0, None), move || {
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
    recorded: u32,
    report: Option<Report>,
) {
    if let Phase::Active {
        started,
        usage_id: Some(id),
    } = session.phase
    {
        let elapsed = u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX);
        let usage = metrics(
            report
                .as_ref()
                .map_or(elapsed, |value| value.elapsed_ms.min(elapsed)),
            if session.video_submitted { video } else { 0 },
            recorded,
            report.and_then(|value| value.snapshot),
        );
        if usage::finish(app.clone(), id, usage).await.is_err() {
            let _ = app.emit_to("main", "usage-error", ());
        }
        let _ = app.emit_to("main", "usage-changed", ());
    }
}

#[test]
fn settings_examples_use_live_rates() {
    let example: serde_json::Value =
        serde_json::from_str(include_str!("../../../src/settings/costExample.json")).unwrap();
    let ms = example["minutes"].as_u64().unwrap() as u32 * 60_000;
    for (field, video) in [("voice", 0), ("video", ms)] {
        let cost = metrics(ms, video, ms, None).cost_usd.unwrap();
        assert!((cost - example[field].as_f64().unwrap()).abs() < 1e-10);
    }
}

#[test]
fn continuous_audio_includes_time_before_any_answer_or_caption() {
    let session = metrics(240_000, 135_000, 180_000, None);
    assert_eq!(session.duration_ms, 180_000);
    assert_eq!(session.video_ms, Some(135_000));
}

#[test]
fn bounds_time_and_prices_only_active_video_without_token_charges() {
    let initial = metrics(0, 0, 0, None);
    assert!(matches!(initial.kind, Kind::Live));
    assert_eq!(initial.cost_usd, Some(0.0125));
    let session = metrics(60_000, 30_000, 180_000, None);
    assert_eq!(session.cost_usd, Some(0.06));
    assert_eq!(session.duration_ms, 60_000);
    assert_eq!(session.answers, Some(0));
    assert!(session.tokens.is_none());
    let video = metrics(60_000, 120_000, 10_000, None);
    assert_eq!(video.cost_usd, Some(0.07));
    assert_eq!(video.video_ms, Some(60_000));
}

#[test]
fn reported_seconds_replace_elapsed_time_without_charging_video_twice() {
    let report = Metering {
        voice_ms: 60_000,
        standby_ms: 30_000,
        video_ms: 45_000,
        reported: true,
    };
    let session = metrics(92_000, 44_800, 72_000, Some(report));
    assert_eq!(session.active_ms, Some(92_000));
    assert_eq!(session.video_ms, Some(44_800));
    assert_eq!(session.duration_ms, 72_000);
    assert!(session.metering.unwrap().reported);
    assert!((session.cost_usd.unwrap() - 0.075).abs() < 1e-10);
}

#[test]
fn initial_minimum_is_already_in_the_final_snapshot() {
    let data = serde_json::json!({
        "elapsedMs":4500,"snapshot":{
            "voiceMs":15000,"standbyMs":0,"videoMs":0,"reported":true,
        }
    });
    let report: Report = serde_json::from_value(data).unwrap();
    let session = metrics(report.elapsed_ms, 200, 4_500, report.snapshot);
    assert_eq!(session.cost_usd, Some(0.0125));
    assert_eq!(session.active_ms, Some(4_500));
    assert_eq!(session.metering.unwrap().video_ms, 0);
}

#[test]
fn partial_totals_never_shorten_the_estimate_and_invalid_data_falls_back() {
    let estimate = |voice_ms, standby_ms| Metering {
        voice_ms,
        standby_ms,
        video_ms: 15_000,
        reported: false,
    };
    let short = billable(60_000, 24_000, Some(estimate(30_000, 15_000)));
    assert!(!short.reported);
    assert_eq!(
        (short.voice_ms, short.standby_ms, short.video_ms),
        (45_000, 15_000, 24_000)
    );
    let long = billable(40_000, 12_000, Some(estimate(60_000, 0)));
    assert_eq!((long.voice_ms, long.video_ms), (60_000, 15_000));
    for bad in [estimate(10_000, 0), estimate(u32::MAX, 1000)] {
        let fallback = billable(30_000, 3_000, Some(bad));
        assert_eq!((fallback.voice_ms, fallback.video_ms), (30_000, 3_000));
        assert!(!fallback.reported);
    }
}
