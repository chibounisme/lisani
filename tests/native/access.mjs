window.outcome = "";
Promise.all(
  [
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
  ].map(async (command) => {
    const args = command === "start_recording" ? { deviceId: "unavailable" } : {};
    if (command === "meter") Object.assign(args, { liveId: 1, recordingId: 1, confirmed: true });
    try {
      await window.__TAURI_INTERNALS__.invoke(command, args);
    } catch (error) {
      if (String(error).includes("not allowed")) return null;
    }
    return command;
  }),
).then((results) => {
  window.outcome = results.find(Boolean) || "denied";
});
