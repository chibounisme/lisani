use super::DELAY;
use crate::audio::{FRAME, FRAME_MS};

const WARMUP: usize = 800 / FRAME_MS;
const WINDOW: usize = 6 * FRAME;

#[derive(Default)]
pub(super) struct Startup {
    elapsed: usize,
    paths: Vec<usize>,
}

fn dot(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

impl Startup {
    pub(super) fn observe(&mut self, response: &[f32], lag: usize, rms: f32) {
        if self.elapsed >= WARMUP {
            return;
        }
        let threshold = (3. * rms).max(0.1 * response[lag].abs());
        let end = (lag + 640).min(response.len() - 1);
        self.paths.clear();
        for i in lag.saturating_sub(256).max(1)..end {
            let a = response[i].abs();
            if a >= threshold && a >= response[i - 1].abs() && a >= response[i + 1].abs() {
                self.paths.push(i);
            }
        }
        self.paths
            .sort_unstable_by(|&a, &b| response[b].abs().total_cmp(&response[a].abs()));
        self.paths.truncate(16);
    }

    // AEC3 may suppress both voices while it learns the room. During that
    // interval subtract just the measured paths, then fade into the full filter.
    pub(super) fn protect(&mut self, dry: &mut [f32; FRAME], mic: &[f32], render: &[f32]) -> f32 {
        if self.elapsed >= WARMUP || self.paths.is_empty() {
            return 1.;
        }
        self.elapsed += 1;
        let end = mic.len() - DELAY;
        let mut residual = [0.; WINDOW];
        residual.copy_from_slice(&mic[end - WINDOW..end]);
        for _ in 0..3 {
            for &lag in &self.paths {
                let reference = &render[end - WINDOW - lag..end - lag];
                let gain = dot(&residual, reference) / (dot(reference, reference) + 1e-5);
                for (sample, &source) in residual.iter_mut().zip(reference) {
                    *sample -= gain * source;
                }
            }
        }
        let voice = &residual[WINDOW - FRAME..];
        let original = dot(dry, dry);
        let power = dot(voice, voice);
        if power < 0.04 * original || power > original {
            return 1.;
        }
        dry.copy_from_slice(voice);
        (self.elapsed as f32 / WARMUP as f32 * 3. - 2.).max(0.)
    }
}
