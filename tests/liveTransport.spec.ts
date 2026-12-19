import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("the simulated partner can exchange a turn without host media APIs", async ({ page }) => {
  await page.addInitScript(() => {
    for (const api of ["Audio", "AudioContext", "MediaStream", "RTCPeerConnection"])
      Object.defineProperty(window, api, { configurable: true, writable: true, value: undefined });
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "captureStream");
  });
  await ready(page);
  await page.evaluate(
    (jpeg) => {
      sessionStorage.setItem("cameraAccess", "yes");
      sessionStorage.setItem("liveFrames", JSON.stringify([{ atMs: 0, jpeg }]));
    },
    readFileSync("src-tauri/src/camera/gray.jpg", "base64"),
  );
  await page.getByLabel(/Share camera frames/).check();
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("3");
});

async function checkUnavailable(page: Page) {
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (command, args) => {
      if (command === "live_offer") sessionStorage.setItem("offered", "yes");
      return invoke(command, args);
    };
  });
  await press(page, "Start conversation");
  await expect(page.getByRole("alert")).toContainText("Live audio is unavailable");
  expect(await stored(page, "offered")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBeNull();
  expect(await stored(page, "conversationState")).toBe("ended");
  await press(page, "Back to setup");
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
}

test("missing Web Audio stops the conversation before the first offer", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    Object.defineProperty(window, "AudioContext", { value: undefined });
  });
  await checkUnavailable(page);
});

// Both peers are local. Use a generated tone and colored cards in place of device input.
test("Live negotiates audio, data and video with a local WebRTC peer", async ({
  browserName,
  page,
}) => {
  test.slow();
  await ready(page, {}, { realPeer: true });
  const available = await page.evaluate(() =>
    Boolean(
      window.RTCPeerConnection &&
        window.MediaStream &&
        window.AudioContext?.prototype.createMediaStreamDestination,
    ),
  );
  if (!available) {
    // The Windows WebKit test build lacks Web Audio. Exercise the actual refusal
    // there. The Windows desktop app uses WebView2, covered by Chromium below.
    expect(browserName).toBe("webkit");
    expect(process.platform).toBe("win32");
    await checkUnavailable(page);
    return;
  }
  await page.evaluate(() => {
    const remote = new RTCPeerConnection({ iceServers: [] });
    const context = new AudioContext();
    const silence = context.createMediaStreamDestination();
    const track = silence.stream.getAudioTracks()[0];
    if (track) remote.addTrack(track);
    remote.ondatachannel = ({ channel }) => {
      let start = 0;
      let answerStart = 0;
      const send = (type: string, fields = {}) => channel.send(JSON.stringify({ type, ...fields }));
      const output = (delta: string) => {
        const now = Math.round(performance.now() - start) + (answerStart ? 700 : 0);
        send("session.output_transcript.delta", { delta, start_ms: now, end_ms: now + 100 });
      };

      const open = () => {
        start = performance.now();
        send("session.started", { session: { model: "gpt-live-1.2" } });
      };
      if (channel.readyState === "open") open();
      else channel.onopen = open;
      channel.onmessage = ({ data }) => {
        const { type, content, event_id } = JSON.parse(data);
        if (type === "session.close") {
          send("session.closed");
          return;
        }
        if (content.startsWith("Open")) output("Does Tuesday work for you?");
        if (content.startsWith("Begin")) {
          answerStart = Math.round(performance.now() - start) + 700;
          send("session.instructions.appended", {
            client_event_id: event_id,
            start_ms: answerStart - 1,
            end_ms: answerStart,
          });
        }
        if (content.startsWith("Finish")) {
          void remote.getStats().then((stats) =>
            stats.forEach((report) => {
              if (report.type === "inbound-rtp" && report.packetsReceived > 0) {
                sessionStorage.setItem(`received-${report.kind}`, "yes");
              }
            }),
          );
          send("session.input_transcript.delta", {
            delta: "I I prefer",
            start_ms: answerStart + 100,
            end_ms: answerStart + 1000,
          });
          send("session.input_transcript.delta", {
            delta: " Thursday.",
            start_ms: answerStart + 4250,
            end_ms: answerStart + 4800,
          });
          output("What time on Thursday?");
        }
        if (content.startsWith("Review"))
          output(
            "Review one. Clarity yes answer one. The date was clear. Relevance yes answer one. The answer addressed availability. Goal insufficient answer zero. A specific goal was missing. Next. Try offering a specific time. Marker Visual answer one at Thursday. End review.",
          );
      };
    };
    sessionStorage.setItem("cameraAccess", "yes");
    const invoke = window.conversation;
    window.conversation = (command, args) => {
      if (command === "live_offer")
        return (async () => {
          // Keep candidates on the loopback interface without relying on multicast DNS.
          const local = (s: string) => s.replace(/[a-z0-9-]+\.local\b/gi, "127.0.0.1");
          await remote.setRemoteDescription({
            type: "offer",
            sdp: local(Reflect.get(args, "sdp")),
          });
          await remote.setLocalDescription(await remote.createAnswer());
          if (remote.iceGatheringState !== "complete")
            await new Promise<void>((resolve) => {
              setTimeout(resolve, 2000);
              remote.onicegatheringstatechange = () => {
                if (remote.iceGatheringState === "complete") resolve();
              };
            });
          sessionStorage.setItem(
            "negotiated",
            remote
              .getTransceivers()
              .map((t) => t.receiver.track.kind)
              .sort()
              .join(","),
          );
          return local(remote.localDescription?.sdp ?? "");
        })();
      if (command === "live_media") {
        const bytes = Array.from({ length: 16000 * 5 }, (_, i) => {
          const sample = Math.round(Math.sin(i / 9) * 10000);
          return String.fromCharCode(sample & 255, (sample >> 8) & 255);
        });
        const card = document.createElement("canvas");
        const brush = card.getContext("2d");
        const frames = Array.from({ length: 25 }, (_, i) => {
          if (brush) {
            brush.fillStyle = i % 2 ? "green" : "orange";
            brush.fillRect(0, 0, 160, 120);
          }
          return { atMs: i * 200, jpeg: card.toDataURL("image/jpeg").split(",")[1] };
        });
        return Promise.resolve({ audio: btoa(bytes.join("")), frames });
      }
      return invoke(command, args);
    };
    window.addEventListener("pagehide", () => {
      remote.close();
      void context.close();
    });
  });
  await page.getByLabel(/Share camera frames/).check();
  await press(page, "Start conversation");
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("negotiated")), { timeout: 10000 })
    .toBe("audio,video");
  // WebKit binds host candidates to specific interfaces. Its loopback addresses cannot
  // complete local ICE on this harness. Verify offer, answer and cancellation there.
  if (browserName === "webkit") {
    await press(page, "Stop reply");
    await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
    return;
  }
  await expect(page.getByRole("heading", { name: /Tuesday/ })).toBeVisible({ timeout: 15500 });
  await press(page, "Start speaking");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible({ timeout: 10000 });
  for (const kind of ["audio", "video"]) {
    await expect
      .poll(() => page.evaluate((k) => sessionStorage.getItem(`received-${k}`), kind))
      .toBe("yes");
  }
  await press(page, "End conversation");
  await page.getByRole("button", { name: /Possible block with visible movement/ }).click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});
