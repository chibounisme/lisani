use super::*;
use crate::conversation::tests::partner;
use serde_json::json;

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

fn parse_raw(text: String, scene: Value) -> Result<Value, &'static str> {
    let mut partner = partner();
    partner.answers = 2;
    partner.scene = Some(serde_json::from_value(scene).unwrap());
    let reply = check(
        Reply {
            text,
            ..Reply::default()
        },
        &partner,
    )?;
    Ok(json!(reply))
}

fn parse(value: Value) -> Result<Value, &'static str> {
    parse_raw(
        value.to_string(),
        json!({"situation":"Move an appointment."}),
    )
}

#[test]
fn returns_the_action_separately_and_withholds_a_generic_goal() {
    let data = sample();
    let reply = parse(data.clone()).unwrap();
    assert_eq!(reply["assessment"], data["assessment"]);
    assert_eq!(reply["text"], data["action"]);
    assert!(json!(Reply::default()).get("assessment").is_none());
    let mut partial = data.clone();
    partial["assessment"]["answers"] = json!(1);
    assert_eq!(parse(partial), Err(COVERAGE));
    let scene = json!({
        "situation":"Move an appointment.", "listener":"A receptionist",
        "goal":"Practise this conversation"
    });
    let reply = parse_raw(data.to_string(), scene).unwrap();
    let goal = &reply["assessment"]["goal"];
    assert_eq!(goal["rating"], "insufficient");
    assert_eq!(goal["evidence"], json!([]));
    assert_eq!(goal["reason"], "No specific outcome was set.");
}

#[test]
fn personal_scene_allows_an_explicit_goal_but_withholds_a_generic_one() {
    for (situation, rating) in [
        (
            "Ask the receptionist to move my appointment and confirm the time.",
            "partly",
        ),
        ("Practise this conversation.", "insufficient"),
    ] {
        let reply = parse_raw(sample().to_string(), json!({ "situation": situation })).unwrap();
        assert_eq!(reply["assessment"]["goal"]["rating"], rating);
    }
}

#[test]
fn reject_missing_duplicate_unknown_and_positional_fields() {
    let input = sample().to_string();
    for raw in [
        input.replacen("\"answers\":2", "\"answers\":2,\"answers\":2", 1),
        input.replacen("\"answers\":2", "\"answers\":2,\"extra\":2", 1),
        input.replacen("\"English\"", "\"French\"", 1),
        input.replacen("\"yes\"", "\"great\"", 1),
        input.replacen("\"yes\"", "{\"yes\":null}", 1),
        format!("{input} Before you go"),
        "Try making it clearer.".to_owned(),
    ] {
        assert_eq!(
            parse_raw(raw, json!({"situation":"Speak clearly."})),
            Err(INVALID)
        );
    }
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
        assert!(wording::reason(wording::missing_goal(language), language).is_ok());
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
        let mut partner = partner();
        partner.setup.language = language.into();
        partner.answers = 2;
        let mut data = sample();
        data["language"] = json!(language);
        data["action"] = json!(action);
        for dimension in ["clarity", "relevance", "goal"] {
            data["assessment"][dimension]["reason"] = json!(reason);
        }
        let reply = |data: &Value| Reply {
            text: data.to_string(),
            ..Reply::default()
        };
        assert!(check(reply(&data), &partner).is_ok());
        data["assessment"]["goal"]["reason"] = json!(claim);
        assert_eq!(check(reply(&data), &partner).err(), Some(INVALID));
    }
}
