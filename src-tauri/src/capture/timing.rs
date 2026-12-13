use super::{Meter, drain, monitor::Monitor};
use crate::{
    audio::{Clip, RATE},
    delivery::{Signal, measure},
    model::fixture_path,
    speech::{Recognizer, synthetic_voice},
};
use rtrb::RingBuffer;
use std::{
    thread,
    time::{Duration, Instant},
};

const INPUT: usize = 48_000;
const REPEATS: usize = 20;

// Mirror the non-overlapping request cadence in LiveInput.
pub(crate) const FIRST_POLL_MS: usize = 540;

pub(crate) fn wait_ms(decode: usize) -> usize {
    420usize.saturating_sub(decode).max(100)
}

fn report(label: &str, mut times: Vec<Duration>) {
    times.sort_unstable();
    let n = times.len();
    if n == 0 {
        eprintln!("{label} · no matches");
        return;
    }
    let milliseconds = |p: usize| times[(n * p).div_ceil(100) - 1].as_secs_f64() * 1000.;
    eprintln!(
        "{label} · n={n} · p50 {:.1} ms · p95 {:.1} ms",
        milliseconds(50),
        milliseconds(95)
    );
}

struct Preview {
    first: Duration,
    decode: Duration,
    correct: Option<Duration>,
    settled: Option<Duration>,
}

fn preview(engine: &Recognizer, samples: &[f32]) -> Preview {
    let meter = Meter::default();
    let (mut writer, reader) = RingBuffer::new(2 * INPUT);
    let model = fixture_path();
    let start = Instant::now();
    thread::scope(|scope| {
        scope.spawn(|| drain(reader, &meter, INPUT));
        let captions = scope.spawn(|| {
            let mut first = None;
            thread::sleep(Duration::from_millis(FIRST_POLL_MS as u64));
            for _ in 0..7 {
                let now = Instant::now();
                let caption = meter.caption(engine, &model).unwrap();
                let elapsed = start.elapsed();
                let decode = now.elapsed();
                let mut words = caption
                    .text
                    .split(|c: char| !c.is_ascii_alphabetic())
                    .filter(|word| !word.is_empty());
                if let (Some(a), Some(b)) = (words.next(), words.next()) {
                    let result = first.get_or_insert(Preview {
                        first: elapsed,
                        decode,
                        correct: None,
                        settled: None,
                    });
                    if a.eq_ignore_ascii_case("i") && b.eq_ignore_ascii_case("recommend") {
                        result.correct.get_or_insert(elapsed);
                    }
                    if caption
                        .settled()
                        .is_some_and(|words| words.chars().any(char::is_alphanumeric))
                    {
                        result.settled.get_or_insert(elapsed);
                    }
                    if result.settled.is_some() && result.correct.is_some() {
                        break;
                    }
                }
                thread::sleep(Duration::from_millis(
                    wait_ms(decode.as_millis() as usize) as u64
                ));
            }
            first.expect("The initial speech produced no readable preview")
        });
        let (chunks, _) = samples[..3 * INPUT].as_chunks::<{ INPUT / 100 }>();
        for (index, chunk) in chunks.iter().enumerate() {
            if captions.is_finished() {
                break;
            }
            let due = Duration::from_millis(10 * (index as u64 + 1));
            thread::sleep(due.saturating_sub(start.elapsed()));
            meter.feed(&mut writer, chunk, 1);
        }
        drop(writer);
        captions.join().unwrap()
    })
}

fn controls(engine: &Recognizer, voice: &[f32]) {
    let path = fixture_path();
    let silence = Clip::from_input(vec![0.; 15 * RATE], RATE, false).unwrap();
    assert_eq!(measure(&silence).unwrap().signal, Signal::NoSpeech);
    let meter = Meter::default();
    let mut monitor = Monitor::new(RATE).unwrap();
    monitor.update(&silence.samples, &meter).unwrap();
    let poll = || meter.caption(engine, &path).unwrap().text;
    assert!(poll().is_empty());
    let mut samples = silence.samples;
    samples.extend_from_slice(voice);
    samples.resize(samples.len() + 15 * RATE, 0.);
    monitor
        .update(&samples[..samples.len() - 14 * RATE], &meter)
        .unwrap();
    let first = poll();
    assert!(!first.is_empty());
    monitor.update(&samples, &meter).unwrap();
    assert!(poll() == first, "The preview changed during silence");
    samples.extend_from_slice(voice);
    monitor.update(&samples, &meter).unwrap();
    let second = poll();
    assert!(second.starts_with(&first) && second.len() > first.len());
    let paused = Clip::from_input(samples.split_off(15 * RATE), RATE, false).unwrap();
    let final_words = engine.transcribe(&path, &paused).unwrap();
    let count = |s: &str| s.to_ascii_lowercase().matches("thursday").count();
    eprintln!(
        "15 s silence · empty preview, no speech detected. 15 s gap · date retained live {}/2, final {}/2",
        count(&second),
        final_words.iter().map(|s| count(&s.text)).sum::<usize>()
    );
}

#[test]
#[ignore = "run npm run test:speech -- --timing with the downloaded model"]
fn synthetic_speech_timings() {
    let voice = synthetic_voice();
    assert!(
        voice.len() >= 3 * RATE,
        "The synthetic voice produced too little audio"
    );
    let input: Vec<_> = voice
        .iter()
        .copied()
        .cycle()
        .take(30 * RATE)
        .flat_map(|v| [v; 3])
        .collect();
    let model = fixture_path();
    let engine = Recognizer::default();
    let mut live = Vec::new();
    let mut replay = Vec::new();
    let mut delivery = Vec::new();
    let mut observation = Vec::new();
    let mut final_text = Vec::new();
    for trial in 0..=REPEATS {
        let data = input.clone();
        let start = Instant::now();
        let clip = Clip::from_input(data, INPUT, false).unwrap();
        let take = clip.summary(1);
        let ready = start.elapsed();
        let analysis = Instant::now();
        let signal = measure(&clip).unwrap().signal;
        let measured = analysis.elapsed();
        let total = start.elapsed();
        assert_eq!(signal, Signal::Usable);
        assert_eq!(take.duration_ms, 30_000);
        assert_eq!(clip.slice(0, take.duration_ms).unwrap().len(), 30 * RATE);
        let decode = Instant::now();
        let result = engine.transcribe(&model, &clip).unwrap();
        let elapsed = decode.elapsed();
        assert!(
            result
                .iter()
                .any(|s| s.text.to_ascii_lowercase().contains("thursday")),
            "The expected date was missing from the synthetic take"
        );
        if trial == 0 {
            eprintln!(
                "30 s cold transcription including model load · {:.1} ms",
                elapsed.as_secs_f64() * 1000.
            );
            continue;
        }
        replay.push(ready);
        delivery.push(measured);
        observation.push(total);
        final_text.push(elapsed);
        live.push(preview(&engine, &input));
    }
    report("30 s conversion and waveform", replay);
    report("30 s delivery analysis", delivery);
    report("30 s conversion through delivery", observation);
    report("30 s warm transcription", final_text);
    report(
        "First two preview words",
        live.iter().map(|p| p.first).collect(),
    );
    report(
        "Native request returning first words",
        live.iter().map(|p| p.decode).collect(),
    );
    report(
        "First correct pair",
        live.iter().filter_map(|p| p.correct).collect(),
    );
    report(
        "First settled words before pane verification",
        live.iter().filter_map(|p| p.settled).collect(),
    );
    controls(&engine, &voice);
}
