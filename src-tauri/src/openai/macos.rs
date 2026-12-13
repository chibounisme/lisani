use super::{
    CANCELLED, Provider, Secret,
    credentials::{Store, SystemStore},
};
use objc2::{MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn, NSApplication, NSSecureTextField};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSString};
use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};
use std::cell::Cell;
use zeroize::Zeroizing;

const NOT_FOUND: i32 = -25300;

thread_local! {
    static PROMPT: Cell<Option<(Provider, u32)>> = const { Cell::new(None) };
}

pub(super) fn cancel_prompt<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    provider: Provider,
    revision: u32,
) {
    let _ = app.run_on_main_thread(move || {
        if PROMPT.get() == Some((provider, revision))
            && let Some(main) = MainThreadMarker::new()
        {
            NSApplication::sharedApplication(main).stopModal();
        }
    });
}

pub(super) fn prompt(
    provider: Provider,
    save: bool,
    revision: u32,
) -> Result<Secret, &'static str> {
    let main = MainThreadMarker::new().ok_or("Reopen Settings to enter your key.")?;
    let alert = NSAlert::new(main);
    alert.setMessageText(&NSString::from_str(&format!(
        "Enter your {} API key",
        provider.name()
    )));
    alert.setInformativeText(&NSString::from_str(if save {
        "Save this key in Keychain. It replaces the key Lisani saved for this provider."
    } else {
        "Use this key until you quit. Your saved key stays unchanged."
    }));
    let field = NSSecureTextField::initWithFrame(
        NSSecureTextField::alloc(main),
        NSRect::new(NSPoint::new(0., 0.), NSSize::new(310., 25.)),
    );
    field.setPlaceholderString(Some(&NSString::from_str(provider.account())));
    alert.setAccessoryView(Some(&field));
    alert.window().setInitialFirstResponder(Some(&field));
    alert.addButtonWithTitle(&NSString::from_str(if save {
        "Save in Keychain"
    } else {
        "Use key"
    }));
    alert.addButtonWithTitle(&NSString::from_str("Cancel"));
    PROMPT.set(Some((provider, revision)));
    let accepted = alert.runModal() == NSAlertFirstButtonReturn;
    PROMPT.set(None);
    let value = accepted.then(|| Secret::new(field.stringValue().to_string()));
    field.setStringValue(&NSString::from_str(""));
    value.ok_or(CANCELLED)
}

impl Store for SystemStore {
    fn save(&self, key: &str) -> Result<(), &'static str> {
        set_generic_password(
            self.provider.service(),
            self.provider.account(),
            key.as_bytes(),
        )
        .map_err(|_| "Couldn’t save in Keychain. Try using the key until you quit.")
    }

    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str> {
        get_generic_password(self.provider.service(), self.provider.account())
            .map(Zeroizing::new)
            .map_err(|error| {
                if error.code() == NOT_FOUND {
                    "Lisani has no key for this provider in Keychain."
                } else {
                    "Lisani couldn’t read the key. Check Keychain access."
                }
            })
    }

    fn remove(&self) -> Result<(), &'static str> {
        match delete_generic_password(self.provider.service(), self.provider.account()) {
            Ok(()) => Ok(()),
            Err(error) if error.code() == NOT_FOUND => Ok(()),
            Err(_) => Err("Couldn’t remove the Keychain entry. Check Keychain access."),
        }
    }
}
