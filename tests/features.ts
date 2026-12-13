import { expect, type Page } from "@playwright/test";
import type { Options } from "./desktop";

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
  sessionStorage.removeItem("menu");
  const callbacks = new Map<number, Callback>();
  const listeners = new Map<number, string>();
  let next = 0;
  let revision = 0;
  let storage = "none";
  let mayInsert = false;
  let configuredLive = false;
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
          return config.denied ? "denied" : recordingId ? "granted" : "prompt";
        case "meter": {
          const signal = sessionStorage.getItem("signal");
          const silent = signal === "silent";
          return {
            recordingId,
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
            throw "Local transcription is unavailable. Type what you said or use a prepared question.";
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
        case "configure_shortcut":
          if (config.noShortcut) return false;
          if (args.key === "letter" && sessionStorage.getItem("delayShortcut"))
            await new Promise<void>((resolve) =>
              window.addEventListener("allow-shortcut", () => resolve(), { once: true }),
            );
          if (config.conflict && args.key === "space")
            throw "That shortcut couldn’t be registered.";
          configuredLive = Boolean(args.live && args.insert);
          sessionStorage.setItem("shortcut", String(args.key));
          return true;
        case "dictation_access":
          return !!config.mac;
        case "prepare_dictation":
          sessionStorage.setItem("appearance", JSON.stringify(args.appearance));
          mayInsert = !!(args.external && args.insert && config.mac);
          sessionStorage.setItem("stream", String(configuredLive && mayInsert && !!args.live));
          return;
        case "dictation_frame":
          if (args.words) sessionStorage.setItem("barHasWords", "yes");
          sessionStorage.setItem("indicatorClipping", String(args.clipping));
          return;
        case "decline_dictation":
          sessionStorage.setItem("declined", "yes");
          return;
        case "dismiss_indicator":
          return;
        case "transcribe_dictation": {
          if (config.delayed === "dictation")
            await new Promise<void>((resolve) =>
              window.addEventListener("resolve-dictation", () => resolve(), { once: true }),
            );
          const partial = mayInsert && sessionStorage.getItem("partial") === "yes";
          const inserted = mayInsert && !config.changed && !partial;
          if (inserted) sessionStorage.setItem("inserted", "once");
          return {
            delivery: { signal: "usable", speechMs: 5700, gaps: [], pitchHz: null, ending: null },
            segments: [{ startMs: 100, endMs: 5200, text: "Meet me on Thursday." }],
            inserted,
            partial,
          };
        }
        case "openai_status":
          return { storage, revision };
        case "set_openai_key":
          if (args.key !== undefined) throw "Unexpected key entry.";
          if (args.source === "keychain") {
            sessionStorage.setItem(
              "restores",
              String(Number(sessionStorage.getItem("restores")) + 1),
            );
            if (sessionStorage.getItem("locked")) throw "The vault is locked.";
          }
          storage = args.source === "session" ? "session" : "keychain";
          return { storage, revision: ++revision };
        case "forget_openai_key":
          if (sessionStorage.getItem("refuseForget")) throw "Key is still in memory. Try again.";
          if (args.saved) sessionStorage.setItem("deletedKey", "yes");
          storage = "none";
          return { storage, revision: ++revision };
        case "request_transcript":
          if (args.id !== 1 || args.durationMs !== 17000 || !args.confirmed)
            throw "Missing consent.";
          if (
            args.via !== "helper" &&
            (storage === "none" ||
              !args.via ||
              typeof args.via !== "object" ||
              !("key" in args.via) ||
              args.via.key !== revision)
          )
            throw "Choose a key or helper.";
          sessionStorage.setItem("via", args.via === "helper" ? "helper" : "key");
          sessionStorage.setItem("sends", String(Number(sessionStorage.getItem("sends")) + 1));
          await waitForReply();
          return "We need to run the tests first.";
        case "request_coaching":
        case "check_openai_model":
          if (!args.confirmed || args.revision !== revision || storage === "none")
            throw "Missing consent.";
          sessionStorage.setItem(command, "sent");
          if (command === "request_coaching") {
            if (args.id || !args.task || !args.text) throw "Unexpected coaching request.";
            if (args.timing) sessionStorage.setItem("coachingTiming", JSON.stringify(args.timing));
            sessionStorage.setItem("coachingGoal", String(args.goal));
            await waitForReply();
            if (args.goal === "pacing")
              return {
                quote: "I would wait due to the fact that the checkout is broken.",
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
          throw new Error(`No bridge contract for ${command}`);
      }
    },
  };
}
