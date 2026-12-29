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
      release: () => void;
      notify: (event: string) => void;
    };
  }
}

export function features(config: Options) {
  const permissionError =
    config.platform === "windows"
      ? "error.allowWindows"
      : config.platform === "linux"
        ? "error.deniedMic"
        : "error.allowMac";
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
  let recording: { liveId?: number; analyzedMs: number } | undefined;
  function samples(ms: number, silent = false) {
    const view = new Int16Array(ms * 16);
    // Nonzero markers are only for the in-memory recorder. Real RTP stays silent.
    if (!config.realPeer && !silent) view.fill(4096);
    let data = "";
    for (let i = 0; i < view.byteLength; i += 8192)
      data += String.fromCharCode(
        ...new Uint8Array(view.buffer, i, Math.min(8192, view.byteLength - i)),
      );
    return btoa(data);
  }
  window.features = {
    release() {
      recording = undefined;
    },
    notify(event) {
      for (const [id, name] of listeners)
        if (name === event) callbacks.get(id)?.({ event, id, payload: null });
    },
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
          throw "error.updateDownload";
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
            throw permissionError;
          if (sessionStorage.getItem("connected") === "no") throw "error.reconnectMic";
          return args.deviceId ?? "internal";
        case "cancel_microphone_check":
          sessionStorage.setItem("cancelledCheck", "yes");
          return;
        case "open_microphone_settings":
          sessionStorage.setItem("openedPrivacy", "yes");
          return;
        case "start_recording":
        case "start_take": {
          const local = command === "start_take";
          if (local ? args.confirmed !== true : !Number.isSafeInteger(args.liveId))
            throw "Invalid recording.";
          if (
            (config.denied || sessionStorage.getItem("micDenied")) &&
            !sessionStorage.getItem("granted")
          )
            throw permissionError;
          if (config.deviceBusy && args.deviceId !== "usb") throw "error.closeMic";
          if (recording) throw "Already recording.";
          recording = { liveId: local ? undefined : Number(args.liveId), analyzedMs: 0 };
          sessionStorage.setItem("micStarts", String(recordingId + 1));
          if (config.delayed === "opening")
            await new Promise<void>((resolve) =>
              window.addEventListener("allow-opening", () => resolve(), { once: true }),
            );
          if (Number(sessionStorage.getItem("micStarts")) !== recordingId + 1 || !recording)
            throw "error.endedRecording";
          return local
            ? recordingId + 1
            : args.deviceId === "usb"
              ? "USB microphone"
              : "Built-in microphone";
        }
        case "stop_live_input":
          if (
            !recording ||
            recording.liveId == null ||
            args.liveId !== recording.liveId ||
            args.recordingId !== recordingId
          )
            throw "error.endedRecording";
          recording = undefined;
          return { audio: "" };
        case "cancel_recording":
          if (!recording) throw "Nothing to cancel.";
          recording = undefined;
          sessionStorage.setItem("canceled", "yes");
          return;
        case "finish_take": {
          sessionStorage.setItem(
            "finish_take",
            String(Number(sessionStorage.getItem("finish_take")) + 1),
          );
          if (!recording || recording.liveId != null || args.recordingId !== recordingId)
            throw "error.endedRecording";
          const durationMs = Math.max(500, recording.analyzedMs);
          recording = undefined;
          if (config.interrupted || durationMs > 120000) throw "error.endedRecording";
          return { durationMs, data: samples(durationMs) };
        }
        case "meter": {
          if (!recording) throw "No recording.";
          const signal = sessionStorage.getItem("signal");
          const silent = signal === "silent" || !!sessionStorage.getItem("noSpeech");
          const live =
            recording.liveId != null &&
            recording.liveId === args.liveId &&
            args.confirmed === true &&
            args.recordingId === recordingId;
          const stalled = sessionStorage.getItem("stalledAt") != null;
          const ms = stalled ? 0 : 20;
          if (live || recording.liveId == null) recording.analyzedMs += ms;
          return {
            recordingId,
            ...(live ? { live: { audio: samples(ms, silent) } } : {}),
            analyzedMs: recording.analyzedMs,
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
