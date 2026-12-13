import type { Options } from "./desktop";

declare global {
  interface Window {
    dictate: (command: string, args: Record<string, unknown>) => Promise<unknown>;
  }
}

export function dictationBridge(config: Options) {
  let enabled = false;
  let mayInsert = false;
  let configuredLive = false;
  let reviewing = false;
  let finished: unknown;
  function forget() {
    sessionStorage.removeItem("reviewId");
  }
  window.dictate = async (command, args) => {
    switch (command) {
      case "configure_shortcut":
        if (!args.enabled || !args.review) forget();
        if (!args.enabled) {
          sessionStorage.setItem("shortcut", "off");
          enabled = false;
          return !config.noShortcut;
        }
        if (args.key === "letter" && sessionStorage.getItem("delayShortcut"))
          await new Promise<void>((resolve) =>
            window.addEventListener("allow-shortcut", () => resolve(), { once: true }),
          );
        if (config.conflict && args.key === "space") throw "That shortcut couldn’t be registered.";
        enabled = true;
        configuredLive = Boolean(args.live && args.insert);
        reviewing = Boolean(args.review);
        if (config.noShortcut) return false;
        sessionStorage.setItem("shortcut", String(args.key));
        return true;
      case "dictation_access":
        if (args.prompt) sessionStorage.setItem("requestedAccess", "yes");
        return !!config.mac && !sessionStorage.getItem("blockAccess");
      case "prepare_dictation":
        sessionStorage.setItem("appearance", JSON.stringify(args.appearance));
        if (!enabled || "external" in args) throw "Invalid trigger";
        if (sessionStorage.getItem("barFailed")) throw "Couldn’t open the dictation bar.";
        forget();
        sessionStorage.setItem("frame", "opening");
        mayInsert = !!(args.insert && config.mac && !sessionStorage.getItem("blockAccess"));
        sessionStorage.setItem("stream", String(configuredLive && mayInsert && !!args.live));
        return;
      case "dictation_frame":
        if ("words" in args) sessionStorage.setItem("barHasWords", "yes");
        if (sessionStorage.getItem("frame") === "finishing") return;
        sessionStorage.setItem("frame", String(args.phase));
        sessionStorage.setItem("indicatorClipping", String(args.clipping));
        return;
      case "decline_dictation":
        sessionStorage.setItem("declined", "yes");
        return;
      case "dismiss_indicator":
        sessionStorage.setItem("reveal", String(args.reveal));
        return;
      case "keep_dictation_review":
        if (!reviewing || args.id !== finished || sessionStorage.getItem("failReview"))
          throw "Not available.";
        sessionStorage.setItem("studio", "idle");
        sessionStorage.setItem("reviewId", String(args.id));
        return;
      case "open_dictation_review":
        if (sessionStorage.getItem("reviewId") !== String(args.id)) throw "Expired.";
        sessionStorage.setItem("studio", "busy");
        forget();
        return {
          id: args.id,
          durationMs: 135000,
          interrupted: false,
          waveform: [0.4, 0.9, 0.8, 0.1],
        };
      case "forget_dictation_review":
        if (sessionStorage.getItem("reviewId") === String(args.id)) forget();
        return;
      case "transcribe_dictation": {
        if (config.delayed === "dictation")
          await new Promise<void>((resolve) =>
            window.addEventListener("resolve-dictation", () => resolve(), { once: true }),
          );
        const partial = mayInsert && sessionStorage.getItem("partial") === "yes";
        if (config.interrupted || sessionStorage.getItem("clipped")) {
          const signal = config.interrupted ? "interrupted" : "clipping";
          return {
            partial,
            inserted: false,
            delivery: { signal },
            segments: [],
            transcriptionFailed: false,
          };
        }
        const transcriptionFailed = config.transcript === "unavailable";
        const inserted = mayInsert && !config.changed && !partial && !transcriptionFailed;
        if (inserted) {
          sessionStorage.setItem("inserted", sessionStorage.getItem("inserted") ? "twice" : "once");
          finished = args.id;
        }
        return {
          delivery: {
            signal: "usable",
            speechMs: 5700,
            gaps: [{ startMs: 1900, endMs: 2800 }],
            pitchHz: null,
            ending: null,
          },
          transcriptionFailed,
          segments: transcriptionFailed
            ? []
            : [{ startMs: 100, endMs: 5200, text: "Meet me on Thursday." }],
          inserted,
          partial,
        };
      }

      default:
        throw new Error(`No bridge contract for ${command}`);
    }
  };
}
