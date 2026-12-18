mod archive;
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
        self.respond(&key(), SCENE, input, &mut Output::test())
            .await
    }
}

#[tokio::test]
async fn openai_keeps_corrections_and_negatives_verbatim_and_emits_the_complete_caption_once() {
    let mut dialogue = Dialogue::default();
    let captions = Arc::new(Mutex::new(Vec::new()));
    let sent = captions.clone();
    let mut output = Output::new(Some(Channel::new(move |message| {
        sent.lock()
            .unwrap()
            .push(message.deserialize::<Value>().unwrap());
        Ok(())
    })));
    dialogue.queue(response("  Does\nTuesday work?  "));
    let reply = dialogue
        .respond(&key(), SCENE, Input::Opening, &mut output)
        .await
        .unwrap();
    assert_eq!(reply.text, PROMPT);
    assert_eq!(reply.cost_usd, Some(0.00003));
    assert_eq!(
        json!(reply.tokens),
        json!({"input":200, "output":20, "cached":0, "audioInput":0, "audioOutput":0})
    );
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
async fn feedback_uses_the_same_text_partner_and_preserves_the_latest_correction() {
    let partner = crate::conversation::tests::partner();
    let prompt = feedback::prompt("English", 1);
    let tip = "Try explaining the condition that determines the release date.";
    let mut dialogue = Dialogue::default();
    let words = "I can publish it. No, I can’t publish it.";
    for (input, text) in [
        (Input::Opening, "Can you publish it?"),
        (Input::Text(words), "What is blocking this?"),
        (
            Input::Feedback {
                prompt: prompt.clone(),
                scene: json!(&partner.scene),
                answers: 1,
            },
            tip,
        ),
    ] {
        dialogue.queue(response(text));
        let reply = dialogue
            .respond(&key(), SCENE, input, &mut Output::new(None))
            .await
            .unwrap();
        assert_eq!(reply.text, text);
    }
    assert_eq!(dialogue.mock.requests.len(), 3);
    let data = body(&dialogue.mock.requests[2]);
    assert_eq!(data["model"], LUNA);
    assert!(data["instructions"].as_str().unwrap().starts_with(&prompt));
    let input: Value = serde_json::from_str(data["input"][0]["content"].as_str().unwrap()).unwrap();
    assert_eq!(input["scene"], json!(partner.scene));
    let turns = &input["turns"];
    assert_eq!(turns[1]["text"], words);
    assert_eq!(turns[1]["role"], "speaker");
    assert_eq!(data["text"]["format"]["strict"], true);
    assert_eq!(data["truncation"], "disabled");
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
