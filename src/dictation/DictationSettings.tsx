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
    insert: settings.insert,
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
  async function set(key: Shortcut, hold: boolean, insert = settings.insert) {
    if (busy) return;
    wait(true);
    try {
      const supported = await invoke<boolean>("configure_shortcut", { key, hold, insert });
      setAvailable(supported);
      if (supported || key === "off") update({ shortcut: key, hold, insert });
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

function Insertion({ enabled, change }: { enabled: boolean; change: (value: boolean) => void }) {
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
        <span>
          Insert into the focused text field
          <span className="sub">
            Allow Lisani to type the local transcript directly into supported Mac fields. Keep the
            same cursor in place. Check the text before you send it.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Insert into the focused text field"
          aria-checked={enabled}
          checked={enabled}
          onChange={(event) => change(event.target.checked)}
        />
      </label>
      {enabled &&
        (allowed ? (
          <p className="installed">Accessibility access allowed. Other fields open a preview.</p>
        ) : (
          <div className="permission">
            <p>
              Preview only. To insert text, allow Lisani in System Settings under Privacy & Security
              → Accessibility.
            </p>
            <button type="button" className="secondary" onClick={request}>
              Request access
            </button>
          </div>
        ))}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function DictationSettings({ settings, update, shortcut }: DictationOptions) {
  return (
    <>
      <p className="hint">
        Use the {mac ? "menu bar" : "tray"} or a shortcut to dictate in English. The local model is
        required. Your words stay out of practice history.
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
          <span>
            Shortcut behavior
            <span className="sub">The shortcut works outside Lisani while the app is running.</span>
          </span>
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
      {mac && (
        <Insertion
          enabled={settings.insert}
          change={(insert) => shortcut.set(settings.shortcut, settings.hold, insert)}
        />
      )}
      <label className="setting">
        <span>
          Review my delivery
          <span className="sub">
            Keep the recording in memory for replay and timing until you close the review or leave
            it idle for two minutes.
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
