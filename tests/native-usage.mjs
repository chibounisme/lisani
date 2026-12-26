window.verifyUsage = async ({ check, denied, invoke, press, waitFor }) => {
  window.lisaniCheck = "usage";
  await denied("clear_usage", { confirmed: false });
  const rows = await invoke("list_usage");
  check(rows.length === 1, "expected a single Live usage row");
  const [row] = rows;
  check(row.sessionId === row.id && row.id > 0, "wrong usage session");
  check(row.model === "gpt-live-1.2" && row.kind === "live", "wrong usage model");
  check(row.tokens === null && row.videoMs === 0, "unexpected video or tokens");
  check(row.answers === (window.testSpeech ? 1 : 0), "wrong answer count");
  const recorded = window.testSpeech ? window.sampleDuration * 2 : 0;
  check(
    row.activeMs > 0 && row.durationMs === Math.min(recorded, row.activeMs),
    "wrong usage duration",
  );
  const expected = (0.05 * Math.max(15000, row.activeMs)) / 60000;
  check(Math.abs(row.costUsd - expected) < 0.000001, "wrong Live cost");
  await press("Usage");
  await press("Clear usage");
  await press("Delete usage");
  await waitFor(
    () => document.querySelector("main")?.textContent.includes("No activity yet"),
    "usage did not clear",
  );
  check((await invoke("list_usage")).length === 0, "usage still stored");
  await press("Practice");
};
