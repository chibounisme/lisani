use crate::reviewer::{INVALID, LIMIT, Request, media::Microphone, request::Model};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const MAX_TEXT_BYTES: usize = 512 * 1024;

pub(super) fn build(req: &Request, mic: &Microphone) -> Result<String, &'static str> {
    let measurements: Vec<_> = req
        .measurements
        .iter()
        .filter(|m| match m.kind.as_str() {
            "cameraOff" => req.video,
            "speech" | "silence" | "mute" | "pause" | "gap" | "overlap" => true,
            _ => req.model == Model::Astra,
        })
        .collect();
    let mut context = json!({
        "scene":req.scene,"turns":req.turns,"measurements":measurements,
        "windowStartMs":req.start_ms,"windowEndMs":req.end_ms,"durationMs":req.duration_ms,
        "complete":req.complete,
    });
    if req.model == Model::Astra {
        context["microphoneIntervalsMs"] = json!(mic.ranges);
    }
    let text = serde_json::to_string(&context).map_err(|_| INVALID)?;
    if text.len() <= MAX_TEXT_BYTES {
        return Ok(text);
    }

    // Dense microphone observations can outweigh a long conversation. Keep every
    // interval and every word, storing field names once instead of per sample.
    let mut intervals = BTreeMap::new();
    for m in measurements {
        intervals
            .entry(m.kind.as_str())
            .or_insert_with(Vec::new)
            .push([m.start_ms, m.end_ms]);
    }
    let turns: Vec<Value> = req
        .turns
        .iter()
        .map(|turn| json!([turn.id, turn.speaker, turn.start_ms, turn.end_ms, turn.text]))
        .collect();
    context["turns"] = Value::Array(turns);
    context["turnColumns"] = json!(["id", "speaker", "startMs", "endMs", "text"]);
    context["measurements"] = json!(intervals);
    context["measurementColumns"] = json!(["startMs", "endMs"]);
    let compact = serde_json::to_string(&context).map_err(|_| INVALID)?;
    if compact.len() > MAX_TEXT_BYTES {
        return Err(LIMIT);
    }
    Ok(compact)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::reviewer::tests::request;

    #[test]
    fn dense_signals_preserve_both_speakers_every_interval_and_the_last_words() {
        let mut req = request();
        req.duration_ms = 3_600_000;
        req.turns[1].text = "نشوفك jeudi إن شاء الله".into();
        req.measurements = (0..12_000)
            .map(|i| {
                serde_json::from_value(json!({
                    "kind":"speech", "startMs":i*300, "endMs":i*300+130
                }))
                .unwrap()
            })
            .collect();
        let mic = Microphone {
            item: None,
            ranges: vec![[0, 600_000]],
        };
        let value: Value = serde_json::from_str(&build(&req, &mic).unwrap()).unwrap();
        assert_eq!(value["turns"][0][1], "you");
        assert_eq!(value["turns"][1][4], req.turns[1].text);
        assert_eq!(
            value["measurements"]["speech"].as_array().unwrap().len(),
            12_000
        );
        assert_eq!(
            value["measurements"]["speech"][11_999],
            json!([3_599_700, 3_599_830])
        );
    }
}
