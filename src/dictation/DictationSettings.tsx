import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { explain } from "../desktop";
import { mac } from "../platform";
import type { Preferences } from "../preferences";

type Change = (patch: Partial<Preferences>) => void;
type Shortcut = Preferences["shortcut"];

export function useShortcut(settings: Preferences, update: Change) {
  const [busy, wait] = useState(true);
  const [available, setAvailable] = useState<boolean>();
  const [error, report] = useState("");
  const [startup] = useState(() => ({
    key: settings.shortcut,
    hold: settings.hold,
    insert: mac && settings.insert,
    live: mac && settings.insert && settings.liveInsertion,
  }));
  useEffect(() => {
    let active = true;
    wait(true);
    invoke<boolean>("configure_shortcut", startup)
      .then((supported) => {
        if (active) setAvailable(supported);
      })
      .catch((e) => {
        if (active) report(explain(e));
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [startup]);
  async function set(
    key: Shortcut,
    hold: boolean,
    insert = settings.insert,
    liveInsertion = settings.liveInsertion,
  ) {
    if (busy) return;
    wait(true);
    try {
      const supported = await invoke<boolean>("configure_shortcut", {
        key,
        hold,
        insert: mac && insert,
        live: mac && insert && liveInsertion,
      });
      setAvailable(supported);
      if (supported || key === "off") update({ shortcut: key, hold, insert, liveInsertion });
      report("");
    } catch (e) {
      report(explain(e));
    } finally {
      wait(false);
    }
  }
  return { busy, error, set, available };
}

export type DictationOptions = {
  settings: Preferences;
  update: Change;
  shortcut: ReturnType<typeof useShortcut>;
};

function Insertion({ settings, shortcut }: Pick<DictationOptions, "settings" | "shortcut">) {
  const { insert: enabled, liveInsertion } = settings;
  const [allowed, permit] = useState(false);
  const [error, report] = useState("");
  useEffect(() => {
    let active = true;
    function refresh() {
      invoke<boolean>("dictation_access", { prompt: false }).then(
        (next) => {
          if (active) permit(next);
        },
        (e) => {
          if (active) report(explain(e));
        },
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, []);
  async function request() {
    try {
      permit(await invoke<boolean>("dictation_access", { prompt: true }));
    } catch (e) {
      report(explain(e));
    }
  }
  return (
    <>
      <label className="setting">
        Insert into the focused text field
        <input
          type="checkbox"
          role="switch"
          aria-label="Insert into the focused text field"
          aria-checked={enabled}
          checked={enabled}
          disabled={shortcut.busy}
          onChange={(event) => shortcut.set(settings.shortcut, settings.hold, event.target.checked)}
        />
      </label>
      {enabled && (
        <>
          <label className="setting">
            Write text
            <select
              aria-label="Write text"
              value={liveInsertion ? "live" : "final"}
              disabled={shortcut.busy}
              onChange={(event) =>
                shortcut.set(settings.shortcut, settings.hold, true, event.target.value === "live")
              }
            >
              <option value="live">As I speak</option>
              <option value="final">When I stop</option>
            </select>
          </label>
          <p className="hint">
            {liveInsertion
              ? "Lisani updates your words as you speak. In Rex, settled phrases stay in the Codex prompt even if you cancel."
              : "Text appears when you stop. Lisani never presses Return."}
          </p>
          {allowed ? (
            <p className="hint">
              Allow Automation when Rex asks. Unsupported fields open a preview.
            </p>
          ) : (
            <div className="permission">
              <p>
                Preview only. To insert text, allow Lisani in System Settings under Privacy &
                Security → Accessibility.
              </p>
              <button type="button" className="secondary" onClick={request}>
                Request access
              </button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function DictationSettings({ settings, update, shortcut }: DictationOptions) {
  return (
    <>
      <p className="hint">
        Dictate in English from the {mac ? "menu bar" : "tray"} or with a shortcut.
      </p>
      <label className="setting">
        Global shortcut
        <select
          disabled={shortcut.busy}
          value={settings.shortcut}
          onChange={(event) => {
            const key = event.target.value;
            if (key === "off" || key === "letter" || key === "space")
              void shortcut.set(key, settings.hold);
          }}
        >
          <option value="off">Off</option>
          <option value="space" disabled={shortcut.available === false}>
            Ctrl + Shift + Space
          </option>
          <option value="letter" disabled={shortcut.available === false}>
            Ctrl + {mac ? "Option" : "Alt"} + D
          </option>
        </select>
      </label>
      {shortcut.available === false && (
        <p className="hint" role="status">
          Global shortcuts aren’t available on this desktop. Use Try dictation in Settings, or the
          tray if visible.
        </p>
      )}
      {shortcut.available && settings.shortcut !== "off" && (
        <label className="setting">
          Shortcut behavior
          <select
            disabled={shortcut.busy}
            aria-label="Shortcut behavior"
            value={settings.hold ? "hold" : "toggle"}
            onChange={(e) => shortcut.set(settings.shortcut, e.target.value === "hold")}
          >
            <option value="toggle">Press to start or stop</option>
            <option value="hold">Hold to talk</option>
          </select>
        </label>
      )}
      {shortcut.error && <p role="alert">{shortcut.error}</p>}
      {mac && <Insertion settings={settings} shortcut={shortcut} />}
      <label className="setting">
        <span>
          Review my delivery
          <span className="sub">
            Replay and analyze a dictation. It clears after two minutes of inactivity.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Review my delivery"
          aria-checked={settings.reviewDictation}
          checked={settings.reviewDictation}
          onChange={(e) => update({ reviewDictation: e.target.checked })}
        />
      </label>
    </>
  );
}
