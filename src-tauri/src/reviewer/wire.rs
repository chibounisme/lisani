mod errors;
mod exchange;
use exchange::{Exchange, replay};

use super::{
    AUTH, FAILED, Request, UNUSABLE, billing::Ledger, media, prompt, report, request::Coverage,
    video::Video,
};
use crate::openai;
use reqwest::{Client, StatusCode};
use serde_json::{Value, json};
use std::time::Duration;
use tauri::AppHandle;

const OPENAI: &str = "https://api.openai.com/v1/responses";
const ROUNDS: usize = 4;

fn client() -> Result<Client, &'static str> {
    Client::builder()
        .https_only(true)
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|_| FAILED)
}

fn post(client: &Client, key: &str, body: &Value) -> Result<reqwest::Request, &'static str> {
    client
        .post(OPENAI)
        .bearer_auth(key)
        .json(body)
        .build()
        .map_err(|_| FAILED)
}

async fn send(client: &Client, post: reqwest::Request) -> Result<Value, &'static str> {
    let mut response = client.execute(post).await.map_err(|_| FAILED)?;
    let status = response.status();
    let ok = status == StatusCode::OK;
    let limit = if ok { 4 * 1024 * 1024 } else { 64 * 1024 };
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| {
        if ok {
            FAILED
        } else {
            errors::classify(status, &Value::Null)
        }
    })? {
        if bytes.len() + chunk.len() > limit {
            return Err(errors::classify(status, &Value::Null));
        }
        bytes.extend_from_slice(&chunk);
    }
    let body: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    if !ok
        || body.is_null()
        || (!body["error"].is_null() && (body["id"].is_null() || body["model"].is_null()))
    {
        return Err(errors::classify(status, &body));
    }
    Ok(body)
}

fn result(
    req: &Request,
    text: &str,
    mic: &media::Microphone,
    video: &Video,
) -> Result<Value, &'static str> {
    let mut report = report::validate(req, text, &mic.ranges, video)?;
    report["audioRanges"] = json!(mic.ranges);
    report["complete"] = json!(req.complete);
    Ok(report)
}

fn camera_round(body: &mut Value, round: usize, exchange: &Exchange, video: &Video) -> bool {
    let remaining = exchange.remaining();
    if round + 1 < ROUNDS && remaining > 0 && !video.exhausted() {
        body["max_tool_calls"] = json!(remaining);
        return true;
    }
    // Keep the tool declaration for replay, reserving the last request for the report.
    if let Some(object) = body.as_object_mut() {
        object.remove("max_tool_calls");
    }
    body["tool_choice"] = json!("none");
    false
}

pub(super) async fn review(
    app: &AppHandle,
    req: &mut Request,
    coverage: &Coverage,
    meta: &Value,
) -> Result<Value, &'static str> {
    let mut mic = media::read(app, req, coverage).await?;
    req.complete = coverage.complete(req, &mic.ranges);
    let mut body = prompt::build(req, &mut mic)?;
    let mut video = Video::default();
    if cfg!(feature = "smoke") {
        let verdict = json!({"rating":"insufficient","turnId":"","quote":"","evidenceId":"","evidenceQuote":"","reason":""});
        let sample = json!({"goal":verdict,"clarity":verdict,"relevance":verdict,
            "language":"Unknown","findings":[]});
        return result(req, &sample.to_string(), &mic, &video);
    }
    let mut billing = Ledger::new(req.usage_id, req.model);
    let mut exchange = Exchange::default();
    let client = client()?;
    for round in 0..ROUNDS {
        let allow_camera = req.video && camera_round(&mut body, round, &exchange, &video);
        let key = openai::conversation_key(app, req.revision, true).map_err(|_| AUTH)?;
        let request = post(&client, &key, &body)?;
        drop(key);
        req.recheck(app, meta).await?;
        let row = billing.reserve(app).await;
        openai::check_conversation_key(app, req.revision).map_err(|_| AUTH)?;
        let mut response = send(&client, request).await?;
        if !exchange.accept(req.model, &response) {
            return Err(UNUSABLE);
        }
        billing.finish(app, row, &response).await;
        if let Some(text) = exchange.next(allow_camera, &response)? {
            return result(req, &text, &mic, &video);
        }
        let mut results = Vec::new();
        for item in response["output"].as_array().ok_or(UNUSABLE)? {
            if matches!(
                item["type"].as_str(),
                Some("video_metadata_call" | "video_read_call")
            ) {
                results.push(video.output(app, req, item).await?);
            }
        }
        replay(&mut body, &mut response, results)?;
    }
    Err(UNUSABLE)
}

#[cfg(test)]
mod tests;
