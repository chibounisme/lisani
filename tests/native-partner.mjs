window.verifyConversationSettings = async ({ check, button }) => {
  window.lisaniCheck = "conversation settings";
  const fields = document.querySelectorAll(".settings select");
  check(
    fields.length === 2 &&
      document.querySelector('select[name="appLanguage"]')?.value === "en" &&
      document.querySelector(".settings .microphone-setting select"),
    "expected only app language and default microphone",
  );
  check(!button("Preview voice"), "unexpected voice preview");
  check(!button("AI settings") && !button("Conversation"), "unexpected settings tabs");
};

window.verifyLiveInput = async ({ check, denied, invoke, key, scene }) => {
  window.lisaniCheck = "live microphone";
  const setup = {
    model: "gpt-live-1.2",
    voice: "marin",
    revision: (await key()).revision,
    speed: 1,
    difficulty: "everyday",
    language: "English",
    live: true,
  };
  await invoke("begin_session");
  const id = await invoke("begin_conversation", { setup, scene, confirmed: true });
  const sdp = [
    "v=0",
    "m=audio 9 UDP/TLS/RTP/SAVPF 111",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "m=video 9 UDP/TLS/RTP/SAVPF 96",
    "a=rtpmap:96 H264/90000",
  ].join("\r\n");
  await invoke("live_offer", { id, sdp, camera: true });
  const input = { liveId: id, deviceId: "lisani-fixture" };
  await denied("start_recording", { ...input, liveId: id + 1 });
  await denied("start_recording", { ...input, camera: true });
  for (const camera of [false, true]) {
    if (camera) check(await invoke("camera_access", { id, confirmed: true }), "camera denied");
    await invoke("start_recording", { ...input, camera });
    const plain = await invoke("meter");
    check(!("live" in plain), "plain meter returned media");
    const args = { liveId: id, recordingId: plain.recordingId, confirmed: true };
    await denied("meter", { ...args, confirmed: false });
    await denied("meter", { ...args, liveId: id + 1 });
    await denied("meter", { ...args, recordingId: plain.recordingId + 1 });
    const deadline = performance.now() + 3000;
    let samples = 0;
    let frames = 0;
    do {
      const { live } = await invoke("meter", args);
      samples += atob(live.audio).length / 2;
      frames += live.frames.length;
    } while (samples < window.liveDuration * 16 && performance.now() < deadline);
    check(samples === window.liveDuration * 16 && samples % 320 === 0, "invalid live PCM");
    check(
      camera ? frames > 0 && frames <= Math.ceil(window.liveDuration / 200) : !frames,
      "unexpected live camera frame",
    );
    await invoke("cancel_recording");
    await denied("meter", args);
  }
  await invoke("end_conversation", { id });
  await invoke("clear_session", { quit: false });
  await invoke("clear_usage", { confirmed: true });
};

window.verifyOfflineBreak = async ({ button, check, press, pressEscape, waitFor }) => {
  window.lisaniCheck = "offline Breathing";
  // The partner is local. Drive the webview's network events independently of the host.
  function connect(online) {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: online });
    window.dispatchEvent(new Event(online ? "online" : "offline"));
  }
  const offline = () =>
    document.querySelector("main[data-page=today] h1")?.textContent === "You’re offline";
  connect(false);
  await waitFor(offline, "Practice did not switch offline");
  await document.activeViewTransition?.finished;
  check(!document.querySelector(".today .scenarios"), "offline rehearsal available");
  await press("Try breathing");
  check(!button("Pace a sentence") && !button("AI practice call"), "offline handoff");
  await press("Start");
  await press("Pause");
  await press("Resume");
  await waitFor(() => button("Pause"), "guide did not resume");
  pressEscape();
  await waitFor(offline, "Escape did not return to offline Practice");
  window.lisaniCheck = "reconnect";
  connect(true);
  await waitFor(() => button("Start"), "reconnection did not restore rehearsal");
};

window.selectScenario = async ({ button, check, waitFor }) => {
  const title = "Reschedule an appointment";
  const choice = (name) =>
    [...document.querySelectorAll(".scenarios label")]
      .find((label) => label.textContent.trim() === name)
      ?.querySelector("input");
  await waitFor(() => choice(title), "missing appointment scenario");
  check(!document.querySelector(".today textarea, .today input[type=text]"), "custom scene fields");
  choice("Order a coffee").click();
  await waitFor(() => choice("Order a coffee").checked, "coffee not selected");
  choice(title).click();
  await waitFor(
    () =>
      choice(title).checked &&
      !choice("Order a coffee").checked &&
      button("Start")?.disabled === false,
    "scenario selection failed",
  );
  return {
    listener: "Receptionist",
    situation:
      "I’m calling the front desk. I want to move my Tuesday appointment to another day and confirm the new time.",
  };
};

