use super::{
    CANCELLED, CLOSED, Provider, Secret,
    credentials::{CHECK_FAILED, READ_FAILED, REMOVE_FAILED, SAVE_FAILED, Store, SystemStore},
};
use std::ptr::{null, null_mut};
use windows_sys::Win32::{
    Foundation::{ERROR_CANCELLED, ERROR_NOT_FOUND, ERROR_SUCCESS, GetLastError},
    Security::Credentials::{
        CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CREDUI_FLAGS_ALWAYS_SHOW_UI,
        CREDUI_FLAGS_DO_NOT_PERSIST, CREDUI_FLAGS_GENERIC_CREDENTIALS, CREDUI_FLAGS_KEEP_USERNAME,
        CREDUI_INFOW, CREDUI_MAX_USERNAME_LENGTH, CredDeleteW, CredFree, CredReadW,
        CredUIPromptForCredentialsW, CredWriteW,
    },
};
use zeroize::{Zeroize, Zeroizing};

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain([0]).collect()
}

pub(super) fn prompt(
    window: &tauri::WebviewWindow,
    provider: Provider,
    replacing: bool,
) -> Result<Secret, &'static str> {
    let caption = wide(&format!("Lisani · {}", provider.prompt_title(replacing)));
    let message = wide(&format!(
        "Paste your API key in Password. {}",
        provider.prompt_detail(replacing)
    ));
    let target = wide(&format!("{}.entry", provider.service()));
    let info = CREDUI_INFOW {
        cbSize: size_of::<CREDUI_INFOW>() as u32,
        hwndParent: window.hwnd().map_err(|_| CLOSED)?.0,
        pszCaptionText: caption.as_ptr(),
        pszMessageText: message.as_ptr(),
        hbmBanner: null_mut(),
    };
    let mut username = Zeroizing::new([0u16; CREDUI_MAX_USERNAME_LENGTH as usize + 1]);
    for (slot, unit) in username.iter_mut().zip(provider.name().encode_utf16()) {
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
            target.as_ptr(),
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
            let end = password
                .iter()
                .position(|&n| n == 0)
                .ok_or(provider.invalid())?;
            String::from_utf16(&password[..end])
                .map(Secret::new)
                .map_err(|_| provider.invalid())
        }
        ERROR_CANCELLED => Err(CANCELLED),
        _ => Err(CLOSED),
    }
}

impl Store for SystemStore {
    fn save(&self, key: &str) -> Result<(), &'static str> {
        let target = wide(self.provider.service());
        let username = wide(self.provider.name());
        let entry = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: target.as_ptr().cast_mut(),
            UserName: username.as_ptr().cast_mut(),
            CredentialBlobSize: key.len() as u32,
            CredentialBlob: key.as_ptr().cast_mut(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            ..Default::default()
        };
        // CredWriteW only reads these buffers. A generic credential accepts raw, length-delimited bytes.
        if unsafe { CredWriteW(&entry, 0) } == 0 {
            return Err(SAVE_FAILED);
        }
        Ok(())
    }

    fn exists(&self) -> Result<bool, &'static str> {
        self.credential(|_| ())
            .map(|entry| entry.is_some())
            .map_err(|_| CHECK_FAILED)
    }

    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str> {
        self.credential(|bytes| Zeroizing::new(bytes.to_vec()))?
            .ok_or(READ_FAILED)
    }

    fn remove(&self) -> Result<(), &'static str> {
        let target = wide(self.provider.service());
        // The NUL-terminated target stays alive for the entire call.
        unsafe {
            if CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) == 0
                && GetLastError() != ERROR_NOT_FOUND
            {
                return Err(REMOVE_FAILED);
            }
        }
        Ok(())
    }
}

impl SystemStore {
    fn credential<T>(&self, read: impl FnOnce(&[u8]) -> T) -> Result<Option<T>, &'static str> {
        let target = wide(self.provider.service());
        let mut entry = null_mut();
        // CredReadW owns the blob until CredFree. Wipe it even for a presence check.
        unsafe {
            if CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut entry) == 0 {
                return if GetLastError() == ERROR_NOT_FOUND {
                    Ok(None)
                } else {
                    Err(READ_FAILED)
                };
            }
            let (ptr, count) = ((*entry).CredentialBlob, (*entry).CredentialBlobSize);
            let bytes = if ptr.is_null() || count == 0 {
                &mut []
            } else {
                std::slice::from_raw_parts_mut(ptr, count as usize)
            };
            let result = read(bytes);
            bytes.zeroize();
            CredFree(entry.cast());
            Ok(Some(result))
        }
    }
}
