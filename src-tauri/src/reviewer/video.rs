mod frames;
#[cfg(test)]
mod tests;

use super::{Request, UNUSABLE};
use crate::history::archive::{Chunk, archive_media};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::BTreeSet;
use tauri::AppHandle;

const BUDGET: usize = 96;
const UNAVAILABLE: &str = "No usable camera frames for this request.";
const RANGE: &str = "Choose a shorter interval within this video or a lower frame rate.";
pub(super) const REFERENCE: &str = "camera";

#[derive(Default)]
pub(super) struct Video {
    pub times: BTreeSet<u64>,
    pub changes: Vec<[u64; 2]>,
    sent: usize,
}

#[derive(Deserialize, Clone, Copy)]
struct Size {
    width: u32,
    height: u32,
}

#[derive(Deserialize, Clone, Copy)]
struct Crop {
    x: u32,
    y: u32,
    width: u32,
    height: u32,
}

#[derive(Deserialize, Clone, Copy)]
struct FrameOptions {
    fps: f64,
    crop: Option<Crop>,
    size: Option<Size>,
}

#[derive(Deserialize)]
struct Read {
    start_seconds: f64,
    end_seconds: f64,
    modalities: Vec<String>,
    frames: Option<FrameOptions>,
    compression: Option<f64>,
}

impl Read {
    fn decode(call: &Value) -> Result<Self, &'static str> {
        Self::deserialize(call)
            .map_err(|_| "Specify the frame rate, modalities, start and end of the interval.")
    }
    fn sample(&self, ms: u64, fps: f64, last: &mut Option<usize>) -> Option<f64> {
        let seconds = ms as f64 / 1000.;
        if !(self.start_seconds..self.end_seconds).contains(&seconds) {
            return None;
        }
        let slot = ((seconds - self.start_seconds) * fps + 1e-10).floor() as usize;
        if last.is_some_and(|index| index >= slot) {
            return None;
        }
        *last = Some(slot);
        Some(seconds)
    }

    fn options(&mut self, req: &Request, budget: usize) -> Result<FrameOptions, &'static str> {
        let duration = (req.end_ms - req.start_ms) as f64 / 1000.;
        self.end_seconds = self.end_seconds.min(duration);
        if self.start_seconds < 0.
            || self.end_seconds <= self.start_seconds
            || self.compression.is_some_and(|c| !(0.0..=1.0).contains(&c))
        {
            return Err(RANGE);
        }
        if !(1..=2).contains(&self.modalities.len())
            || self.modalities.iter().filter(|s| *s == "frames").count() != 1
            || self
                .modalities
                .iter()
                .any(|s| !matches!(s.as_str(), "frames" | "audio"))
        {
            return Err("The camera track has no audio. Request frames only.");
        }
        let options = self.frames.ok_or(UNAVAILABLE)?;
        if options.fps <= 0.
            || (self.end_seconds - self.start_seconds) * options.fps > budget as f64
        {
            return Err(RANGE);
        }
        Ok(options)
    }
}

fn eligible(req: &Request, row: &Chunk) -> bool {
    row.track == "camera"
        && (req.start_ms..req.end_ms).contains(&row.at_ms)
        && !req.measurements.iter().any(|m| {
            matches!(m.kind.as_str(), "cameraOff" | "mute")
                && (m.start_ms..m.end_ms).contains(&row.at_ms)
        })
}

async fn camera(
    app: &AppHandle,
    req: &Request,
    from: u64,
    to: u64,
) -> Result<Vec<Chunk>, &'static str> {
    let mut rows = archive_media(
        app.clone(),
        req.call_id.clone(),
        from,
        to,
        Some("camera".into()),
        None,
    )
    .await
    .map_err(|_| UNAVAILABLE)?;
    rows.retain(|row| (from..to).contains(&row.at_ms) && eligible(req, row));
    Ok(rows)
}

