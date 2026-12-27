use super::*;
use crate::reviewer::{
    prompt,
    tests::{request, response},
};

#[test]
fn schema_requires_typed_coaching_and_respects_camera_permission() {
    let mut req = request();
    let schema = prompt::schema(&req);
    let item = &schema["properties"]["findings"]["items"];
    let schema = &schema["properties"];
    for entry in [
        &schema["goal"],
        &schema["clarity"],
        &schema["relevance"],
        &schema["findings"]["items"],
    ] {
        for key in ["turnId", "quote", "evidenceId", "evidenceQuote"] {
            assert!(
                entry["required"].as_array().unwrap().contains(&json!(key)),
                "{key}"
            );
            assert_eq!(entry["properties"][key]["type"], "string");
        }
    }

    let required = item["required"].as_array().unwrap();
    assert!(required.contains(&json!("strategy")));
    assert!(required.contains(&json!("movement")));
    assert_eq!(
        item["properties"]["movement"]["enum"],
        json!(["none", "lip_contact", "lip_opening", "jaw"])
    );
    req.video = false;
    assert_eq!(
        prompt::schema(&req)["properties"]["findings"]["items"]["properties"]["movement"]["enum"],
        json!(["none"])
    );
}

#[test]
fn context_requires_the_immediate_reply_for_a_clarity_strategy() {
    let mut req = request();
    let mut data = response();
    let count = |req: &Request, value: &Value| {
        validate(req, &value.to_string(), &[], &Video::default()).unwrap()["findings"]
            .as_array()
            .unwrap()
            .len()
    };
    data["findings"][0]["kind"] = json!("clarity");
    data["findings"][0]["strategy"] = json!("detail");
    req.turns[1].text = "Which Thursday?".into();
    data["findings"][0]["evidenceQuote"] = json!(req.turns[1].text);
    assert_eq!(count(&req, &data), 1);
    data["findings"][0]["evidenceId"] = json!("");
    assert_eq!(count(&req, &data), 0);
    data["findings"][0]["evidenceId"] = json!("t2");
    req.turns[1].start_ms = 850;
    assert_eq!(count(&req, &data), 0);
    req.turns[1].start_ms = 1000;
    req.turns.push(
        serde_json::from_value(json!({
            "speaker":"you","id":"another","text":"A different request.","startMs":920,"endMs":950
        }))
        .unwrap(),
    );
    assert_eq!(count(&req, &data), 0);
}

#[test]
fn exact_quotes_preserve_words_contractions_and_whole_quantities() {
    for (text, quote) in [
        ("Thursday or Thursday", "Thursday"),
        ("I didn’t agree", "didn"),
        ("I owe 100.25 dollars", "25 dollars"),
        ("I owe 100.25 dollars", "100"),
        ("موعدي ١٢:٣٠", "٣٠"),
        ("خمسة من ٥٬٠٠٠", "٥"),
        ("المبلغ ٢٠٫٥", "٢٠"),
        ("The change is -15%", "15%"),
        ("السعر ٣٠ €", "٣٠"),
        ("It costs $ 17", "17"),
        ("15/04", "15"),
        ("à vingt-trois heures", "trois"),
        ("c’est l’été", "été"),
        ("طلبي قهوةً", "قهوة"),
    ] {
        assert!(!transcript::anchored(text, quote), "{text} -> {quote}");
    }
    for (text, quote) in [
        ("I owe 100.25 dollars", "100.25 dollars"),
        ("موعدي ١٢:٣٠", "١٢:٣٠"),
        ("Le prix est 20,50 €.", "20,50 €"),
        ("نحبّ نبدّل jeudi.", "نبدّل jeudi"),
    ] {
        assert!(transcript::anchored(text, quote), "{text} -> {quote}");
    }
}

#[test]
fn a_partial_quote_must_not_reverse_a_refusal() {
    let mut req = request();
    let mut data = response();
    for (text, quote) in [
        ("I'm not available Thursday", "available Thursday"),
        ("I don’t agree", "agree"),
        ("Je ne peux pas venir", "venir"),
        ("موش موافق على الخميس", "موافق على الخميس"),
        ("مَانِيشْ متفرّغ نهار الخميس", "متفرّغ نهار الخميس"),
        ("ماننجمش نحضر غدوة", "نحضر غدوة"),
        ("وما نحبّش نلغّي الموعد.", "نلغّي الموعد"),
        ("وموش نهار الثلاثاء.", "نهار الثلاثاء"),
        ("فَلا أستطيع الحضور.", "أستطيع الحضور"),
        ("نحبّ قهوة بلا سكّر.", "سكّر"),
        ("بدون حليب.", "حليب"),
    ] {
        req.turns[0].text = text.into();
        data["findings"][0]["quote"] = json!(quote);
        let result = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
        assert_eq!(result["findings"], json!([]), "{quote}");
        data["findings"][0]["quote"] = json!(text);
        let result = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
        assert_eq!(result["findings"], data["findings"], "{text}");
    }
}

