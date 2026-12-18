(async () => {
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const delay = () => new Promise((resolve) => setTimeout(resolve, 50));
  const button = (name) =>
    Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === name || b.getAttribute("aria-label") === name,
    );
  async function waitFor(condition, message, timeout = 8000) {
    const deadline = performance.now() + timeout;
    while (performance.now() < deadline) {
      if (condition()) return;
      await delay();
    }
    throw new Error(message);
  }
  async function press(name) {
    await waitFor(() => button(name)?.disabled === false, `missing or disabled ${name}`);
    button(name).click();
    await delay();
  }
  const invoke = (name, args) => window.__TAURI_INTERNALS__.invoke(name, args);
  window.lisaniCheck = "setup";
  await press("Skip to Today");
  window.lisaniCheck = "local commands";
  check(
    ["granted", "prompt", "denied", "restricted", "unknown"].includes(
      await invoke("microphone_access"),
    ),
    "unexpected microphone permission",
  );
  check(
    (await invoke("provider_status", { provider: "openai" })).state === "missing",
    "key activated without consent",
  );
  await invoke("plugin:app|set_app_theme", { theme: null });
  check((await invoke("history")).length === 0, "test history must be empty");
  const build = await invoke("update_info");
  check(build.enabled === false, "expected local build");
  await press("Settings");
  await press("About Lisani");
  await waitFor(
    () => document.querySelector(".about")?.textContent.includes(build.version),
    "missing installed version",
  );
  check(!button("Check for updates"), "local build offered online updates");
  await press("Back to Settings");
  await press("Today");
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
  await invoke("clear_session", { quit: false });

  async function denied(name, args = {}) {
    await invoke(name, args).then(
      () => {
        throw new Error(`unexpected command success ${name}`);
      },
      () => {},
    );
  }
  function change(field, value) {
    check(field, "missing selection");
    field.value = value;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const mic = () => document.querySelector('select[aria-label="Microphone"]');
  const pressEscape = () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
  await denied("start_recording", { deviceId: "lisani-fixture" });
  await denied("switch_microphone", { deviceId: "lisani-fixture", recordingId: 1 });
  for (const old of [
    "configure_shortcut",
    "prepare_dictation",
    "local_voice_status",
    "indicator_state",
  ])
    await denied(old);

  window.lisaniCheck = "menu";
  await waitFor(() => button("About Lisani"), "menu did not open settings");
  await waitFor(() => mic()?.options.length === 3, "missing test microphones");
  check(!button("Dictation settings"), "unexpected dictation");
  await press("Today");
  await press("Quick breath");
  check(!button("Pace a sentence") && !button("AI practice call"), "offline handoff");
  await press("Start");
  await press("Pause");
  await press("Resume");
  pressEscape();
  await waitFor(() => document.querySelector(".today textarea"), "missing situation field");
  const draft = document.querySelector(".today textarea");
  draft.setRangeText("Move my appointment.");
  draft.dispatchEvent(new Event("input", { bubbles: true }));
  await press("Start rehearsing");
  await waitFor(() => button("Back to Today"), "partner settings did not open");
  await denied("start_recording", { deviceId: "lisani-fixture" });
  await denied("begin_conversation", {
    setup: {
      model: "lfm3-audio-2b",
      voice: "default",
      speed: 1,
      difficulty: "gentle",
      language: "English",
    },
    confirmed: true,
    scene: null,
  });
  window.lisaniCheck = "isolated partner";
  change(document.querySelector('select[aria-label="Conversation partner"]'), "openai");
  await press("Add key");
  await press("Back to Today");
  await window.checkOnboarding({ button, check, denied, invoke, press, waitFor });
  await press("Start rehearsing");
  await press("Start speaking");
  await waitFor(() => button("Done speaking") && document.querySelector(".signal"), "no signal");
  check(!button("Cancel recording"), "duplicate recorder control");
  check(
    !document.querySelector(".recorder").textContent.match(/Listening|Speech detected|Recording/),
    "extra status line",
  );
  const first = (await invoke("meter")).recordingId;
  await denied("switch_microphone", { deviceId: "lisani-missing", recordingId: first });
  check((await invoke("meter")).recordingId === first, "failed switch lost the input");
  if (window.testModel) {
    await waitFor(
      () => document.querySelector(".live-words")?.textContent.match(/Thursday/i),
      "live speech unavailable",
      15000,
    );
    await press("Hide live transcript");
    check(!document.querySelector(".live-words"), "hidden words still visible");
    await press("Show live transcript");
  }
  window.lisaniCheck = "switch input";
  change(mic(), "lisani-second");
  await waitFor(
    () => document.querySelector(".input-source bdi")?.textContent === "Second synthetic input",
    "microphone did not change",
  );
  check((await invoke("meter")).recordingId !== first, "stale meter");
  await denied("live_transcript", { recordingId: first });
  await denied("switch_microphone", { deviceId: null, recordingId: first });
  check(button("Done speaking"), "switch closed the take");
  pressEscape();
  await waitFor(() => button("Start speaking"), "Escape did not discard");
  await denied("meter");
  window.lisaniCheck = "finish a turn";
  await press("Start speaking");
  await waitFor(() => button("Done speaking"), "recording did not start");
  change(mic(), "");
  await waitFor(
    () => document.querySelector(".input-source bdi")?.textContent === "Synthetic input",
    "could not restore default",
  );
  await press("Done speaking");
  if (window.testModel) {
    await waitFor(
      () => document.querySelector(".focus h1")?.textContent === "How about Thursday?",
      "no partner reply",
    );
    await press("End conversation");
    await waitFor(
      () => document.querySelector(".quotation")?.textContent.match(/Thursday/i),
      "no review words",
      15000,
    );
    await press("Finish");
    const keep = document.querySelectorAll(".finish-options input[type=checkbox]")[1];
    check(keep, "missing recording choice");
    keep.click();
    await press("Save and finish");
    const saved = (await invoke("history"))[0];
    check(saved?.hasAudio && !saved.hasText, "wrong save options");
    const detail = await invoke("session_details", { id: saved.id });
    check(
      detail.take.durationMs === window.sampleDuration * 2,
      "switch did not preserve both parts",
    );
    await invoke("discard_clip", { id: detail.take.id });
    await press("Progress");
    await press("Clear history");
    await press("Delete all practices");
    await waitFor(() => document.querySelector(".empty"), "history not cleared");
    await press("Today");
  } else {
    await waitFor(
      () => document.querySelector("[role=alert]")?.textContent.includes("Nothing sent"),
      "silence was submitted",
    );
    await press("End conversation");
  }
  await press("Practice call");
  window.lisaniCheck = "close";
  await waitFor(() => button("Discard and quit"), "no window close confirmation");
  await press("Continue");
  await press("Start conversation");
  await press("Start speaking");
  await waitFor(() => document.querySelector(".signal"), "no mic to clear on reload");
  window.lisaniCheck = "done";
})().catch((e) => {
  window.lisaniCheck = `failed ${window.lisaniCheck} · ${String(e)}`;
});
