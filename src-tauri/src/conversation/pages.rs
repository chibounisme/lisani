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
}
