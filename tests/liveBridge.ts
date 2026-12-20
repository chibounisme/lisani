import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Turn } from "../src/conversation/api";
import type { Assessment } from "../src/conversation/benchmark";
import type { Options } from "./desktop";

declare global {
  interface Window {
    simulateLive: (content: string) => Promise<{ input?: string; output?: string }>;
  }
}

export async function installLive(page: Page, settings: Options) {
  if (!settings.realPeer) {
    await page.addInitScript({
      content: `${readFileSync("tests/native-live.mjs", "utf8")}\ninstallLiveFixture();`,
    });
  }
  await page.addInitScript((options) => {
    const storage = sessionStorage;
    let camera = false;
    let session = 0,
      take = 0;
    const original = window.conversation;
    window.conversation = (cmd, args) => {
      if (cmd === "live_offer") {
        camera = false;
        session = args.id ?? 0;
        return Promise.resolve("lisani-smoke");
      }
      if (cmd === "camera_access") {
        if (args.id !== session) return Promise.resolve(false);
        camera = !!args.confirmed && storage.getItem("cameraAccess") === "yes";
        return Promise.resolve(camera);
      }
      if (cmd === "validate_review") return Promise.resolve();
      if (cmd === "live_media") {
        take = args.id ?? 0;
        return Promise.resolve({
          audio: btoa("\0".repeat(3200)),
          frames: camera ? JSON.parse(storage.getItem("liveFrames") ?? "[]") : [],
        });
      }
      return original(cmd, args);
    };
    window.simulateLive = async (content) => {
      if (content.startsWith("Begin answer")) {
        storage.setItem("announcedCamera", String(content.includes("Camera frames present.")));
        return {};
      }
      const turn: Turn = content.startsWith("Review")
        ? { kind: "feedback" }
        : content.startsWith("Finish")
          ? { kind: "audio", id: take }
          : { kind: "opening" };
      const response = await window.conversation("conversation_reply", {
        id: session,
        turn,
        progress: { onmessage: () => {} },
      });
      const { text, assessment: a } = response as { text: string; assessment?: Assessment };
      if (!a)
        return {
          input:
            turn.kind !== "audio" || options.transcript
              ? undefined
              : (storage.getItem("finalReading") ??
                "I would wait due to the fact that the checkout is broken."),
          output: text,
        };
      if (!a.clarity) return { output: "Review one. End review." };
      const fields = (["clarity", "relevance", "goal"] as const).map(
        (k) => `${k} ${a[k].rating} answer ${a[k].evidence[0] ?? 0}. ${a[k].reason}`,
      );
      return {
        output: [
          `Review ${a.answers}.`,
          ...fields,
          "Next.",
          text,
          storage.getItem("liveMarkers") ?? "",
          "End review.",
        ].join(" "),
      };
    };
  }, settings);
}
