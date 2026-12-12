fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "microphones",
        "start_recording",
        "meter",
        "finish_recording",
        "play_clip",
        "position",
        "stop_playback",
        "discard_clip",
        "clear_session",
        "begin_session",
        "delivery",
        "transcribe",
        "save_session",
        "history",
        "session_details",
        "delete_session",
        "delete_history",
        "model_status",
        "download_model",
        "cancel_download",
        "remove_model",
        "update_info",
        "check_update",
        "install_update",
        "request_transcript",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("Invalid desktop manifest");
}
