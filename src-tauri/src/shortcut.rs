use crate::dictation;
use serde::Deserialize;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, Wry};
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
    consent: Option<Consent>,
    hold: bool,
    down: bool,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct Consent {
    pub insertion: Insertion,
    pub review: bool,
}

impl Consent {
    pub fn restrict(&mut self, current: Self) {
        self.insertion = self.insertion.min(current.insertion);
        self.review &= current.review;
    }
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
    fn configure(
        &mut self,
        key: Key,
        hold: bool,
        consent: Option<Consent>,
        bind: impl Fn(Shortcut, bool) -> Result<(), &'static str>,
    ) -> Result<bool, &'static str> {
        let next = consent.and_then(|_| key.shortcut());
        if self.registered != next {
            if let Some(key) = next {
                bind(key, true)?;
            }
            if let Some(old) = self.registered
                && bind(old, false).is_err()
            {
                if consent.is_none() {
                    // Keep the binding for a retry, but revoke its power to start recording.
                    self.consent = None;
                    let release = self.hold && self.down;
                    self.down = false;
                    eprintln!("Dictation is off. Restart Lisani to release its shortcut.");
                    return Ok(release);
                }
                if let Some(key) = next {
                    let _ = bind(key, false);
                }
                return Err(FAILED);
            }
        }
        let changed = next != self.registered || self.hold != hold;
        let release = changed && self.hold && self.down;
        self.registered = next;
        self.consent = consent;
        self.hold = hold;
        self.down &= !changed;
        Ok(release)
    }

    fn action(&mut self, key: Shortcut, pressed: bool) -> Option<&'static str> {
        if self.consent.is_none() || Some(key) != self.registered || pressed == self.down {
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
    if cfg!(feature = "smoke") {
        return;
    }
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
        eprintln!("Global shortcuts unavailable. Use dictation from the menu.");
    }
}

pub fn enabled(app: &AppHandle) -> bool {
    consent(app).is_some()
}

pub(crate) fn consent(app: &AppHandle) -> Option<Consent> {
    app.state::<Binding>().0.try_lock().ok()?.consent
}

#[tauri::command]
pub async fn configure_shortcut(
    app: AppHandle,
    key: Key,
    hold: bool,
    insert: bool,
    live: Option<bool>,
    enabled: bool,
    review: bool,
) -> Result<bool, &'static str> {
    let plugin = app.try_state::<GlobalShortcut<Wry>>();
    let key = if plugin.is_some() { key } else { Key::Off };
    let consent = enabled.then_some(Consent {
        insertion: Insertion::requested(insert, live),
        review,
    });
    let release = app
        .state::<Binding>()
        .0
        .lock()
        .map_err(|_| FAILED)?
        .configure(key, hold, consent, |key, register| {
            let plugin = plugin.as_ref().ok_or(FAILED)?;
            if register {
                plugin.register(key)
            } else {
                plugin.unregister(key)
            }
            .map_err(|_| FAILED)
        })?;
    dictation::configured(&app, consent);
    if release {
        // Unregistering a held key removes its release event.
        let _ = dictation::trigger(&app, "dictation-release");
    }
    Ok(plugin.is_some())
}

#[cfg(test)]
mod tests;
