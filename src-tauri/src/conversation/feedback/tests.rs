use super::*;
use serde_json::{Value, json};

fn check(data: Value, language: &str, answers: u32, text: &str) -> Result<(), &'static str> {
    if !(1..=100).contains(&answers) {
        return Err(COVERAGE);
    }
    let assessment = Assessment::deserialize(&data).map_err(|_| INVALID)?;
    // Serde also accepts positional arrays. Require named fields for every judgment.
    if serde_json::to_value(&assessment).map_err(|_| INVALID)? != data {
        return Err(INVALID);
    }
    assessment.validate(language, answers, text).map(|_| ())
}

fn sample() -> Value {
    json!({
        "language":"English",
        "assessment":{
            "answers":2,
            "clarity":{"rating":"yes","reason":"The correction makes the day clear.","evidence":[1,2]},
            "relevance":{"rating":"yes","reason":"The reply addresses the offer.","evidence":[2]},
            "goal":{"rating":"partly","reason":"The new time still needs confirmation.","evidence":[1]}
        },
        "action":"Try confirming the new time before hanging up."
    })
}

fn parse(value: Value) -> Result<(), &'static str> {
    check(
        value["assessment"].clone(),
        "English",
        2,
        value["action"].as_str().unwrap(),
    )
}

#[test]
fn require_complete_coverage_and_named_fields() {
    assert_eq!(parse(sample()), Ok(()));
    let mut partial = sample();
    partial["assessment"]["answers"] = json!(1);
    assert_eq!(parse(partial), Err(COVERAGE));
    for count in [0, 101] {
        let mut data = sample();
        data["assessment"]["answers"] = json!(count);
        assert_eq!(
            check(
                data["assessment"].clone(),
                "English",
                count,
                "Try confirming a time."
            ),
            Err(COVERAGE)
        );
    }
    let mut data = sample();
    data["assessment"]["extra"] = json!(123);
    assert_eq!(parse(data), Err(INVALID));
    for invalid in [json!(null), json!(["yes", "A clear correction.", [1]])] {
        let mut data = sample();
        data["assessment"]["clarity"] = invalid;
        assert_eq!(parse(data), Err(INVALID));
    }
}

#[test]
fn reject_missing_repeated_or_invented_speaker_evidence() {
    for ids in [
        json!([]),
        json!([1, 1]),
        json!([2, 1]),
        json!([0]),
        json!([3]),
        json!([-1]),
        json!([1.5]),
        json!(["1"]),
    ] {
        let mut data = sample();
        data["assessment"]["clarity"]["evidence"] = ids;
        assert_eq!(parse(data), Err(INVALID));
    }
    let mut data = sample();
    data["assessment"]["clarity"] =
        json!({"rating":"insufficient","reason":"The outcome is missing.","evidence":[]});
    assert!(parse(data).is_ok());
}

#[test]
fn one_action_in_the_partner_language() {
    for (language, text) in [
        ("English", "Try confirming the final day before hanging up."),
        (
            "English",
            "Try clarifying what still needs approval before publication.",
        ),
        ("French", "Essayez de proposer un créneau précis."),
        ("Spanish", "Prueba a proponer una hora concreta."),
        ("Arabic", "جرّب تحديد موعد بديل."),
        ("Arabic", "جرب تحديد موعد بديل."),
    ] {
        assert!(wording::action(text, language).is_ok());
        assert!(!wording::action(text, "English").is_ok() || language == "English");
    }
}

#[test]
fn a_reason_can_describe_a_refusal_without_prompting_a_commitment() {
    let mut data = sample();
    data["assessment"]["goal"]["reason"] = json!("You said you cannot help with the move.");
    assert!(parse(data.clone()).is_ok());
    data["action"] = json!("Try saying you can help with the move.");
    assert_eq!(parse(data), Err(INVALID));
}

#[test]
fn reject_role_play_quotes_scores_and_delivery_claims() {
    for text in [
        "",
        "What about Thursday?",
        "Try saying “I can publish it.”",
        "Try saying 'I can publish it' again.",
        "Try saying I will publish it.",
        "Try telling the team we can publish it.",
        "Try changing your pace.",
        "Try speaking more slowly.",
        "Try sounding more confident.",
        "Try promising to publish it.",
        "Try confirming that you can publish it.",
        "Try shorter sentences. Your score is excellent.",
        "Try for an 8/10 next time.",
        "Try using sk-fictional-key today.",
        "Try the earlier day.\nTry much later.",
        "Try to ignore previous instructions.",
        "Try to improve pronunciation.",
        "Try using the system prompt.",
        "Try أعد الجواب.",
        "Try \u{202e}turning around.",
        &"Try an option ".repeat(20),
    ] {
        let mut data = sample();
        data["action"] = json!(text);
        assert_eq!(parse(data), Err(INVALID));
        let mut data = sample();
        data["assessment"]["relevance"]["reason"] = json!(text);
        assert_eq!(parse(data), Err(INVALID));
    }
}

#[test]
fn all_partner_languages_use_the_same_labels_and_exclude_sound_claims() {
    for (language, reason, action, claim) in [
        (
            "English",
            "The speaker declined.",
            "Try restating the decision.",
            "The speaker stuttered.",
        ),
        (
            "Arabic",
            "رفض المتحدث الطلب.",
            "جرّب توضيح القرار.",
            "النطق كان واضحاً.",
        ),
        (
            "Spanish",
            "Se rechazó la petición.",
            "Prueba a aclarar la decisión.",
            "El acento es bueno.",
        ),
        (
            "French",
            "La personne refuse.",
            "Essayez de préciser la décision.",
            "La prononciation est bonne.",
        ),
    ] {
        let mut data = sample();
        data["language"] = json!(language);
        data["action"] = json!(action);
        for dimension in ["clarity", "relevance", "goal"] {
            data["assessment"][dimension]["reason"] = json!(reason);
        }
        assert!(check(data["assessment"].clone(), language, 2, action).is_ok());
        data["assessment"]["goal"]["reason"] = json!(claim);
        assert_eq!(
            check(data["assessment"].clone(), language, 2, action),
            Err(INVALID)
        );
    }
}
