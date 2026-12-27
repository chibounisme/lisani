use super::*;
use request::Model;
use serde_json::json;
use video::Video;

fn fixture() -> Value {
    json!({
        "jobId":"job-1","callId":"call-1","model":"gpt-6.3-astra",
        "revision":9,"language":"en","scene":{"situation":"Meeting","listener":"Pat"},
        "turns":[
            {"speaker":"you","id":"t1","text":"Thursday works.","startMs":50,"endMs":900},
            {"speaker":"partner","id":"t2","text":"See you then.","startMs":1000,"endMs":1650}
        ],
        "startMs":0,"endMs":2000,"durationMs":2000,"confirmed":true,
        "video":true,"complete":true,"usageId":7,
        "measurements":[{"kind":"speech","startMs":100,"endMs":850}]
    })
}

pub(super) fn request() -> Request {
    serde_json::from_value(fixture()).unwrap()
}

fn metadata() -> Value {
    let f = fixture();
    json!({
        "id":"call-1","status":"complete","durationMs":2000,"usageId":7,
        "video":true,"reviewVideo":true,"turns":f["turns"],"scene":f["scene"],
        "review":{"state":"pending","model":"gpt-6.3-astra","language":"en","video":true}
    })
}

#[test]
fn requests_are_bound_to_authorized_archived_evidence() {
    let req = request();
    req.validate().unwrap();
    req.check_archive(&metadata()).unwrap();
    for (path, value) in [
        ("/id", json!("call-2")),
        ("/status", json!("live")),
        ("/review/state", json!("cancelled")),
        ("/review/model", json!("gpt-6-luna")),
        ("/review/language", json!("ar")),
        ("/review/video", json!(false)),
        ("/reviewVideo", json!(false)),
        ("/usageId", json!(8)),
        ("/turns/0/text", json!("Edited")),
        ("/scene/listener", json!("Someone else")),
        ("/durationMs", json!(801)),
    ] {
        let mut meta = metadata();
        *meta.pointer_mut(path).unwrap() = value;
        assert!(req.check_archive(&meta).is_err(), "{path}");
    }
    let mut trimmed = metadata();
    trimmed["trimmedTracks"] = json!(["camera"]);
    assert!(req.check_archive(&trimmed).is_err());
}

#[test]
fn rejects_untrusted_fields_keys_mismatched_models_and_invalid_spans() {
    for (path, value) in [
        ("/jobId", json!("../../")),
        ("/confirmed", json!(false)),
        ("/model", json!("gpt-live-1.2")),
        ("/model", json!("gpt-6-luna")),
        ("/turns/0/text", json!("Bearer fictional-token")),
        ("/turns/1/id", json!("t1")),
        ("/turns/0/speaker", json!("system")),
        ("/measurements/0/kind", json!("note")),
        ("/turns/0/endMs", json!(2001)),
        ("/measurements/0/startMs", json!(851)),
        ("/startMs", json!(2000)),
    ] {
        let mut body = fixture();
        *body.pointer_mut(path).unwrap() = value;
        assert!(
            !serde_json::from_value::<Request>(body).is_ok_and(|req| req.validate().is_ok()),
            "{path}"
        );
    }
    for field in [
        "notes",
        "tools",
        "previous_response_id",
        "partnerAudio",
        "URL",
    ] {
        let mut body = fixture();
        body[field] = json!("private");
        assert!(serde_json::from_value::<Request>(body).is_err());
    }
}

#[test]
fn whole_transcript_can_span_multiple_audio_windows() {
    let mut req = request();
    req.duration_ms = 950_000;
    req.end_ms = 600_000;
    req.validate().unwrap();
    req.end_ms += 1;
    assert!(req.validate().is_err());
    req.model = Model::Luna;
    req.video = false;
    req.end_ms = req.duration_ms;
    req.validate().unwrap();
}

#[test]
fn duplicate_early_and_late_cancellation_do_not_start_another_paid_request() {
    let mut jobs = Jobs::default();
    jobs.finish("cancel-first".into());
    assert!(jobs.start("cancel-first", "a").is_err());
    let mut first = jobs.start("first", "a").unwrap();
    assert!(jobs.start("first", "a").is_err());
    assert!(jobs.start("duplicate-window", "a").is_err());
    assert!(jobs.start("first", "b").is_err());
    let mut second = jobs.start("second", "b").unwrap();
    jobs.finish("first".into());
    assert_eq!(first.try_recv(), Err(oneshot::error::TryRecvError::Closed));
    assert_eq!(second.try_recv(), Err(oneshot::error::TryRecvError::Empty));
    assert!(jobs.start("next-window", "a").is_ok());
    assert!(jobs.start("first", "a").is_err());
}

