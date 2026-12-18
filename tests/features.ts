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
      invoke: (command: string, args: Args, model: string) => Promise<unknown>;
    };
  }
}

export function features(config: Options) {
  const preferences = "lisani.preferences.v1";
  if (!config.firstRun && !localStorage.getItem(preferences))
    localStorage.setItem(preferences, "{}");
  sessionStorage.removeItem("menu");
  const callbacks = new Map<number, Callback>();
  const listeners = new Map<number, string>();
  let next = 0;
  async function waitForReply() {
    if (config.delayed !== "openai") return;
    await new Promise<void>((resolve) =>
      window.addEventListener("reply-openai", () => resolve(), { once: true }),
    );
  }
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
  window.features = {
    transformCallback(callback) {
      callbacks.set(++next, callback);
      return next;
    },
    async invoke(command, args, model) {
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
          return {
            recordingId,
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
        case "transcribe": {
          if (config.delayed === "words") {
            await new Promise<void>((resolve) =>
              window.addEventListener("finish-analysis", () => resolve(), { once: true }),
            );
          }
          if (model !== "installed") throw "Download English in Settings.";
          if (config.transcript === "empty") return [];
          if (config.transcript === "unavailable")
            throw "Local transcription is unavailable. You can type what you said.";
          const text =
            sessionStorage.getItem("finalReading") ??
            "I would wait due to the fact that the checkout is broken.";
          return [{ startMs: 0, endMs: 16000, text }];
        }
        case "live_transcript":
          if (args.recordingId !== recordingId) throw "Wrong recording.";
          sessionStorage.setItem("preview", String(recordingId));
          if (model !== "installed") throw "Download English in Settings.";
          if (config.delayed === "live" && recordingId === 1) {
            await new Promise<void>((resolve) =>
              window.addEventListener("finish-preview", () => resolve(), { once: true }),
            );
            return { text: "Old draft", stable: "" };
          }
          if (sessionStorage.getItem("readingDraft") !== null)
            return { text: sessionStorage.getItem("readingDraft"), stable: "" };
          if (sessionStorage.getItem("longDraft"))
            return {
              text:
                "This is the start. " +
                "Take a moment. ".repeat(29) +
                sessionStorage.getItem("longDraft"),
              stable: "This is the start.",
            };
          return { text: "I would wait until Thursday", stable: "I would wait" };
        case "request_transcript":
          if (args.id !== 1 || args.durationMs !== 17000 || !args.confirmed)
            throw "Missing consent.";
          if (
            args.via !== "helper" &&
            (window.openaiRevision() === undefined ||
              !args.via ||
              typeof args.via !== "object" ||
              !("key" in args.via) ||
              args.via.key !== window.openaiRevision())
          )
            throw "Choose a key or helper.";
          sessionStorage.setItem("via", args.via === "helper" ? "helper" : "key");
          sessionStorage.setItem("sends", String(Number(sessionStorage.getItem("sends")) + 1));
          await waitForReply();
          return "We need to run the tests first.";
        case "request_coaching":
        case "check_openai_model":
          if (
            !args.confirmed ||
            args.revision !== window.openaiRevision() ||
            window.openaiRevision() === undefined
          )
            throw "Missing consent.";
          sessionStorage.setItem(command, "sent");
          if (command === "request_coaching") {
            if (args.id || !args.task || !args.text) throw "Unexpected coaching request.";
            if (args.timing) sessionStorage.setItem("coachingTiming", JSON.stringify(args.timing));
            sessionStorage.setItem("coachingGoal", String(args.goal));
            await waitForReply();
            if (args.goal === "pacing")
              return {
                quote:
                  args.text === "Meet me on Thursday."
                    ? "Meet me on Thursday."
                    : "I would wait due to the fact that the checkout is broken.",
                focus: "pacing",
                moment: "gap",
                insight: "A pause can separate the decision from its reason.",
                retry: "Replay the gap, then try a short pause after your recommendation.",
              };
            return {
              moment: null,
              insight: "The reason for waiting comes late in the sentence.",
              retry: "State the decision first, then describe the checkout problem.",
              quote: "I would wait due to the fact that the checkout is broken.",
              focus: "split",
            };
          }
          return;
        default:
          throw new Error(`Unexpected command ${command}`);
      }
    },
  };
}
