window.verifyPartner = async ({ button, check, denied, key, press, waitFor }) => {
  window.lisaniCheck = "isolated partner";
  const enabled = document.querySelector('.partner-settings input[role="switch"]');
  check(enabled && !enabled.checked, "unexpected partner");
  enabled.click();
  await press("Add key");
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
    "lfm3-audio-2b": "default",
    "gemini-4-live": "Kore",
    "openai/gpt-6-luna": "system",
    "google/gemini-3.1-flash-lite": "system",
  };
  for (const [model, voice] of Object.entries(retired)) {
    const setup = { model, voice, revision, speed: 1, difficulty: "gentle", language: "English" };
    await denied("begin_conversation", { setup, confirmed: true, scene: null });
  }
  await press("Back to Today");
};

window.verifyReview = async ({ press, waitFor, check }) => {
  await press("End with feedback");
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
};
