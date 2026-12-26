use super::{Request, Video, validate};
use crate::reviewer::tests::{request, response};
use serde_json::{Value, json};

fn example() -> (Request, Value) {
    let mut req = request();
    req.turns[0].text = "Café. نحبّ نبدّل jeudi.".into();
    req.turns[0].end_ms = 12_000;
    req.turns[1].start_ms = 12_100;
    req.turns[1].end_ms = 12_600;
    req.end_ms = 13_000;
    req.duration_ms = 13_000;
    let mut meta = json!({"turns":req.turns});
    meta["turns"][0]["fragments"] = json!([
        {"startMs":50, "endMs":700, "text":"  Café. "},
        {"startMs":1000, "endMs":1500, "text":"نحبّ "},
        {"startMs":8000, "endMs":9110, "text":"نب"},
        {"startMs":7980, "endMs":9500, "text":"دّل "},
        {"startMs":9900, "endMs":12000, "text":"jeudi.  "}
    ]);
    (req, meta)
}

fn check(req: &Request, quote: &str, kind: &str, range: [u64; 2]) -> Value {
    let mut report = response();
    let f = &mut report["findings"][0];
    f["kind"] = json!(kind);
    f["quote"] = json!(quote);
    f["startMs"] = json!(range[0]);
    f["endMs"] = json!(range[1]);
    let mut video = Video::default();
    if kind == "movement" {
        f["movement"] = json!("jaw");
        video
            .times
            .extend([range[0], range[0] + 60, range[0] + 120]);
    }
    let result = validate(req, &report.to_string(), &[[0, 12000]], &video).unwrap();
    result["findings"].clone()
}

#[test]
fn client_cannot_supply_the_private_timing_index() {
    let (req, _) = example();
    for key in ["captions", "fragments", "original"] {
        let mut turn = serde_json::to_value(&req.turns[0]).unwrap();
        turn[key] = json!([]);
        assert!(serde_json::from_value::<crate::reviewer::request::Turn>(turn).is_err());
    }
}

#[test]
fn long_answer_replay_uses_the_times_of_the_quoted_words() {
    let (mut req, meta) = example();
    let wire = serde_json::to_value(&req.turns).unwrap();
    req.index_captions(&meta);
    assert_eq!(serde_json::to_value(&req.turns).unwrap(), wire);
    for (quote, start, end) in [
        ("Café", 50, 700),
        ("نبدّل", 7980, 9500),
        ("نبدّل jeudi", 7980, 12000),
        ("jeudi", 9900, 12000),
    ] {
        let found = check(&req, quote, "success", [100, 600]);
        assert_eq!(found[0]["startMs"], start, "{quote}");
        assert_eq!(found[0]["endMs"], end, "{quote}");
    }
    assert_eq!(check(&req, "jeudi", "success", [0, 700]), json!([]));
}

#[test]
fn text_in_another_window_cannot_be_used_for_this_one() {
    let (mut req, meta) = example();
    req.index_captions(&meta);
    req.end_ms = 7980;
    assert_eq!(check(&req, "نبدّل", "success", [100, 600]), json!([]));
    req.end_ms = 8200;
    let f = check(&req, "نبدّل", "success", [8100, 8200]);
    assert_eq!(f[0]["startMs"], 8100);
    assert_eq!(f[0]["endMs"], 8200);
    req.start_ms = 700;
    assert_eq!(check(&req, "Café", "success", [2000, 2300]), json!([]));
}

#[test]
fn audio_and_video_keep_their_observed_times_with_a_limited_caption_tolerance() {
    let (mut req, meta) = example();
    req.index_captions(&meta);
    req.measurements[0].end_ms = 12000;
    for kind in ["repeat", "movement"] {
        assert_eq!(check(&req, "نبدّل", kind, [100, 600]), json!([]));
        assert_eq!(check(&req, "نبدّل", kind, [7000, 7429]), json!([]));
        assert_eq!(check(&req, "نبدّل", kind, [10051, 11000]), json!([]));
        for [a, b] in [[7000, 7430], [8500, 8800], [10050, 11000]] {
            let f = check(&req, "نبدّل", kind, [a, b]);
            assert_eq!(f[0]["startMs"], a);
            assert_eq!(f[0]["endMs"], b);
        }
    }
}

#[test]
fn audio_only_observation_remains_possible_without_words() {
    let (mut req, meta) = example();
    req.turns[0].text.clear();
    req.index_captions(&meta);
    let f = check(&req, "", "start", [100, 600]);
    assert_eq!(f[0]["startMs"], 100);
    assert_eq!(f[0]["quote"], "");
    assert_eq!(check(&req, "", "success", [100, 600]), json!([]));
    assert_eq!(check(&req, "jeudi", "start", [100, 600]), json!([]));
}

#[test]
fn no_alignment_when_fragments_are_coarse_edited_or_inconsistent() {
    for (path, change) in [
        ("/fragments/0/text", json!("Other")),
        ("/fragments/0/startMs", json!(49)),
        ("/fragments/4/endMs", json!(12001)),
        ("/fragments/1/endMs", json!(1000)),
        ("/fragments/2/startMs", json!("invalid")),
        (
            "/fragments",
            json!([{"startMs":50,"endMs":12000,"text":"Café. نحبّ نبدّل jeudi."}]),
        ),
    ] {
        let (mut req, mut meta) = example();
        *meta["turns"][0].pointer_mut(path).unwrap() = change;
        req.index_captions(&meta);
        let f = check(&req, "نبدّل", "success", [100, 600]);
        assert_eq!(f[0]["startMs"], 100, "{path}");
        assert_eq!(f[0]["endMs"], 600, "{path}");
    }
    let (mut req, mut meta) = example();
    meta["turns"][0]["original"] = json!("Private original text");
    req.index_captions(&meta);
    assert_eq!(req.turns[0].quote_time("jeudi"), None);
    assert!(
        !serde_json::to_string(&req.turns)
            .unwrap()
            .contains("Private")
    );
}
