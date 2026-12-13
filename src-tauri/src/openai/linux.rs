use super::{
    CANCELLED, CLOSED, Provider, Secret,
    credentials::{CHECK_FAILED, READ_FAILED, REMOVE_FAILED, SAVE_FAILED, Store, SystemStore},
};
use gtk::{
    Dialog, DialogFlags, Entry, InputHints, InputPurpose, Label, ResponseType, gio::Cancellable,
    prelude::*,
};
use libsecret::{
    Item, Schema, SchemaAttributeType, SchemaFlags, SearchFlags, Value, prelude::ItemExt,
};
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
    replacing: bool,
    revision: u32,
) -> Result<Secret, &'static str> {
    let parent = window.gtk_window().map_err(|_| CLOSED)?;
    let dialog = Dialog::with_buttons(
        Some(&provider.prompt_title(replacing)),
        Some(&parent),
        DialogFlags::MODAL,
        &[
            ("Cancel", ResponseType::Cancel),
            (
                if replacing { "Replace key" } else { "Save key" },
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
    let label = Label::new(Some(provider.prompt_detail(replacing)));
    label.set_line_wrap(true);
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

    fn entries(&self, flags: SearchFlags) -> Result<Vec<libsecret::Retrievable>, &'static str> {
        libsecret::password_search_sync(
            Some(&self.schema()),
            self.attributes(),
            flags,
            Cancellable::NONE,
        )
        .map_err(|_| CHECK_FAILED)
    }
}

impl Store for SystemStore {
    fn exists(&self) -> Result<bool, &'static str> {
        Ok(!self.entries(SearchFlags::ALL)?.is_empty())
    }

    fn replace(&self, key: &str) -> Result<(), &'static str> {
        // Update the existing item in place, even if the default collection has changed.
        let entries = self.entries(SearchFlags::ALL | SearchFlags::UNLOCK)?;
        let [entry] = &entries[..] else {
            return Err(SAVE_FAILED);
        };
        entry
            .downcast_ref::<Item>()
            .ok_or(SAVE_FAILED)?
            .set_secret_sync(&Value::new(key, "text/plain"), Cancellable::NONE)
            .map_err(|_| SAVE_FAILED)
    }

    fn save(&self, key: &str) -> Result<(), &'static str> {
        libsecret::password_store_binary_sync(
            Some(&self.schema()),
            self.attributes(),
            None,
            &format!("Lisani · {}", self.provider.name()),
            &Value::new(key, "text/plain"),
            Cancellable::NONE,
        )
        .map_err(|_| SAVE_FAILED)?;
        if self.read()?.as_slice() != key.as_bytes() {
            return Err("Couldn’t verify the saved key. Try again.");
        }
        Ok(())
    }

    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str> {
        libsecret::password_lookup_binary_sync(
            Some(&self.schema()),
            self.attributes(),
            Cancellable::NONE,
        )
        .map_err(|_| READ_FAILED)?
        .map(|value| Zeroizing::new(value.get()))
        .ok_or(READ_FAILED)
    }

    fn remove(&self) -> Result<(), &'static str> {
        libsecret::password_clear_sync(Some(&self.schema()), self.attributes(), Cancellable::NONE)
            .map_err(|_| REMOVE_FAILED)?;
        // A successful clear skips locked items.
        if self.exists().map_err(|_| REMOVE_FAILED)? {
            return Err(REMOVE_FAILED);
        }
        Ok(())
    }
}
