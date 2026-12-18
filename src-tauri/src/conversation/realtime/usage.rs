use crate::conversation::output::Tokens;
use serde_json::Value;

fn count(value: &Value) -> Option<u32> {
    u32::try_from(value.as_u64()?).ok()
}

pub(super) fn parse(model: &str, usage: &Value) -> (Option<Tokens>, Option<f64>) {
    let tokens = tokens(usage);
    let cached = &usage["input_token_details"]["cached_tokens_details"];
    (tokens, tokens.and_then(|t| cost(model, t, cached)))
}

fn tokens(usage: &Value) -> Option<Tokens> {
    let input = &usage["input_token_details"];
    let output = &usage["output_token_details"];
    let tokens = Tokens {
        cached: count(&input["cached_tokens"])?,
        audio_input: count(&input["audio_tokens"])?,
        audio_output: count(&output["audio_tokens"])?,
        ..Tokens::totals(usage)?
    };
    if count(&input["text_tokens"])?.checked_add(tokens.audio_input)? != tokens.input
        || count(&output["text_tokens"])?.checked_add(tokens.audio_output)? != tokens.output
        || tokens.cached > tokens.input
    {
        return None;
    }
    Some(tokens)
}

fn cost(model: &str, tokens: Tokens, cached: &Value) -> Option<f64> {
    // Dollars per million tokens. https://developers.openai.com/api/docs/pricing
    let (text, audio, cached_text, cached_audio, out_text, out_audio) = match model {
        "gpt-realtime-2.1-mini" => (0.60, 10.0, 0.06, 0.30, 2.40, 20.0),
        "gpt-realtime-2.1" => (4.0, 32.0, 0.40, 0.40, 24.0, 64.0),
        _ => return None,
    };
    let (ct, ca) = if tokens.cached == 0 && cached.is_null() {
        (0, 0)
    } else {
        (
            count(&cached["text_tokens"])?,
            count(&cached["audio_tokens"])?,
        )
    };
    if ct.checked_add(ca)? != tokens.cached {
        return None;
    }
    let text_input = tokens.input - tokens.audio_input;
    let text_output = tokens.output - tokens.audio_output;
    let total = f64::from(text_input.checked_sub(ct)?) * text
        + f64::from(tokens.audio_input.checked_sub(ca)?) * audio
        + f64::from(ct) * cached_text
        + f64::from(ca) * cached_audio
        + f64::from(text_output) * out_text
        + f64::from(tokens.audio_output) * out_audio;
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
        let counts = Some(Tokens {
            input: 130,
            output: 22,
            cached: 50,
            audio_input: 30,
            audio_output: 20,
        });
        assert_eq!(parse(mini, &usage), (counts, Some(646.2 / 1_000_000.0)));
        assert_eq!(
            parse("gpt-realtime-2.1", &usage),
            (counts, Some(2228.0 / 1_000_000.0))
        );
        assert_eq!(parse("unknown", &usage), (counts, None));
        usage["input_token_details"]["cached_tokens_details"] = Value::Null;
        assert_eq!(parse(mini, &usage), (counts, None));
        usage["input_token_details"]["cached_tokens"] = json!(131);
        assert_eq!(parse(mini, &usage), (None, None));
        usage["input_token_details"]["cached_tokens"] = json!(0);
        assert_eq!(parse(mini, &usage).1, Some(764.8 / 1_000_000.0));
        usage["output_tokens"] = json!(23);
        assert_eq!(parse(mini, &usage), (None, None));
        usage["output_tokens"] = json!(22);
        usage["total_tokens"] = json!(150);
        assert_eq!(parse(mini, &usage), (None, None));
        assert_eq!(parse(mini, &Value::Null), (None, None));
    }
}
