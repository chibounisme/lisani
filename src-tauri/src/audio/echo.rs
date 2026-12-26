use realfft::{ComplexToReal, RealFftPlanner, RealToComplex, num_complex::Complex32};
use std::sync::Arc;

pub(crate) struct Correlation {
    forward: Arc<dyn RealToComplex<f32>>,
    inverse: Arc<dyn ComplexToReal<f32>>,
    scratch: Vec<Complex32>,
    samples: Vec<f32>,
    x: Vec<Complex32>,
    y: Vec<Complex32>,
}

impl Correlation {
    pub(crate) fn new(size: usize) -> Self {
        let mut planner = RealFftPlanner::new();
        let forward = planner.plan_fft_forward(size);
        let inverse = planner.plan_fft_inverse(size);
        let length = forward.get_scratch_len().max(inverse.get_scratch_len());
        Self {
            samples: forward.make_input_vec(),
            x: forward.make_output_vec(),
            y: forward.make_output_vec(),
            scratch: vec![Complex32::default(); length],
            forward,
            inverse,
        }
    }

    // Positive lags indicate the speaker sound reached the microphone later.
    // GCC-PHAT retains the arrival peak across gain and polarity changes.
    pub(crate) fn measure(
        &mut self,
        mic: &[f32],
        reference: &[f32],
        fade: usize,
    ) -> Option<&[f32]> {
        let size = self.samples.len();
        let mut spectrum = |signal: &[f32], bins: &mut [Complex32]| -> Option<f32> {
            let mut energy = 0.;
            for (i, out) in self.samples.iter_mut().enumerate() {
                let edge = i.min(size - 1 - i).min(fade) as f32 / fade as f32;
                *out = signal[i] * edge;
                energy += *out * *out;
            }
            if energy < 1e-4 {
                return None;
            }
            self.forward
                .process_with_scratch(&mut self.samples, bins, &mut self.scratch)
                .ok()?;
            Some(energy)
        };
        let ex = spectrum(reference, &mut self.x)?;
        let ey = spectrum(mic, &mut self.y)?;
        for (a, b) in self.x.iter_mut().zip(&self.y) {
            *a = a.conj() * *b / ((a.norm_sqr() + 0.001 * ex) * (b.norm_sqr() + 0.001 * ey)).sqrt();
        }
        self.inverse
            .process_with_scratch(&mut self.x, &mut self.samples, &mut self.scratch)
            .ok()?;
        Some(&self.samples)
    }
}
