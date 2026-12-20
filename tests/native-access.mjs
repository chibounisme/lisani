window.outcome = "";
Promise.all(
  [
    "set_app_language",
    "onboarding_complete",
    "finish_onboarding",
    "history",
    "begin_session",
    "start_recording",
    "meter",
    "switch_microphone",
    "microphone_access",
    "request_microphone_access",
    "verify_microphone_input",
    "cancel_microphone_check",
    "open_microphone_settings",
    "provider_status",
    "save_onboarding_key",
    "set_provider_key",
    "remove_provider_key",
    "open_provider_page",
    "begin_conversation",
    "live_offer",
    "validate_review",
    "camera_access",
    "live_media",
    "end_conversation",
    "list_usage",
    "clear_usage",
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
