use crate::{language, openai};
use serde::Deserialize;
use std::{fs, io::Write, path::Path};
use tauri::{AppHandle, Manager, Runtime};
use tempfile::NamedTempFile;

const STORAGE: &str = "Couldn’t save setup. Check the available disk space and try again.";
const FILE: &str = "profile.json";

const COMPLETED: &str = r#"{"complete":true}"#;

// Older versions stored a name and sometimes a gender. Leave those files untouched.
#[derive(Deserialize)]
#[serde(untagged, deny_unknown_fields)]
enum SavedSetup {
    Marker { complete: bool },
    Profile { name: String },
    Legacy { name: String, gender: String },
}

fn valid_record(data: &str) -> bool {
    if !data.trim_start().starts_with('{') {
        return false;
    }
    let name = match serde_json::from_str::<SavedSetup>(data) {
        Ok(SavedSetup::Marker { complete }) => return complete,
        Ok(SavedSetup::Profile { name }) => name,
        Ok(SavedSetup::Legacy { name, gender })
            if matches!(
                gender.as_str(),
                "woman" | "man" | "nonbinary" | "other" | "undisclosed"
            ) =>
        {
            name
        }
        _ => return false,
    };
    !name.is_empty()
        && name.trim() == name
        && name.chars().count() <= 60
        && !name.chars().any(char::is_control)
        && !openai::contains_credential(&name)
}

fn complete(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|entry| entry.is_file() && entry.len() <= 512)
        && fs::read_to_string(path).is_ok_and(|data| valid_record(&data))
}

fn save(directory: &Path) -> Result<(), &'static str> {
    fs::create_dir_all(directory).map_err(|_| STORAGE)?;
    let path = directory.join(FILE);
    // Publish a complete file once. Never truncate an existing profile or follow a link.
    let mut file = NamedTempFile::new_in(directory).map_err(|_| STORAGE)?;
    file.write_all(COMPLETED.as_bytes()).map_err(|_| STORAGE)?;
    file.as_file().sync_all().map_err(|_| STORAGE)?;
    match file.persist_noclobber(&path) {
        Ok(_) => Ok(()),
        Err(_) if complete(&path) => Ok(()),
        Err(_) if path.symlink_metadata().is_ok() => {
            Err("Move the unreadable profile.json out of Lisani’s data folder and try again.")
        }
        Err(_) => Err(STORAGE),
    }
}

#[tauri::command]
pub fn onboarding_complete<R: Runtime>(app: AppHandle<R>) -> bool {
    app.path()
        .app_local_data_dir()
        .is_ok_and(|directory| complete(&directory.join(FILE)))
}

#[tauri::command]
pub fn finish_onboarding<R: Runtime>(app: AppHandle<R>, revision: u32) -> Result<(), &'static str> {
    // The old webview preference also recorded skips. Only an active key can finish setup.
    openai::check_conversation_key(&app, revision)?;
    save(&app.path().app_local_data_dir().map_err(|_| STORAGE)?)?;
    // Once setup is saved, a menu failure must not hold the speaker here.
    if language::refresh_menus(&app, language::Language::current(&app)).is_err() {
        eprintln!("Restart Lisani to refresh the menus.");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    use tauri::{
        test::{mock_builder, mock_context, noop_assets},
        utils::config::AppDirectoriesOverride,
    };

    #[test]
    fn a_missing_or_stale_key_cannot_complete_setup() {
        let root = tempfile::tempdir().unwrap();
        let mut context = mock_context(noop_assets());
        context.config_mut().app.app_directories_override =
            Some(AppDirectoriesOverride::Root(root.path().into()));
        let app = mock_builder()
            .manage(openai::ProviderKeys::default())
            .build(context)
            .unwrap();
        let handle = app.handle();
        let directory = handle.path().app_local_data_dir().unwrap();
        assert!(directory.starts_with(root.path()));
        let finish = || finish_onboarding(handle.clone(), 0);
        let missing = finish().unwrap_err();
        openai::clear(handle);
        assert_ne!(finish().unwrap_err(), missing);
        assert!(!directory.join(FILE).exists());
        assert!(!onboarding_complete(handle.clone()));
        save(&directory).unwrap();
        assert!(onboarding_complete(handle.clone()));
    }

    #[test]
    fn stores_only_a_completion_marker_once() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(FILE);
        save(directory.path()).unwrap();
        assert!(complete(&path));
        save(directory.path()).unwrap();
        let stored: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(stored, json!({"complete": true}));
        assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 1);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o077, 0);
        }
    }

    #[test]
    fn existing_profiles_still_complete_setup_and_are_never_replaced() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(FILE);
        let mut profile = json!({"name": "نور".repeat(20)});
        for choice in [
            None,
            Some("woman"),
            Some("man"),
            Some("nonbinary"),
            Some("other"),
            Some("undisclosed"),
        ] {
            if let Some(gender) = choice {
                profile["gender"] = json!(gender);
            }
            let data = profile.to_string();
            fs::write(&path, &data).unwrap();
            assert!(complete(&path));
            save(directory.path()).unwrap();
            assert_eq!(fs::read_to_string(&path).unwrap(), data);
        }
    }

    #[test]
    fn rejects_incomplete_or_sensitive_legacy_profiles() {
        for name in [
            "",
            "  ",
            "Kai\0",
            "\nKai",
            "sk-fictional-key",
            &"ع".repeat(61),
        ] {
            assert!(!valid_record(&json!({"name": name}).to_string()));
        }
    }

    #[test]
    fn malformed_or_unrelated_files_neither_unlock_setup_nor_get_replaced() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(FILE);
        for data in [
            "unfinished",
            r#"{"complete":false}"#,
            r#"{"complete":"true"}"#,
            r#"{"complete":true,"name":"Kai"}"#,
            r#"[true]"#,
            r#"["Kai"]"#,
            r#"["Kai","other"]"#,
            r#"{"name":" Kai"}"#,
            r#"{"name":"Kai","extra":true}"#,
            r#"{"name":"Kai","gender":null}"#,
            r#"{"name":" ","gender":"other"}"#,
            r#"{"name":"Kai","gender":"invalid"}"#,
            r#"{"name":"Kai","gender":"other","extra":true}"#,
        ] {
            fs::write(&path, data).unwrap();
            assert!(!complete(&path));
            assert!(save(directory.path()).is_err());
            assert_eq!(fs::read_to_string(&path).unwrap(), data);
        }
    }

    #[cfg(unix)]
    #[test]
    fn a_link_cannot_supply_or_replace_someone_elses_profile() {
        let directory = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let path = directory.path().join(FILE);
        let target = other.path().join(FILE);
        save(other.path()).unwrap();
        let original = fs::read(&target).unwrap();
        std::os::unix::fs::symlink(&target, &path).unwrap();
        assert!(!complete(&path));
        assert!(save(directory.path()).is_err());
        assert_eq!(fs::read(&target).unwrap(), original);
    }
}
