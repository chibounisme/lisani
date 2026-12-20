window.selectManualTurns = async ({ change, check, press }) => {
  window.lisaniCheck = "turn-taking";
  await press("Conversation");
  const mode = document.querySelector('select[aria-label="Turn-taking"]');
  check(
    mode?.value === "natural" && mode.selectedOptions[0]?.label === "Natural conversation",
    "expected Natural conversation by default",
  );
  change(mode, "manual");
  check(
    mode.value === "manual" && mode.selectedOptions[0]?.label === "Take your time",
    "could not select Take your time",
  );
};

window.verifyLiveInput = async ({ check, denied, invoke, key, scene }) => {
  window.lisaniCheck = "live microphone";
  const setup = {
    model: "gpt-live-1.2",
    voice: "marin",
    revision: (await key()).revision,
    speed: 1,
    difficulty: "gentle",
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
    } while (!samples && performance.now() < deadline);
    check(samples > 0 && samples <= 8000 && samples % 320 === 0, "invalid live PCM");
    check(frames === Number(camera), "unexpected live camera frame");
    await invoke("cancel_recording");
    await denied("meter", args);
  }
  await invoke("end_conversation", { id });
  await invoke("clear_session", { quit: false });
  await invoke("clear_usage", { confirmed: true });
};

window.verifyOfflineBreak = async ({ button, check, press, pressEscape, waitFor }) => {
  window.lisaniCheck = "offline Quick breath";
  // The partner is local. Drive the webview's network events independently of the host.
  function connect(online) {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: online });
    window.dispatchEvent(new Event(online ? "online" : "offline"));
  }
  const offline = () =>
    document.querySelector("main[data-page=today] h1")?.textContent === "You’re offline";
  connect(false);
  await waitFor(offline, "Today did not switch offline");
  await document.activeViewTransition?.finished;
  check(!document.querySelector(".today textarea"), "offline rehearsal available");
  await press("Quick breath");
  check(!button("Pace a sentence") && !button("AI practice call"), "offline handoff");
  await press("Start");
  await press("Pause");
  await press("Resume");
  await waitFor(() => button("Pause"), "guide did not resume");
  pressEscape();
  await waitFor(offline, "Escape did not return to offline Today");
  window.lisaniCheck = "reconnect";
  connect(true);
  await waitFor(() => button("Review scene"), "reconnection did not restore rehearsal");
};

window.reviewScene = async ({ button, check, press, waitFor }) => {
  const situation = "Move my lesson to Thursday.";
  const listener = "My tutor";
  function fill(field, text) {
    field.setRangeText(text, 0, field.value.length);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  await waitFor(() => document.querySelector(".today textarea"), "missing situation field");
  const draft = document.querySelector(".today textarea");
  check(!draft.value, "unexpected starting situation");
  fill(draft, situation);
  await press("Review scene");
  await waitFor(() => document.querySelector(".scene-fields input"), "missing partner field");
  const role = document.querySelector(".scene-fields input");
  check(!role.value && button("Start conversation")?.disabled, "missing partner accepted");
  fill(role, "Noor and Mira");
  await waitFor(() => role.getAttribute("aria-invalid") === "true", "group accepted");
  check(button("Start conversation")?.disabled, "group enabled start");
  fill(role, listener);
  await waitFor(() => button("Start conversation")?.disabled === false, "single partner rejected");
  return { situation, listener };
};

window.verifyPartner = async ({ button, check, denied, key, press, waitFor }) => {
  window.lisaniCheck = "isolated partner";
  const enabled = document.querySelector('.partner-settings input[role="switch"]');
  check(enabled && !enabled.checked, "unexpected partner");
  enabled.click();
  await waitFor(() => button("Manage"), "missing key");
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
    const setup = { model, voice, revision, speed: 1, difficulty: "gentle", language: "English" };
    await denied("begin_conversation", { setup, confirmed: true, scene: null });
  }
  const setup = {
    model: "gpt-live-1.2",
    voice: "marin",
    revision,
    speed: 1,
    difficulty: "gentle",
    language: "English",
  };
  await denied("begin_conversation", { setup, scene: null, confirmed: false });
  await denied("begin_conversation", {
    setup: { ...setup, voice: "system" },
    scene: null,
    confirmed: true,
  });
  await denied("validate_review", { id: 0, text: "Try confirming the date.", assessment: {} });
  await denied("live_offer", { id: 0, sdp: "invalid", camera: false });
  for (const listener of ["", "Noor and Mira"]) {
    const scene = { situation: "Move my lesson to Thursday.", listener };
    await denied("begin_conversation", { setup, scene, confirmed: true });
  }
  await press("Done");
};

window.hangUp = async ({ press, check }) => {
  await press("Hang up");
  check(document.querySelector("dialog[open]"), "no hang-up confirmation");
  await press("Hang up");
};

window.verifyReview = async ({ button, press, waitFor, check, invoke, scene }) => {
  await window.hangUp({ press, check });
  await waitFor(
    () => document.querySelector(".partner-feedback")?.textContent.includes("specific time"),
    "missing partner feedback",
  );
  await waitFor(
    () => document.querySelector(".quotation")?.textContent.match(/Thursday/i),
    "no review words",
    15000,
  );
  await press("Timing and delivery");
  check(document.querySelector(".stats")?.textContent.includes("Speech share"), "missing timing");

  check(
    document.querySelectorAll(".assessment dt").length === 3,
    "missing conversation assessment",
  );
  document.querySelector(".conversation-stats summary").click();
  await waitFor(
    () =>
      document
        .querySelector('[aria-label="Conversation benchmark"]')
        ?.textContent.includes("Time in gaps"),
    "missing conversation totals",
  );
  await press("Finish");
  await waitFor(() => button("Save and finish"), "missing save options");
  for (const name of [
    "Keep the scene, partner and feedback",
    "Keep this recording",
    "Keep answer text",
  ]) {
    const option = Array.from(document.querySelectorAll(".finish-options label"))
      .find((label) => label.textContent.trim() === name)
      ?.querySelector("input");
    check(option && !option.checked, `expected opt-in for ${name}`);
    option.click();
  }
  await press("Save and finish");
  await waitFor(() => document.querySelector(".today textarea"), "save did not finish");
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
  check(detail.take.durationMs === window.sampleDuration * 2, "switch did not preserve both parts");
  await invoke("discard_clip", { id: detail.take.id });
};
