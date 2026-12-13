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
    await waitFor(
      () => button(name)?.matches(':enabled:not([aria-disabled="true"])'),
      `missing or disabled ${name}`,
    );
    button(name).click();
    await delay();
  }
  const invoke = (name, args) => window.__TAURI_INTERNALS__.invoke(name, args);
  window.lisaniCheck = "setup";
  await window.checkVoice({ invoke, button, check, waitFor, press });
  if (button("Finish setup")) await press("Finish setup");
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
    () => document.querySelector("dialog[open] .about")?.textContent.includes(build.version),
    "missing installed version",
  );
  check(!button("Check for updates"), "local build offered online updates");
  await press("Close");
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
  if (window.testModel && "__LISANI_MAC__" in window)
    await waitFor(
      () =>
        window.speechSynthesis
          ?.getVoices()
          .some((voice) => voice.localService && /^en[-_]/i.test(voice.lang)),
      "no local English voice in WebKit",
    );
  window.lisaniCheck = "menu";
  await waitFor(() => button("Test microphone"), "settings did not open");
  window.lisaniCheck = "synthetic input";
  await waitFor(
    () => document.querySelector('select option[value="lisani-fixture"]'),
    "fixture missing",
  );
  const input = document.querySelector('select option[value="lisani-fixture"]').parentElement;
  input.value = "lisani-fixture";
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await press("Test microphone");
  await waitFor(() => document.querySelector(".mic-check meter"), "no inline level");
  check(button("General") && button("Stop test"), "mic test left settings");
  await press("Stop test");
  await waitFor(
    () =>
      window.testModel
        ? /Thursday/i.test(document.querySelector(".quotation")?.textContent)
        : document.body.textContent.includes("enough clear speech"),
    "missing feedback after stop",
  );
  await press("Close sample");
  await waitFor(
    () => document.body.textContent.includes("Sample deleted on close."),
    "sample not discarded",
  );
  check((await invoke("history")).length === 0, "mic check added history");
  if (window.testVoice) await window.practiseWithVoice({ press, waitFor, button, check });
  await press("Dictation settings");
  const master = () => document.querySelector('input[aria-label="Enable dictation"]');
  await waitFor(() => master() && !master().disabled, "missing dictation control");
  if (!master().checked) master().click();
  await waitFor(() => master().checked && !master().disabled, "could not enable dictation");
  const started = (event) =>
    new Promise((resolve) => {
      window.dictationStarted = resolve;
      window.lisaniCheck = event;
    });
  const idle = () => document.querySelector(".shell:not([inert])");
  if (window.testModel) {
    await started("start dictation");
    check(!idle() && !document.querySelector(".live-words"), "dictation exposed a draft");
    window.lisaniCheck = "cancel dictation";
    await waitFor(idle, "cancel did not release dictation");
    check(!document.querySelector(".notice"), "cancel was reported as an interruption");
    await started("retry dictation");
    window.lisaniCheck = "interrupt dictation";
    await waitFor(
      () =>
        document.querySelector(".notice [role=alert]")?.textContent.includes("Dictation stopped"),
      "no explanation after losing the dictation bar",
    );
    await press("Dismiss notification");
    await started("retry dictation");
    window.lisaniCheck = "stop dictation";
    await waitFor(
      () => /Thursday/i.test(document.querySelector(".dictation-result textarea")?.value),
      "missing local dictation result",
    );
    await press("Close");
    await waitFor(idle, "dictation result did not close");
  } else {
    await press("Today");
    window.lisaniCheck = "start dictation";
    await waitFor(() => idle() && master() && button("Download English"), "no model recovery");
    check(!document.querySelector(".live-words"), "started without a verified model");
  }
  master().click();
  await waitFor(() => !master().checked && !master().disabled, "could not disable dictation");
  check((await invoke("history")).length === 0, "dictation added history");
  window.lisaniCheck = "recording review";
  await press("Today");
  await press("Start practice");
  await press("Start speaking");
  await press("Cancel recording");
  await press("Start speaking");
  await waitFor(() => button("Done speaking"), "recording did not restart after cancellation");
  if (window.testModel)
    await waitFor(() => {
      check(!document.querySelector(".captions [role=status]"), "live transcription failed");
      return /Thursday/i.test(document.querySelector(".live-words")?.textContent);
    }, "no live words in free response");
  await press("Done speaking");
  await waitFor(() => button("Finish"), "missing review actions");
  await waitFor(
    () =>
      window.testModel
        ? /Thursday/i.test(document.body.textContent) &&
          !button("Ask OpenAI…") &&
          !document.querySelector(".openai-advice")
        : document.body.textContent.includes("enough clear speech"),
    "missing practice analysis",
  );
  await press("End practice");
  await press("Discard session");
  await waitFor(() => button("Start practice"), "could not leave review");
  if (window.testModel) await window.checkReading({ press, waitFor, check });
  await invoke("remove_model");
  check((await invoke("model_status")) === "missing", "removal failed");
  window.lisaniCheck = "typing an answer";
  await press("Today");
  await press("Start practice");
  await press("Continue without recording");
  await press("Continue");
  await press("Ask a follow-up");
  await waitFor(() => button("Discard and redo"), "typed answer was not accepted");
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
