use super::{BAD_REPLY, Reply, contains_credential};
use crate::conversation::output::Tokens;
use serde_json::Value;

fn final_answer(data: &Value) -> Result<&str, &'static str> {
    if data["status"] != "completed" || !data["incomplete_details"].is_null() {
        return Err(BAD_REPLY);
    }
    let mut text = None;
    for item in data["output"].as_array().ok_or(BAD_REPLY)? {
        if !item["status"].is_null() && item["status"] != "completed" {
            return Err(BAD_REPLY);
        }
        if item["type"] == "reasoning" {
            continue;
        }
        if item["type"] != "message" || item["role"] != "assistant" || text.is_some() {
            return Err(BAD_REPLY);
        }
        let [part] = item["content"].as_array().ok_or(BAD_REPLY)?.as_slice() else {
            return Err(BAD_REPLY);
        };
        if part["type"] != "output_text" {
            return Err(BAD_REPLY);
        }
        let words = part["text"].as_str().ok_or(BAD_REPLY)?;
        if item["phase"] == "commentary" {
            continue;
        }
        if !item["phase"].is_null() && item["phase"] != "final_answer" {
            return Err(BAD_REPLY);
        }
        text = Some(words);
    }
    text.ok_or(BAD_REPLY)
}

fn tokens(usage: &Value) -> Option<Tokens> {
    let mut tokens = Tokens::totals(usage)?;
    if let Some(details) = usage.get("input_tokens_details") {
        tokens.cached = u32::try_from(details["cached_tokens"].as_u64()?).ok()?;
    }
    (tokens.cached <= tokens.input).then_some(tokens)
}

fn cost(tokens: Tokens) -> Option<f64> {
    // Standard GPT-6 Luna rates per million tokens, with prompt caching disabled.
    (tokens.cached == 0)
        .then_some((f64::from(tokens.input) * 0.10 + f64::from(tokens.output) * 0.50) / 1_000_000.0)
}

fn plain(text: &str) -> Result<String, &'static str> {
    if text.len() > 4 * 420
        || text.chars().count() > 420
        || text
            .chars()
            .any(|c| c.is_control() && !matches!(c, '\n' | '\t' | '\r'))
        || text.contains(['<', '>', '[', ']', '`', '*', '#'])
        || text.contains("://")
        || text.contains(['\u{202a}', '\u{202b}', '\u{202d}', '\u{202e}'])
    {
        return Err(BAD_REPLY);
    }
    let words = text.split_whitespace().collect::<Vec<_>>();
    if words.is_empty() || words.len() > 70 {
        return Err(BAD_REPLY);
    }
    let clean = words.join(" ");
    let lower = clean.to_ascii_lowercase();
    if ["assistant:", "system:", "user:", "model:", "www."]
        .iter()
        .any(|p| lower.contains(p))
    {
        return Err(BAD_REPLY);
    }
    Ok(clean)
}

pub(super) fn parse(data: &Value, key: &str, feedback: bool) -> Result<Reply, &'static str> {
    if !data["error"].is_null() {
        return Err(BAD_REPLY);
    }
    let raw = final_answer(data)?;
    if raw.contains(key) || contains_credential(raw) {
        return Err(BAD_REPLY);
    }
    let tokens = tokens(&data["usage"]);
    Ok(Reply {
        text: if feedback { raw.into() } else { plain(raw)? },
        assessment: None,
        cost_usd: tokens.and_then(cost),
        tokens,
    })
}
