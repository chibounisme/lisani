window.outcome = "";
Promise.all(
  [
    "start_recording",
    "provider_status",
    "check_openai_model",
    "request_coaching",
    "request_transcript",
    "set_provider_key",
    "remove_provider_key",
    "open_provider_page",
    "local_voice_status",
    "download_local_voice",
    "cancel_local_voice",
    "remove_local_voice",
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
