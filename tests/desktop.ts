import type { Page } from "@playwright/test";

export function press(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).click();
}

type Options = {
  mac?: boolean;
  model?: "installed" | "missing" | "damaged";
  denied?: boolean;
  deviceBusy?: boolean;
  delayDiscard?: boolean;
  delayStop?: boolean;
  shorterRetry?: boolean;
  outputLost?: boolean;
  delayed?: "clipping" | "words";
  interrupted?: boolean;
  saveError?: boolean;
  damagedEntry?: boolean;
  updates?: "local" | "available" | "current";
};

// Simulate only the desktop bridge. This code is never imported by the app.
export async function openDesktop(page: Page, options: Options = {}) {
  const settings = { mac: process.platform === "darwin", ...options };
  await page.addInitScript((config) => {
    if (config.mac) Object.defineProperty(window, "__LISANI_MAC__", { value: true });
    let model = config.model ?? "installed";
    let cancel: (() => void) | undefined;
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
        transformCallback: () => 1,
        async invoke(command: string, args: Record<string, unknown>) {
          switch (command) {
            case "request_transcript":
              if (args.id !== 1 || args.durationMs !== 17000 || !args.confirmed)
                throw "Missing consent.";
              sessionStorage.setItem("sends", String(Number(sessionStorage.getItem("sends")) + 1));
              return "We need to run the tests first.";
            case "update_info":
              return {
                version: "0.1.0",
                enabled: !!config.updates && config.updates !== "local",
              };
            case "check_update":
              return config.updates === "available"
                ? { version: "0.1.1", notes: "Fixes microphone selection." }
                : null;
            case "install_update":
              throw "Couldn’t verify the update.";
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
                      durationMs: 17000,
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
            case "model_status":
              return model;
            case "download_model":
              await new Promise<void>((resolve, reject) => {
                const timeout = setTimeout(resolve, 650);
                cancel = () => {
                  clearTimeout(timeout);
                  reject("Download cancelled.");
                };
                (args.progress as { onmessage: (value: number) => void }).onmessage(1280000);
              });
              model = "installed";
              return;
            case "cancel_download":
              cancel?.();
              return;
            case "remove_model":
              model = "missing";
              return;
            case "begin_session":
              return;
            case "start_recording":
              if (config.denied) throw "Allow microphone access in System Settings.";
              if (config.deviceBusy && args.deviceId !== "usb") throw "The microphone is busy.";
              if (recording) throw new Error("Already recording");
              playing = undefined;
              recording = true;
              sessionStorage.setItem(
                "micStarts",
                String(Number(sessionStorage.getItem("micStarts")) + 1),
              );
              return;
            case "meter":
              return { level: 0, interrupted: !!config.interrupted };
            case "finish_recording":
              if (!recording) throw new Error("Nothing to finish");
              recording = false;
              return {
                id: ++id,
                durationMs: config.shorterRetry && id > 2 ? 11000 : 17000,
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
              if (config.delayStop && playing?.id === 1 && playing.owner === args.owner) {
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
              recording = false;
              playing = undefined;
              return;
            case "microphones":
              return [{ id: "usb", name: "USB microphone" }];
            case "delivery":
              if (config.delayed === "clipping") {
                await new Promise<void>((resolve) =>
                  window.addEventListener("finish-analysis", () => resolve(), { once: true }),
                );
                return { signal: "clipping" };
              }
              return {
                signal: "usable",
                speechMs: 13200,
                gaps: [{ startMs: 3200, endMs: 4200 }],
                pitchHz: [100, 180],
                ending: { startMs: 14500, endMs: 15500, differenceDb: -4 },
              };
            case "transcribe":
              if (config.delayed === "words") {
                await new Promise<void>((resolve) =>
                  window.addEventListener("finish-analysis", () => resolve(), { once: true }),
                );
              }
              if (model !== "installed") throw "Download English in Settings.";
              return [
                {
                  startMs: 0,
                  endMs: 16000,
                  text: "I would wait due to the fact that the checkout is broken.",
                },
              ];
            default:
              throw new Error(`No bridge contract for ${command}`);
          }
        },
      },
    });
  }, settings);
  await page.goto("/");
}
