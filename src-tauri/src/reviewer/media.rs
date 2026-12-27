use super::{
    MEDIA, Request,
    request::{Coverage, Model},
};
use crate::{
    audio::RATE,
    history::archive::{Chunk, archive_media},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use tauri::AppHandle;

const BYTES_MS: usize = RATE / 1000 * 2;

pub(super) struct Microphone {
    pub item: Option<Value>,
    pub ranges: Vec<[u64; 2]>,
}

pub(super) async fn read(
    app: &AppHandle,
    request: &Request,
    coverage: &Coverage,
) -> Result<Microphone, &'static str> {
    if request.model == Model::Luna {
        return Ok(Microphone {
            item: None,
            ranges: Vec::new(),
        });
    }
    let mut audio = Audio::for_review(request, coverage);
    for start in (request.start_ms..request.end_ms).step_by(30_000) {
        let end = (start + 30_000).min(request.end_ms);
        let rows = archive_media(
            app.clone(),
            request.call_id.clone(),
            start,
            end,
            Some("you".into()),
            None,
        )
        .await
        .map_err(|_| MEDIA)?;
        for chunk in rows {
            audio.add(chunk, start, end)?;
        }
    }
    tauri::async_runtime::spawn_blocking(move || audio.finish())
        .await
        .map_err(|_| MEDIA)?
}

struct Audio {
    start: u64,
    pcm: Vec<u8>,
    covered: Vec<bool>,
    excluded: Vec<(usize, usize)>,
}

impl Audio {
    fn for_review(req: &Request, coverage: &Coverage) -> Self {
        let mut audio = Self::new(req);
        for [a, b] in coverage.excluded(req) {
            audio
                .excluded
                .push(((a - req.start_ms) as usize, (b - req.start_ms) as usize));
        }
        audio
    }

    fn new(req: &Request) -> Self {
        let length = (req.end_ms - req.start_ms) as usize;
        let excluded = req
            .measurements
            .iter()
            .filter(|m| {
                matches!(m.kind.as_str(), "mute" | "gap")
                    && m.start_ms < req.end_ms
                    && m.end_ms > req.start_ms
            })
            .map(|m| {
                (
                    (m.start_ms.max(req.start_ms) - req.start_ms) as usize,
                    (m.end_ms.min(req.end_ms) - req.start_ms) as usize,
                )
            })
            .collect();
        Self {
            start: req.start_ms,
            pcm: vec![0; length * BYTES_MS],
            covered: vec![false; length],
            excluded,
        }
    }

    fn add(&mut self, row: Chunk, start: u64, end: u64) -> Result<(), &'static str> {
        if row.track != "you"
            || !(1..=120_000).contains(&row.duration_ms)
            || start < self.start
            || end > self.start + self.covered.len() as u64
        {
            return Err(MEDIA);
        }
        let from = row.at_ms.max(start);
        let until = row
            .at_ms
            .checked_add(row.duration_ms)
            .ok_or(MEDIA)?
            .min(end);
        if from >= until {
            return Err(MEDIA);
        }
        let bytes = STANDARD.decode(row.data).map_err(|_| MEDIA)?;
        if !bytes.len().is_multiple_of(2)
            || bytes.len().abs_diff(row.duration_ms as usize * BYTES_MS) >= BYTES_MS
        {
            return Err(MEDIA);
        }
        let skip = (from - row.at_ms) as usize * BYTES_MS;
        // The archive permits a fractional final millisecond. Never report padding as heard.
        let stop = ((until - row.at_ms) as usize).min(bytes.len() / BYTES_MS) * BYTES_MS;
        let source = bytes.get(skip..stop).ok_or(MEDIA)?;
        let offset = (from - self.start) as usize;
        let dest = offset * BYTES_MS;
        let coverage = &mut self.covered[offset..offset + source.len() / BYTES_MS];
        if coverage.contains(&true) {
            return Err(MEDIA);
        }
        self.pcm[dest..dest + source.len()].copy_from_slice(source);
        coverage.fill(true);
        Ok(())
    }

    fn finish(mut self) -> Result<Microphone, &'static str> {
        for (from, to) in self.excluded {
            self.pcm[from * BYTES_MS..to * BYTES_MS].fill(0);
            self.covered[from..to].fill(false);
        }
        let mut ranges = Vec::new();
        let mut cursor = self.start;
        for run in self.covered.chunk_by(|a, b| a == b) {
            let next = cursor + run.len() as u64;
            if run[0] {
                ranges.push([cursor, next]);
            }
            cursor = next;
        }
        if ranges.is_empty() {
            return Err(MEDIA);
        }
        let mut url = String::from("data:audio/pcm;base64,");
        STANDARD.encode_string(self.pcm, &mut url);
        let item = json!({
            "type":"input_audio", "audio_url":url,
            "format":{"type":"audio/pcm","sample_rate":RATE}
        });
        Ok(Microphone {
            item: Some(item),
            ranges,
        })
    }
}

