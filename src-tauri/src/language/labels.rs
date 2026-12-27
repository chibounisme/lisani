use super::Language;
use serde::Deserialize;
use std::sync::LazyLock;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Labels {
    pub app_name: String,
    pub menu: Menu,
    pub key_prompt: KeyPrompt,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Menu {
    pub open: String,
    pub about: String,
    pub settings: String,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub services: String,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub hide: String,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub hide_others: String,
    pub quit: String,
    pub file: String,
    pub new_practice: String,
    pub close_window: String,
    pub edit: String,
    pub undo: String,
    pub redo: String,
    pub cut: String,
    pub copy: String,
    pub paste: String,
    pub select_all: String,
    pub view: String,
    pub toggle_sidebar: String,
    pub practice: String,
    pub breathing: String,
    pub history: String,
    pub stats: String,
    pub usage: String,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub fullscreen: String,
    pub window: String,
    pub minimize: String,
    pub maximize: String,
    pub help: String,
    pub shortcuts: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KeyPrompt {
    pub add: KeyAction,
    pub replace: KeyAction,
    #[cfg_attr(windows, allow(dead_code))]
    pub cancel: String,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub placeholder: String,
    #[cfg_attr(not(windows), allow(dead_code))]
    pub instruction: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KeyAction {
    pub title: String,
    pub detail: String,
    #[cfg_attr(windows, allow(dead_code))]
    pub confirm: String,
}

impl Language {
    pub fn labels(self) -> &'static Labels {
        static EN: LazyLock<Labels> = LazyLock::new(|| {
            serde_json::from_str(include_str!("../../../src/i18n/locales/en/native.json"))
                .expect("Invalid English native labels")
        });
        static AR: LazyLock<Labels> = LazyLock::new(|| {
            serde_json::from_str(include_str!("../../../src/i18n/locales/ar/native.json"))
                .expect("Invalid Arabic native labels")
        });
        match self {
            Self::En => &EN,
            Self::Ar => &AR,
        }
    }
}

#[test]
fn both_languages_load_their_native_labels() {
    let en = Language::En.labels();
    let ar = Language::Ar.labels();
    assert_eq!(en.menu.practice, "Practice");
    assert_eq!(ar.menu.practice, "التدريب");
    assert_eq!(en.menu.open, "Open Lisani");
    assert_eq!(ar.menu.open, "فتح لساني");
}
