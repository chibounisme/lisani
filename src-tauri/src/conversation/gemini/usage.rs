use serde_json::Value;

// Paid Gemini 4 Live rates per million tokens, https://ai.google.dev/gemini-api/docs/pricing#gemini-4-live
fn subtotal(details: &Value, count: &Value, text: f64, audio: f64) -> Option<f64> {
    let mut remaining = count.as_u64()?;
    let mut total = 0.0;
    for entry in details.as_array()? {
        let tokens = u32::try_from(entry["tokenCount"].as_u64()?).ok()?;
        remaining = remaining.checked_sub(u64::from(tokens))?;
        total += f64::from(tokens)
            * match entry["modality"].as_str()? {
                "TEXT" => text,
                "AUDIO" => audio,
                _ => return None,
            };
    }
    (remaining == 0).then_some(total)
}

pub(super) fn cost(usage: &Value) -> Option<f64> {
    for extra in [
        "thoughtsTokenCount",
        "cachedContentTokenCount",
        "toolUsePromptTokenCount",
    ] {
        if usage.get(extra).is_some_and(|value| value != 0) {
            return None;
        }
    }
    let input = &usage["promptTokenCount"];
    let output = &usage["responseTokenCount"];
    if input.as_u64()?.checked_add(output.as_u64()?)? != usage["totalTokenCount"].as_u64()? {
        return None;
    }
    let prompt = subtotal(&usage["promptTokensDetails"], input, 0.75, 3.0)?;
    let response = subtotal(&usage["responseTokensDetails"], output, 4.50, 12.0)?;
    Some((prompt + response) / 1_000_000.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn estimates_only_complete_audio_and_text_usage() {
        let mut data = json!({
            "promptTokenCount": 200, "responseTokenCount": 100, "totalTokenCount": 300,
            "promptTokensDetails": [
                {"modality":"TEXT", "tokenCount":100},
                {"modality":"AUDIO", "tokenCount":100}
            ],
            "responseTokensDetails":[{"modality":"AUDIO","tokenCount":100}]
        });
        assert_eq!(cost(&data), Some(0.001575));
        data["thoughtsTokenCount"] = json!(5);
        assert_eq!(cost(&data), None);
        data["thoughtsTokenCount"] = json!(0);
        data["responseTokensDetails"][0]["tokenCount"] = json!(1);
        assert_eq!(cost(&data), None);
        assert_eq!(cost(&Value::Null), None);
    }
}
