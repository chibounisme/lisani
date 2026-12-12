use super::{CANCELLED, CLOSED, Secret};
use gtk::{Dialog, DialogFlags, Entry, InputHints, InputPurpose, Label, ResponseType, prelude::*};
use std::cell::RefCell;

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

pub(super) fn prompt(window: &tauri::WebviewWindow, revision: u32) -> Result<Secret, &'static str> {
    let parent = window.gtk_window().map_err(|_| CLOSED)?;
    let dialog = Dialog::with_buttons(
        Some("Enter your OpenAI API key"),
        Some(&parent),
        DialogFlags::MODAL,
        &[
            ("Cancel", ResponseType::Cancel),
            ("Use key", ResponseType::Accept),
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
    let label = Label::new(Some("OpenAI project key · kept in memory until you quit"));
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