window.verifyPartner = async ({ button, check, denied, key, press, scene, waitFor }) => {
  window.lisaniCheck = "isolated partner";
  check(!button("Start"), "unexpected partner");
  await press("Connect");
  await waitFor(() => button("Manage") && button("Start")?.disabled === false, "missing key");
  const { revision } = await key();
  for (const provider of ["gemini", "openrouter"]) {
    await denied("provider_status", { provider });
    await denied("set_provider_key", { provider, revision, action: "restore" });
    await denied("remove_provider_key", { provider, revision, confirmed: true });
  }
  const current = await key();
  check(current.state === "ready" && current.revision === revision, "OpenAI key changed");
  const retired = {
    "gpt-realtime-2.1-mini": "marin",
    "gpt-realtime-2.1": "marin",
    "gpt-6-luna": "system",
    "lfm3-audio-2b": "default",
    "gemini-4-live": "Kore",
    "openai/gpt-6-luna": "system",
    "google/gemini-3.1-flash-lite": "system",
  };
  for (const [model, voice] of Object.entries(retired)) {
    const setup = {
      model,
      voice,
      revision,
      live: true,
      speed: 1,
      difficulty: "everyday",
      language: "English",
    };
    await denied("begin_conversation", { setup, confirmed: true, scene });
  }
  const setup = {
    model: "gpt-live-1.2",
    voice: "marin",
    revision,
    live: true,
    speed: 1,
    difficulty: "everyday",
    language: "English",
  };
  await denied("begin_conversation", { setup, scene, confirmed: false });
  await denied("begin_conversation", { setup, scene: null, confirmed: true });
  await denied("begin_conversation", {
    setup: { ...setup, voice: "gleam" },
    scene,
    confirmed: true,
  });
  await denied("validate_review", { id: 0, text: "Try confirming the date.", assessment: {} });
  await denied("live_offer", { id: 0, sdp: "invalid", camera: false });
  for (const listener of ["", "Noor and Mira"]) {
    const scene = { situation: "Move my lesson to Thursday.", listener };
    await denied("begin_conversation", { setup, scene, confirmed: true });
  }
};

window.hangUp = async ({ press, check, feedback = false }) => {
  await press("End call");
  check(document.querySelector("dialog[open]"), "no hang-up confirmation");
  await press(feedback ? "Get feedback" : "End call");
};

window.verifyReview = async ({ button, press, waitFor, check, invoke, scene }) => {
  await window.hangUp({ press, check, feedback: true });
  await waitFor(
    () => document.querySelector(".partner-feedback")?.textContent.includes("specific time"),
    "missing partner feedback",
  );
  check(
    document.querySelectorAll(".assessment dt").length === 3,
    "missing conversation assessment",
  );
  await press("Answers");
  await waitFor(
    () => document.querySelector(".transcript .quotation")?.textContent.match(/Thursday/i),
    "no review words",
    15000,
  );
  await press("Speech analysis");
  check(document.querySelector(".stats")?.textContent.includes("Speech share"), "missing timing");

  document.querySelector(".conversation-stats summary").click();
  await waitFor(
    () => document.querySelector('[aria-label="Comparison"]')?.textContent.includes("Time in gaps"),
    "missing conversation totals",
  );
  await press("Finish");
  await waitFor(() => button("Save"), "missing save options");
  const recording = document.querySelector(".finish-options select");
  check(recording?.value === "none", "recording opt-in missing");
  recording.value = "one";
  recording.dispatchEvent(new Event("change", { bubbles: true }));
  for (const name of ["Scenario and feedback", "Transcript"]) {
    const option = document.querySelector(`.finish-options input[aria-label="${name}"]`);
    check(option && !option.checked, `expected opt-in for ${name}`);
    option.click();
  }
  await press("Save");
  await waitFor(() => document.querySelector(".today .scenarios"), "save did not finish");
  const saved = (await invoke("history"))[0];
  check(saved?.hasAudio && saved.hasText && saved.hasReview, "wrong save options");
  check(saved.summary.exercise === "conversation-personal", "wrong saved exercise");
  check(saved.summary.language === "English", "wrong saved partner language");
  const totals = saved.summary.conversation;
  check(
    totals.answers === 1 && totals.speechMs === saved.summary.speechMs,
    "wrong conversation measurements",
  );
  check(
    totals.assessment.clarity === "yes" && !JSON.stringify(totals).includes("reason"),
    "wrong assessment",
  );
  check(totals.model === "gpt-live-1.2", "unexpected model in history");
  check(totals.mode === "natural" && totals.difficulty === "everyday", "wrong call settings");
  check(!saved.moments && !saved.frames && !saved.phrases, "history exposed answer details");
  const detail = await invoke("session_details", { id: saved.id });
  check(detail.phrases?.[0]?.text.includes("Thursday"), "missing GPT-Live phrase");
  check(detail.phrases[0].endMs <= detail.take.durationMs, "phrase extends past the recording");
  check(
    saved.listener === scene.listener &&
      detail.review?.scene.listener === scene.listener &&
      detail.review.scene.situation === scene.situation &&
      detail.review.answerNumber === 1 &&
      detail.review.feedback?.text.includes("specific time"),
    "saved review lost scene, partner or feedback",
  );
  check(detail.take.durationMs === window.liveDuration, "muted takes leaked into the saved answer");
  await invoke("discard_clip", { id: detail.take.id });
};
