use super::{CANCELLED, CLOSED, INVALID, Secret};
use std::ptr::{null, null_mut};
use windows_sys::{
    Win32::{
        Foundation::{ERROR_CANCELLED, ERROR_SUCCESS},
        Security::Credentials::{
            CREDUI_FLAGS_ALWAYS_SHOW_UI, CREDUI_FLAGS_DO_NOT_PERSIST,
            CREDUI_FLAGS_GENERIC_CREDENTIALS, CREDUI_FLAGS_KEEP_USERNAME, CREDUI_INFOW,
            CREDUI_MAX_USERNAME_LENGTH, CredUIPromptForCredentialsW,
        },
    },
    core::w,
};
use zeroize::Zeroizing;

pub(super) fn prompt(window: &tauri::WebviewWindow) -> Result<Secret, &'static str> {
    let info = CREDUI_INFOW {
        cbSize: size_of::<CREDUI_INFOW>() as u32,
        hwndParent: window.hwnd().map_err(|_| CLOSED)?.0,
        pszCaptionText: w!("Lisani · OpenAI API key"),
        pszMessageText: w!(
            "Paste your OpenAI project key in Password. Lisani keeps it in memory until you quit."
        ),
        hbmBanner: null_mut(),
    };
    let mut username = Zeroizing::new([0u16; CREDUI_MAX_USERNAME_LENGTH as usize + 1]);
    for (slot, unit) in username.iter_mut().zip("OpenAI".encode_utf16()) {
        *slot = unit;
    }
    let mut password = Zeroizing::new([0u16; 514]);
    let flags = CREDUI_FLAGS_GENERIC_CREDENTIALS
        | CREDUI_FLAGS_ALWAYS_SHOW_UI
        | CREDUI_FLAGS_KEEP_USERNAME
        | CREDUI_FLAGS_DO_NOT_PERSIST;
    // CredUI borrows both writable UTF-16 buffers only for this modal call.
    let status = unsafe {
        CredUIPromptForCredentialsW(
            &info,
            w!("app.lisani.desktop.openai"),
            null(),
            0,
            username.as_mut_ptr(),
            username.len() as u32,
            password.as_mut_ptr(),
            password.len() as u32,
            null_mut(),
            flags,
        )
    };
    match status {
        ERROR_SUCCESS => {
            let end = password.iter().position(|&n| n == 0).ok_or(INVALID)?;
            String::from_utf16(&password[..end])
                .map(Secret::new)
                .map_err(|_| INVALID)
        }
        ERROR_CANCELLED => Err(CANCELLED),
        _ => Err(CLOSED),
    }
}
