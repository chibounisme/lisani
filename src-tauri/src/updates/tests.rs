use super::*;
use serde_json::json;
use std::{fs, path::Path};
use tauri::test::{mock_builder, mock_context, noop_assets};

#[test]
fn only_the_versioned_lisani_archive_is_accepted() {
    let name = asset().unwrap();
    let good = format!("https://github.com/chibounisme/lisani/releases/download/v1.2.3/{name}");
    assert!(valid_url(&good, "1.2.3"));
    assert!(!valid_url(&good, "1.2.4"));
    let files: std::collections::HashMap<String, String> = serde_json::from_str(ASSETS).unwrap();
    for file in files.values().filter(|file| **file != name) {
        assert!(!valid_url(&good.replace(&name, file), "1.2.3"));
    }
    for other in [
        good.replace("https:", "http:"),
        good.replace("chibounisme", "somebody"),
        good.replace(&name, "Different.app"),
        format!("{good}?download=true"),
    ] {
        assert!(!valid_url(&other, "1.2.3"));
    }
}

#[test]
#[ignore = "uses a disposable signing key and signed archive"]
fn verify_signed_update() {
    let directory = std::env::var_os("LISANI_UPDATE_TEST").expect("run npm run test:update");
    let dir = Path::new(&directory);
    let public = fs::read_to_string(dir.join("signing.key.pub")).unwrap();
    let config: serde_json::Value =
        serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
    let settings = &config["plugins"]["updater"];
    assert_eq!(settings["requireSignedVersion"], true);
    assert_eq!(settings["allowDowngrades"], false);
    let mut context = mock_context(noop_assets());
    context
        .config_mut()
        .plugins
        .0
        .insert("updater".into(), settings.clone());
    let app = mock_builder()
        .manage(studio::SharedStudio::default())
        .manage(Pending::default())
        .plugin(
            tauri_plugin_updater::Builder::new()
                .pubkey(public.trim())
                .build(),
        )
        .build(context)
        .unwrap();
    let updater = configured(app.handle()).unwrap();
    let mut manifest =
        serde_json::from_slice::<serde_json::Value>(&fs::read(dir.join("latest.json")).unwrap())
            .unwrap();
    let mut archive = fs::read(dir.join(asset().unwrap())).unwrap();
    let update = updater.restore_update(manifest.clone()).unwrap().unwrap();
    assert!(valid_url(update.download_url.as_str(), &update.version));
    update.verify(&archive).unwrap();
    manifest["version"] = json!("999.0.2");
    let altered = updater.restore_update(manifest.clone()).unwrap().unwrap();
    assert!(altered.verify(&archive).is_err());
    let version = update.version.clone();
    *app.state::<Pending>().0.lock().unwrap() = Some(update.clone());
    studio::begin_session(app.state()).unwrap();
    let attempt = tauri::async_runtime::block_on(install_update(
        app.handle().clone(),
        app.state(),
        version,
        Channel::new(|_| Ok(())),
    ));
    assert_eq!(attempt, Err(IN_USE));
    assert!(app.state::<Pending>().0.lock().unwrap().is_some());
    archive[0] ^= 1;
    assert!(update.verify(&archive).is_err());
    for v in ["0.0.0", "999.0.3-beta.1"] {
        manifest["version"] = json!(v);
        assert!(updater.restore_update(manifest.clone()).unwrap().is_none());
    }
}
