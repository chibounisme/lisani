window.checkOnboarding = async ({ button, check, denied, invoke, press, waitFor }) => {
  window.lisaniCheck = "sample call";
  await press("Settings");
  await press("Sample call and setup");
  await press("Use OpenAI");
  check(!button("Start sample call"), "sample before microphone setup");
  if (window.__LISANI_MAC__) {
    await denied("verify_microphone_input", { deviceId: null, checkId: "before-grant" });
    await press("Allow microphone");
    check((await invoke("microphone_access")) === "granted", "permission missing");
    await invoke("open_microphone_settings");
  } else {
    await press("Check microphone");
  }
  await denied("verify_microphone_input", { deviceId: "lisani-missing", checkId: "missing" });
  await press("Done");
  await denied("meter");
  check((await invoke("list_usage")).length === 0, "setup sent a request");
  await press("Start sample call");
  await waitFor(() => button("Start speaking"), "sample did not open a conversation");
  await denied("meter");
  await press("End conversation");
  await waitFor(() => document.querySelector(".today textarea"), "sample did not return to Today");
  const usage = await invoke("list_usage");
  check(usage.length === 1 && usage[0].kind === "opening", "wrong sample usage");
  await invoke("clear_usage", { confirmed: true });
};
