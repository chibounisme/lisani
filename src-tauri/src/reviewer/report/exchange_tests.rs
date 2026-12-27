use super::*;
use crate::reviewer::tests::{request, response};

#[derive(Deserialize)]
struct Examples {
    routine: Vec<String>,
    confirmed: Vec<String>,
    excluded: Vec<[String; 2]>,
    requests: Vec<String>,
}

fn examples() -> Examples {
    serde_json::from_str(include_str!("../../../../tests/fixtures/clarity.json")).unwrap()
}

fn objection(reply: &str) -> Value {
    let mut req = request();
    req.turns[0].text = "Thursday at ten, please.".into();
    req.turns[1].text = reply.into();
    let mut answer = response();
    let f = &mut answer["findings"][0];
    f["kind"] = json!("clarity");
    f["strategy"] = json!("detail");
    f["quote"] = json!("Thursday at ten");
    f["explanation"] = json!("The receptionist asked you to repeat the time.");
    f["evidenceQuote"] = json!(reply);
    answer["clarity"] = json!({"rating":"no","turnId":"t1","quote":"Thursday at ten","evidenceId":"t2","evidenceQuote":reply,"reason":"You left out the time."});
    validate(&req, &answer.to_string(), &[[0, 1000]], &Video::default()).unwrap()
}

#[test]
fn routine_questions_and_confirmations_do_not_imply_an_unresolved_issue() {
    for reply in examples().routine {
        let result = objection(&reply);
        assert_eq!(result["findings"], json!([]), "{reply}");
        assert_eq!(result["clarity"]["rating"], "insufficient", "{reply}");
    }
}

fn exchange() -> (Request, Value) {
    let mut req = request();
    req.turns[1].text = "Which Thursday do you mean?".into();
    let mut report = response();
    report["findings"][0] = json!({
        "kind":"clarity","turnId":"t1","quote":"Thursday","evidenceId":"t2",
        "evidenceQuote":"Which Thursday do you mean?","explanation":"The receptionist asked you to repeat the time.",
        "strategy":"detail","movement":"none","suggestion":"","startMs":100,"endMs":600
    });
    report["clarity"] = json!({
        "rating":"partly","turnId":"t1","quote":"Thursday","evidenceId":"t2",
        "evidenceQuote":"Which Thursday do you mean?","reason":"You left out the time."
    });
    (req, report)
}

#[test]
fn only_the_actual_clarification_survives_and_a_later_response_reopens_the_question() {
    let (mut req, answer) = exchange();
    let check = |r: &Request| validate(r, &answer.to_string(), &[], &Video::default()).unwrap();
    let out = check(&req);
    assert_eq!(
        out["findings"][0]["explanation"],
        "Which Thursday do you mean?"
    );
    assert_eq!(out["clarity"]["rating"], "partly");
    assert_eq!(out["clarity"]["reason"], "Which Thursday do you mean?");
    req.turns.push(
        serde_json::from_value(
            json!({"speaker":"you","id":"t3","text":"Next Thursday.","startMs":1660,"endMs":1960}),
        )
        .unwrap(),
    );
    let later = check(&req);
    assert_eq!(later["findings"][0]["kind"], "clarity");
    assert_eq!(later["clarity"]["rating"], "insufficient");
}

#[test]
fn a_confirmation_does_not_support_a_request_to_repeat_or_a_negative_clarity_rating() {
    let mut req = request();
    req.video = false;
    req.turns[0].text = "Thursday at ten, please.".into();
    req.turns[1].text = "All right, I’ve moved it to Thursday at ten. See you then.".into();
    let mut response = response();
    response["language"] = json!("English");
    response["findings"][0]["quote"] = json!("Thursday at ten");
    response["findings"][0]["kind"] = json!("clarity");
    response["findings"][0]["strategy"] = json!("detail");
    response["findings"][0]["explanation"] =
        json!("The receptionist asked you to repeat the time.");
    response["findings"][0]["evidenceQuote"] = json!(req.turns[1].text);
    response["clarity"] = json!({"rating":"no","turnId":"t1","quote":"Thursday at ten","evidenceId":"t2","evidenceQuote":req.turns[1].text,"reason":"You left out the time."});
    let report = validate(&req, &response.to_string(), &[[0, 1000]], &Video::default()).unwrap();
    assert_eq!(report["findings"], json!([]));
    assert_eq!(report["clarity"]["rating"], "insufficient");
    assert_eq!(report["clarity"]["reason"], "");
    assert_eq!(report["goal"]["rating"], "yes");
}

#[test]
fn an_unsubstantiated_criticism_cannot_pass_as_a_strength() {
    let mut req = request();
    let mut out = response();
    for (language, text) in [
        ("en", "The receptionist asked you to repeat the day."),
        ("en", "You left out the day."),
        ("ar", "طلب منك إعادة التاريخ."),
        ("ar", "لم توضح اليوم."),
    ] {
        req.language = language.into();
        out["findings"][0]["explanation"] = json!(text);
        out["goal"]["reason"] = json!(text);
        out["goal"]["evidenceId"] = json!("t2");
        out["goal"]["evidenceQuote"] = json!("See you then.");
        let checked = validate(&req, &out.to_string(), &[], &Video::default()).unwrap();
        assert_eq!(checked["findings"], json!([]), "{text}");
        assert_eq!(checked["goal"]["rating"], "insufficient", "{text}");
    }
}

