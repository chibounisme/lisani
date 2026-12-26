import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Assessment } from "../src/conversation/benchmark";
import type { Options } from "./desktop";

declare global {
  interface Window {
    liveTranscript: () => { input?: string; output: string };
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
    let session = 0;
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
        const frames = camera ? JSON.parse(storage.getItem("liveFrames") ?? "[]") : [];
        if (options.realPeer) return Promise.resolve({ frames });
        // A completed live take enters the review only after the local audio check.
        return original("conversation_reply", {
          id: session,
          turn: { kind: "audio", id: args.id ?? 0 },
          progress: { onmessage: () => {} },
        })?.then(() => ({ frames }));
      }
      return original(cmd, args);
    };
    window.liveTranscript = () => ({
      input: options.missingTranscript
        ? undefined
        : (storage.getItem("finalReading") ??
          "I would wait due to the fact that the checkout is broken."),
      output: storage.getItem("conversationText") ?? "What time on Thursday works for you?",
    });
    window.simulateLive = async (content) => {
      const response = await window.conversation("conversation_reply", {
        id: session,
        turn: { kind: content.startsWith("Review") ? "feedback" : "opening" },
        progress: { onmessage: () => {} },
      });
      const { text, assessment: a } = response as { text: string; assessment?: Assessment };
      if (!a) return { output: text };
      if (!a.clarity) return { output: "Review one. End review." };
      const fields = (["clarity", "relevance", "goal"] as const).map(
        (k) => `${k} ${a[k].rating} answer ${a[k].evidence[0] ?? 0}. ${a[k].reason}`,
      );
      return {
        output: [
          `Review ${a.answers}. Language ${storage.getItem("spokenLanguage") ?? "English"}.`,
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
