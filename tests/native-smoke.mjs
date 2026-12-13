(async () => {
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const delay = () => new Promise((resolve) => setTimeout(resolve, 50));
  const button = (name) =>
    Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === name || b.getAttribute("aria-label") === name,
    );
  async function waitFor(condition, message) {
    const deadline = performance.now() + 8000;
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
  if (button("Finish setup")) await press("Finish setup");
  window.lisaniCheck = "local commands";
  check(
    ["granted", "prompt", "denied", "restricted", "unknown"].includes(
      await invoke("microphone_access"),
    ),
    "unexpected microphone permission",
  );
  check((await invoke("openai_status")).storage === "none", "key activated without consent");
  await invoke("plugin:app|set_app_theme", { theme: null });
  check((await invoke("history")).length === 0, "test history must be empty");
  const build = await invoke("update_info");
  check(build.enabled === false, "expected local build");
  await press("About Lisani");
  await waitFor(
    () => document.querySelector("dialog[open] .about")?.textContent.includes(build.version),
    "missing installed version",
  );
  check(!button("Check for updates"), "local build offered online updates");
  await press("Close");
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
  await press("Dictation settings");
  await press("Try dictation");
  await waitFor(() => button("Start dictation"), "manual dictation was unavailable");
  window.lisaniCheck = "blocked dictation";
  await waitFor(() => window.manualReopened, "shortcut ignored manual dictation");
  check(button("Start dictation"), "shortcut replaced the manual screen");
  await press("Close dictation");
  await waitFor(() => button("Try dictation"), "manual dictation did not return to Settings");
  window.lisaniCheck = "start dictation";
  if (window.testModel) {
    await new Promise((resolve) => {
      window.dictationStarted = resolve;
    });
    await waitFor(() => button("Stop dictation"), "tray action did not start dictation");
    await waitFor(
      () => /Thursday/i.test(document.querySelector(".live-words")?.textContent),
      "no dictation draft",
    );
    window.lisaniCheck = "cancel dictation";
    await waitFor(() => button("Try dictation"), "cancelled draft did not close");
    check(!document.querySelector(".live-words"), "draft survived cancellation");
    window.lisaniCheck = "retry dictation";
    await new Promise((resolve) => {
      window.dictationStarted = resolve;
    });
    await waitFor(() => button("Stop dictation"), "could not dictate after cancelling");
    window.lisaniCheck = "stop dictation";
    await waitFor(
      () => /Thursday/i.test(document.querySelector(".dictation textarea")?.value),
      "missing local dictation result",
    );
    window.lisaniCheck = "find preview";
    await waitFor(() => window.previewReopened, "the shortcut hid my previous dictation");
    check(/Thursday/i.test(document.querySelector(".dictation textarea")?.value), "lost preview");
    await press("Done");
  } else {
    await waitFor(
      () => document.querySelector(".dictation") && button("Download English"),
      "no model recovery",
    );
    check(!button("Stop dictation"), "started without a verified model");
    await press("Close dictation");
  }
  await waitFor(() => button("Try dictation"), "dictation did not return to settings");
  check((await invoke("history")).length === 0, "dictation added history");
  window.lisaniCheck = "recording review";
  await press("Today");
  await press("Start practice");
  await press("Start speaking");
  await press("Cancel recording");
  await press("Start speaking");
  await press("Done speaking");
  await waitFor(() => button("Finish"), "missing review actions");
  await waitFor(
    () =>
      window.testModel
        ? /Thursday/i.test(document.body.textContent) &&
          button("Analyze with AI") &&
          !document.querySelector(".openai-advice")
        : document.body.textContent.includes("enough clear speech"),
    "missing practice analysis",
  );
  await press("End practice");
  await press("Discard session");
  await waitFor(() => button("Start practice"), "could not leave review");
  await invoke("remove_model");
  check((await invoke("model_status")) === "missing", "removal failed");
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
