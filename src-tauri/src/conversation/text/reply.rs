use super::{BAD_REPLY, Endpoint, Reply, contains_credential};
use serde_json::Value;

fn only(items: &Value) -> Result<&Value, &'static str> {
    match items.as_array().map(Vec::as_slice) {
        Some([item]) => Ok(item),
        _ => Err(BAD_REPLY),
    }
}

fn openai(data: &Value) -> Result<&str, &'static str> {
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
        let part = only(&item["content"])?;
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

fn chat(message: &Value) -> Result<&str, &'static str> {
    if message["role"] != "assistant"
        || !message["refusal"].is_null()
        || !message["function_call"].is_null()
        || !(message["tool_calls"].is_null()
            || message["tool_calls"].as_array().is_some_and(Vec::is_empty))
    {
        return Err(BAD_REPLY);
    }
    message["content"].as_str().ok_or(BAD_REPLY)
}

fn openai_cost(usage: &Value) -> Option<f64> {
    let count = |field: &str| u32::try_from(usage[field].as_u64()?).ok();
    let input = count("input_tokens")?;
    let output = count("output_tokens")?;
    if let Some(total) = usage.get("total_tokens")
        && total.as_u64()? != u64::from(input.checked_add(output)?)
    {
        return None;
    }
    // Standard GPT-6 Luna rates per million tokens, with prompt caching disabled.
    Some((f64::from(input) * 0.10 + f64::from(output) * 0.50) / 1_000_000.0)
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
        || contains_credential(text)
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

impl Endpoint<'_> {
    pub(super) fn parse(self, data: &Value) -> Result<Reply, &'static str> {
        if !data["error"].is_null() {
            return Err(BAD_REPLY);
        }
        let (raw, cost_usd) = match self {
            Self::Openai(_) => (openai(data)?, openai_cost(&data["usage"])),
            Self::Openrouter { .. } => {
                let choice = only(&data["choices"])?;
                if choice["finish_reason"] != "stop" || !choice["error"].is_null() {
                    return Err(BAD_REPLY);
                }
                let usage = &data["usage"];
                let cost = usage["cost"]
                    .as_f64()
                    .filter(|_| usage["is_byok"] != true)
                    .filter(|cost| cost.is_finite() && *cost >= 0.0);
                (chat(&choice["message"])?, cost)
            }
            Self::Ollama => {
                if data["done"] != true
                    || data["done_reason"] != "stop"
                    || !super::transport::local(data)
                {
                    return Err(BAD_REPLY);
                }
                (chat(&data["message"])?, Some(0.0))
            }
        };
        if let Self::Openai(key) | Self::Openrouter { key, .. } = self
            && raw.contains(key)
        {
            return Err(BAD_REPLY);
        }
        Ok(Reply {
            text: plain(raw)?,
            cost_usd,
        })
    }
}
