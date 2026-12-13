mod reply;
#[cfg(test)]
mod tests;
mod transport;

use super::{Input, OPENING, Output, Reply};
use crate::openai::{Provider, contains_credential};
use serde_json::{Value, json};
use std::collections::VecDeque;

const INVALID: &str = "Choose a supported text model and connect its own key.";
const BAD_REPLY: &str =
    "The partner didn’t return a short, complete reply. Try a new conversation.";
const LOCAL: &str = "Use the local model without an API key.";
const CHANGED: &str = "Start a new conversation to change models.";
// Keep the latest complete turn even at the input and reply limits.
const HISTORY_BYTES: usize = 10_240;
const HISTORY_TURNS: usize = 6;
const OUTPUT_TOKENS: u32 = 192;

#[derive(Clone, Copy)]
enum Endpoint<'a> {
    Openai(&'a str),
    Openrouter {
        key: &'a str,
        provider: &'static str,
    },
    Ollama,
}

impl<'a> Endpoint<'a> {
    fn select(model: &str, key: Option<&'a str>) -> Result<Self, &'static str> {
        match model {
            "gpt-6-luna" => {
                let key = key.ok_or(INVALID)?;
                Provider::Openai.validate(key)?;
                Ok(Self::Openai(key))
            }
            "openai/gpt-6-luna" | "google/gemini-3.1-flash-lite" => {
                let key = key.ok_or(INVALID)?;
                Provider::Openrouter.validate(key)?;
                let provider = if model == "openai/gpt-6-luna" {
                    "openai"
                } else {
                    "google-vertex/global"
                };
                Ok(Self::Openrouter { key, provider })
            }
            "qwen3:4b" | "qwen2.5:1.5b" if key.is_none() => Ok(Self::Ollama),
            "qwen3:4b" | "qwen2.5:1.5b" => Err(LOCAL),
            _ => Err(INVALID),
        }
    }

    fn body(self, model: &str, instructions: &str, mut messages: Vec<Value>) -> Value {
        let instructions = format!(
            "{instructions}\nReturn only a short spoken reply in plain text. No formatting, role labels, or stage directions."
        );
        if matches!(self, Self::Openai(_)) {
            // Only the final answer from each turn is kept for follow-ups.
            for message in &mut messages {
                if message["role"] == "assistant" {
                    message["phase"] = json!("final_answer");
                }
            }
            return json!({
                "model":model, "instructions": instructions, "input":messages, "store":false,
                "prompt_cache_options":{"mode":"explicit"}, "reasoning":{"effort":"none"},
                "max_output_tokens":OUTPUT_TOKENS,
            });
        }
        messages.insert(0, json!({"role":"system","content": instructions}));
        if let Self::Openrouter { provider, .. } = self {
            let effort = if provider == "openai" {
                "none"
            } else {
                "minimal"
            };
            return json!({
                "model":model,"messages":messages,"stream":false,"max_tokens":OUTPUT_TOKENS,
                "provider":{"only":[provider],"allow_fallbacks":false,"data_collection":"deny"},
                "reasoning":{"effort":effort,"exclude":true},
            });
        }
        let mut body = json!({
            "model":model,"messages":messages,"stream":false,
            "options":{"num_predict":OUTPUT_TOKENS,"num_ctx":8192}
        });
        if model == "qwen3:4b" {
            body["think"] = json!(false);
        }
        body
    }
}

struct Session {
    model: String,
    client: reqwest::Client,
}

#[derive(Default)]
pub(super) struct Dialogue {
    session: Option<Session>,
    turns: VecDeque<(String, String)>,
    #[cfg(test)]
    mock: transport::Mock,
}

impl Dialogue {
    fn messages(&self, input: &str) -> Vec<Value> {
        let mut messages = Vec::with_capacity(2 * self.turns.len() + 2);
        for (question, answer) in &self.turns {
            messages.push(json!({"role":"user","content":question}));
            messages.push(json!({"role":"assistant","content":answer}));
        }
        messages.push(json!({"role":"user","content":input}));
        messages
    }

    fn remember(&mut self, input: &str, reply: &str) {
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
        model: &str,
        key: Option<&str>,
        instructions: &str,
        input: Input<'_>,
        output: &mut Output,
    ) -> Result<Reply, &'static str> {
        let endpoint = Endpoint::select(model, key)?;
        if self
            .session
            .as_ref()
            .is_some_and(|active| active.model != model)
        {
            return Err(CHANGED);
        }
        let words = match input {
            Input::Opening if self.session.is_none() => OPENING,
            Input::Opening => return Err("This conversation has already started."),
            Input::Text(text) => text.trim(),
            Input::Audio(_) => {
                return Err("Check the words before sending them to the text model.");
            }
        };
        for text in [instructions, words] {
            if text.is_empty() || text.len() > 8_192 || text.contains('\0') {
                return Err("Use a shorter scene or answer with at least one word.");
            }
            if contains_credential(text) || key.is_some_and(|k| text.contains(k)) {
                return Err("Remove the API key from your scene or answer before continuing.");
            }
        }
        let client = match &self.session {
            Some(active) => active.client.clone(),
            None => endpoint.client()?,
        };
        let body = endpoint.body(model, instructions, self.messages(words));
        let data = self.send(&client, endpoint, model, &body).await?;
        let reply = endpoint.parse(&data)?;
        output.caption(&reply.text)?;
        self.session.get_or_insert_with(|| Session {
            model: model.into(),
            client,
        });
        self.remember(words, &reply.text);
        Ok(reply)
    }
}
