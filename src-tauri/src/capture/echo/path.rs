use super::startup::Startup;
use crate::audio::{FRAME, FRAME_MS, RATE, echo::Correlation};

const SIZE: usize = 8192;
const MAX_LAG: usize = RATE * 340 / 1000;

// AEC3 can suppress the start of unrelated audio while adapting. Only use its
// output when speaker and microphone have a distinct, repeatable arrival.
pub(super) struct EchoPath {
    correlation: Correlation,
    render: Vec<f32>,
    mic: Vec<f32>,
    previous: Option<usize>,
    hold: usize,
    startup: Startup,
}

impl Default for EchoPath {
    fn default() -> Self {
        Self {
            correlation: Correlation::new(SIZE),
            render: vec![0.; SIZE],
            mic: vec![0.; SIZE],
            previous: None,
            hold: 0,
            startup: Startup::default(),
        }
    }
}

fn append(history: &mut [f32], frame: &[f32; FRAME]) {
    history.copy_within(FRAME.., 0);
    history[SIZE - FRAME..].copy_from_slice(frame);
}

impl EchoPath {
    pub(super) fn detect(
        &mut self,
        mic: &[f32; FRAME],
        render: &[f32; FRAME],
        dry: &mut [f32; FRAME],
    ) -> f32 {
        append(&mut self.render, render);
        append(&mut self.mic, mic);
        if let Some((lag, score)) = self.strongest() {
            let stable = self
                .previous
                .is_some_and(|earlier| earlier.abs_diff(lag) <= 12);
            self.previous = (score > 6.).then_some(lag);
            if score > 10. || (stable && score > 6.) {
                self.hold = 500 / FRAME_MS;
            }
        }
        if self.render[SIZE - MAX_LAG..]
            .iter()
            .all(|s| s.abs() < 0.001)
        {
            self.previous = None;
            self.hold = 0;
        }
        self.hold = self.hold.saturating_sub(1);
        if self.hold == 0 {
            return 0.;
        }
        self.startup.protect(dry, &self.mic, &self.render)
    }

    fn strongest(&mut self) -> Option<(usize, f32)> {
        let values = self
            .correlation
            .measure(&self.mic, &self.render, FRAME / 2)?;
        let rms = (values.iter().map(|s| s * s).sum::<f32>() / SIZE as f32).sqrt();
        let (delay, peak) = values[..MAX_LAG]
            .iter()
            .enumerate()
            .max_by(|(_, a), (_, b)| a.abs().total_cmp(&b.abs()))?;
        // A short burst in an otherwise silent window concentrates all its
        // energy in a handful of lags. Compare against adjacent lags too.
        let local = (delay + SIZE - FRAME..delay + SIZE + FRAME)
            .map(|i| values[i % SIZE].powi(2))
            .sum::<f32>()
            / (FRAME * 2) as f32;
        let floor = rms.max(local.sqrt()).max(0.004 * SIZE as f32);
        if peak.abs() > 6. * floor {
            self.startup.observe(&values[..MAX_LAG], delay, rms);
        }
        Some((delay, peak.abs() / floor))
    }
}
