use super::{CANCELLED, CHANGED, Credentials, INVALID, Secret, Source, Storage, validate};
use objc2::{MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn, NSApplication, NSSecureTextField};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSString};
use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};
use std::cell::Cell;
use zeroize::Zeroizing;

const SERVICE: &str = "app.lisani.desktop.openai";
const ACCOUNT: &str = "OpenAI project key";
const NOT_FOUND: i32 = -25300;

thread_local! {
    static PROMPT: Cell<Option<u32>> = const { Cell::new(None) };
}

pub(super) fn cancel_prompt<R: tauri::Runtime>(app: &tauri::AppHandle<R>, revision: u32) {
    let _ = app.run_on_main_thread(move || {
        if PROMPT.get() == Some(revision)
            && let Some(main) = MainThreadMarker::new()
        {
            NSApplication::sharedApplication(main).stopModal();
        }
    });
}

fn prompt(save: bool, revision: u32) -> Result<Secret, &'static str> {
    let main = MainThreadMarker::new().ok_or("Reopen Settings to enter your key.")?;
    let alert = NSAlert::new(main);
    alert.setMessageText(&NSString::from_str("Enter your OpenAI API key"));
    alert.setInformativeText(&NSString::from_str(if save {
        "This replaces Lisani’s saved key in macOS Keychain. Nothing is sent to OpenAI yet."
    } else {
        "Lisani keeps this key in memory until you quit or forget it. Your saved key stays unchanged."
    }));
    let field = NSSecureTextField::initWithFrame(
        NSSecureTextField::alloc(main),
        NSRect::new(NSPoint::new(0., 0.), NSSize::new(310., 25.)),
    );
    field.setPlaceholderString(Some(&NSString::from_str("OpenAI project key")));
    alert.setAccessoryView(Some(&field));
    alert.window().setInitialFirstResponder(Some(&field));
    alert.addButtonWithTitle(&NSString::from_str(if save {
        "Save in Keychain"
    } else {
        "Use key"
    }));
    alert.addButtonWithTitle(&NSString::from_str("Cancel"));
    PROMPT.set(Some(revision));
    let accepted = alert.runModal() == NSAlertFirstButtonReturn;
    PROMPT.set(None);
    let value = accepted.then(|| Secret::new(field.stringValue().to_string()));
    field.setStringValue(&NSString::from_str(""));
    validate(value.ok_or(CANCELLED)?)
}

pub(super) fn choose(
    source: Source,
    state: &Credentials,
    revision: u32,
) -> Result<(Storage, Secret), &'static str> {
    match source {
        Source::Session => Ok((Storage::Session, prompt(false, revision)?)),
        Source::Save => {
            let secret = prompt(true, revision)?;
            if state.lock()?.status.revision != revision {
                return Err(CHANGED);
            }
            set_generic_password(SERVICE, ACCOUNT, secret.as_bytes())
                .map_err(|_| "Couldn’t save the key. Try using it just until you quit.")?;
            Ok((Storage::Keychain, secret))
        }
        Source::Keychain => {
            let bytes =
                Zeroizing::new(get_generic_password(SERVICE, ACCOUNT).map_err(|error| {
                    if error.code() == NOT_FOUND {
                        "No OpenAI key saved by Lisani in Keychain."
                    } else {
                        "Lisani couldn’t read the key. Check Keychain access."
                    }
                })?);
            let value = std::str::from_utf8(&bytes).map_err(|_| INVALID)?;
            Ok((Storage::Keychain, validate(Secret::new(value.to_owned()))?))
        }
    }
}

pub(super) fn forget() -> Result<(), &'static str> {
    match delete_generic_password(SERVICE, ACCOUNT) {
        Ok(()) => Ok(()),
        Err(error) if error.code() == NOT_FOUND => Ok(()),
        Err(_) => Err("Couldn’t remove the Keychain entry. Check Keychain access."),
    }
}
