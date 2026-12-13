use super::{
    CANCELLED, CLOSED, Provider, Secret,
    credentials::{Store, SystemStore},
};
use gtk::{
    Dialog, DialogFlags, Entry, InputHints, InputPurpose, Label, ResponseType, gio::Cancellable,
    prelude::*,
};
use libsecret::{Schema, SchemaAttributeType, SchemaFlags, SearchFlags, Value};
use std::{cell::RefCell, collections::HashMap};
use zeroize::Zeroizing;

thread_local! {
    static PROMPT: RefCell<Option<(Provider, u32, Dialog)>> = const { RefCell::new(None) };
}

pub(super) fn cancel_prompt<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    provider: Provider,
    revision: u32,
) {
    let _ = app.run_on_main_thread(move || {
        PROMPT.with_borrow(|prompt| {
            if let Some((owner, opened, dialog)) = prompt
                && *owner == provider
                && *opened == revision
            {
                dialog.response(ResponseType::Cancel);
            }
        });
    });
}

pub(super) fn prompt(
    window: &tauri::WebviewWindow,
    provider: Provider,
    save: bool,
    revision: u32,
) -> Result<Secret, &'static str> {
    let parent = window.gtk_window().map_err(|_| CLOSED)?;
    let dialog = Dialog::with_buttons(
        Some(&format!("Enter your {} API key", provider.name())),
        Some(&parent),
        DialogFlags::MODAL,
        &[
            ("Cancel", ResponseType::Cancel),
            (
                if save { "Save key" } else { "Use key" },
                ResponseType::Accept,
            ),
        ],
    );
    let entry = Entry::builder()
        .visibility(false)
        .input_purpose(InputPurpose::Password)
        .input_hints(InputHints::NO_SPELLCHECK)
        .activates_default(true)
        .max_length(513)
        .width_chars(38)
        .build();
    let label = Label::new(Some(if save {
        "Save this key in the desktop keyring."
    } else {
        "Use this key until you quit."
    }));
    label.set_mnemonic_widget(Some(&entry));
    let body = dialog.content_area();
    body.set_border_width(16);
    body.set_spacing(10);
    body.pack_start(&label, false, false, 0);
    body.pack_start(&entry, false, false, 0);
    dialog.set_default_response(ResponseType::Accept);
    dialog.show_all();
    entry.grab_focus();
    PROMPT.set(Some((provider, revision, dialog.clone())));
    let accepted = dialog.run() == ResponseType::Accept;
    PROMPT.set(None);
    let result = accepted.then(|| Secret::new(entry.text().to_string()));
    entry.set_text("");
    dialog.close();
    result.ok_or(CANCELLED)
}

impl SystemStore {
    fn schema(&self) -> Schema {
        Schema::new(
            self.provider.service(),
            SchemaFlags::NONE,
            HashMap::from([("account", SchemaAttributeType::String)]),
        )
    }

    fn attributes(&self) -> HashMap<&'static str, &'static str> {
        HashMap::from([("account", self.provider.account())])
    }
}

impl Store for SystemStore {
    fn save(&self, key: &str) -> Result<(), &'static str> {
        libsecret::password_store_binary_sync(
            Some(&self.schema()),
            self.attributes(),
            None,
            &format!("Lisani · {}", self.provider.name()),
            &Value::new(key, "text/plain"),
            Cancellable::NONE,
        )
        .map_err(|_| "Couldn’t save in the keyring. Try using the key until you quit.")?;
        if self.read()?.as_slice() != key.as_bytes() {
            return Err("Couldn’t verify the saved key. Check your desktop keyring.");
        }
        Ok(())
    }

    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str> {
        libsecret::password_lookup_binary_sync(
            Some(&self.schema()),
            self.attributes(),
            Cancellable::NONE,
        )
        .map_err(|_| "Couldn’t read the key. Check your desktop keyring.")?
        .map(|value| Zeroizing::new(value.get()))
        .ok_or("Lisani has no key for this provider in the desktop keyring.")
    }

    fn remove(&self) -> Result<(), &'static str> {
        const FAILED: &str = "Couldn’t confirm removal. Unlock the desktop keyring and try again.";
        let schema = self.schema();
        libsecret::password_clear_sync(Some(&schema), self.attributes(), Cancellable::NONE)
            .map_err(|_| FAILED)?;
        // A successful clear skips locked items. Check metadata without requesting the secret.
        let remaining = libsecret::password_search_sync(
            Some(&schema),
            self.attributes(),
            SearchFlags::ALL,
            Cancellable::NONE,
        )
        .map_err(|_| FAILED)?;
        if remaining.is_empty() {
            Ok(())
        } else {
            Err(FAILED)
        }
    }
}
