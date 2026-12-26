use crate::audio::echo::Correlation;
use realfft::{RealFftPlanner, num_complex::Complex32};

const N: usize = 16_384;
pub(super) const HOP: usize = N / 4;
pub(super) const PAD: usize = 8 * HOP;
const LAG: usize = HOP / 2;
const STEP: usize = HOP / 8;

// Return the correlated part only. Leave the archived microphone and the reference intact.
pub(super) fn subtract(mic: &[f32], reference: &[f32]) -> Option<Vec<f32>> {
    if mic.len() != reference.len() || mic.len() < 2 * PAD {
        return None;
    }
    let mut fft = RealFftPlanner::new();
    let mut phase = Correlation::new(N);
    let mut result = None;
    let window: Vec<_> = (0..N)
        .map(|j| {
            let edge = j.min(N - 1 - j).min(HOP) as f32 / HOP as f32;
            (edge * std::f32::consts::FRAC_PI_2).sin().powi(2)
        })
        .collect();
    for center in (PAD..=mic.len() - PAD).step_by(HOP) {
        let from = center - N / 2;
        let Some(delay) = phase
            .measure(&mic[from..], &reference[from - LAG..], HOP)
            .and_then(arrival)
        else {
            continue;
        };
        let Some(predicted) = predict(center, delay, mic, reference, &window, &mut fft) else {
            continue;
        };
        let range = center - HOP..center + HOP;
        let output = result.get_or_insert_with(|| vec![0.; mic.len()]);
        let aligned = range.start.checked_add_signed(-delay)?;
        accumulate(
            &mut output[range.clone()],
            &mic[range],
            &predicted,
            &reference[aligned..aligned + 2 * HOP],
        );
    }
    result
}

fn dot(x: &[f32], y: &[f32]) -> f32 {
    x.iter().zip(y).map(|(a, b)| a * b).sum()
}

fn arrival(correlation: &[f32]) -> Option<isize> {
    let rms = (dot(correlation, correlation) / N as f32).sqrt();
    let amplitude = |lag: isize| correlation[lag.rem_euclid(N as isize) as usize].abs();
    // Independent recording clocks allow a small lead. Search −128 to +384 ms.
    let peak =
        (-(HOP as isize)..=HOP as isize).max_by(|a, b| amplitude(*a).total_cmp(&amplitude(*b)))?;
    (amplitude(peak) >= (8.0 * rms).max(0.03 * N as f32)).then_some(peak + LAG as isize)
}

// Estimate the room response from aligned windows on both sides of the selected moment.
// Frequency bins dominated by local speech contribute less to the fit.
fn predict(
    center: usize,
    delay: isize,
    mic: &[f32],
    reference: &[f32],
    window: &[f32],
    fft: &mut RealFftPlanner<f32>,
) -> Option<Vec<f32>> {
    let forward = fft.plan_fft_forward(N);
    let inverse = fft.plan_fft_inverse(N);
    let mut samples = forward.make_input_vec();
    let mut x = forward.make_output_vec();
    let mut y = forward.make_output_vec();
    let mut h = forward.make_output_vec();
    let mut px = vec![0.; h.len()];
    let mut py = vec![0.; h.len()];
    let base = (center - N / 2).checked_add_signed(-delay)?;
    for i in 0..5 {
        let at = center - N / 2 - 4 * HOP + i * 2 * HOP;
        let left = base - 4 * HOP + i * 2 * HOP;
        let mut spectrum = |input: &[f32], bins: &mut [Complex32]| -> Option<()> {
            for (j, v) in samples.iter_mut().enumerate() {
                *v = input[j] * window[j];
            }
            forward.process(&mut samples, bins).ok()
        };
        spectrum(&mic[at..], &mut y)?;
        spectrum(&reference[left..], &mut x)?;
        for j in 0..h.len() {
            let w = (x[j].norm_sqr() / (0.05 * x[j].norm_sqr() + y[j].norm_sqr() + 1e-4)).sqrt();
            h[j] += x[j].conj() * y[j] * w;
            px[j] += x[j].norm_sqr() * w;
            py[j] += y[j].norm_sqr() * w;
        }
    }
    let total = px.iter().sum::<f32>();
    let floor = 0.0005 * total / px.len() as f32 + 1e-6;
    let support = px.iter().filter(|p| **p > floor * 100.).count();
    if support < 128 || px.iter().any(|p| *p > 0.25 * total) {
        return None;
    }
    // Digitally looped-back audio needs no room model.
    let aligned = &reference[base + HOP..base + 3 * HOP];
    let voice = &mic[center - HOP..center + HOP];
    let power = dot(aligned, aligned);
    let cross = dot(aligned, voice);
    if power > 1e-6 && cross * cross > 0.9999 * power * dot(voice, voice) {
        return Some(aligned.iter().map(|x| x * (cross / power)).collect());
    }
    for (i, transfer) in h.iter_mut().enumerate() {
        let coherence = transfer.norm_sqr() / ((px[i] + floor) * py[i] + 1e-12);
        *transfer *= (coherence / 0.5).min(1.) / (px[i] + floor);
    }
    inverse.process(&mut h, &mut samples).ok()?;
    trim_response(&mut samples);
    forward.process(&mut samples, &mut h).ok()?;
    samples.copy_from_slice(&reference[base..base + N]);
    forward.process(&mut samples, &mut x).ok()?;
    for (v, b) in x.iter_mut().zip(h) {
        *v = *v * b / N as f32;
    }
    inverse.process(&mut x, &mut samples).ok()?;
    Some(samples[HOP..3 * HOP].to_vec())
}

