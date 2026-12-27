import { expect, type Page, test } from "@playwright/test";
import { astra, blankCall } from "../../src/records/call";
import { outline } from "../../src/records/summary";
import { detail } from "../../src/replay/detail/messages";
import { replay } from "../../src/replay/messages";
import { messages } from "../../src/replay/retry/messages";
import { openDesktop, press } from "../support/desktop";

async function lateCaptions(page: Page, language: "en" | "ar") {
  await page.clock.install();
  await page.addInitScript((appLanguage) => {
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage, informed: true }));
  }, language);
  await openDesktop(page);
  const call = blankCall({
    title: "Appointment",
    scene: { situation: "Scheduling", listener: "Receptionist" },
  });
  call.status = "complete";
  call.durationMs = 52000;
  call.review = {
    model: astra,
    version: 2,
    language,
    state: "partial",
    checked: [],
    missing: [[0, call.durationMs]],
    findings: [],
    audioRanges: [],
    videoFrames: [],
  };
  call.turns = [
    {
      id: "answer",
      speaker: "you",
      text: "Thursday at ten, please.",
      startMs: 42000,
      endMs: 45500,
    },
    { id: "reply", speaker: "partner", text: "See you then.", startMs: 48000, endMs: 48600 },
  ];
  call.measures = [
    { kind: "speech", startMs: 39700, endMs: 41650 },
    { kind: "speech", startMs: 41800, endMs: 42300 },
    { kind: "speech", startMs: 42800, endMs: 44200 },
    { kind: "speech", startMs: 44600, endMs: 46800 },
  ];
  call.speechMs = call.measures.reduce((sum, m) => sum + m.endMs - m.startMs, 0);
  call.measured = [
    {
      turnId: "answer",
      startMs: 42000,
      endMs: 45500,
      delivery: {
        signal: "usable",
        spanMs: 3500,
        speechMs: 2600,
        gaps: [
          { startMs: 300, endMs: 800 },
          { startMs: 2200, endMs: 2600 },
        ],
        pitchChange: null,
        ending: null,
      },
    },
  ];
  call.decisions = { "pause-42300-42800": { state: "keep" } };
  call.ranges = { you: [[39700, 46800]], partner: [[49000, 50800]], camera: [] };
  call.partnerSpeech = call.ranges.partner;
  call.takes = [{ track: "retry-a", durationMs: 1000, startMs: 42000, endMs: 45500, createdMs: 1 }];
  const chunks = (["you", "partner"] as const).flatMap((track) =>
    call.ranges[track].map(([atMs, end]) => {
      const durationMs = end - atMs;
      const pcm = Buffer.alloc(durationMs * 32);
      const marker = track === "you" ? 16384 : 8192;
      pcm.writeInt16LE(marker, 0);
      pcm.writeInt16LE(-marker, pcm.length - 2);
      return { track, atMs, durationMs, data: pcm.toString("base64") };
    }),
  );
  await page.evaluate(
    async ({ meta, summary, chunks }) => {
      await window.archiveNative("archive_create", { id: meta.id, meta, summary });
      await window.archiveNative("archive_append", { id: meta.id, chunks });
      const create = AudioContext.prototype.createBufferSource;
      AudioContext.prototype.createBufferSource = function () {
        const node = create.call(this);
        const start = node.start.bind(node);
        node.start = (when) => {
          const data = node.buffer?.getChannelData(0);
          let heard = sessionStorage.getItem("heard") ?? "";
          if (data?.includes(0.5)) heard += "first";
          if (data?.includes(-0.5)) heard += "last";
          if (data?.includes(0.25)) heard += "start";
          if (data?.includes(-0.25)) heard += "end";
          sessionStorage.setItem("heard", heard);
          start(when);
        };
        return node;
      };
    },
    {
      meta: call,
      summary: outline(call),
      chunks: [
        ...chunks,
        {
          track: "retry-a",
          durationMs: 1000,
          atMs: 0,
          data: Buffer.alloc(32000).toString("base64"),
        },
      ],
    },
  );
  await press(page, language === "ar" ? "السجل" : "History");
  await page.locator(".library-open").first().click();
}

for (const language of ["en", "ar"] as const) {
  test(`full replies include both edges of a long answer and delayed partner speech in ${language}`, async ({
    page,
  }) => {
    await lateCaptions(page, language);
    const reset = () => page.evaluate(() => sessionStorage.removeItem("heard"));
    const heard = () => page.evaluate(() => sessionStorage.getItem("heard"));
    async function checkTurn() {
      await expect.poll(heard).not.toBeNull();
      await page.clock.runFor(5000);
      await expect.poll(heard).toBe("firstlast");
      await reset();
    }
    await page.locator('[data-turn="answer"] .spoken').click();
    await checkTurn();
    await press(page, messages[language].original);
    await checkTurn();
    await page.keyboard.press("Escape");
    await press(page, replay[language].search.name);
    await page.locator(".find-moment select").selectOption("kept");
    await page.locator(".find-moment li button").first().click();
    await checkTurn();
    await expect(page.locator(".wave-play .time")).toHaveText("0:42.3 – 0:42.8");
    await page.keyboard.press("Escape");
    await page.locator('[data-turn="answer"] .spoken').click();
    await checkTurn();
    await page.locator(".moment-notes > button.link").filter({ hasText: "0:42.3" }).click();
    await checkTurn();
    await page.keyboard.press("Escape");
    await page.locator('[data-turn="answer"] .more-notes').click();
    await checkTurn();
    await expect(page.locator(".wave-play .time")).toHaveText("0:42.3 – 0:42.8");
    await page.locator(".wave-play").click();
    await expect.poll(heard).toBe("");
    await reset();
    await press(page, detail[language].fullTurn);
    await checkTurn();
    await press(page, replay[language].check);
    await expect.poll(heard).toBe("first");
    await page.clock.runFor(9500);
    await expect.poll(heard).toBe("firstlaststartend");
    await page.keyboard.press("Escape");
    await reset();
    await page.locator('[data-turn="reply"] .spoken').click();
    await expect.poll(heard).toBe("startend");
  });
}
