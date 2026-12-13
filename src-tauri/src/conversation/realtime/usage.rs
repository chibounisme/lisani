use serde_json::Value;

fn count(value: &Value) -> Option<u32> {
    u32::try_from(value.as_u64()?).ok()
}

pub(super) fn cost(model: &str, usage: &Value) -> Option<f64> {
    // Dollars per million tokens. https://developers.openai.com/api/docs/pricing
    let (text, audio, cached_text, cached_audio, out_text, out_audio) = match model {
        "gpt-realtime-2.1-mini" => (0.60, 10.0, 0.06, 0.30, 2.40, 20.0),
        "gpt-realtime-2.1" => (4.0, 32.0, 0.40, 0.40, 24.0, 64.0),
        _ => return None,
    };
    let input = &usage["input_token_details"];
    let output = &usage["output_token_details"];
    let cached = &input["cached_tokens_details"];
    let (it, ia) = (
        count(&input["text_tokens"])?,
        count(&input["audio_tokens"])?,
    );
    let (ot, oa) = (
        count(&output["text_tokens"])?,
        count(&output["audio_tokens"])?,
    );
    let hits = count(&input["cached_tokens"])?;
    let (ct, ca) = if hits == 0 && cached.is_null() {
        (0, 0)
    } else {
        (
            count(&cached["text_tokens"])?,
            count(&cached["audio_tokens"])?,
        )
    };
    if it.checked_add(ia)? != count(&usage["input_tokens"])?
        || ot.checked_add(oa)? != count(&usage["output_tokens"])?
        || ct.checked_add(ca)? != hits
    {
        return None;
    }
    let total = f64::from(it.checked_sub(ct)?) * text
        + f64::from(ia.checked_sub(ca)?) * audio
        + f64::from(ct) * cached_text
        + f64::from(ca) * cached_audio
        + f64::from(ot) * out_text
        + f64::from(oa) * out_audio;
    Some(total / 1_000_000.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn bills_only_supported_models_and_complete_usage() {
        let mut usage = json!({
            "input_tokens": 130, "output_tokens": 22,
            "input_token_details": {
                "text_tokens": 100, "audio_tokens": 30, "cached_tokens": 50,
                "cached_tokens_details": {"text_tokens": 40, "audio_tokens": 10}
            },
            "output_token_details": {"text_tokens": 2, "audio_tokens": 20}
        });
        let mini = "gpt-realtime-2.1-mini";
        assert_eq!(cost(mini, &usage), Some(646.2 / 1_000_000.0));
        assert_eq!(cost("gpt-realtime-2.1", &usage), Some(2228.0 / 1_000_000.0));
        assert_eq!(cost("unknown", &usage), None);
        usage["input_token_details"]["cached_tokens_details"] = Value::Null;
        assert_eq!(cost(mini, &usage), None);
        usage["input_token_details"]["cached_tokens"] = json!(0);
        assert_eq!(cost(mini, &usage), Some(764.8 / 1_000_000.0));
        usage["output_tokens"] = json!(23);
        assert_eq!(cost(mini, &usage), None);
    }
}
