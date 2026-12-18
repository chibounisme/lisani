import type { Page } from "@playwright/test";
import { conversationBridge } from "./conversationBridge";
import { features } from "./features";
import { providerBridge } from "./providerBridge";

export function press(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).click();
}

export async function introduce(page: Page, name = "Mira") {
  await press(page, "Get started");
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("combobox", { name: "Gender" }).selectOption("undisclosed");
  await press(page, "Continue");
}

export type Options = {
  firstRun?: boolean;
  micAccess?: "prompt" | "unknown" | "restricted";
  mac?: boolean;
  speech?: "ready" | "permission" | "unavailable" | "denied";
  transcript?: "empty" | "unavailable";
  denied?: boolean;
  deviceBusy?: boolean;
  delayDiscard?: boolean;
  delayStop?: boolean;
  outputLost?: boolean;
  delayed?: "clipping" | "words" | "live" | "opening";
  interrupted?: boolean;
  saveError?: boolean;
  damagedEntry?: boolean;
  updates?: "local" | "available" | "current";
};

// Simulate only the desktop bridge. This code is never imported by the app.
export async function openDesktop(page: Page, options: Options = {}) {
  const settings = { mac: process.platform === "darwin", durationMs: 17000, ...options };
  await page.addInitScript(features, settings);
  await page.addInitScript(providerBridge);
  await page.addInitScript(conversationBridge, settings.durationMs);
  await page.addInitScript((config) => {
    if (config.mac) Object.defineProperty(window, "__LISANI_MAC__", { value: true });
    let speech = config.speech ?? "ready";
    const entries = new Map<number, Record<string, unknown>>();
    let recording = false;
    let id = 0;
    if (config.damagedEntry)
      entries.set(++id, {
        id,
        createdMs: Date.now(),
        summary: null,
        hasText: false,
        hasAudio: false,
      });
    let playing: { id: unknown; owner: unknown } | undefined;
    let playhead = 500;
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        metadata: { currentWebview: { label: "main" }, currentWindow: { label: "main" } },
        transformCallback: (callback: (event: unknown) => void) =>
          window.features.transformCallback(callback),
        async invoke(command: string, args: Record<string, unknown>) {
          const conversation = window.conversation(command, args);
          if (conversation) return conversation;
          switch (command) {
            case "onboarding_complete":
              return !config.firstRun || sessionStorage.getItem("setupComplete") === "yes";
            case "finish_onboarding":
              if (args.revision === undefined || args.revision !== window.openaiRevision())
                throw "Check your OpenAI key.";
              if (sessionStorage.getItem("refuseSetup")) throw "Couldn’t save setup.";
              sessionStorage.setItem("profile", JSON.stringify(args.profile));
              sessionStorage.setItem("setupComplete", "yes");
              return;
            case "history":
              return Array.from(entries.values()).reverse();
            case "save_session": {
              if (config.saveError) throw "Check your available disk space.";
              const request = args.request as Record<string, unknown>;
              entries.set(++id, {
                id,
                createdMs: Date.now(),
                ...request,
                hasAudio: !!request.audioId,
                hasText: !!(request.transcript || request.reflection),
              });
              return id;
            }
            case "session_details": {
              const saved = entries.get(Number(args.id));
              if (!saved) throw "No saved entry.";
              return {
                ...saved,
                take: saved.audioId
                  ? {
                      id: ++id,
                      durationMs: config.durationMs,
                      waveform: [0.3, 0.4, 0.8, 0.5],
                      interrupted: !!config.interrupted,
                    }
                  : null,
              };
            }
            case "delete_session":
              entries.delete(Number(args.id));
              return;
            case "delete_history":
              if (args.confirmed !== true) throw "Confirm deletion.";
              entries.clear();
              return;
            case "speech_status":
              if (sessionStorage.getItem("holdLookup")) {
                sessionStorage.setItem("holdLookup", "pending");
                await new Promise<void>((resolve) =>
                  window.addEventListener("allow-lookup", () => resolve(), { once: true }),
                );
              }
              return speech;
            case "request_speech_access":
              sessionStorage.setItem("speechPrompt", "yes");
              if (speech === "permission")
                speech = sessionStorage.getItem("denySpeech") ? "denied" : "ready";
              return speech;
            case "begin_session":
              if (sessionStorage.getItem("refuseBegin")) throw "Audio is busy.";
              sessionStorage.setItem("studio", "busy");
              return;
            case "start_recording":
              if (
                (config.denied || sessionStorage.getItem("micDenied")) &&
                !sessionStorage.getItem("granted")
              )
                throw "Allow microphone access in System Settings.";
              if (config.deviceBusy && args.deviceId !== "usb") throw "The microphone is busy.";
              if (recording) throw new Error("Already recording");
              playing = undefined;
              recording = true;
              sessionStorage.setItem(
                "micStarts",
                String(Number(sessionStorage.getItem("micStarts")) + 1),
              );
              if (config.delayed === "opening")
                await new Promise<void>((resolve) =>
                  window.addEventListener("allow-opening", () => resolve(), { once: true }),
                );
              return args.deviceId === "usb" ? "USB microphone" : "Built-in microphone";
            case "switch_microphone": {
              const old = args.recordingId;
              const valid = () => recording && old === Number(sessionStorage.getItem("micStarts"));
              if (!valid()) throw "This recording has ended.";
              sessionStorage.setItem("switchRequested", String(args.deviceId));
              if (sessionStorage.getItem("slowSwitch")) {
                await new Promise<void>((resolve) =>
                  window.addEventListener("complete-switch", () => resolve(), { once: true }),
                );
              }
              if (!valid()) throw "This recording has ended.";
              if (sessionStorage.getItem("failSwitch")) throw "The microphone is busy.";
              sessionStorage.setItem("micStarts", String(Number(old) + 1));
              return args.deviceId === "usb" ? "USB microphone" : "Built-in microphone";
            }
            case "finish_recording":
              sessionStorage.setItem("finished", "true");
              if (sessionStorage.getItem("justOpened")) throw "No usable audio yet.";
              if (!recording) throw new Error("Nothing to finish");
              recording = false;
              return {
                id: ++id,
                durationMs: config.durationMs,
                interrupted: !!config.interrupted,
                waveform: Array.from({ length: 160 }, (_, i) => Math.abs(Math.sin(i / 7)) / 2),
              };
            case "play_clip":
              playing = { id: args.id, owner: args.owner };
              playhead = Number(args.startMs) + 500;
              return;
            case "position":
              if (config.outputLost && playing?.owner === args.owner) {
                config.outputLost = false;
                playing = undefined;
                throw "Can’t play audio. Check your output device.";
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
            case "cancel_recording":
            case "discard_clip":
              if (command === "cancel_recording") {
                if (!recording) throw "Nothing to cancel.";
                recording = false;
                sessionStorage.setItem("canceled", "yes");
              }
              if (config.delayDiscard)
                await new Promise<void>((resolve) =>
                  window.addEventListener("allow-discard", () => resolve(), { once: true }),
                );
              if (playing?.id === args.id) playing = undefined;
              return;
            case "clear_session":
              if (sessionStorage.getItem("refuseClear")) throw "Couldn’t release audio.";
              sessionStorage.setItem("studio", args.quit ? "quit" : "idle");
              recording = false;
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
                pitchHz: [100, 180],
                ending: { startMs: 14500, endMs: 15500, differenceDb: -4 },
              };
            default:
              return window.features.invoke(command, args, speech);
          }
        },
      },
    });
  }, settings);
  await page.goto("/");
}
