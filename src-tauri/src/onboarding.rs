use crate::{language, openai};
use serde::{Deserialize, Serialize};
use std::{fs, path::Path};
use tauri::{AppHandle, Manager, Runtime};
use tempfile::NamedTempFile;

const STORAGE: &str = "Couldn’t save setup. Check the available disk space and try again.";
const FILE: &str = "profile.json";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Profile {
    name: String,
}

impl Profile {
    fn valid(&self) -> bool {
        let name = self.name.trim();
        !name.is_empty()
            && name.chars().count() <= 60
            && !self.name.chars().any(char::is_control)
            && !openai::contains_credential(name)
    }
}

fn read_profile(data: &str) -> Option<Profile> {
    // The old format is accepted only on disk. Never rewrite a completed profile.
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct LegacyProfile {
        name: String,
        gender: String,
    }

    if !data.trim_start().starts_with('{') {
        return None;
    }
    serde_json::from_str(data).ok().or_else(|| {
        let old = serde_json::from_str::<LegacyProfile>(data).ok()?;
        matches!(
            old.gender.as_str(),
            "woman" | "man" | "nonbinary" | "other" | "undisclosed"
        )
        .then_some(Profile { name: old.name })
    })
}

fn complete(path: &Path) -> bool {
    // Even a 60-character name in four-byte UTF-8 fits in this small file.
    fs::symlink_metadata(path).is_ok_and(|entry| entry.is_file() && entry.len() <= 512)
        && fs::read_to_string(path).is_ok_and(|data| {
            read_profile(&data)
                .is_some_and(|profile| profile.valid() && profile.name.trim() == profile.name)
        })
}

fn save(directory: &Path, mut profile: Profile) -> Result<(), &'static str> {
    if !profile.valid() {
        return Err("Check your name.");
    }
    profile.name = profile.name.trim().to_owned();
    fs::create_dir_all(directory).map_err(|_| STORAGE)?;
    let path = directory.join(FILE);
    // Publish a complete file once. Never truncate an existing profile or follow a link.
    let mut file = NamedTempFile::new_in(directory).map_err(|_| STORAGE)?;
    serde_json::to_writer(&mut file, &profile).map_err(|_| STORAGE)?;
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
pub fn finish_onboarding<R: Runtime>(
    app: AppHandle<R>,
    revision: u32,
    profile: Profile,
) -> Result<(), &'static str> {
    // The old webview preference also recorded skips. Only an active key can finish setup.
    openai::check_conversation_key(&app, revision)?;
    save(
        &app.path().app_local_data_dir().map_err(|_| STORAGE)?,
        profile,
    )?;
    // Once the profile is saved, a menu failure must not hold the speaker in setup.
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

    fn profile(name: &str) -> Profile {
        Profile { name: name.into() }
    }

    #[test]
    fn a_missing_or_stale_key_leaves_no_profile() {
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
        let finish = || finish_onboarding(handle.clone(), 0, profile("Kai"));
        let missing = finish().unwrap_err();
        openai::clear(handle);
        assert_ne!(finish().unwrap_err(), missing);
        assert!(!directory.join(FILE).exists());
        assert!(!onboarding_complete(handle.clone()));
        save(&directory, profile("Kai")).unwrap();
        assert!(onboarding_complete(handle.clone()));
    }

    #[test]
    fn stores_only_the_trimmed_name_once() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(FILE);
        let name = "نور".repeat(20);
        save(directory.path(), profile(&format!(" {name} "))).unwrap();
        assert!(complete(&path));
        save(directory.path(), profile("Someone else")).unwrap();
        let stored: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(stored, json!({"name": name}));
        assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 1);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o077, 0);
        }
    }

    #[test]
    fn legacy_profiles_complete_setup_but_cannot_be_submitted_or_replaced() {
        for choice in ["woman", "man", "nonbinary", "other", "undisclosed"] {
            let directory = tempfile::tempdir().unwrap();
            let path = directory.path().join(FILE);
            let data = json!({"name": "Kai", "gender": choice}).to_string();
            assert!(serde_json::from_str::<Profile>(&data).is_err());
            fs::write(&path, &data).unwrap();
            assert!(complete(&path));
            save(directory.path(), profile("Someone else")).unwrap();
            assert_eq!(fs::read_to_string(&path).unwrap(), data);
        }
    }

    #[test]
    fn rejects_incomplete_or_sensitive_profiles_without_writing() {
        let directory = tempfile::tempdir().unwrap();
        for name in [
            "",
            "  ",
            "Kai\0",
            "\nKai",
            "sk-fictional-key",
            &"ع".repeat(61),
        ] {
            assert_eq!(
                save(directory.path(), profile(name)),
                Err("Check your name.")
            );
        }
        assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 0);
    }

    #[test]
    fn malformed_or_unrelated_files_neither_unlock_setup_nor_get_replaced() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(FILE);
        for data in [
            "unfinished",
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
            assert!(save(directory.path(), profile("Kai")).is_err());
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
        save(other.path(), profile("Kai")).unwrap();
        let original = fs::read(&target).unwrap();
        std::os::unix::fs::symlink(&target, &path).unwrap();
        assert!(!complete(&path));
        assert!(save(directory.path(), profile("Avery")).is_err());
        assert_eq!(fs::read(&target).unwrap(), original);
    }
}
