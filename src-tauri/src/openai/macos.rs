use super::{
    CANCELLED, Provider, Secret,
    credentials::{CHECK_FAILED, READ_FAILED, REMOVE_FAILED, SAVE_FAILED, Store, SystemStore},
};
use objc2::{MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn, NSApplication, NSSecureTextField};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSString};
use security_framework::item::{ItemClass, ItemSearchOptions};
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
    replacing: bool,
    revision: u32,
) -> Result<Secret, &'static str> {
    let main = MainThreadMarker::new().ok_or("Reopen Settings to enter your key.")?;
    let alert = NSAlert::new(main);
    alert.setMessageText(&NSString::from_str(&provider.prompt_title(replacing)));
    alert.setInformativeText(&NSString::from_str(provider.prompt_detail(replacing)));
    let field = NSSecureTextField::initWithFrame(
        NSSecureTextField::alloc(main),
        NSRect::new(NSPoint::new(0., 0.), NSSize::new(310., 25.)),
    );
    field.setPlaceholderString(Some(&NSString::from_str(provider.account())));
    alert.setAccessoryView(Some(&field));
    alert.window().setInitialFirstResponder(Some(&field));
    alert.addButtonWithTitle(&NSString::from_str(if replacing {
        "Replace key"
    } else {
        "Save key"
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
    fn exists(&self) -> Result<bool, &'static str> {
        match ItemSearchOptions::new()
            .class(ItemClass::generic_password())
            .service(self.provider.service())
            .account(self.provider.account())
            .load_attributes(true)
            .search()
        {
            Ok(items) => Ok(!items.is_empty()),
            Err(error) if error.code() == NOT_FOUND => Ok(false),
            Err(_) => Err(CHECK_FAILED),
        }
    }

    fn save(&self, key: &str) -> Result<(), &'static str> {
        set_generic_password(
            self.provider.service(),
            self.provider.account(),
            key.as_bytes(),
        )
        .map_err(|_| SAVE_FAILED)
    }

    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str> {
        get_generic_password(self.provider.service(), self.provider.account())
            .map(Zeroizing::new)
            .map_err(|_| READ_FAILED)
    }

    fn remove(&self) -> Result<(), &'static str> {
        match delete_generic_password(self.provider.service(), self.provider.account()) {
            Ok(()) => Ok(()),
            Err(error) if error.code() == NOT_FOUND => Ok(()),
            Err(_) => Err(REMOVE_FAILED),
        }
    }
}