#[cfg(test)]
mod playback;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::reviewer::tests::request;

    fn samples(track: &str, at: u64, bytes: Vec<u8>) -> Chunk {
        Chunk {
            at_ms: at,
            duration_ms: (bytes.len() / BYTES_MS) as u64,
            data: STANDARD.encode(bytes),
            track: track.into(),
        }
    }

    #[test]
    fn clips_overlapping_chunks_and_masks_mutes_and_missing_samples() {
        let mut req = request();
        req.start_ms = 100;
        req.end_ms = 110;
        req.measurements = serde_json::from_value(json!([
            {"kind":"mute","startMs":101,"endMs":103},
            {"kind":"gap","startMs":108,"endMs":112}
        ]))
        .unwrap();
        let mut out = Audio::new(&req);
        let chunk = || samples("you", 98, (0..8).flat_map(|v| vec![v; BYTES_MS]).collect());
        out.add(chunk(), 100, 104).unwrap();
        out.add(chunk(), 104, 110).unwrap();
        out.add(samples("you", 107, vec![21; 6 * BYTES_MS]), 104, 110)
            .unwrap();
        let audio = out.finish().unwrap();
        assert_eq!(audio.ranges, [[100, 101], [103, 106], [107, 108]]);
        let item = audio.item.unwrap();
        assert_eq!(item["format"]["sample_rate"], 16_000);
        let url = item["audio_url"].as_str().unwrap();
        let bytes = STANDARD
            .decode(url.strip_prefix("data:audio/pcm;base64,").unwrap())
            .unwrap();
        let want: Vec<u8> = [2, 0, 0, 5, 6, 7, 0, 21, 0, 0]
            .into_iter()
            .flat_map(|v| vec![v; BYTES_MS])
            .collect();
        assert_eq!(bytes, want);
    }

    #[test]
    fn rejects_partner_retry_and_absent_microphone() {
        let mut audio = Audio::new(&request());
        for track in ["partner", "retry-1", "camera"] {
            assert!(audio.add(samples(track, 0, vec![2; 32]), 0, 1).is_err());
        }
        assert!(audio.finish().is_err());
    }

    #[test]
    fn refuses_malformed_pcm_or_overlapping_offsets_and_only_counts_full_milliseconds() {
        let mut audio = Audio::new(&request());
        let mut sample = samples("you", 0, vec![9; 63]);
        sample.duration_ms = 2;
        assert_eq!(audio.add(sample, 0, 2), Err(MEDIA));
        let mut sample = samples("you", 0, vec![9; 32]);
        sample.duration_ms = 2;
        assert_eq!(audio.add(sample, 0, 2), Err(MEDIA));
        let mut sample = samples("you", 0, vec![9; 62]);
        sample.duration_ms = 2;
        audio.add(sample, 0, 2).unwrap();
        assert_eq!(audio.add(samples("you", 0, vec![1; 32]), 0, 2), Err(MEDIA));
        let result = audio.finish().unwrap();
        assert_eq!(result.ranges, [[0, 1]]);
        let audio_url = result.item.unwrap()["audio_url"]
            .as_str()
            .unwrap()
            .to_string();
        let bytes = STANDARD
            .decode(audio_url.split_once(',').unwrap().1)
            .unwrap();
        assert!(bytes[..32].iter().all(|b| *b == 9));
        assert!(bytes[32..].iter().all(|b| *b == 0));
    }
}
