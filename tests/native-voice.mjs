function choosePartner(value) {
  const partner = document.querySelector('select[aria-label="Conversation partner"]');
  partner.value = value;
  partner.dispatchEvent(new Event("change", { bubbles: true }));
}

window.practiseWithVoice = async ({ press, waitFor, button, check }) => {
  window.lisaniCheck = "local conversation opening";
  await press("Conversation");
  choosePartner("local");
  await press("Today");
  await press("Start practice");
  await waitFor(() => button("Start conversation"), "local voice could not start", 30_000);
  await press("Start conversation");
  await waitFor(() => button("Start speaking"), "missing opening question", 110_000);
  window.lisaniCheck = "local conversation reply";
  await press("Start speaking");
  await press("Cancel recording");
  await press("Start speaking");
  await press("Done speaking");
  if (window.testModel) {
    await waitFor(() => button("Start speaking"), "missing spoken reply", 110_000);
    check(!button("Read aloud"), "lost local audio after a recording");
  } else {
    await waitFor(() => document.body.textContent.includes("Nothing sent."), "submitted silence");
  }
  await press("End conversation");
  if (window.testModel) {
    await waitFor(() => button("Play answer"), "missing conversation replay");
    await press("End practice");
    await press("Discard session");
  }
  await press("Settings");
  await press("Conversation");
  choosePartner("off");
  await press("General");
};

window.checkVoice = async ({ invoke, button, check, waitFor, press }) => {
  window.lisaniCheck = "conversation setup";
  const local = await invoke("local_voice_status");
  check(
    window.testVoice
      ? local.status === "installed"
      : (local.status === "missing" && local.bytes > 1_400_000_000) ||
          (local.status === "unsupported" && local.bytes === 0),
    "local voice did not start with isolated storage",
  );
  if (button("Finish setup")) {
    const partner = document.querySelector('select[aria-label="Conversation partner"]');
    check(partner?.value === "off", "unexpected first conversation partner");
    choosePartner("openai");
    await waitFor(() => button("Add key"), "missing OpenAI setup");
    const provider = "openai";
    const status = () => invoke("provider_status", { provider });
    await press("Add key");
    await waitFor(() => button("Manage"), "key was not saved");
    const added = await status();
    check(
      added.state === "ready" && Object.keys(added).sort().join() === "revision,state",
      "key value crossed into the window",
    );
    await press("Manage");
    check(!document.querySelector("dialog input"), "saved key offered a text field");
    await press("Replace OpenAI key");
    await waitFor(() => !document.querySelector("dialog[open]"), "replacement did not finish");
    const updated = await status();
    check(updated.revision > added.revision && updated.state === "ready", "key did not change");
    const refused = await invoke("remove_provider_key", {
      provider,
      revision: updated.revision,
      confirmed: false,
    }).then(
      () => false,
      () => true,
    );
    check(refused, "removed a key without confirmation");
    await press("Manage");
    await press("Remove OpenAI key");
    await press("Cancel");
    check((await status()).revision === updated.revision, "cancelled removal changed the key");
    await press("Remove OpenAI key");
    await press("Remove key");
    await waitFor(() => button("Add key"), "removed key stayed active");
    check((await status()).state === "missing", "key survived removal");
    choosePartner("local");
    if (window.testVoice) {
      window.lisaniCheck = "local voice preview";
      await waitFor(() => button("Test voice"), "voice was not verified", 30_000);
      await press("Test voice");
      await press("Play sample");
      await press("Stop test");
      await press("Test voice");
      await press("Play sample");
      await waitFor(
        () => button("Done") || document.querySelector("dialog [role=alert]"),
        "voice preview timed out",
        110_000,
      );
      check(button("Done"), "missing local speech after a cancelled test");
      await press("Done");
    }
    if (local.status === "missing")
      await waitFor(() => button("Download voice"), "missing local voice setup");
    check(!button("Add key"), "local voice asked for an API key");
    choosePartner("off");
    await waitFor(
      () => !document.querySelector('select[aria-label="Conversation model"]'),
      "partner settings stayed open after opting out",
    );
  }

  window.lisaniCheck = "conversation permissions";
  const setup = {
    model: "lfm3-audio-2b",
    voice: "default",
    language: "English",
    speed: 1,
    difficulty: "everyday",
  };
  const scene = {
    situation: "Choose a time for a fictional museum tour.",
    listener: "A receptionist",
    goal: "Agree on a day.",
  };
  const request = { setup, scene, confirmed: true };
  async function refused(command, args, reason) {
    const expected = await invoke(command, args).then(
      () => false,
      (error) => String(error).includes(reason),
    );
    check(expected, `expected ${command} to refuse ${reason}`);
  }
  for (const provider of ["openai", "gemini", "openrouter"]) {
    const status = await invoke("provider_status", { provider });
    check(
      status.state === "missing" &&
        Number.isSafeInteger(status.revision) &&
        Object.keys(status).sort().join() === "revision,state",
      "unexpected provider credentials",
    );
    if (provider === "openai") {
      const cloud = {
        ...setup,
        model: "gpt-realtime-2.1-mini",
        voice: "marin",
        revision: status.revision,
      };
      await refused("begin_conversation", { ...request, setup: cloud }, "OpenAI project key");
    }
  }
  await refused("begin_conversation", { ...request, confirmed: false }, "Confirm");
  const badModel = { ...setup, model: "unknown" };
  await refused("begin_conversation", { ...request, setup: badModel }, "supported conversation");
  let events = 0;
  function progress() {
    const id = window.__TAURI_INTERNALS__.transformCallback((packet) => {
      if (!("end" in packet)) events++;
    }, true);
    return `__CHANNEL__:${id}`;
  }
  await refused("download_local_voice", { confirmed: false, progress: progress() }, "Confirm");
  await invoke("cancel_local_voice");
  const first = await invoke("begin_conversation", request);
  check(Number.isSafeInteger(first) && first > 0, "missing local conversation");
  await invoke("end_conversation", { id: first });
  const next = await invoke("begin_conversation", request);
  check(next > first, "reused a cancelled conversation");
  await invoke("end_conversation", { id: first });
  await refused("begin_conversation", request, "Finish the current activity");
  const opening = (id) => ({ id, turn: { kind: "opening" }, progress: progress() });
  await refused("conversation_reply", opening(first), "ended");
  if (local.status === "missing")
    await refused("conversation_reply", opening(next), "Download local voice");
  await invoke("end_conversation", { id: next });
  check(events === 0, "an unconfirmed or ended request produced output");
  check((await invoke("local_voice_status")).status === local.status, "unexpected voice download");
};