#[test]
fn unsupported_requests_are_excluded_even_when_the_excerpt_omits_the_cause() {
    for [reply, excerpt] in examples().excluded {
        let (mut req, mut data) = exchange();
        req.turns[1].text = reply.clone();
        for quote in [reply, excerpt] {
            data["findings"][0]["evidenceQuote"] = json!(quote);
            data["clarity"]["evidenceQuote"] = json!(quote);
            let out = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
            assert_eq!(out["findings"], json!([]), "{quote}");
            assert_eq!(out["clarity"]["rating"], "insufficient", "{quote}");
        }
    }
}

#[test]
fn specific_requests_are_preserved_in_the_listeners_own_words() {
    for reply in examples().requests {
        let result = objection(&reply);
        assert_eq!(result["findings"][0]["explanation"], reply, "{reply}");
        assert_eq!(result["clarity"]["reason"], reply, "{reply}");
        let mut req = request();
        req.turns[1].text = reply.clone();
        let mut data = response();
        data["clarity"]["evidenceId"] = json!("t2");
        data["clarity"]["evidenceQuote"] = json!(reply);
        let out = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
        assert_eq!(out["clarity"]["rating"], "insufficient", "{reply}");
    }
}

#[test]
fn positive_clarity_requires_the_immediate_partner_reply_but_a_goal_can_stand_alone() {
    for reply in examples().confirmed {
        let mut req = request();
        req.turns[1].text = reply.clone();
        let mut data = response();
        for (id, quote, expected) in [
            ("", "", "insufficient"),
            ("later", reply.as_str(), "insufficient"),
            ("t2", "Sounds great.", "insufficient"),
            ("t2", reply.as_str(), "yes"),
        ] {
            data["clarity"]["evidenceId"] = json!(id);
            data["clarity"]["evidenceQuote"] = json!(quote);
            let out = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
            assert_eq!(out["goal"]["rating"], "yes");
            assert_eq!(out["clarity"]["rating"], expected, "{reply}");
        }
    }
}

#[test]
fn a_dropped_connection_does_not_justify_other_negative_outcomes() {
    for (kind, quote) in [
        ("goal", "I still need the time."),
        ("relevance", "That isn't what I asked."),
    ] {
        let (mut req, mut data) = exchange();
        req.turns[1].text = format!("{quote} Could you repeat it? The line broke up.");
        data[kind] = data["clarity"].clone();
        data[kind]["evidenceQuote"] = json!(quote);
        let out = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
        assert_eq!(out[kind]["rating"], "insufficient", "{kind}");
    }
}

#[test]
fn claims_about_the_person_answering_require_a_cited_reply() {
    let mut req = request();
    for (language, reason) in [
        ("en", "The employee confirmed the time."),
        ("en", "The front desk confirmed it."),
        ("ar", "حدّدت اليوم وأكد الموظف الموعد."),
        ("ar", "أكدت الموظفة الموعد."),
        ("ar", "وافق موظف الاستقبال على الساعة."),
        ("ar", "أكّد محاورك الموعد."),
    ] {
        req.language = language.into();
        let mut data = response();
        data["goal"]["reason"] = json!(reason);
        data["findings"][0]["explanation"] = json!(reason);
        data["findings"][0]["evidenceId"] = json!("");
        data["findings"][0]["evidenceQuote"] = json!("");
        let out = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
        assert_eq!(out["findings"], json!([]), "{reason}");
        assert_eq!(out["goal"]["rating"], "insufficient", "{reason}");
        data["goal"]["evidenceId"] = json!("t2");
        data["goal"]["evidenceQuote"] = json!("See you then.");
        let out = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
        assert_eq!(out["goal"]["rating"], "yes", "{reason}");
    }
}

#[test]
fn self_citations_are_ineligible_as_evidence_of_the_listeners_reaction() {
    let mut req = request();
    let schema = crate::reviewer::prompt::schema(&req);
    let outcome = &schema["properties"]["goal"]["properties"];
    let observation = &schema["properties"]["findings"]["items"]["properties"];
    for item in [outcome, observation] {
        assert_eq!(item["turnId"]["enum"], json!(["", "t1"]));
        assert_eq!(item["evidenceId"]["enum"], json!(["", "t2"]));
    }
    req.turns.truncate(1);
    let lone = crate::reviewer::prompt::schema(&req);
    assert_eq!(
        lone["properties"]["clarity"]["properties"]["evidenceId"]["enum"],
        json!([""])
    );
    let template = serde_json::to_value(&req.turns[0]).unwrap();
    for i in 2..=501 {
        let mut item = template.clone();
        item["id"] = json!(format!("t{i}"));
        req.turns.push(serde_json::from_value(item).unwrap());
    }
    let long = crate::reviewer::prompt::schema(&req);
    let id = &long["properties"]["goal"]["properties"]["turnId"];
    assert_eq!(id["type"], "string");
    assert!(id.get("enum").is_none());
}
