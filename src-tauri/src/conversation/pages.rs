use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Page {
    Openai,
    OpenaiUsage,
    Gemini,
    GeminiTerms,
    Openrouter,
    OpenrouterUsage,
    GeminiUsage,
    LocalLicense,
    Ollama,
    OllamaPrivacy,
    Pocket,
    Kokoro,
}

impl Page {
    fn url(self) -> &'static str {
        match self {
            Self::Openai => "https://platform.openai.com/api-keys",
            Self::OpenaiUsage => "https://platform.openai.com/usage",
            Self::Gemini => "https://aistudio.google.com/apikey",
            Self::GeminiTerms => "https://ai.google.dev/gemini-api/terms",
            Self::Openrouter => "https://openrouter.ai/settings/keys",
            Self::OpenrouterUsage => "https://openrouter.ai/activity",
            Self::GeminiUsage => "https://aistudio.google.com/usage",
            Self::LocalLicense => {
                "https://huggingface.co/LiquidAI/LFM3-Audio-2B-GGUF/blob/16545e15b5d3a32fb419bc7a35a5874eff7ff830/LICENSE"
            }
            Self::Pocket => "https://github.com/kyutai-labs/pocket-tts/releases/tag/v4.0.1",
            Self::Kokoro => "https://github.com/remsky/Kokoro-FastAPI/tree/v0.10.0#readme",
            Self::Ollama => "https://ollama.com/download",
            Self::OllamaPrivacy => {
                "https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features"
            }
        }
    }
}

#[tauri::command]
pub async fn open_provider_page(page: Page) -> Result<(), &'static str> {
    tauri::async_runtime::spawn_blocking(move || open::that(page.url()))
        .await
        .ok()
        .and_then(Result::ok)
        .ok_or("Can’t open the provider page. Check your default browser.")
}

#[test]
fn only_fixed_provider_pages_can_be_opened() {
    assert_eq!(
        serde_json::from_str::<Page>(r#""openai""#).unwrap().url(),
        "https://platform.openai.com/api-keys"
    );
    assert!(serde_json::from_str::<Page>(r#""https://example.invalid""#).is_err());
    assert_eq!(
        serde_json::from_str::<Page>(r#""ollamaPrivacy""#)
            .unwrap()
            .url(),
        "https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features"
    );
}
