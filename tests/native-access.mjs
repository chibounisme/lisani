window.outcome = "";
Promise.all(
  [
    "start_recording",
    "switch_microphone",
    "microphone_access",
    "request_microphone_access",
    "verify_microphone_input",
    "cancel_microphone_check",
    "open_microphone_settings",
    "provider_status",
    "check_openai_model",
    "request_coaching",
    "request_transcript",
    "set_provider_key",
    "remove_provider_key",
    "open_provider_page",
    "begin_conversation",
    "conversation_reply",
    "end_conversation",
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
