use super::{Engine, INVALID};
use reqwest::{Response, header::CONTENT_TYPE};

const RATE: u32 = 24_000;
const MAX_PCM: usize = RATE as usize * 2 * 60;
const HEADER: usize = 44;

fn wav_size(header: &[u8]) -> Result<Option<usize>, &'static str> {
    if header.len() != HEADER || header[32..34] != 2_u16.to_le_bytes() || &header[36..40] != b"data"
    {
        return Err(INVALID);
    }
    let reader = hound::WavReader::new(header).map_err(|_| INVALID)?;
    let spec = reader.spec();
    if spec.channels != 1
        || spec.sample_rate != RATE
        || spec.bits_per_sample != 16
        || spec.sample_format != hound::SampleFormat::Int
    {
        return Err(INVALID);
    }
    // Pocket's non-seekable WAV writer declares a billion frames until EOF.
    match reader.len() {
        1_000_000_000 => Ok(None),
        n if n > 0 && n <= RATE * 60 => Ok(Some(n as usize * 2)),
        _ => Err(INVALID),
    }
}

struct Stream {
    needs_header: bool,
    expected: Option<usize>,
    pending: Vec<u8>,
    played: usize,
}

impl Stream {
    fn new(engine: Engine) -> Self {
        Self {
            needs_header: matches!(engine, Engine::Pocket),
            expected: None,
            pending: Vec::new(),
            played: 0,
        }
    }

    fn append(&mut self, chunk: &[u8]) -> Result<(), &'static str> {
        let header = if self.needs_header { HEADER } else { 0 };
        if self.played + self.pending.len() + chunk.len()
            > self.expected.unwrap_or(MAX_PCM) + header
        {
            return Err(INVALID);
        }
        self.pending.extend_from_slice(chunk);
        if self.needs_header && self.pending.len() >= HEADER {
            self.expected = wav_size(&self.pending[..HEADER])?;
            self.pending.drain(..HEADER);
            self.needs_header = false;
            if self.expected.is_some_and(|n| self.pending.len() > n) {
                return Err(INVALID);
            }
        }
        Ok(())
    }

    fn drain(
        &mut self,
        done: bool,
        emit: &mut impl FnMut(&[u8], u32) -> Result<(), &'static str>,
    ) -> Result<(), &'static str> {
        let total = self.played + self.pending.len();
        if done
            && (self.needs_header
                || total == 0
                || !total.is_multiple_of(2)
                || self.expected.is_some_and(|n| n != total))
        {
            return Err(INVALID);
        }
        // HTTP boundaries can split a sample. Queue at least 50 ms per buffer.
        let bytes = self.pending.len() & !1;
        if bytes > 0 && (done || bytes >= 2400) {
            emit(&self.pending[..bytes], RATE)?;
            self.played += bytes;
            self.pending.drain(..bytes);
        }
        Ok(())
    }
}

pub(super) async fn play(
    engine: Engine,
    mut response: Response,
    mut emit: impl FnMut(&[u8], u32) -> Result<(), &'static str>,
) -> Result<(), &'static str> {
    if !response.status().is_success() {
        return Err(engine.unavailable());
    }
    let expected = match engine {
        Engine::Kokoro => "audio/pcm",
        Engine::Pocket => "audio/wav",
    };
    let mime = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').next());
    if mime != Some(expected) {
        return Err(INVALID);
    }
    let mut stream = Stream::new(engine);
    while let Some(chunk) = response.chunk().await.map_err(|_| engine.unavailable())? {
        stream.append(&chunk)?;
        stream.drain(false, &mut emit)?;
    }
    stream.drain(true, &mut emit)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wav(n: u32) -> Vec<u8> {
        let mut bytes = Vec::from(*b"RIFF");
        bytes.extend_from_slice(&(n + 36).to_le_bytes());
        bytes.extend_from_slice(b"WAVEfmt ");
        bytes.extend_from_slice(&16_u32.to_le_bytes());
        bytes.extend_from_slice(&[1, 0, 1, 0]);
        bytes.extend_from_slice(&RATE.to_le_bytes());
        bytes.extend_from_slice(&(RATE * 2).to_le_bytes());
        bytes.extend_from_slice(&[2, 0, 16, 0]);
        bytes.extend_from_slice(b"data");
        bytes.extend_from_slice(&n.to_le_bytes());
        bytes
    }

    #[test]
    fn split_packets_preserve_every_sample_and_strip_only_the_wav_header() {
        for engine in [Engine::Pocket, Engine::Kokoro] {
            let mut data = if matches!(engine, Engine::Pocket) {
                wav(2_000_000_000)
            } else {
                vec![]
            };
            let samples: Vec<u8> = (0..=255).cycle().take(4804).collect();
            data.extend_from_slice(&samples);
            let mut stream = Stream::new(engine);
            let mut played = Vec::new();
            let mut emit = |chunk: &[u8], rate| {
                assert_eq!(rate, RATE);
                assert!(chunk.len().is_multiple_of(2));
                played.extend_from_slice(chunk);
                Ok(())
            };
            for chunk in data.chunks(13) {
                stream.append(chunk).unwrap();
                stream.drain(false, &mut emit).unwrap();
            }
            stream.drain(true, &mut emit).unwrap();
            assert_eq!(played, samples);
        }
    }

    #[test]
    fn invalid_rate_excessive_duration_and_incomplete_samples_stop_playback() {
        let mut wrong = wav(4);
        wrong[24..28].copy_from_slice(&8000_u32.to_le_bytes());
        assert_eq!(wav_size(&wrong), Err(INVALID));
        assert_eq!(wav_size(&wav(MAX_PCM as u32 + 2)), Err(INVALID));
        assert_eq!(
            Stream::new(Engine::Kokoro).append(&vec![0; MAX_PCM + 1]),
            Err(INVALID)
        );
        for body in [vec![], vec![1], vec![0; 2]] {
            let mut stream = Stream::new(Engine::Pocket);
            stream.append(&wav(4)).unwrap();
            stream.append(&body).unwrap();
            assert_eq!(stream.drain(true, &mut |_, _| panic!()), Err(INVALID));
        }
    }
}
