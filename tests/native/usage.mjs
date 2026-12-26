window.verifyArchive = async ({ check, denied, invoke, key }) => {
  window.lisaniCheck = "private recordings and archive";
  const deviceId = "lisani-fixture";
  await denied("start_take", { deviceId, confirmed: false });
  const recordingId = await invoke("start_take", { deviceId, confirmed: true });
  const meter = await invoke("meter");
  check(meter.recordingId === recordingId && !meter.live, "private input shared as Live");
  await denied("meter", { liveId: 1, recordingId, confirmed: true });
  await denied("finish_take", { recordingId: recordingId + 1 });
  const take = await invoke("finish_take", { recordingId });
  await denied("meter");
  const { durationMs } = take;
  check(
    durationMs === window.sampleDuration && atob(take.data).length === durationMs * 32,
    "invalid take PCM",
  );
  const id = "private-smoke";
  const scene = { listener: "Receptionist", situation: "Check an appointment." };
  const turn = { id: "u1", startMs: 0, endMs: durationMs, speaker: "you", text: "Thursday." };
  const summary = {
    id,
    status: "complete",
    createdMs: Date.now(),
    durationMs,
    scene,
    video: false,
  };
  const meta = {
    ...summary,
    turns: [turn],
    measures: [],
    gaps: [],
    reviewVideo: false,
    ranges: { you: [[0, durationMs]], partner: [], camera: [] },
  };
  const entry = { id, summary, meta };
  await invoke("archive_create", entry);
  await denied("archive_create", entry);
  const chunk = { track: "you", atMs: 0, durationMs, data: btoa("\0".repeat(durationMs * 32)) };
  const retry = { track: "retry-private", atMs: 0, ...take };
  await invoke("archive_append", { id, chunks: [chunk, retry] });
  const range = { id, startMs: 0, endMs: durationMs };
  const read = await invoke("archive_media", { ...range, track: "you" });
  check(read.length === 1 && read[0].data === chunk.data, "archive PCM changed");
  const [saved] = await invoke("archive_media", { ...range, track: retry.track });
  check(saved.data === take.data, "private practice clip changed");
  const measured = await invoke("measure_span", range);
  check(measured.signal === "noSpeech", "private retry influenced the original recording");
  await denied("measure_span", { ...range, endMs: 10 });
  await denied("archive_trim", { id, track: "you", confirmed: true });
  await invoke("archive_trim", { id, track: "retry-private", confirmed: true });
  check((await invoke("archive_media", range)).length === 1, "private take survived trim");
  await denied("archive_append", { id, chunks: [{ ...chunk, track: "retry-private" }] });
  const revision = (await key()).revision;
  for (const model of ["gpt-6-luna", "gpt-6.3-astra"]) {
    const language = model === "gpt-6-luna" ? "ar" : "en";
    meta.review = { state: "pending", checked: [], language, model, video: false };
    await invoke("archive_update", entry);
    const request = {
      jobId: `job-${language}`,
      callId: id,
      revision,
      model,
      language,
      scene,
      turns: meta.turns,
      startMs: 0,
      endMs: durationMs,
      durationMs,
      measurements: [],
      confirmed: true,
      complete: true,
      video: false,
    };
    for (const [i, bad] of [
      { confirmed: false },
      { model: "gpt-live-1.2" },
      { video: true },
      { reflection: "private" },
    ].entries())
      await denied("review_call", {
        request: { ...request, jobId: `bad-${language}-${i}`, ...bad },
      });
    const result = await invoke("review_call", { request });
    const covered = model === "gpt-6-luna" ? [] : [[0, durationMs]];
    check(
      !result.complete && JSON.stringify(result.audioRanges) === JSON.stringify(covered),
      "incorrect review coverage",
    );
    check(
      result.language === "Unknown" &&
        result.findings.length === 0 &&
        result.videoFrames.length === 0 &&
        ["goal", "clarity", "relevance"].every((k) => result[k].rating === "insufficient"),
      "invented smoke evidence",
    );
    await denied("review_call", { request });
    const cancelled = { ...request, jobId: `cancel-${language}` };
    await invoke("cancel_review", { jobId: cancelled.jobId });
    await denied("review_call", { request: cancelled });
  }
  await denied("archive_remove", { id, confirmed: false });
  await invoke("archive_remove", { id, confirmed: true });
  await denied("archive_open", { id });
  await denied("archive_update", entry);
  check((await invoke("list_usage")).length === 0, "local smoke review created a charge");
};

