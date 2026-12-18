window.verifyUsage = async ({ check, denied, invoke, press, waitFor }) => {
  window.lisaniCheck = "usage";
  await denied("clear_usage", { confirmed: false });
  const rows = await invoke("list_usage");
  const expected = window.testSpeech ? "feedback,answer,opening" : "opening";
  check(rows.map((row) => row.kind).join(",") === expected, "unexpected usage after practice");
  for (const row of rows) {
    check(row.sessionId === rows[0].sessionId && row.sessionId > 0, "wrong usage session");
    check(row.model === "gpt-realtime-2.1-mini", "wrong usage model");
    check(row.costUsd === null && row.tokens === null, "missing estimate treated as zero");
    const duration = row.kind === "answer" ? window.sampleDuration * 2 : 0;
    check(row.durationMs === duration, "wrong usage duration");
  }
  await press("Usage");
  await press("Clear usage");
  await press("Delete usage");
  await waitFor(
    () => document.querySelector("main")?.textContent.includes("No usage yet"),
    "usage did not clear",
  );
  check((await invoke("list_usage")).length === 0, "usage still stored");
  await press("Today");
};
