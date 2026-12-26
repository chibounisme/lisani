use super::{FRAME, InterleavedSlice, Meter, Monitor, RATE, Recent, Resampler, UNAVAILABLE};

impl Recent {
    pub(in crate::capture) fn audio(&mut self, tail: Vec<f32>) -> Result<Vec<f32>, &'static str> {
        let mut samples = self.take_live()?;
        samples.extend(tail);
        let skip = self.trim.min(samples.len());
        samples.drain(..skip);
        self.trim -= skip;
        Ok(samples)
    }
}

impl Monitor {
    pub(in crate::capture) fn flush(
        mut self,
        input: &[f32],
        meter: &Meter,
    ) -> Result<Vec<f32>, &'static str> {
        let tail = self.resample_tail(input, meter)?;
        Ok(match self.echo {
            Some(mut echo) => echo.finish(tail, meter, self.at),
            None => tail,
        })
    }

    // A streaming FFT filter delays the output. Finish its pending samples on
    // the same filter so the last syllable survives even at a block boundary.
    fn resample_tail(&mut self, input: &[f32], meter: &Meter) -> Result<Vec<f32>, &'static str> {
        let mut raw = &input[self.cursor..];
        let Some(filter) = &mut self.resampler else {
            return Ok(raw.to_vec());
        };
        let complete = meter.recent.lock().map_err(|_| UNAVAILABLE)?.count * FRAME;
        if complete == 0 {
            return if raw.is_empty() {
                Ok(vec![])
            } else {
                crate::audio::resample(raw, self.rate, RATE)
            };
        }
        let delay = filter.output_delay() / (RATE / 1000) * (RATE / 1000);
        let duration = (self.released + input.len()) * RATE / self.rate;
        let remaining = (duration + delay)
            .checked_sub(complete)
            .ok_or(UNAVAILABLE)?;
        let mut tail = Vec::new();
        while tail.len() < remaining {
            let size = filter.input_frames_next();
            let mut block = vec![0.; size];
            let n = raw.len().min(size);
            block[..n].copy_from_slice(&raw[..n]);
            raw = &raw[n..];
            let source = InterleavedSlice::new(&block, 1, size).map_err(|_| UNAVAILABLE)?;
            let converted = filter
                .process(&source, None)
                .map_err(|_| UNAVAILABLE)?
                .take_data();
            if converted.is_empty() {
                return Err(UNAVAILABLE);
            }
            tail.extend(converted);
        }
        tail.truncate(remaining);
        Ok(tail)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_tone_keeps_its_phase_and_duration_when_stopped_on_or_between_blocks() {
        for rate in [11_025, 16_000, 44_100, 48_000, 96_000] {
            for extra in [0, rate / 120] {
                let tone = |i: usize, r: usize| {
                    0.5 * (220. * std::f32::consts::TAU * i as f32 / r as f32).sin()
                };
                let mut source: Vec<_> = (0..rate * 2 / 5 + extra).map(|i| tone(i, rate)).collect();
                let target = source.len() * RATE / rate;
                let mut monitor = Monitor::new(rate).unwrap();
                let meter = Meter::new(true);
                monitor.update(&source[..rate / 5], &meter).unwrap();
                let mut samples = meter.recent.lock().unwrap().audio(vec![]).unwrap();
                monitor.release(&mut source, 200);
                monitor.update(&source, &meter).unwrap();
                let last = monitor.flush(&source, &meter).unwrap();
                samples.extend(meter.recent.lock().unwrap().audio(last).unwrap());
                assert_eq!(samples.len(), target, "rate {rate}, extra {extra}");
                // The FFT window can center between two samples. Bound the
                // deviation by this tone's maximum slope over one sample.
                let tolerance = 0.5 * 220. * std::f32::consts::TAU / RATE as f32;
                for (i, &sample) in samples.iter().enumerate().skip(32).take(target - 64) {
                    assert!(
                        (sample - tone(i, RATE)).abs() < tolerance,
                        "rate {rate}, at {i}, sample {sample}"
                    );
                }
            }
        }
    }
}