window.verifyReview = async ({ button, press, waitFor, check, invoke, scene }) => {
  window.lisaniCheck = "archived call and independent review";
  await window.hangUp({ press, check });
  const timeline = () => document.querySelector(".conversation-timeline");
  await waitFor(() => timeline() && button("Call details"), "missing conversation timeline");
  await waitFor(
    () => button("Play conversation")?.disabled === false,
    "missing conversation playback",
  );
  const [row] = await invoke("archive_list");
  check(
    row?.id && row.durationMs > 0 && !row.reflection && !row.measures && !row.turns,
    "invalid archive outline",
  );
  check(
    row.scene.listener === scene.listener && row.scene.situation === scene.situation,
    "lost scenario",
  );
  const open = () => invoke("archive_open", { id: row.id });
  if (window.testSpeech) {
    await waitFor(async () => {
      const { review } = await open();
      return review && review.state !== "pending";
    }, "independent review did not finish");
  }
  const call = await open();
  const user = call.turns.filter((t) => t.speaker === "you");
  check(
    call.turns.some((t) => t.speaker === "partner" && t.text.includes("Tuesday")),
    "missing opening",
  );
  check(
    user.every((t) => t.startMs >= 0 && t.endMs <= call.durationMs && t.startMs < t.endMs),
    "invalid session timing",
  );
  if (window.testSpeech) {
    check(
      user.some((t) => t.text.includes("Thursday")),
      "missing microphone transcript",
    );
    check(
      call.review.model === "gpt-6.3-astra" &&
        call.review.checked.length &&
        ["complete", "partial"].includes(call.review.state),
      "missing independent review",
    );
    check(!call.review.video && !call.review.videoFrames.length, "unexpected camera evidence");
  } else {
    check(!user.some((t) => t.text) && !call.review, "invented speech in silence");
  }
  const range = { id: call.id, startMs: 0, endMs: call.durationMs };
  const media = await invoke("archive_media", range);
  check(
    media.some((c) => c.track === "partner") && !media.some((c) => c.track === "camera"),
    "missing partner or unrequested video",
  );
  const mic = media.filter((c) => c.track === "you");
  check(
    mic.length && mic.every((c) => atob(c.data).length === c.durationMs * 32),
    "missing or damaged microphone PCM",
  );
  window.recorded = mic.reduce((n, c) => n + c.durationMs, 0);
  check(
    call.measures.some((m) => m.kind === "mute"),
    "missing mute timings",
  );
  window.callUsageId = call.usageId;
  await press("Call details");
  check(button("Delete call") && button("Usage"), "incomplete call details");
  await press("Cancel");
  await press("History");
  await waitFor(() => document.querySelector(".library-open"), "missing saved call");
  document.querySelector(".library-open").click();
  await waitFor(() => timeline() && button("Call details"), "missing saved review");
  await press("Back to history");
  await press("Clear history");
  await press("Delete all practices");
  await waitFor(() => document.querySelector(".library-empty"), "history not cleared");
  check((await invoke("archive_list")).length === 0, "saved call survived deletion");
};

window.verifyUsage = async ({ check, denied, invoke, press, waitFor }) => {
  window.lisaniCheck = "usage";
  await denied("clear_usage", { confirmed: false });
  const rows = await invoke("list_usage");
  check(rows.length === 1, "expected one Live usage row");
  const [row] = rows;
  check(row.sessionId === row.id && row.id === window.callUsageId, "wrong usage session");
  check(row.model === "gpt-live-1.2" && row.kind === "live", "wrong usage model");
  check(
    row.tokens === null && row.videoMs === 0 && row.answers === 0,
    "unexpected media or answer counts",
  );
  check(
    window.recorded > 0 &&
      row.activeMs > 0 &&
      row.durationMs === Math.min(window.recorded, row.activeMs),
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