#[test]
fn physical_and_emotional_claims_cannot_bypass_the_text_path() {
    let mut req = request();
    req.model = Model::Luna;
    req.video = false;
    for (language, claim) in [
        ("en", "You stuttered and sounded nervous."),
        ("en", "Your facial tic proves you are anxious."),
        ("en", "You failed because you paused."),
        ("en", "Your jaw moved during the request."),
        ("ar", "لاحظت توتّرك بسبب التأتأة."),
        ("ar", "أظهر وجهك القلق."),
        ("ar", "Your answer was complete يا صديقي."),
    ] {
        req.language = language.into();
        let mut data = response();
        data["findings"][0]["explanation"] = json!(claim);
        data["clarity"]["reason"] = json!(claim);
        let result = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
        assert_eq!(result["findings"], json!([]), "{claim}");
        assert_eq!(result["clarity"]["rating"], "insufficient", "{claim}");
        assert_eq!(result["clarity"]["reason"], "");
    }
}

#[test]
fn sound_requires_archived_speech_and_only_returns_the_observation() {
    let mut req = request();
    let mut data = response();
    data["findings"][0]["kind"] = json!("start");
    data["findings"][0]["explanation"] = json!("You are anxious.");
    data["findings"][0]["suggestion"] = json!("Change your voice.");
    let check =
        |req: &Request| validate(req, &data.to_string(), &[[0, 1000]], &Video::default()).unwrap();
    let result = check(&req);
    let finding = &result["findings"][0];
    assert_eq!(finding["kind"], "start");
    assert_eq!(finding["explanation"], "");
    assert_eq!(finding["suggestion"], "");
    assert_eq!(finding["evidenceId"], "");
    for kind in ["silence", "pause", "mute", "overlap", "gap", "clipping"] {
        req.measurements.push(
            serde_json::from_value(json!({
                "kind":kind,"startMs":80,"endMs":800
            }))
            .unwrap(),
        );
        assert_eq!(check(&req)["findings"], json!([]), "{kind}");
        req.measurements.pop();
    }
    req.measurements.push(
        serde_json::from_value(json!({
            "kind":"pause","startMs":260,"endMs":440
        }))
        .unwrap(),
    );
    assert_eq!(check(&req)["findings"][0]["kind"], "start");
    req.measurements[0].start_ms = 600;
    assert_eq!(check(&req)["findings"], json!([]));
}

#[test]
fn a_claim_about_the_reply_must_cite_it() {
    let req = request();
    let mut data = response();
    data["findings"][0]["explanation"] = json!("The listener agreed to the date.");
    data["findings"][0]["evidenceId"] = json!("");
    let result = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
    assert_eq!(result["findings"], json!([]));
    data["findings"][0]["evidenceId"] = json!("t2");
    let result = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
    assert_eq!(result["findings"], data["findings"]);
}

#[test]
fn explanations_cannot_supply_invented_amounts_or_change_currency() {
    let mut req = request();
    req.turns[0].text = "Thursday works. The price is 20 €.".into();
    let mut data = response();
    for (amount, accepted) in [("20 €", true), ("20 $", false), ("20", false), ("2", false)] {
        let explanation = json!(format!("You confirmed a price of {amount}."));
        data["findings"][0]["explanation"] = explanation.clone();
        data["goal"]["reason"] = explanation;
        let result = validate(&req, &data.to_string(), &[], &Video::default()).unwrap();
        assert_eq!(result["findings"][0].is_object(), accepted, "{amount}");
        assert_eq!(result["goal"]["rating"] == "yes", accepted, "{amount}");
    }
}

#[test]
fn movement_requires_video_and_three_frames_in_the_same_speech_interval() {
    let mut req = request();
    let mut data = response();
    data["findings"][0]["kind"] = json!("movement");
    data["findings"][0]["movement"] = json!("lip_contact");
    let video = Video::changing([120, 200, 310]);
    let check = |req: &Request, data: &Value| {
        validate(req, &data.to_string(), &[[0, 1000]], &video).unwrap()
    };
    assert_eq!(check(&req, &data)["findings"][0]["movement"], "lip_contact");
    req.video = false;
    assert_eq!(check(&req, &data)["findings"], json!([]));
    req.video = true;
    req.measurements[0].start_ms = 121;
    assert_eq!(check(&req, &data)["findings"], json!([]));
    req.measurements[0].start_ms = 100;
    data["findings"][0]["movement"] = json!("tic");
    assert_eq!(check(&req, &data)["findings"], json!([]));
}
