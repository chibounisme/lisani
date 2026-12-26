use crate::{
    audio::{Clip, RATE},
    delivery::{self, Delivery},
    history::archive::{Chunk, archive_media},
};
use base64::{Engine, engine::general_purpose::STANDARD};

const INVALID: &str = "Speech timing unavailable.";
const SAMPLES_PER_MS: usize = RATE / 1000;
const WINDOW: u64 = 120_000;

fn speech(chunks: Vec<Chunk>, start: u64, length: u64) -> Result<Clip, &'static str> {
    let mut samples = vec![0.; length as usize * SAMPLES_PER_MS];
    let mut covered = start;
    for chunk in chunks {
        let bytes = STANDARD.decode(&chunk.data).map_err(|_| INVALID)?;
        if bytes.len() % 2 != 0 || chunk.track != "you" {
            return Err(INVALID);
        }
        let at = chunk.at_ms.max(start);
        if at >= start + length {
            continue;
        }
        if at > covered + 1 {
            return Err(INVALID);
        }
        let offset = (at - start) as usize * SAMPLES_PER_MS;
        let skip = (at - chunk.at_ms) as usize * SAMPLES_PER_MS;
        let data = bytes.as_chunks::<2>().0.iter().skip(skip);
        let count = data.len().min(samples.len() - offset);
        for (dest, pair) in samples[offset..].iter_mut().zip(data) {
            *dest = i16::from_le_bytes([pair[0], pair[1]]) as f32 / 32768.;
        }
        covered = covered.max(at + (count / SAMPLES_PER_MS) as u64);
    }
    if covered + 1 < start + length {
        return Err(INVALID);
    }
    Clip::from_input(samples, RATE, false)
}

#[tauri::command]
pub async fn measure_span(
    app: tauri::AppHandle,
    id: String,
    start_ms: u64,
    end_ms: u64,
) -> Result<Delivery, &'static str> {
    let length = end_ms.checked_sub(start_ms).ok_or(INVALID)?;
    if !(200..=WINDOW).contains(&length) {
        return Err(INVALID);
    }
    let chunks = archive_media(app, id, start_ms, end_ms, Some("you".into()), None).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let clip = speech(chunks, start_ms, length)?;
        delivery::measure(&clip)
    })
    .await
    .map_err(|_| INVALID)?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chunk(start: u64) -> Chunk {
        Chunk {
            track: "you".into(),
            at_ms: start,
            duration_ms: 200,
            data: STANDARD.encode([0, 64].repeat(3200)),
        }
    }

    #[test]
    fn measures_only_exact_local_audio_inside_the_requested_interval() {
        let clip = speech(vec![chunk(50), chunk(250)], 150, 220).unwrap();
        assert_eq!(clip.samples.len(), 3520);
        assert!(clip.samples.iter().all(|&s| s == 0.5));
        assert!(speech(vec![chunk(50), chunk(300)], 150, 220).is_err());
        assert!(speech(vec![chunk(50)], 150, 220).is_err());
        assert!(speech(vec![], 0, 200).is_err());
        let mut other = chunk(0);
        other.track = "partner".into();
        assert!(speech(vec![other], 0, 200).is_err());
    }
}
