window.outcome = "";
Promise.all(
  [
    "set_app_language",
    "onboarding_complete",
    "finish_onboarding",
    "history",
    "begin_session",
    "start_recording",
    "switch_microphone",
    "microphone_access",
    "request_microphone_access",
    "verify_microphone_input",
    "cancel_microphone_check",
    "open_microphone_settings",
    "provider_status",
    "save_onboarding_key",
    "speech_status",
    "request_speech_access",
    "live_transcript",
    "transcribe",
    "set_provider_key",
    "remove_provider_key",
    "open_provider_page",
    "begin_conversation",
    "conversation_reply",
    "end_conversation",
    "list_usage",
    "clear_usage",
  ].map(async (command) => {
    const args = command === "start_recording" ? { deviceId: "unavailable" } : {};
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
