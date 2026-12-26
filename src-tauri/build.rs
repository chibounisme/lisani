fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos")
        && std::env::var_os("CARGO_FEATURE_SMOKE").is_none()
    {
        build_camera();
    }
    println!("cargo:rerun-if-changed=icons");
    let manifest = tauri_build::AppManifest::new().commands(&[
        "protect_changes",
        "set_app_language",
        "onboarding_complete",
        "finish_onboarding",
        "microphones",
        "start_recording",
        "meter",
        "cancel_recording",
        "play_clip",
        "position",
        "stop_playback",
        "discard_clip",
        "clear_session",
        "begin_session",
        "delivery",
        "archive_create",
        "archive_update",
        "archive_list",
        "archive_open",
        "archive_append",
        "archive_media",
        "archive_remove",
        "archive_trim",
        "archive_clear",
        "camera_frame",
        "start_take",
        "finish_take",
        "stop_live_input",
        "review_call",
        "cancel_review",
        "measure_span",
        "history",
        "session_details",
        "delete_session",
        "list_usage",
        "clear_usage",
        "update_info",
        "check_update",
        "install_update",
        "microphone_access",
        "request_microphone_access",
        "verify_microphone_input",
        "cancel_microphone_check",
        "open_microphone_settings",
        "provider_status",
        "save_onboarding_key",
        "set_provider_key",
        "remove_provider_key",
        "begin_conversation",
        "live_offer",
        "camera_access",
        "request_camera_permission",
        "end_conversation",
        "open_provider_page",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("Invalid desktop manifest");
}

fn build_camera() {
    use std::{env, path::Path, process::Command};

    let source = "src/camera/Camera.swift";
    println!("cargo:rerun-if-changed={source}");
    println!("cargo:rerun-if-env-changed=DEVELOPER_DIR");
    let out = env::var("OUT_DIR").unwrap();
    let arch = match env::var("CARGO_CFG_TARGET_ARCH").unwrap().as_str() {
        "aarch64" => "arm64",
        "x86_64" => "x86_64",
        _ => panic!("Unsupported macOS architecture"),
    };
    let compiler = Command::new("xcrun")
        .args(["--find", "swiftc"])
        .output()
        .unwrap();
    assert!(
        compiler.status.success(),
        "Install the Xcode Command Line Tools."
    );
    let path = String::from_utf8(compiler.stdout).unwrap();
    let swift = Path::new(path.trim());
    let libraries = swift.parent().unwrap().join("../lib/swift/macosx");
    let object = format!("{out}/camera.o");
    let result = Command::new("xcrun")
        .arg("swiftc")
        .args([
            "-target",
            &format!("{arch}-apple-macosx13.0"),
            "-parse-as-library",
            "-module-cache-path",
            &format!("{out}/swift-cache"),
            "-O",
            "-emit-object",
            source,
            "-o",
            &object,
        ])
        .status()
        .unwrap();
    assert!(result.success(), "Could not build macOS camera capture.");
    println!("cargo:rustc-link-search=native={}", libraries.display());
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
    println!("cargo:rustc-link-arg={object}");
}