fn trim_response(samples: &mut [f32]) {
    // Use distant lags to estimate how much of the response is noise.
    let noise = &samples[2048..N - 2048];
    let variance = dot(noise, noise) / noise.len() as f32;
    for block in samples.chunks_mut(32) {
        if dot(block, block) < 128. * variance {
            for s in block {
                if *s * *s < 16. * variance {
                    *s = 0.;
                }
            }
        }
    }
    // Keep a short lead and 96 ms of reflections. Taper away unrelated distant lags.
    for (k, s) in samples.iter_mut().enumerate() {
        let taper = if k < 1536 {
            ((1536 - k) as f32 / 384.).min(1.)
        } else if k > N - 128 {
            ((k + 128 - N) as f32 / 64.).min(1.)
        } else {
            0.
        };
        *s *= taper / N as f32;
    }
}

fn accumulate(out: &mut [f32], mic: &[f32], echo: &[f32], reference: &[f32]) {
    let slope: Vec<_> = (0..echo.len())
        .map(|i| (echo[(i + 1).min(echo.len() - 1)] - echo[i.saturating_sub(1)]) * 0.5)
        .collect();
    let gain = |at: usize| {
        let span = at.saturating_sub(STEP)..(at + STEP).min(mic.len());
        let signal = &mic[span.clone()];
        let derivative = &slope[span.clone()];
        let leak = &echo[span];
        let power = dot(leak, leak);
        let match_power = dot(signal, leak);
        let scale = (power * dot(signal, signal)).sqrt();
        if power < 1e-6 || scale == 0. || match_power < 0.24 * scale {
            (0., 0.)
        } else {
            let mix = (match_power / power).min(1.2);
            // Adjust fractional delay only on a close match. Both clocks can drift within a window.
            let shift = if match_power > 0.95 * scale {
                let residual = dot(signal, derivative) - mix * dot(leak, derivative);
                (residual / (dot(derivative, derivative) + 1e-6)).clamp(-0.6, 0.6)
            } else {
                0.
            };
            (mix, shift)
        }
    };
    let mut before = gain(0);
    for at in (0..mic.len()).step_by(STEP) {
        let after = gain(at + STEP);
        // Do not introduce a copy during a microphone dropout or a reference gap.
        for sub in (at..at + STEP).step_by(16) {
            let around = sub.saturating_sub(64)..(sub + 80).min(mic.len());
            let local = &mic[around.clone()];
            let estimate = &echo[around];
            if dot(estimate, estimate) > 4. * dot(local, local) {
                continue;
            }
            let segment = sub..sub + 16;
            let voice = &mic[segment.clone()];
            let playback = &reference[segment.clone()];
            let leak = &echo[segment.clone()];
            let power = dot(voice, voice);
            if power < 1e-7 || dot(playback, playback) < 1e-8 || dot(leak, leak) > 4. * power {
                continue;
            }
            for i in segment {
                let t = (i - at) as f32 / STEP as f32;
                let mix = before.0 + (after.0 - before.0) * t;
                let shift = before.1 + (after.1 - before.1) * t;
                let weight = 1. - i.abs_diff(HOP) as f32 / HOP as f32;
                out[i] += weight * (mix * echo[i] + shift * slope[i]);
            }
        }
        before = after;
    }
}
