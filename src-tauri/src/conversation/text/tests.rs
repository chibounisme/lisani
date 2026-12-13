mod limits;

use super::*;
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;

const LUNA: &str = "gpt-6-luna";
const SCENE: &str = "Play a receptionist making an appointment.";
const PROMPT: &str = "Does Tuesday work?";

fn key() -> String {
    format!("sk-proj-{}", "fiction".repeat(3))
}

fn router_key() -> String {
    format!("sk-or-v1-{}", "fiction".repeat(3))
}

fn response(text: &str) -> Value {
    json!({
        "status":"completed", "usage":{"input_tokens":200,"output_tokens":20,"total_tokens":220},
        "output":[{"type":"reasoning"}, {"type":"message","status":"completed","role":"assistant",
            "content":[{"type":"output_text","text":text}]}]
    })
}

fn chat(text: &str) -> Value {
    json!({"role":"assistant","content":text})
}

fn body(request: &reqwest::Request) -> Value {
    serde_json::from_slice(request.body().unwrap().as_bytes().unwrap()).unwrap()
}

impl Dialogue {
    fn queue(&mut self, data: Value) {
        self.mock
            .replies
            .push_back((200, serde_json::to_vec(&data).unwrap()));
    }

    async fn luna(&mut self, input: Input<'_>) -> Result<Reply, &'static str> {
        self.respond(LUNA, Some(&key()), SCENE, input, &mut Output::test())
            .await
    }
}

#[tokio::test]
async fn openai_keeps_corrections_and_negatives_verbatim_and_emits_the_complete_caption_once() {
    let mut dialogue = Dialogue::default();
    let captions = Arc::new(Mutex::new(Vec::new()));
    let sent = captions.clone();
    let mut output = Output::new(Channel::new(move |message| {
        sent.lock()
            .unwrap()
            .push(message.deserialize::<Value>().unwrap());
        Ok(())
    }));
    dialogue.queue(response("  Does\nTuesday work?  "));
    let reply = dialogue
        .respond(LUNA, Some(&key()), SCENE, Input::Opening, &mut output)
        .await
        .unwrap();
    assert_eq!(reply.text, PROMPT);
    assert_eq!(reply.cost_usd, Some(0.00003));
    assert_eq!(
        *captions.lock().unwrap(),
        [json!({"kind":"caption","text":PROMPT})]
    );
    let request = &dialogue.mock.requests[0];
    assert_eq!(
        request.url().as_str(),
        "https://api.openai.com/v1/responses"
    );
    assert!(request.headers()["authorization"].is_sensitive());
    let first = body(request);
    assert_eq!(first["model"], LUNA);
    assert_eq!(first["store"], false);
    assert_eq!(first["prompt_cache_options"], json!({"mode":"explicit"}));
    assert_eq!(first["reasoning"]["effort"], "none");
    assert!(first["previous_response_id"].is_null());
    assert!(first["tools"].is_null());
    assert!(!first.to_string().contains(&key()));

    let words = "Tuesday works. Actually, I can’t do Tuesday. Can we do Thursday?";
    dialogue.queue(response("What time on Thursday?"));
    dialogue.luna(Input::Text(words)).await.unwrap();
    let second = body(&dialogue.mock.requests[1]);
    assert_eq!(
        second["input"],
        json!([
            {"role":"user","content":OPENING},
            {"role":"assistant","content":PROMPT,"phase":"final_answer"},
            {"role":"user","content":words}
        ])
    );
}

#[tokio::test]
async fn luna_only_speaks_the_final_answer_and_keeps_its_phase_in_context() {
    let mut dialogue = Dialogue::default();
    let mut first = response(PROMPT);
    let mut aside = response("Checking the calendar.")["output"][1].clone();
    aside["phase"] = json!("commentary");
    first["output"][1]["phase"] = json!("final_answer");
    first["output"].as_array_mut().unwrap().insert(1, aside);
    dialogue.queue(first);
    assert_eq!(dialogue.luna(Input::Opening).await.unwrap().text, PROMPT);
    dialogue.queue(response("What about Thursday?"));
    dialogue.luna(Input::Text("Not Tuesday.")).await.unwrap();
    let next = body(&dialogue.mock.requests[1]);
    assert_eq!(next["input"].as_array().unwrap().len(), 3);
    assert_eq!(
        next["input"][1],
        json!({"role":"assistant","content":PROMPT,"phase":"final_answer"})
    );
    let mut partial = response(PROMPT);
    partial["output"][1]["phase"] = json!("commentary");
    dialogue.queue(partial);
    assert!(dialogue.luna(Input::Text("When?")).await.is_err());
    assert_eq!(dialogue.turns.len(), 2);
}

#[test]
fn a_linked_provider_can_charge_outside_openrouter() {
    let secret = router_key();
    let route = Endpoint::select("openai/gpt-6-luna", Some(&secret)).unwrap();
    let response = json!({
        "choices":[{"message":chat(PROMPT),"finish_reason":"stop"}],
        "usage":{"cost":0,"is_byok":true,"cost_details":{"upstream_inference_cost":0.002}}
    });
    assert_eq!(route.parse(&response).unwrap().cost_usd, None);
}

#[tokio::test]
async fn openrouter_pins_the_disclosed_provider_and_uses_its_reported_charge() {
    for (model, provider) in [
        ("openai/gpt-6-luna", "openai"),
        ("google/gemini-3.1-flash-lite", "google-vertex/global"),
    ] {
        let mut dialogue = Dialogue::default();
        dialogue.queue(json!({
            "choices":[{"message":chat(PROMPT),"finish_reason":"stop"}],
            "usage":{"cost":0.00008}
        }));
        let reply = dialogue
            .respond(
                model,
                Some(&router_key()),
                SCENE,
                Input::Opening,
                &mut Output::test(),
            )
            .await
            .unwrap();
        assert_eq!(reply.cost_usd, Some(0.00008));
        let request = &dialogue.mock.requests[0];
        assert_eq!(
            request.url().as_str(),
            "https://openrouter.ai/api/v1/chat/completions"
        );
        assert!(request.headers()["authorization"].is_sensitive());
        let data = body(request);
        assert_eq!(data["model"], model);
        assert_eq!(
            data["provider"],
            json!({"only":[provider],"data_collection":"deny","allow_fallbacks":false})
        );
        assert_eq!(data["messages"][0]["role"], "system");
        assert_eq!(data["messages"][1]["content"], OPENING);
        assert!(data["tools"].is_null());
        assert!(!data.to_string().contains(&router_key()));
    }
}

#[tokio::test]
async fn ollama_checks_the_server_and_model_before_sending_words_on_every_turn() {
    for model in ["qwen3:4b-instruct", "qwen2.5:1.5b"] {
        let mut dialogue = Dialogue::default();
        dialogue.queue(json!({"cloud":{"disabled":true}}));
        dialogue.queue(json!({"details":{"format":"gguf"},"capabilities":["completion"]}));
        dialogue.queue(json!({"done":true,"done_reason":"stop","message":chat(PROMPT)}));
        let reply = dialogue
            .respond(model, None, SCENE, Input::Opening, &mut Output::test())
            .await
            .unwrap();
        assert_eq!(reply.cost_usd, Some(0.0));
        assert_eq!(reply.text, PROMPT);
        let requests = &dialogue.mock.requests;
        assert_eq!(requests.len(), 3);
        for (request, path) in requests.iter().zip(["status", "show", "chat"]) {
            assert_eq!(
                request.url().as_str(),
                format!("http://127.0.0.1:11434/api/{path}")
            );
            assert!(request.headers().get("authorization").is_none());
        }
        assert!(requests[0].body().is_none());
        assert_eq!(body(&requests[1]), json!({"model":model}));
        let chat = body(&requests[2]);
        assert_eq!(chat["stream"], false);
        assert_eq!(chat["model"], model);
        assert_eq!(chat["options"]["temperature"], 0.25);
        assert!(chat["tools"].is_null());
        assert!(
            chat["messages"][0]["content"]
                .as_str()
                .unwrap()
                .contains(SCENE)
        );
        assert!(chat["think"].is_null());
        dialogue.queue(json!({"cloud":{"disabled":false}}));
        assert!(
            dialogue
                .respond(
                    model,
                    None,
                    SCENE,
                    Input::Text("Actually, Thursday."),
                    &mut Output::test()
                )
                .await
                .is_err()
        );
        assert_eq!(dialogue.mock.requests.len(), 4);
        assert!(dialogue.mock.requests[3].body().is_none());
        assert_eq!(dialogue.turns.len(), 1);
    }
}
