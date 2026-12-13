use crate::dictation;
use serde::Deserialize;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State, Wry};
use tauri_plugin_global_shortcut::{
    Builder, Code, GlobalShortcut, Modifiers, Shortcut, ShortcutState,
};

const FAILED: &str =
    "That shortcut couldn’t be registered. Try the other combination or use the menu.";
#[derive(Default)]
pub struct Binding(Mutex<Keys>);

#[derive(Default)]
struct Keys {
    registered: Option<Shortcut>,
    insert: Insertion,
    hold: bool,
    down: bool,
}

#[derive(Clone, Copy, Debug, Default, Eq, Ord, PartialEq, PartialOrd, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Insertion {
    #[default]
    Off,
    Final,
    Live,
}

impl Insertion {
    pub fn requested(insert: bool, live: Option<bool>) -> Self {
        match (insert, live) {
            (false, _) => Self::Off,
            (true, Some(true)) => Self::Live,
            _ => Self::Final,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Key {
    Off,
    Space,
    Letter,
}

impl Key {
    fn shortcut(&self) -> Option<Shortcut> {
        match self {
            Self::Off => None,
            Self::Space => Some(Shortcut::new(
                Some(Modifiers::CONTROL | Modifiers::SHIFT),
                Code::Space,
            )),
            Self::Letter => Some(Shortcut::new(
                Some(Modifiers::CONTROL | Modifiers::ALT),
                Code::KeyD,
            )),
        }
    }
}

impl Keys {
    fn action(&mut self, key: Shortcut, pressed: bool) -> Option<&'static str> {
        if Some(key) != self.registered || pressed == self.down {
            return None;
        }
        self.down = pressed;
        match (self.hold, pressed) {
            (true, true) => Some("dictate-hold"),
            (true, false) => Some("dictation-release"),
            (false, true) => Some("dictate"),
            _ => None,
        }
    }
}

pub fn install(app: &AppHandle) {
    #[cfg(target_os = "linux")]
    if std::env::var_os("WAYLAND_DISPLAY").is_some()
        || std::env::var_os("DISPLAY").is_none()
        || std::env::var("XDG_SESSION_TYPE").is_ok_and(|s| s.eq_ignore_ascii_case("wayland"))
    {
        return;
    }
    let plugin = Builder::new()
        .with_handler(|app: &AppHandle, key, event| {
            let action = app
                .state::<Binding>()
                .0
                .try_lock()
                .ok()
                .and_then(|mut keys| keys.action(*key, event.state == ShortcutState::Pressed));
            if let Some(action) = action {
                let _ = dictation::trigger(app, action);
            }
        })
        .build();
    if app.plugin(plugin).is_err() {
        eprintln!("Global shortcuts unavailable. In-app dictation is still available.");
    }
}

pub fn enabled(app: &AppHandle) -> bool {
    app.state::<Binding>()
        .0
        .try_lock()
        .is_ok_and(|keys| keys.registered.is_some())
}

pub fn insertion(app: &AppHandle) -> Insertion {
    app.state::<Binding>()
        .0
        .try_lock()
        .map_or(Insertion::Off, |keys| keys.insert)
}

#[tauri::command]
pub async fn configure_shortcut(
    app: AppHandle,
    binding: State<'_, Binding>,
    key: Key,
    hold: bool,
    insert: bool,
    live: Option<bool>,
) -> Result<bool, &'static str> {
    let plugin = app.try_state::<GlobalShortcut<Wry>>();
    let requested = key.shortcut();
    let mut keys = binding.0.lock().map_err(|_| FAILED)?;
    let current = keys.registered;
    if current != requested {
        let Some(plugin) = &plugin else {
            return Ok(false);
        };
        if let Some(next) = requested {
            plugin.register(next).map_err(|_| FAILED)?;
        }
        if let Some(old) = current
            && plugin.unregister(old).is_err()
        {
            if let Some(next) = requested {
                let _ = plugin.unregister(next);
            }
            return Err(FAILED);
        }
    }
    *keys = Keys {
        registered: requested,
        insert: Insertion::requested(insert, live),
        hold,
        down: false,
    };
    Ok(plugin.is_some())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn holds_ignore_repeat_and_unregistered_keys() {
        let a = Key::Space.shortcut().unwrap();
        let b = Key::Letter.shortcut().unwrap();
        let mut keys = Keys {
            registered: Some(a),
            insert: Insertion::Off,
            hold: true,
            down: false,
        };
        assert_eq!(keys.action(b, true), None);
        assert_eq!(keys.action(a, true), Some("dictate-hold"));
        assert_eq!(keys.action(a, true), None);
        assert_eq!(keys.action(a, false), Some("dictation-release"));
        assert_eq!(keys.action(a, false), None);
        keys.hold = false;
        assert_eq!(keys.action(a, true), Some("dictate"));
        assert_eq!(keys.action(a, false), None);
        assert!(serde_json::from_str::<Key>("\"Cmd+Q\"").is_err());
    }
}