pub(super) fn response() -> Value {
    let verdict = json!({"rating":"yes","turnId":"t1","quote":"Thursday","evidenceId":"","evidenceQuote":"","reason":"The date was clear."});
    let mut clarity = verdict.clone();
    clarity["evidenceId"] = json!("t2");
    clarity["evidenceQuote"] = json!("See you then.");
    json!({
        "goal":verdict,"clarity":clarity,"relevance":verdict,"language":"Mixed",
        "findings":[{
            "kind":"success","turnId":"t1","evidenceId":"t2","evidenceQuote":"See you then.",
            "quote":"Thursday","explanation":"The date was clear.","suggestion":"",
            "strategy":"none","movement":"none",
            "startMs":100,"endMs":600
        }]
    })
}

#[test]
fn evidence_links_are_checked_and_uncertain_verdicts_withheld() {
    let mut req = request();
    let data = response();
    let check = |req: &Request, value: &Value| {
        report::validate(req, &value.to_string(), &[[0, 1000]], &Video::default()).unwrap()
    };
    assert_eq!(check(&req, &data)["findings"], data["findings"]);
    assert_eq!(check(&req, &data)["clarity"], data["clarity"]);
    for (key, value) in [
        ("turnId", json!("t2")),
        ("quote", json!("Tuesday")),
        ("evidenceId", json!("t1")),
        ("startMs", json!(600)),
        ("suggestion", json!("Bearer fictional-token")),
    ] {
        let mut invalid = data.clone();
        invalid["findings"][0][key] = value;
        assert_eq!(check(&req, &invalid)["findings"], json!([]));
    }
    req.complete = false;
    let partial = check(&req, &data);
    assert_eq!(partial["findings"], data["findings"]);
    for key in ["goal", "clarity", "relevance"] {
        assert_eq!(partial[key]["rating"], "insufficient");
        assert_eq!(partial[key]["reason"], "");
    }
}

#[test]
fn acoustic_and_visual_claims_need_compatible_verified_inputs() {
    let mut req = request();
    let mut response = response();
    response["findings"][0]["kind"] = json!("movement");
    response["findings"][0]["movement"] = json!("lip_opening");
    let mut video = Video::default();
    let count = |req: &Request, data: &Value, audio: &[[u64; 2]], video: &Video| {
        report::validate(req, &data.to_string(), audio, video).unwrap()["findings"]
            .as_array()
            .unwrap()
            .len()
    };
    video.times.extend([100, 200]);
    assert_eq!(count(&req, &response, &[[0, 900]], &video), 0);
    video.times.insert(500);
    assert_eq!(count(&req, &response, &[[0, 900]], &video), 0);
    let video = Video::changing([100, 200, 500]);
    assert_eq!(count(&req, &response, &[[0, 900]], &video), 1);
    assert_eq!(count(&req, &response, &[[0, 200], [300, 600]], &video), 0);
    req.measurements.clear();
    assert_eq!(count(&req, &response, &[[0, 900]], &video), 0);
    req.turns[0].text.clear();
    response["findings"][0]["kind"] = json!("restart");
    response["findings"][0]["movement"] = json!("none");
    response["findings"][0]["quote"] = json!("");
    assert_eq!(count(&req, &response, &[[0, 900]], &video), 0);
    req.measurements = request().measurements;
    assert_eq!(count(&req, &response, &[[0, 900]], &video), 1);
    req.model = Model::Luna;
    req.video = false;
    assert_eq!(count(&req, &response, &[[0, 900]], &video), 0);
}

#[test]
fn mixed_quotes_stay_intact_and_advice_uses_the_interface_language() {
    let mut req = request();
    req.language = "ar".into();
    req.turns[0].text = "الخميس works pour moi.".into();
    let mut data = response();
    let check = |value: &Value| {
        report::validate(&req, &value.to_string(), &[[0, 1000]], &Video::default()).unwrap()
    };
    data["findings"][0]["quote"] = json!("الخميس works");
    assert_eq!(check(&data)["findings"], json!([]));
    assert_eq!(check(&data)["goal"]["rating"], "insufficient");
    data["findings"][0]["explanation"] = json!("حدّدت اليوم بوضوح.");
    data["goal"]["reason"] = json!("أجبت عن السؤال.");
    data["goal"]["quote"] = json!("الخميس works");
    assert_eq!(check(&data)["findings"], data["findings"]);
    assert_eq!(check(&data)["goal"]["reason"], data["goal"]["reason"]);
    for (key, value) in [
        ("quote", json!("خميس")),
        ("quote", json!("works pour moi non")),
        ("startMs", json!(10)),
        ("endMs", json!(910)),
    ] {
        let mut invalid = data.clone();
        invalid["findings"][0][key] = value;
        assert_eq!(check(&invalid)["findings"], json!([]));
    }
}