async fn metadata(app: &AppHandle, req: &Request) -> Result<Value, &'static str> {
    for start in (req.start_ms..req.end_ms).step_by(10_000) {
        let rows = camera(app, req, start, (start + 10_000).min(req.end_ms)).await?;
        let mut spacing: Vec<_> = rows
            .windows(2)
            .map(|pair| pair[1].at_ms - pair[0].at_ms)
            .collect();
        if let Some(first) = rows.into_iter().next() {
            spacing.sort_unstable();
            let delta = spacing
                .get(spacing.len() / 2)
                .copied()
                .unwrap_or(1000)
                .max(1);
            let (width, height) = frames::dimensions(first.data)?;
            return Ok(json!({
                "duration_seconds":(req.end_ms-req.start_ms) as f64/1000.,
                "source_fps":1000./delta as f64,"width":width,"height":height,"has_audio":false
            }));
        }
    }
    Err(UNAVAILABLE)
}

impl Video {
    pub(super) fn exhausted(&self) -> bool {
        self.sent >= BUDGET
    }

    async fn read(
        &mut self,
        app: &AppHandle,
        req: &Request,
        mut read: Read,
    ) -> Result<Value, &'static str> {
        let options = read.options(req, BUDGET - self.sent)?;
        let start = req.start_ms + (read.start_seconds * 1000.).floor() as u64;
        let end = (req.start_ms + (read.end_seconds * 1000.).ceil() as u64).min(req.end_ms);
        let mut samples = Vec::new();
        let mut last = None;
        for from in (start..end).step_by(10_000) {
            let rows = camera(app, req, from, (from + 10_000).min(end)).await?;
            for row in rows {
                let Some(seconds) = read.sample(row.at_ms - req.start_ms, options.fps, &mut last)
                else {
                    continue;
                };
                if self.sent + samples.len() >= BUDGET {
                    return Err(RANGE);
                }
                let image =
                    tauri::async_runtime::spawn_blocking(move || frames::render(row.data, options))
                        .await
                        .map_err(|_| UNAVAILABLE)??;
                samples.push((row.at_ms, seconds, image));
            }
        }
        self.record(samples)
    }

    fn record(
        &mut self,
        samples: Vec<(u64, f64, frames::Rendered)>,
    ) -> Result<Value, &'static str> {
        if samples.is_empty() {
            return Err(UNAVAILABLE);
        }
        // Only compare adjacent images from the same successful read and crop.
        for [(a, _, first), (b, _, middle), (c, _, last)] in samples.array_windows() {
            if a < b && b < c && c - a <= 500 && first.changed(middle) && middle.changed(last) {
                self.changes.push([*a, *c]);
            }
        }
        self.sent += samples.len();
        let frames: Vec<_> = samples
            .into_iter()
            .map(|(at, seconds, image)| {
                self.times.insert(at);
                json!({"timestamp_seconds":seconds,"image_url":image.url})
            })
            .collect();
        Ok(json!({"frames":frames}))
    }

    pub async fn output(
        &mut self,
        app: &AppHandle,
        req: &Request,
        call: &Value,
    ) -> Result<Value, &'static str> {
        if !req.video
            || call["execution"] != "client"
            || call["video_id"] != REFERENCE
            || !call["file_id"].is_null()
        {
            return Err(UNUSABLE);
        }
        let mut result = json!({"execution":"client","call_id":call["call_id"]});
        let output = match call["type"].as_str() {
            Some("video_metadata_call") => {
                result["type"] = json!("video_metadata_call_output");
                metadata(app, req).await
            }
            Some("video_read_call") if call["status"] == "completed" => {
                result["type"] = json!("video_read_call_output");
                result["status"] = json!("completed");
                match Read::decode(call) {
                    Ok(read) => self.read(app, req, read).await,
                    Err(message) => Err(message),
                }
            }
            _ => return Err(UNUSABLE),
        };
        result["output"] = output.unwrap_or_else(Value::from);
        Ok(result)
    }
}
