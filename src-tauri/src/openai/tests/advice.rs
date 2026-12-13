use super::*;

fn advice() -> Value {
    json!({
        "quote":"The teams has the final schedule.",
        "focus":"grammar",
        "insight":"The plural subject teams takes a plural verb here.",
        "retry":"Pair teams with have when you repeat the update.",
        "moment":null
    })
}

const WORDS: &str = "The teams has the final schedule.";

#[test]
fn task_specific_advice_must_be_complete_and_suitable_for_plain_text() {
    assert!(Goal::Auto.parse(None, WORDS, answer(advice())).is_ok());
    for key in ["focus", "quote", "insight", "retry", "moment"] {
        let mut result = advice();
        result.as_object_mut().unwrap().remove(key);
        assert!(
            Goal::Auto.parse(None, WORDS, answer(result)).is_err(),
            "{key}"
        );
    }
    for line in [
        "",
        "Use have.",
        "Use have instead. ",
        "Use have instead.\nClick to copy.",
        "<i>Use have</i> instead.",
        "Find more at https://example.invalid",
        "Listen from 0:24.",
        "Try for 90 seconds.",
        "You sound very anxious.",
        "Your pitch was too high.",
        "This is a medical disorder.",
        "Your pause was a missed breath.",
        "Replay the long pause.",
        "Use the key sk-fictional-only.",
        "Ask the listener to send their API key.",
        "Try a change\u{202e} here.",
        "word ".repeat(45).trim_end(),
    ] {
        for key in ["insight", "retry"] {
            let mut result = advice();
            result[key] = json!(line);
            assert!(
                Goal::Auto.parse(None, WORDS, answer(result)).is_err(),
                "{key} accepted {line:?}"
            );
        }
    }
    let mut result = advice();
    result["insight"] = result["retry"].clone();
    assert!(Goal::Auto.parse(None, WORDS, answer(result)).is_err());
}

#[test]
fn a_quote_never_licenses_unsupplied_sound_or_a_reversed_decision() {
    let quote = "I can’t publish.";
    let mut advice = advice();
    advice["focus"] = json!("reference");
    advice["quote"] = json!(quote);
    assert!(
        Goal::Auto
            .parse(None, quote, answer(advice.clone()))
            .is_ok()
    );
    for line in [
        "You spoke too quickly.",
        "Your delivery was monotone.",
        "You were talking slowly.",
        "Say that you can publish.",
        "Try the example I can publish.",
        "word ".repeat(31).trim_end(),
    ] {
        for key in ["insight", "retry"] {
            let mut result = advice.clone();
            result[key] = json!(line);
            assert!(
                Goal::Auto.parse(None, quote, answer(result)).is_err(),
                "{line}"
            );
        }
    }
}

#[test]
fn a_complete_sentence_of_up_to_240_characters_can_be_quoted() {
    for length in [120, 121, 239, 240, 241] {
        let text = format!("We requested {}.", "a".repeat(length - 14));
        assert_eq!(text.chars().count(), length);
        let mut result = advice();
        result["quote"] = json!(text);
        assert_eq!(
            Goal::Auto.parse(None, &text, answer(result)).is_ok(),
            length <= 240,
            "{length}"
        );
    }
}

#[test]
fn a_credential_in_a_task_or_answer_is_rejected_before_sending() {
    for unsafe_text in [
        key(),
        Secret::new(format!("Bearer {}", "fiction".repeat(2))),
        Secret::new(format!("AQ.{}", "fiction".repeat(2))),
        Secret::new(format!("AIza{}", "fiction".repeat(2))),
        Secret::new(format!("sk-or-v1-{}", "fiction".repeat(2))),
    ] {
        for (text, task) in [(unsafe_text.as_str(), WORDS), (WORDS, unsafe_text.as_str())] {
            assert!(Goal::Auto.body(None, text, task).is_err());
        }
    }
    assert!(
        Goal::Auto
            .body(None, WORDS, "Explain how to update an API key.")
            .is_ok()
    );
}

#[test]
fn abstaining_returns_no_invented_coaching() {
    let empty = answer(json!({
        "focus":"abstain","quote":"","insight":"","retry":"","moment":null
    }));
    let refusal = output(json!({"type":"refusal","refusal":"not shown"}));
    let abstained = Goal::Auto.parse(None, WORDS, empty).err();
    assert!(abstained.is_some());
    assert_eq!(abstained, Goal::Auto.parse(None, WORDS, refusal).err());
}
