use crate::audio::FRAME;
use realfft::{RealFftPlanner, RealToComplex, num_complex::Complex32};
use std::{f32::consts::TAU, sync::Arc};

// Each bin spans 50 Hz. Group higher frequencies to leave room for the low harmonics.
const EDGES: [usize; 26] = [
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    12,
    14,
    17,
    20,
    24,
    28,
    33,
    39,
    46,
    54,
    65,
    78,
    94,
    113,
    135,
    FRAME / 2,
];
pub(crate) const BANDS: usize = EDGES.len() - 1;

pub(super) struct Spectrum {
    transform: Arc<dyn RealToComplex<f32>>,
    window: [f32; FRAME],
    bins: Vec<Complex32>,
    scratch: Vec<Complex32>,
    levels: [f32; BANDS],
}

impl Spectrum {
    pub fn new() -> Self {
        let transform = RealFftPlanner::new().plan_fft_forward(FRAME);
        Self {
            window: std::array::from_fn(|i| 0.5 - 0.5 * (TAU * i as f32 / FRAME as f32).cos()),
            bins: transform.make_output_vec(),
            scratch: transform.make_scratch_vec(),
            transform,
            levels: [0.; BANDS],
        }
    }

    pub fn measure(&mut self, samples: &[f32; FRAME]) -> [f32; BANDS] {
        let mean = samples.iter().sum::<f32>() / FRAME as f32;
        let mut input: [f32; FRAME] = std::array::from_fn(|i| (samples[i] - mean) * self.window[i]);
        if self
            .transform
            .process_with_scratch(&mut input, &mut self.bins, &mut self.scratch)
            .is_err()
        {
            self.levels.fill(0.);
            return self.levels;
        }
        // Account for the missing negative frequencies and the Hann window's 3/8 mean square.
        let scale = 16. / (3. * (FRAME * FRAME) as f32);
        for (band, range) in self.levels.iter_mut().zip(EDGES.windows(2)) {
            let power = self.bins[range[0]..range[1]]
                .iter()
                .map(|bin| bin.norm_sqr())
                .sum::<f32>()
                * scale;
            let level = ((10. * power.max(1e-9).log10() + 65.) / 53.).clamp(0., 1.);
            // Catch attacks in one frame and let the bars settle over a short pause.
            *band = level.max(*band * 0.6);
            if *band < 0.008 {
                *band = 0.;
            }
        }
        self.levels
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignores_dc_and_tracks_volume_without_automatic_gain() {
        let mut meter = Spectrum::new();
        assert_eq!(meter.measure(&[0.25; FRAME]), [0.; BANDS]);
        let tone = |amplitude| std::array::from_fn(|i| amplitude * (TAU * i as f32 / 80.).sin());
        let quiet = meter.measure(&tone(0.005));
        let loud = meter.measure(&tone(0.5));
        assert!(quiet[3] > 0. && loud[3] > 2. * quiet[3]);
        assert!(loud.iter().all(|v| (0.0..=1.0).contains(v)));
    }
}
