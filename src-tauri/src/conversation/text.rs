mod archive;
mod reply;
#[cfg(test)]
mod tests;
mod transport;

use super::{Input, OPENING, Output, Reply, feedback};
use crate::openai::{contains_credential, validate_key};
use serde_json::{Value, json};
use std::collections::VecDeque;

pub(super) const MODEL: &str = "gpt-6-luna";
const BAD_REPLY: &str =
    "The partner didn’t return a short, complete reply. Try a new conversation.";
// Keep the latest complete turn even at the input and reply limits.
const HISTORY_BYTES: usize = 10_240;
const HISTORY_TURNS: usize = 6;
const OUTPUT_TOKENS: u32 = 192;

#[derive(Default)]
pub(super) struct Dialogue {
    client: Option<reqwest::Client>,
    archive: archive::Archive,
    turns: VecDeque<(String, String)>,
    #[cfg(test)]
    mock: transport::Mock,
}

impl Dialogue {
    fn recent(&self, input: &str) -> Value {
        let mut messages = Vec::with_capacity(2 * self.turns.len() + 1);
        for (question, answer) in &self.turns {
            messages.push(json!({"role":"user","content":question}));
            messages.push(json!({"role":"assistant","content":answer,"phase":"final_answer"}));
        }
        messages.push(json!({"role":"user","content":input}));
        Value::Array(messages)
    }

    fn remember(&mut self, input: &str, reply: &str) {
        self.archive.push(input, reply);
        self.turns.push_back((input.into(), reply.into()));
        while self.turns.len() > HISTORY_TURNS
            || self
                .turns
                .iter()
                .map(|(a, b)| a.len() + b.len())
                .sum::<usize>()
                > HISTORY_BYTES
        {
            self.turns.pop_front();
        }
    }

    pub(super) async fn respond(
        &mut self,
        key: &str,
        instructions: &str,
        input: Input<'_>,
        output: &mut Output,
    ) -> Result<Reply, &'static str> {
        validate_key(key)?;
        let mut body = json!({
            "model":MODEL, "store":false, "truncation":"disabled",
            "prompt_cache_options":{"mode":"explicit"}, "reasoning":{"effort":"none"},
        });
        let words = match input {
            Input::Opening if self.client.is_none() => Some(OPENING),
            Input::Opening => return Err("This conversation has already started."),
            Input::Text(text) => Some(text.trim()),
            Input::Feedback {
                prompt,
                answers,
                scene,
            } => {
                let turns = self.archive.dialogue(answers)?;
                let data = json!({"scene":scene,"turns":turns}).to_string();
                if contains_credential(&data) || data.contains(key) {
                    return Err("Remove the API key from your scene or answer before continuing.");
                }
                body["instructions"] = json!(prompt);
                body["input"] = json!([{"role":"user","content":data}]);
                body["text"] = json!({"format":feedback::format(answers)});
                body["max_output_tokens"] = json!(1024);
                None
            }
            Input::Audio(_) => {
                return Err("Check the words before sending them to the text model.");
            }
        };
        if let Some(words) = words {
            for text in [instructions, words] {
                if text.is_empty() || text.len() > 8_192 || text.contains('\0') {
                    return Err("Use a shorter scene or answer with at least one word.");
                }
                if contains_credential(text) || text.contains(key) {
                    return Err("Remove the API key from your scene or answer before continuing.");
                }
            }
            body["instructions"] = json!(format!(
                "{instructions}\nReturn only a short spoken reply in plain text. No formatting, role labels, or stage directions."
            ));
            body["input"] = self.recent(words);
            body["max_output_tokens"] = json!(OUTPUT_TOKENS);
        }
        let client = match &self.client {
            Some(client) => client.clone(),
            None => transport::client()?,
        };
        let data = self.send(&client, key, &body).await?;
        let reply = reply::parse(&data, key, words.is_none())?;
        if let Some(words) = words {
            output.caption(&reply.text)?;
            self.client.get_or_insert(client);
            self.remember(words, &reply.text);
        }
        Ok(reply)
    }
}
