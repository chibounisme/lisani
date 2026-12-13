window.checkReading = async ({ press, waitFor, check }) => {
  window.lisaniCheck = "read-along";
  await press("Practice");
  await press("Pace a sentence");
  await press("My own text");
  const field = document.querySelector("dialog[open] textarea");
  check(field, "missing passage editor");
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
  setValue.call(field, "I recommend we wait until Thursday. / Lanterns remain outside.");
  field.dispatchEvent(new Event("input", { bubbles: true }));
  await press("Use my words");
  await waitFor(
    () => document.querySelector(".reading-line")?.textContent.includes("Lanterns"),
    "custom passage did not open",
  );
  await press("Start speaking");
  await waitFor(
    () => document.querySelector('[data-word="next"]')?.textContent === "Lanterns",
    "reading marker did not follow the synthetic speech",
  );
  check(document.querySelector(".signal meter"), "missing reading input graph");
  check(!document.querySelector('[role="log"]'), "live captions duplicated the passage");
  await press("Cancel recording");
  await waitFor(
    () => !document.querySelector("[data-word], .reading-progress, .signal"),
    "reading progress survived cancellation",
  );
  await press("End practice");
  await press("Discard session");
  await waitFor(() => document.querySelector('[data-page="practice"]'), "reading did not close");
};
