window.finishSetup = async ({ button, check, denied, invoke, key, press, waitFor }) => {
  function fill(input, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  window.lisaniCheck = "setup";
  const profile = { name: "Avery Example" };
  const permissions = ["granted", "prompt", "denied", "restricted", "unknown"];
  check(permissions.includes(await invoke("microphone_access")), "unexpected permission");
  const missing = await key();
  check(missing.state === "missing", "key activated without consent");
  await denied("finish_onboarding", { revision: missing.revision, profile });
  check(!(await invoke("onboarding_complete")), "finished setup without a key");
  await waitFor(() => button("Get started"), "missing welcome");
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  await document.activeViewTransition?.updateCallbackDone;
  check(button("Get started") && !button("Today"), "Escape bypassed welcome");
  await press("Get started");
  await waitFor(() => button("Continue"), "missing profile");
  const name = document.querySelector("input[name=name]");
  check(name && button("Continue").disabled, "empty name accepted");
  check(!document.querySelector("main select"), "unexpected profile dropdown");
  fill(name, profile.name);
  await waitFor(() => button("Continue")?.disabled === false, "name alone did not enable Continue");
  await press("Continue");
  const password = 'input[type="password"]';
  await waitFor(() => document.querySelector(password), "missing masked key input");
  check(button("Continue").disabled, "empty key accepted");
  await denied("save_onboarding_key", { key: "invalid", revision: missing.revision });
  check((await key()).state === "missing", "invalid key saved");
  const fixture = `sk-proj-${"fiction".repeat(3)}`;
  fill(document.querySelector(password), fixture);
  await press("Continue");
  await waitFor(() => document.querySelector(".onboarding textarea"), "missing optional draft");
  check(document.querySelector(".onboarding textarea").value === "", "prefilled scene");
  const active = await key();
  check(active.state === "ready", "setup proceeded without a key");
  await denied("finish_onboarding", { revision: missing.revision, profile });
  check(!(await invoke("onboarding_complete")), "stale key finished setup");
  await denied("finish_onboarding", {
    revision: active.revision,
    profile: { name: "" },
  });
  check(!(await invoke("onboarding_complete")), "empty profile finished setup");
  check(button("Finish setup")?.disabled !== false, "setup enabled before microphone access");
  if (window.__LISANI_MAC__) {
    await denied("verify_microphone_input", { deviceId: null, checkId: "before-grant" });
    await press("Allow microphone");
    check((await invoke("microphone_access")) === "granted", "permission missing");
    await invoke("open_microphone_settings");
  } else {
    await press("Check microphone");
  }
  await waitFor(() => button("Finish setup")?.disabled === false, "missing finish action");
  check(!button("Start call"), "setup offered a call");
  check(!button("Done"), "extra microphone step");
  check(document.querySelectorAll("main select").length === 1, "unexpected setup choices");
  await denied("verify_microphone_input", { deviceId: "lisani-missing", checkId: "missing" });
  await press("Finish setup");
  await waitFor(() => document.querySelector(".today textarea"), "setup did not open Today");
  check(await invoke("onboarding_complete"), "setup was not saved");
  await denied("save_onboarding_key", { key: fixture, revision: active.revision });
  for (const storage of [localStorage, sessionStorage]) {
    const saved = JSON.stringify(storage);
    check(!saved.includes(fixture), "key in web storage");
    check(!saved.includes(profile.name), "profile in web storage");
  }
  await denied("meter");
  check((await invoke("list_usage")).length === 0, "finishing setup sent a request");
};
