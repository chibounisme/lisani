use super::{Draft, Field};
use crate::{
    audio::{Clip, RATE},
    capture::Meter,
    model::fixture_path,
    selection::prefix::Prefix,
    speech::{Recognizer, synthetic_voice},
};
use std::time::Instant;

#[test]
#[ignore = "uses the synthetic speech fixture and the local English model"]
fn local_audio_keeps_one_corrected_draft_and_never_replays_a_rex_prefix() {
    let clip = Clip::from_input(synthetic_voice(), RATE, false).unwrap();
    let engine = Recognizer::default();
    let model = fixture_path();
    let meter = Meter::default();
    let mut feed = meter.synthetic_input();
    let mut draft = Draft::default();
    let field = Field::default();
    let mut prefix = Prefix::default();
    let mut rex = String::new();
    let mut snapshots = Vec::new();
    let mut last = 0;
    let mut due = 420;
    let mut first_field = None;
    let mut first_rex = None;
    while due < clip.duration_ms() {
        feed(&clip.samples[..due * RATE / 1000]);
        let begin = Instant::now();
        let caption = meter.caption(&engine, &model).unwrap();
        let elapsed = begin.elapsed().as_millis() as usize;
        due += elapsed;
        if caption.end > last {
            last = caption.end;
            draft.preview(&field, &caption.text, || true);
            if !field.content.borrow().is_empty() {
                first_field.get_or_insert(due);
            }
            prefix.preview(&caption, |chunk| {
                first_rex.get_or_insert(due);
                rex.push_str(chunk);
                Some(true)
            });
            snapshots.push(rex.clone());
        }
        // LiveWords schedules its next poll after the previous decoder response.
        due += 420;
    }
    meter.cancel_preview();
    assert!(meter.caption(&engine, &model).is_err());
    assert!(first_field.is_some());
    let final_start = Instant::now();
    let segments = engine.transcribe(&model, &clip).unwrap();
    let text = segments
        .iter()
        .map(|s| s.text.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    assert!(draft.finish(&field, &text, || true).inserted);
    assert_eq!(field.content.borrow().as_str(), text);
    let received = snapshots.iter().filter(|s| !s.is_empty()).count();
    let different = snapshots
        .iter()
        .filter(|s| !text.starts_with(s.as_str()))
        .count();
    assert!(
        first_rex.is_some() && received > 0,
        "Rex should receive live words before Stop"
    );
    let before = rex.clone();
    let result = prefix.finish(&text, |chunk| {
        rex.push_str(chunk);
        Some(true)
    });
    if result.inserted {
        assert_eq!(rex, text);
    } else {
        assert_eq!(rex, before);
        assert_eq!(result.partial, !before.is_empty());
    }
    eprintln!(
        "Synthetic {} ms, {} captions. First draft {:?} ms, first settled Rex text {:?} ms. \
         Prefix differs on {different}/{received} nonempty previews. Final Rex match {}, final pass {} ms.",
        clip.duration_ms(),
        snapshots.len(),
        first_field,
        first_rex,
        result.inserted,
        final_start.elapsed().as_millis(),
    );
}
