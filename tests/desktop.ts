import type { Page } from "@playwright/test";

export function press(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).click();
}

type Options = {
  model?: "installed" | "missing" | "damaged";
  denied?: boolean;
  interrupted?: boolean;
};

// Simulate only the desktop bridge. This code is never imported by the app.
export async function openDesktop(page: Page, options: Options = {}) {
  await page.addInitScript((config) => {
    let model = config.model ?? "installed";
    let cancel: (() => void) | undefined;
    let recording = false;
    let id = 0;
    let playing = false;
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        transformCallback: () => 1,
        async invoke(command: string, args: Record<string, unknown>) {
          switch (command) {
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
            case "start_recording":
              if (config.denied) throw "Allow microphone access in System Settings.";
              if (recording) throw new Error("Already recording");
              recording = true;
              return;
            case "meter":
              return { level: 0, interrupted: false };
            case "finish_recording":
              if (!recording) throw new Error("Nothing to finish");
              recording = false;
              return {
                id: ++id,
                durationMs: 17000,
                interrupted: false,
                waveform: Array.from({ length: 160 }, (_, i) => Math.abs(Math.sin(i / 7)) / 2),
              };
            case "play_clip":
              playing = true;
              return;
            case "position":
              return playing ? 500 : null;
            case "stop_playback":
              playing = false;
              return;
            case "discard_clip":
            case "clear_session":
              recording = false;
              playing = false;
              return;
            case "microphones":
              return [];
            case "delivery":
              return {
                signal: "usable",
                speechMs: 13200,
                gaps: [{ startMs: 3200, endMs: 4200 }],
                pitchHz: [100, 180],
                ending: { startMs: 14500, endMs: 15500, differenceDb: -4 },
              };
            case "transcribe":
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
  }, options);
  await page.goto("/");
}
