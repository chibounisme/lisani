import type { Page } from "@playwright/test";
import { archiveBridge } from "../mocks/archiveBridge";
import { conversationBridge } from "../mocks/conversationBridge";
import { installLive } from "../mocks/liveBridge";
import { providerBridge } from "../mocks/providerBridge";
import { reviewBridge } from "../mocks/reviewBridge";
import { features } from "./features";

export function press(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).click();
}

export type Options = {
  platform?: "mac" | "windows" | "linux";
  firstRun?: boolean;
  failedStartup?: boolean;
  realPeer?: boolean;
  micAccess?: "prompt" | "unknown" | "restricted";
  missingTranscript?: boolean;
  denied?: boolean;
  deviceBusy?: boolean;
  delayDiscard?: boolean;
  delayStop?: boolean;
  outputLost?: boolean;
  delayed?: "clipping" | "opening";
  interrupted?: boolean;
  saveError?: boolean;
  damagedEntry?: boolean;
  legacy?: Record<string, unknown>[];
  updates?: "local" | "available" | "current";
};

// Simulate only the desktop bridge. This code is never imported by the app.
export async function openDesktop(page: Page, options: Options = {}) {
  const settings = { durationMs: 17000, ...options };
  await page.exposeFunction("archiveNative", archiveBridge());
  await page.addInitScript(features, settings);
  await page.addInitScript(reviewBridge, settings);
  await page.addInitScript(providerBridge);
  await page.addInitScript(conversationBridge);
  await installLive(page, settings);
  await page.addInitScript((config) => {
    if (!config.platform || config.platform === "mac") {
      Object.defineProperty(window, "__LISANI_MAC__", { value: true });
      Object.defineProperty(window, "__LISANI_CAMERA__", { value: true });
    }
    if (config.platform === "windows")
      Object.defineProperty(window, "__LISANI_WINDOWS__", { value: true });
    const entries = new Map<number, Record<string, unknown>>();

    let id = 0;
    if (config.damagedEntry) {
      const damaged = { summary: null, hasText: false, hasAudio: false };
      entries.set(++id, { id, createdMs: Date.now(), ...damaged });
    }
    for (const item of config.legacy ?? []) {
      const key = Number(item.id ?? id + 1);
      id = Math.max(id, key);
      if (!sessionStorage.getItem(`legacyDeleted${key}`))
        entries.set(key, { createdMs: Date.now(), ...item, id: key });
    }
    function clearLegacy() {
      for (const key of entries.keys()) sessionStorage.setItem(`legacyDeleted${key}`, "yes");
      entries.clear();
    }
    let playing: { id: unknown; owner: unknown } | undefined;
    let playhead = 500;
    function take() {
      return {
        id: ++id,
        durationMs: config.durationMs,
        waveform: Array.from({ length: 160 }, (_, i) => Math.abs(Math.sin(i / 7)) / 2),
        interrupted: !!config.interrupted,
      };
    }
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        metadata: { currentWebview: { label: "main" }, currentWindow: { label: "main" } },
        transformCallback: (callback: (event: unknown) => void) =>
          window.features.transformCallback(callback),
        async invoke(command: string, args: Record<string, unknown> = {}) {
          const archive = window.archive(command, args);
          if (archive) {
            const result = await archive;
            if (command === "archive_clear") clearLegacy();
            return result;
          }
          const conversation = window.conversation(command, args);
          if (conversation) return conversation;
          switch (command) {
            case "protect_changes":
              sessionStorage.setItem("protectedChanges", String(args.pending));
              return;
            case "onboarding_complete":
              if (config.failedStartup) {
                config.failedStartup = false;
                throw new Error("Unavailable");
              }
              return !config.firstRun || sessionStorage.getItem("setupComplete") === "yes";
            case "finish_onboarding":
              if (args.revision === undefined || args.revision !== window.openaiRevision())
                throw "error.checkKey";
              if (sessionStorage.getItem("refuseSetup")) throw "error.setup";
              if ("profile" in args) throw "Unexpected profile data.";
              sessionStorage.setItem("setupComplete", "yes");
              return;
            case "history":
              return Array.from(entries.values()).reverse();
            case "session_details": {
              const entry = entries.get(Number(args.id));
              if (!entry) throw "error.missingEntry";
              const answers = entry.answers as Record<number, Record<string, unknown>> | undefined;
              const saved = { ...entry, ...answers?.[Number(args.answerNumber)] };
              return {
                ...saved,
                take: saved.take ?? (saved.audioId || saved.hasAudio ? take() : null),
              };
            }
            case "delete_session":
              sessionStorage.setItem(`legacyDeleted${args.id}`, "yes");
              entries.delete(Number(args.id));
              return;
            case "delete_history":
              if (args.confirmed !== true) throw "Confirm deletion.";
              clearLegacy();
              return;
            case "begin_session":
              if (sessionStorage.getItem("refuseBegin")) throw "error.audioBusy";
              sessionStorage.setItem("studio", "busy");
              return;
            case "play_clip":
              playing = { id: args.id, owner: args.owner };
              playhead = Number(args.startMs) + 500;
              return;
            case "position":
              if (config.outputLost && playing?.owner === args.owner) {
                config.outputLost = false;
                playing = undefined;
                throw "error.output";
              }
              return playing && playing.owner === args.owner ? playhead : null;
            case "stop_playback":
              if (playing?.id === 1 && config.delayStop && playing.owner === args.owner) {
                await new Promise<void>((resolve) =>
                  window.addEventListener(
                    "finish-stop",
                    () => {
                      playhead = 1200;
                      resolve();
                    },
                    { once: true },
                  ),
                );
              }
              if (!args.owner || playing?.owner === args.owner) playing = undefined;
              return;
            case "discard_clip":
              if (config.delayDiscard)
                await new Promise<void>((resolve) =>
                  window.addEventListener("allow-discard", () => resolve(), { once: true }),
                );
              if (playing?.id === args.id) playing = undefined;
              return;
            case "clear_session":
              if (sessionStorage.getItem("refuseClear")) throw "error.releaseAudio";
              sessionStorage.setItem("studio", args.quit ? "quit" : "idle");
              window.features.release();
              playing = undefined;
              return;
            case "microphones":
              if (sessionStorage.getItem("connected") === "no") return [];
              return [
                { id: "internal", name: "Built-in microphone", isDefault: true },
                { id: "usb", name: sessionStorage.getItem("deviceName") ?? "USB microphone" },
              ];
            case "delivery":
              if (sessionStorage.getItem("noSpeech")) return { signal: "noSpeech" };
              if (config.delayed === "clipping") {
                await new Promise<void>((resolve) =>
                  window.addEventListener("finish-analysis", () => resolve(), { once: true }),
                );
                return { signal: "clipping" };
              }
              return {
                signal: "usable",
                speechMs: 13200,
                spanMs: 15000,
                pitchChange: { startMs: 14900, endMs: 15500, semitones: -2.4 },
                gaps: [{ startMs: 3200, endMs: 4200 }],
                ending: { startMs: 14500, endMs: 15500, differenceDb: -4 },
              };
            default:
              return window.features.invoke(command, args);
          }
        },
      },
    });
  }, settings);
  await page.goto("/");
}
