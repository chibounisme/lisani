use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Page {
    Openai,
    OpenaiUsage,
    OpenaiPricing,
}

impl Page {
    fn url(self) -> &'static str {
        match self {
            Self::Openai => "https://platform.openai.com/api-keys",
            Self::OpenaiUsage => "https://platform.openai.com/usage",
            Self::OpenaiPricing => "https://developers.openai.com/api/docs/pricing",
        }
    }
}

#[tauri::command]
pub async fn open_provider_page(page: Page) -> Result<(), &'static str> {
    tauri::async_runtime::spawn_blocking(move || open::that(page.url()))
        .await
        .ok()
        .and_then(Result::ok)
        .ok_or("Can’t open the OpenAI page. Check your default browser.")
}

#[test]
fn only_fixed_provider_pages_can_be_opened() {
    assert_eq!(
        serde_json::from_str::<Page>(r#""openai""#).unwrap().url(),
        "https://platform.openai.com/api-keys"
    );
    assert_eq!(
        serde_json::from_str::<Page>(r#""openaiUsage""#)
            .unwrap()
            .url(),
        "https://platform.openai.com/usage"
    );
    assert_eq!(
        serde_json::from_str::<Page>(r#""openaiPricing""#)
            .unwrap()
            .url(),
        "https://developers.openai.com/api/docs/pricing"
    );
    for page in [
        "https://example.invalid",
        "gemini",
        "geminiTerms",
        "geminiUsage",
        "openrouter",
        "openrouterUsage",
    ] {
        assert!(serde_json::from_value::<Page>(serde_json::json!(page)).is_err());
    }
}
