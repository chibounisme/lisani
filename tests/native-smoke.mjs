(async () => {
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const delay = () => new Promise((resolve) => setTimeout(resolve, 50));
  const button = (name) =>
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent.trim() === name);
  async function waitFor(condition, message) {
    for (let i = 0; i < 100; i++) {
      if (condition()) return;
      await delay();
    }
    throw new Error(message);
  }
  async function press(name) {
    await waitFor(() => button(name), `missing ${name}`);
    button(name).click();
    await delay();
  }
  const invoke = (name, args) => window.__TAURI_INTERNALS__.invoke(name, args);
  window.lisaniCheck = "local commands";
  check((await invoke("history")).length === 0, "test history must be empty");
  check((await invoke("update_info")).enabled === false, "expected local build");
  check(
    (await invoke("model_status")) === (window.testModel ? "installed" : "missing"),
    "unexpected model status",
  );
  const rejected = await invoke("plugin:event|emit", { event: "test", payload: null }).then(
    () => false,
    () => true,
  );
  check(rejected, "unexpected event permission");
  window.lisaniCheck = "delivery and transcription";
  const delivery = await invoke("delivery", { id: 1 });
  check(delivery.signal === (window.testModel ? "usable" : "noSpeech"), "unexpected signal");
  let words = "Wait until Thursday.";
  if (window.testModel) {
    words = (await invoke("transcribe", { id: 1 })).map((s) => s.text).join(" ");
    check(/Thursday/i.test(words), "incorrect synthetic transcript");
  } else {
    const refused = await invoke("transcribe", { id: 1 }).then(
      () => false,
      () => true,
    );
    check(refused, "transcribed without a model");
  }
  const request = {
    audioId: 1,
    transcript: words,
    summary: {
      exercise: "release",
      followUp: false,
      durationMs: window.sampleDuration,
      speechMs: delivery.speechMs,
      gaps: delivery.gaps.length,
    },
  };
  const id = await invoke("save_session", { request });
  const refused = await invoke("delete_history", { confirmed: false }).then(
    () => false,
    () => true,
  );
  check(refused && (await invoke("history")).length === 1, "unconfirmed deletion");
  await invoke("discard_clip", { id: 1 });
  const entry = await invoke("session_details", { id });
  check(
    entry.transcript === words && entry.take.durationMs === window.sampleDuration,
    "saved take changed",
  );
  await invoke("discard_clip", { id: entry.take.id });
  await invoke("delete_session", { id });
  check((await invoke("history")).length === 0, "deletion failed");
  await invoke("remove_model");
  check((await invoke("model_status")) === "missing", "removal failed");
  await invoke("clear_session", { quit: false });
  if (window.testModel && "__LISANI_MAC__" in window)
    await waitFor(
      () =>
        window.speechSynthesis
          ?.getVoices()
          .some((voice) => voice.localService && /^en[-_]/i.test(voice.lang)),
      "no local English voice in WebKit",
    );
  window.lisaniCheck = "menu";
  await waitFor(() => button("Download English"), "settings did not open");
  window.lisaniCheck = "typing an answer";
  await press("Today");
  await press("Start practice");
  await press("Continue without recording");
  await press("Continue");
  await press("Ask a follow-up");
  await waitFor(() => button("Redo answer"), "typed answer was not accepted");
  window.lisaniCheck = "close";
  await waitFor(() => button("Discard and quit"), "window closed without confirming");
  await press("Continue");
  await press("Continue without recording");
  await press("Continue");
  await press("Finish");
  await press("Save and finish");
  await press("Progress");
  await waitFor(() => document.querySelector(".exercise-row"), "no saved practice");
  await press("Clear history");
  await press("Delete all practices");
  await waitFor(() => document.querySelector(".empty"), "history not cleared");
  window.lisaniCheck = "done";
})().catch((e) => {
  window.lisaniCheck = `failed ${window.lisaniCheck} · ${String(e)}`;
});
