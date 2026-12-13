use super::{
    CANCELLED, CLOSED, Secret,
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
    static PROMPT: RefCell<Option<(u32, Dialog)>> = const { RefCell::new(None) };
}

pub(super) fn cancel_prompt<R: tauri::Runtime>(app: &tauri::AppHandle<R>, revision: u32) {
    let _ = app.run_on_main_thread(move || {
        PROMPT.with_borrow(|prompt| {
            if let Some((opened, dialog)) = prompt
                && *opened == revision
            {
                dialog.response(ResponseType::Cancel);
            }
        });
    });
}

pub(super) fn prompt(
    window: &tauri::WebviewWindow,
    save: bool,
    revision: u32,
) -> Result<Secret, &'static str> {
    let parent = window.gtk_window().map_err(|_| CLOSED)?;
    let dialog = Dialog::with_buttons(
        Some("Enter your OpenAI API key"),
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
        "Save your OpenAI key in the desktop keyring."
    } else {
        "Use your OpenAI key until you quit."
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
    PROMPT.set(Some((revision, dialog.clone())));
    let accepted = dialog.run() == ResponseType::Accept;
    PROMPT.set(None);
    let result = accepted.then(|| Secret::new(entry.text().to_string()));
    entry.set_text("");
    dialog.close();
    result.ok_or(CANCELLED)
}

fn schema() -> Schema {
    Schema::new(
        "app.lisani.desktop.openai",
        SchemaFlags::NONE,
        HashMap::from([("account", SchemaAttributeType::String)]),
    )
}

fn attributes() -> HashMap<&'static str, &'static str> {
    HashMap::from([("account", "OpenAI project key")])
}

impl Store for SystemStore {
    fn save(&self, key: &str) -> Result<(), &'static str> {
        libsecret::password_store_binary_sync(
            Some(&schema()),
            attributes(),
            None,
            "Lisani · OpenAI",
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
        libsecret::password_lookup_binary_sync(Some(&schema()), attributes(), Cancellable::NONE)
            .map_err(|_| "Couldn’t read the key. Check your desktop keyring.")?
            .map(|value| Zeroizing::new(value.get()))
            .ok_or("No OpenAI key saved by Lisani in your desktop keyring.")
    }

    fn remove(&self) -> Result<(), &'static str> {
        const FAILED: &str = "Couldn’t confirm removal. Unlock the desktop keyring and try again.";
        let schema = schema();
        libsecret::password_clear_sync(Some(&schema), attributes(), Cancellable::NONE)
            .map_err(|_| FAILED)?;
        // A successful clear skips locked items. Check metadata without requesting the secret.
        let remaining = libsecret::password_search_sync(
            Some(&schema),
            attributes(),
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
