window.verifyConversationSettings = async ({ check, button }) => {
  window.lisaniCheck = "conversation settings";
  const fields = document.querySelectorAll(".settings select");
  check(
    fields.length === 3 &&
      document.querySelector('select[name="appLanguage"]')?.value === "en" &&
      document.querySelector(".settings .microphone-setting select"),
    "missing language, reviewer or microphone",
  );
  const reviewer = document.querySelector('select[aria-label="Review model"]');
  check(
    reviewer?.value === "gpt-6.3-astra" && reviewer.options.length === 2,
    "unexpected reviewer",
  );
  const settings = document.querySelector(".settings");
  check(settings.textContent.includes("GPT-Live 1.2 · Marin"), "missing call voice");
  const checkSettings = () => {
    check(!settings.querySelector('[role="switch"], .cost-example'), "call options in Settings");
    check(
      !/Compare costs|Lisani saves both voices|OpenAI bills/.test(settings.textContent),
      "unexpected cost or privacy notice",
    );
  };
  checkSettings();
  const change = (value, description) => {
    reviewer.value = value;
    reviewer.dispatchEvent(new Event("change", { bubbles: true }));
    const detail = document.getElementById(reviewer.getAttribute("aria-describedby"));
    check(
      reviewer.value === value && detail?.textContent.includes(description),
      "reviewer unchanged",
    );
    checkSettings();
  };
  change("gpt-6-luna", "No audio or video.");
  change("gpt-6.3-astra", "Your voice");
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
  const offer = await invoke("live_offer", { id, sdp, camera: true });
  check(offer.video && offer.usageId > 0 && offer.sdp === "lisani-smoke", "missing smoke offer");
  const input = { liveId: id, deviceId: "lisani-fixture" };
  await denied("start_recording", { ...input, liveId: id + 1 });
  await denied("start_take", { deviceId: "lisani-fixture", confirmed: true });
  for (const camera of [false, true]) {
    await invoke("start_recording", input);
    const plain = await invoke("meter");
    check(!("live" in plain), "plain meter returned media");
    const { recordingId } = plain;
    const args = { liveId: id, recordingId, confirmed: true };
    const active = { id, recordingId, attempt: 1 };
    await denied("meter", { ...args, confirmed: false });
    await denied("meter", { ...args, liveId: id + 1 });
    await denied("meter", { ...args, recordingId: recordingId + 1 });
    await denied("stop_live_input", { ...args, recordingId: recordingId + 1 });
    await denied("camera_frame", active);
    if (camera) {
      await denied("request_camera_permission", { ...active, confirmed: false });
      await denied("request_camera_permission", {
        ...active,
        recordingId: recordingId + 1,
        confirmed: true,
      });
      check(
        (await invoke("request_camera_permission", { ...active, confirmed: true })) === "ready",
        "missing camera permission",
      );
      await denied("camera_frame", active);
      check(
        !(await invoke("camera_access", {
          ...active,
          recordingId: recordingId + 1,
          confirmed: true,
        })),
        "stale camera consent",
      );
      check(await invoke("camera_access", { ...active, confirmed: true }), "camera denied");
    }
    const deadline = performance.now() + 3000;
    let samples = 0;
    while (samples < window.liveDuration * 16 && performance.now() < deadline) {
      const { live } = await invoke("meter", args);
      check(!("frames" in live), "camera data in microphone poll");
      samples += atob(live.audio).length / 2;
    }
    check(samples >= window.liveDuration * 16 && samples % 320 === 0, "invalid live PCM");
    if (camera) {
      const frame = new Uint8Array(await invoke("camera_frame", active));
      check(frame.length > 4 && frame[4] === 255 && frame[5] === 216, "invalid camera frame");
      check(
        !(await invoke("camera_access", { ...active, confirmed: false })),
        "camera still enabled",
      );
      await denied("camera_frame", active);
      await invoke("cancel_recording");
    } else {
      const tail = await invoke("stop_live_input", { liveId: id, recordingId });
      check(atob(tail.audio).length % 2 === 0, "incomplete final sample");
    }
    await denied("meter", args);
    await denied("camera_frame", active);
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
    "gpt-6-luna": "marin",
    "gpt-6.3-astra": "marin",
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

window.hangUp = async ({ press, check }) => {
  await press("End call");
  check(!document.querySelector("dialog[open]"), "unexpected hang-up confirmation");
};
