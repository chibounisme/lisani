import type { Page } from "@playwright/test";

// Simulate only the desktop bridge. This code is never imported by the app.
export async function openDesktop(page: Page) {
  await page.addInitScript(() => {
    let recording = false;
    let id = 0;
    let playing = false;
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        async invoke(command: string) {
          switch (command) {
            case "start_recording":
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
            default:
              throw new Error("No bridge contract for " + command);
          }
        },
      },
    });
  });
  await page.goto("/");
}
