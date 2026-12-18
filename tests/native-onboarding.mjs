window.finishSetup = async ({ button, check, denied, invoke, key, press, waitFor }) => {
  function fill(input, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  window.lisaniCheck = "setup";
  const profile = { name: "Avery Example", gender: "undisclosed" };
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
  const gender = document.querySelector("select[name=gender]");
  check(name && gender && button("Continue").disabled, "profile fields not required");
  fill(name, profile.name);
  check(button("Continue").disabled, "missing gender accepted");
  gender.value = profile.gender;
  gender.dispatchEvent(new Event("change", { bubbles: true }));
  await press("Continue");
  const password = 'input[type="password"]';
  await waitFor(() => document.querySelector(password), "missing masked key input");
  check(button("Continue").disabled, "empty key accepted");
  await denied("save_onboarding_key", { key: "invalid", revision: missing.revision });
  check((await key()).state === "missing", "invalid key saved");
  const fixture = `sk-proj-${"fiction".repeat(3)}`;
  fill(document.querySelector(password), fixture);
  await press("Continue");
  await waitFor(
    () => document.querySelector("h1 bdi")?.textContent === profile.name,
    "first call did not show the profile name",
  );
  const active = await key();
  check(active.state === "ready", "setup proceeded without a key");
  await denied("finish_onboarding", { revision: missing.revision, profile });
  check(!(await invoke("onboarding_complete")), "stale key finished setup");
  await denied("finish_onboarding", {
    revision: active.revision,
    profile: { ...profile, name: "" },
  });
  check(!(await invoke("onboarding_complete")), "empty profile finished setup");
  check(
    button("Start call")?.disabled !== false && button("Finish setup")?.disabled !== false,
    "setup enabled before microphone access",
  );
  if (window.__LISANI_MAC__) {
    await denied("verify_microphone_input", { deviceId: null, checkId: "before-grant" });
    await press("Allow microphone");
    check((await invoke("microphone_access")) === "granted", "permission missing");
    await invoke("open_microphone_settings");
  } else {
    await press("Check microphone");
  }
  await waitFor(() => button("Finish setup")?.disabled === false, "missing finish action");
  check(button("Start call"), "missing call action");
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
    check(
      !saved.includes(profile.name) && !saved.includes(profile.gender),
      "profile in web storage",
    );
  }
  await denied("meter");
  check((await invoke("list_usage")).length === 0, "finishing setup sent a request");
};
