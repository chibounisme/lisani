(async () => {
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const delay = () => new Promise((resolve) => setTimeout(resolve, 50));
  const button = (name) =>
    Array.from(
      (document.querySelector("dialog[open]") ?? document).querySelectorAll("button"),
    ).find((b) => b.textContent.trim() === name || b.getAttribute("aria-label") === name);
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
    await document.activeViewTransition?.finished;
  }
  const today = () => document.querySelector("main[data-page=today] textarea");
  const invoke = (name, args) => window.__TAURI_INTERNALS__.invoke(name, args);
  const key = () => invoke("provider_status", { provider: "openai" });
  await window.finishSetup({ button, check, denied, invoke, key, press, waitFor });
  window.lisaniCheck = "local commands";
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
  await waitFor(() => document.querySelector("main[data-page=settings]"), "About stayed open");
  await press("Today");
  // The later menu check must see newly opened Settings, never the outgoing page.
  await waitFor(today, "Today not ready for the menu check");
  check(!(await invoke("camera_access", { id: 0, confirmed: false })), "camera consent bypassed");
  await denied("live_media", { id: 1 });
  await denied("plugin:event|emit", { event: "test", payload: null });
  window.lisaniCheck = "delivery and history";
  const delivery = await invoke("delivery", { id: 1 });
  check(delivery.signal === (window.testSpeech ? "usable" : "noSpeech"), "unexpected signal");
  const words = "Wait until Thursday.";
  const range = { startMs: 0, endMs: window.sampleDuration };
  const request = {
    audioId: 1,
    transcript: words,
    phrases: [{ ...range, text: words }],
    summary: {
      exercise: "release",
      followUp: false,
      durationMs: window.sampleDuration,
      speechMs: delivery.speechMs,
      gaps: delivery.gaps.length,
    },
  };
  await denied("save_session", { request: { ...request, keepCamera: true } });
  if (window.testSpeech) {
    request.moments = [
      {
        kind: "clarity",
        ...range,
        original: "Thursday",
        suggestion: "this Thursday",
        status: "confirmed",
      },
    ];
  }
  const id = await invoke("save_session", { request });
  await denied("delete_history", { confirmed: false });
  check((await invoke("history")).length === 1, "unconfirmed deletion");
  await invoke("discard_clip", { id: 1 });
  const entry = await invoke("session_details", { id });
  check(
    entry.transcript === words && entry.take.durationMs === window.sampleDuration,
    "saved take changed",
  );
  if (window.testSpeech) {
    check(entry.phrases?.map((s) => s.text).join(" ") === words, "phrase times lost");
    check(entry.moments?.[0]?.status === "confirmed", "confirmation lost");
  } else {
    check(!entry.phrases && !entry.moments, "timings invented for silence");
  }
  check(!entry.frames, "unrequested frames");
  await invoke("discard_clip", { id: entry.take.id });
  await invoke("delete_session", { id });
  check((await invoke("history")).length === 0, "deletion failed");
  await invoke("clear_session", { quit: false });
  async function denied(name, args = {}) {
    try {
      await invoke(name, args);
    } catch {
      return;
    }
    throw new Error(`unexpected command success ${name}`);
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
  await denied("configure_shortcut");
  await denied("prepare_dictation");
  await denied("local_voice_status");
  await denied("indicator_state");
  window.lisaniCheck = "menu";
  await waitFor(() => button("About Lisani"), "menu did not open settings");
  await waitFor(() => mic()?.options.length === 3, "missing test microphones");
  check(!button("Dictation settings"), "unexpected dictation");
  check(!button("Sample call and setup"), "Settings offered first launch again");
  await window.selectManualTurns({ change, check, press });
  await press("Providers");
  const enabled = document.querySelector('.partner-settings input[role="switch"]');
  check(enabled?.checked, "setup left OpenAI off");
  enabled.click();
  await press("Today");
  await waitFor(today, "Settings stayed open");
  await window.verifyOfflineBreak({ button, check, press, pressEscape, waitFor });
  const scene = await window.reviewScene({ button, check, press, waitFor });
  await press("Set up AI partner");
  await waitFor(
    () => document.querySelector(".settings .partner-settings"),
    "partner settings not shown",
  );
  check(!document.querySelector("dialog, .today"), "partner setup outside Settings");
  await denied("start_recording", { deviceId: "lisani-fixture" });
  await window.verifyPartner({ button, check, denied, key, press, waitFor });
  await waitFor(
    () =>
      document.querySelector(".scene-fields textarea")?.value === scene.situation &&
      document.querySelector(".scene-fields input")?.value === scene.listener,
    "lost scene during partner setup",
  );
  check((await invoke("list_usage")).length === 0, "draft sent during partner setup");
  await press("Start conversation");
  await waitFor(() => button("Start speaking"), "missing opening");
  await denied("start_recording", { deviceId: "lisani-fixture", camera: true });
  await press("Start speaking");
  await waitFor(() => button("Send reply") && document.querySelector(".signal"), "no signal");
  check(!button("Cancel recording"), "duplicate recorder control");
  check(
    !document.querySelector(".recorder").textContent.match(/Listening|Speech detected|Recording/),
    "extra status line",
  );
  const first = (await invoke("meter")).recordingId;
  await denied("switch_microphone", { deviceId: "lisani-missing", recordingId: first });
  check((await invoke("meter")).recordingId === first, "failed switch lost the input");
  check(!document.querySelector(".live-words"), "unexpected local transcription");
  window.lisaniCheck = "switch input";
  change(mic(), "lisani-second");
  await waitFor(
    () => document.querySelector(".input-source bdi")?.textContent === "Second synthetic input",
    "microphone did not change",
  );
  check((await invoke("meter")).recordingId !== first, "stale meter");
  await denied("live_media", { id: first });
  await denied("switch_microphone", { deviceId: null, recordingId: first });
  check(button("Send reply"), "switch closed the take");
  pressEscape();
  await waitFor(() => button("Start speaking"), "Escape did not discard");
  await denied("meter");
  await denied("clear_usage", { confirmed: true });
  check(!button("Type a reply") && !document.querySelector("textarea"), "typed turn");
  window.lisaniCheck = "finish a turn";
  await press("Start speaking");
  await waitFor(() => button("Send reply"), "recording did not start");
  change(mic(), "");
  await waitFor(
    () => document.querySelector(".input-source bdi")?.textContent === "Synthetic input",
    "could not restore default",
  );
  await press("Send reply");
  if (window.testSpeech) {
    await waitFor(
      () => document.querySelector(".focus h1")?.textContent === "How about Thursday?",
      "no partner reply",
      2 * window.sampleDuration + 8000,
    );
    await window.verifyReview({ button, press, waitFor, check, invoke, scene });
    await press("Progress");
    await waitFor(() => document.querySelector(".history .list-row"), "missing saved run");
    document.querySelector(".history .list-row").click();
    await waitFor(
      () =>
        document.querySelector(".saved .partner-feedback")?.textContent.includes("specific time") &&
        button("Play answer") &&
        document.querySelector(".saved .saved-phrase button"),
      "missing saved feedback, answer or phrase",
    );
    await waitFor(
      () => !document.querySelector(".saved [role=status]"),
      "saved measurement did not finish",
    );
    check(!document.querySelector(".saved [role=alert]"), "saved recording could not be measured");
    await press("Back to Progress");
    await press("Clear history");
    await press("Delete all practices");
    await waitFor(() => document.querySelector(".empty"), "history not cleared");
    await press("Today");
  } else {
    await waitFor(
      () => document.querySelector("[role=alert]")?.textContent.includes("Nothing sent"),
      "silence was submitted",
    );
    await window.hangUp({ press, check });
  }
  await window.verifyUsage({ check, denied, invoke, press, waitFor });
  await window.verifyLiveInput({ check, denied, invoke, key, scene });
  await window.reviewScene({ button, check, press, waitFor });
  window.lisaniCheck = "close";
  await waitFor(() => button("Discard and quit"), "no window close confirmation");
  await press("Continue");
  window.lisaniCheck = "camera consent";
  check(!button("Turn on camera"), "camera control outside call");
  await press("Start conversation");
  await press("Turn on camera");
  await waitFor(() => button("Turn off camera"), "camera access not granted");
  await press("Start speaking");
  await waitFor(() => document.querySelector(".signal") && mic()?.disabled, "camera not recording");
  await denied("switch_microphone", {
    deviceId: "lisani-second",
    recordingId: (await invoke("meter")).recordingId,
  });
  if (window.testSpeech) {
    await press("Send reply");
    await waitFor(
      () => button("Start speaking"),
      "camera reply failed",
      window.sampleDuration + 8000,
    );
    await press("Start speaking");
  }
  await waitFor(() => document.querySelector(".signal"), "no mic to clear on reload");
  window.lisaniCheck = "done";
})().catch((e) => {
  window.lisaniCheck = `failed ${window.lisaniCheck} · ${String(e)}`;
});
