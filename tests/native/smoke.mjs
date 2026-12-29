(async () => {
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const delay = () => new Promise((resolve) => setTimeout(resolve, 50));
  const button = (name) =>
    Array.from(
      (document.querySelector("dialog[open]") ?? document).querySelectorAll("button"),
    ).find(
      (b) =>
        b.getClientRects().length &&
        (b.textContent.trim() === name || b.getAttribute("aria-label") === name),
    );
  async function waitFor(condition, message, timeout = 8000) {
    const deadline = performance.now() + timeout;
    while (performance.now() < deadline) {
      if (await condition()) return;
      await delay();
    }
    throw new Error(message);
  }
  async function press(name) {
    await waitFor(
      () =>
        button(name)?.disabled === false && button(name).getAttribute("aria-disabled") !== "true",
      `missing or disabled ${name}`,
    );
    button(name).click();
    await delay();
    await document.activeViewTransition?.finished;
  }
  const today = () => document.querySelector("main[data-page=today] .scenarios");
  const invoke = (name, args) => window.__TAURI_INTERNALS__.invoke(name, args);
  const key = () => invoke("provider_status", { provider: "openai" });
  await window.finishSetup({ button, check, denied, invoke, key, press, waitFor });
  window.lisaniCheck = "local commands";
  await invoke("plugin:app|set_app_theme", { theme: null });
  check((await invoke("archive_list")).length === 0, "test archive must be empty");
  await window.verifyAbout({ check, button, invoke, press, today, waitFor });
  await denied("live_media", { id: 1 });
  await denied("plugin:event|emit", { event: "test", payload: null });
  window.lisaniCheck = "delivery and history";
  const delivery = await invoke("delivery", { id: 1 });
  check(delivery.signal === (window.testSpeech ? "usable" : "noSpeech"), "unexpected signal");
  const words = "Wait until Thursday.";
  const [legacy] = await invoke("history");
  check(legacy?.hasAudio && legacy.hasText, "missing legacy take");
  const { id } = legacy;
  await denied("save_session", { request: {} });
  await denied("archive_clear", { confirmed: false });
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
  await window.verifyArchive({ check, denied, invoke, key });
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
  await waitFor(() => button("Disconnect"), "menu did not open connected settings");
  await waitFor(
    () => document.querySelector('select[aria-label="Default microphone"]')?.options.length === 3,
    "missing test microphones",
  );
  check(!button("Dictation settings"), "unexpected dictation");
  check(!button("Sample call and setup"), "Settings offered first launch again");
  await window.verifyConversationSettings({ check, button });
  await press("Disconnect");
  await waitFor(() => button("Connect"), "OpenAI did not disconnect");
  await press("Practice");
  await waitFor(today, "Settings stayed open");
  await window.verifyOfflineBreak({ button, check, press, pressEscape, waitFor });
  const scene = await window.selectScenario({ button, check, waitFor });
  await press("Start");
  await waitFor(
    () => document.querySelector("dialog[open]") && button("Connect"),
    "missing connection prompt",
  );
  check(
    !document.querySelector(".today")?.getClientRects().length,
    "partner setup exposed another page",
  );
  await denied("start_recording", { deviceId: "lisani-fixture" });
  await window.verifyPartner({ button, check, denied, key, press, scene, waitFor });
  check((await invoke("list_usage")).length === 0, "draft sent during partner setup");
  // WebKit can report a covered test window as hidden. Drive both states with synthetic input.
  let foreground = false;
  Object.defineProperties(document, {
    hidden: { get: () => !foreground, configurable: true },
    hasFocus: { value: () => foreground, configurable: true },
  });
  document.dispatchEvent(new Event("visibilitychange"));
  await press("Start");
  await waitFor(
    () => document.querySelector("main.focus [role=status]")?.textContent === "Connecting…",
    "missing foreground check",
  );
  await denied("meter");
  check((await invoke("list_usage")).length === 0, "call started in the background");
  foreground = true;
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("focus"));
  const listening = () => button("Mute") && document.querySelector(".signal");
  const muted = () => button("Unmute") && !document.querySelector(".signal");
  async function reply() {
    await waitFor(
      async () => listening() && (await invoke("meter")).analyzedMs >= window.liveDuration,
      "missing live input",
    );
    // Let the client's next meter poll drain the final audio block.
    await delay();
    window.dispatchEvent(new Event("live-model-reply"));
    if (window.testSpeech)
      await waitFor(
        () =>
          listening() &&
          document.querySelector(".live-caption p")?.textContent.includes("Thursday"),
        "no partner reply or live microphone",
      );
  }
  const ready = () =>
    listening() && document.querySelector(".live-caption p")?.textContent.includes("Tuesday");
  await waitFor(ready, "microphone did not open during the first question");
  check(
    document.querySelector(".call-header strong")?.textContent === "Reschedule an appointment",
    "lost selected scenario",
  );
  await denied("start_recording", { deviceId: "lisani-fixture", camera: true });
  check(!button("Call settings") && !button("Record") && !button("Send"), "manual call controls");
  check(!document.querySelector(".recorder [role=timer], .live-words"), "unexpected call status");
  const first = (await invoke("meter")).recordingId;
  await denied("switch_microphone", { deviceId: "lisani-missing", recordingId: first });
  check((await invoke("meter")).recordingId === first, "failed switch lost the input");
  window.lisaniCheck = "switch input";
  change(mic(), "lisani-second");
  await waitFor(muted, "changing inputs did not mute");
  await press("Unmute");
  await waitFor(
    () =>
      listening() &&
      document.querySelector(".input-source bdi")?.textContent === "Second synthetic input",
    "microphone did not change",
  );
  check((await invoke("meter")).recordingId !== first, "stale meter");
  await denied("live_media", { id: first });
  await denied("switch_microphone", { deviceId: null, recordingId: first });
  pressEscape();
  await waitFor(muted, "Escape did not mute");
  await waitFor(
    async () =>
      invoke("meter").then(
        () => false,
        () => true,
      ),
    "muted input was not released",
  );
  await denied("clear_usage", { confirmed: true });
  check(!button("Type a reply") && !document.querySelector("textarea"), "typed turn");
  window.lisaniCheck = "finish a turn";
  change(mic(), "");
  await waitFor(
    () => document.querySelector(".input-source bdi")?.textContent === "Synthetic input",
    "could not restore default",
  );
  await press("Unmute");
  if (window.testSpeech) await reply();
  await window.verifyReview({ button, press, waitFor, check, invoke, scene });
  await window.verifyUsage({ check, denied, invoke, press, waitFor });
  await window.verifyLiveInput({ check, denied, invoke, key, scene });
  await window.selectScenario({ button, check, waitFor });
  check(!button("Turn on camera"), "camera control outside call");
  await press("Start");
  await waitFor(ready, "second call not ready");
  window.lisaniCheck = "close";
  await waitFor(() => button("Quit"), "no window close confirmation");
  await press("Cancel");
  await waitFor(muted, "canceling quit resumed capture");
  window.lisaniCheck = "camera";
  check(button("Turn on camera")?.disabled, "camera enabled while muted");
  await press("Unmute");
  await waitFor(listening, "could not return to live microphone");
  await press("Turn on camera");
  check(!document.querySelector("dialog[open]"), "unexpected camera confirmation");
  await waitFor(() => button("Turn off camera"), "camera access not granted");
  const preview = () => document.querySelector(".camera-preview canvas:not([hidden])");
  await waitFor(() => listening() && preview(), "no live self-view");
  await denied("switch_microphone", {
    deviceId: "lisani-second",
    recordingId: (await invoke("meter")).recordingId,
  });
  if (window.testSpeech) await reply();
  await waitFor(listening, "no mic to clear on reload");
  window.lisaniCheck = "done";
})().catch((e) => {
  window.lisaniCheck = `failed ${window.lisaniCheck} · ${String(e)}`;
});
