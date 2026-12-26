import { expect, type Page } from "@playwright/test";
import type { Options } from "./desktop";

export function enlargeText(page: Page) {
  return page.evaluate(() => {
    document.documentElement.style.fontSize = "17px";
  });
}

export function stored(page: Page, key: string) {
  return page.evaluate((name) => sessionStorage.getItem(name), key);
}

export async function command(page: Page, name: string) {
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("menu"))).toBe("ready");
  await page.evaluate(
    (detail) => window.dispatchEvent(new CustomEvent("test-command", { detail })),
    name,
  );
}

type Args = Record<string, unknown>;
type Callback = (event: unknown) => void;
declare global {
  interface Window {
    features: {
      transformCallback: (callback: Callback) => number;
      invoke: (command: string, args: Args) => Promise<unknown>;
    };
  }
}

export function features(config: Options) {
  sessionStorage.removeItem("menu");
  const callbacks = new Map<number, Callback>();
  const listeners = new Map<number, string>();
  let next = 0;
  Object.defineProperty(window, "isTauri", { value: true });
  Object.defineProperty(window, "__TAURI_EVENT_PLUGIN_INTERNALS__", {
    value: {
      unregisterListener(_event: string, id: number) {
        listeners.delete(id);
        callbacks.delete(id);
      },
    },
  });
  window.addEventListener("test-command", (e) => {
    for (const [id, event] of listeners) {
      if (event === "menu-command")
        callbacks.get(id)?.({ event, id, payload: (e as CustomEvent).detail });
    }
  });
  let frameRecording = 0;
  const bytesPerMs = 32; // 16 kHz mono, 16-bit PCM.
  let audio = btoa("\0".repeat((config.liveAudioMs ?? 20) * bytesPerMs));
  window.features = {
    transformCallback(callback) {
      callbacks.set(++next, callback);
      return next;
    },
    async invoke(command, args) {
      const recordingId = Number(sessionStorage.getItem("micStarts"));
      switch (command) {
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
        case "plugin:event|listen":
          listeners.set(Number(args.handler), String(args.event));
          if (args.event === "menu-command") sessionStorage.setItem("menu", "ready");
          return args.handler;
        case "plugin:event|unlisten":
          return;
        case "set_app_language":
          sessionStorage.setItem("nativeLanguage", String(args.language));
          return;
        case "plugin:app|set_app_theme":
          sessionStorage.setItem("nativeTheme", String(args.theme ?? "system"));
          return;
        case "microphone_access":
          if (sessionStorage.getItem("granted")) return "granted";
          return config.denied || sessionStorage.getItem("micDenied")
            ? "denied"
            : (config.micAccess ?? "granted");
        case "request_microphone_access":
          sessionStorage.setItem("micPrompt", "yes");
          if (sessionStorage.getItem("holdPermission"))
            await new Promise<void>((resolve) =>
              window.addEventListener("answer-permission", () => resolve(), { once: true }),
            );
          if (sessionStorage.getItem("refusePermission")) {
            sessionStorage.setItem("micDenied", "yes");
            return "denied";
          }
          sessionStorage.setItem("granted", "yes");
          return "granted";
        case "verify_microphone_input":
          sessionStorage.setItem("checkInput", String(args.deviceId ?? "internal"));
          if (sessionStorage.getItem("holdCheck"))
            await new Promise<void>((resolve) =>
              window.addEventListener("finish-check", () => resolve(), { once: true }),
            );
          if (sessionStorage.getItem("micDenied") || sessionStorage.getItem("checkFails"))
            throw "Microphone access denied.";
          if (sessionStorage.getItem("connected") === "no") throw "No microphone found.";
          return args.deviceId ?? "internal";
        case "cancel_microphone_check":
          sessionStorage.setItem("cancelledCheck", "yes");
          return;
        case "open_microphone_settings":
          sessionStorage.setItem("openedPrivacy", "yes");
          return;
        case "meter": {
          const signal = sessionStorage.getItem("signal");
          const silent = signal === "silent";
          const elapsed = Number(sessionStorage.getItem("stalledAt") ?? performance.now());
          const live =
            args?.liveId != null && args.confirmed === true && args.recordingId === recordingId;
          const sendFrame =
            live &&
            frameRecording !== recordingId &&
            sessionStorage.getItem("recordCamera") === "true";
          const frames = sendFrame ? JSON.parse(sessionStorage.getItem("liveFrames") ?? "[]") : [];
          if (sendFrame) frameRecording = recordingId;
          // A fixed clip is sent once, regardless of how often the meter is polled.
          const chunk = audio;
          if (live && config.liveAudioMs !== undefined) audio = "";
          return {
            recordingId,
            ...(live ? { live: { audio: chunk, frames } } : {}),
            analyzedMs: Math.floor(elapsed / 20) * 20,
            level: silent ? 0 : 0.5,
            levels: Array.from({ length: 25 }, (_, i) =>
              silent ? 0 : (0.28 + 0.54 * Math.abs(Math.cos(i * 1.22))) * (1 - i / 27),
            ),
            speech: !silent,
            clipping: signal === "clip",
            interrupted: !!config.interrupted,
          };
        }
        default:
          throw new Error(`Unexpected command ${command}`);
      }
    },
  };
}
