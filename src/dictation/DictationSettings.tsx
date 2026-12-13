import { invoke } from "@tauri-apps/api/core";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { explain } from "../desktop";
import { mac } from "../platform";
import { EnglishModel } from "../settings/EnglishModel";
import { useEnglishDownload } from "../settings/englishDownload";
import { useInlineNotice } from "../ui/Notices";
import type { DictationOptions } from "./useShortcut";

function Access() {
  const [allowed, permit] = useState<boolean>();
  const [error, report] = useState("");
  useEffect(() => {
    let current = 0;
    function refresh() {
      const id = ++current;
      invoke<boolean>("dictation_access", { prompt: false }).then(
        (next) => {
          if (id === current) permit(next);
        },
        (e) => {
          if (id === current) report(explain(e));
        },
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      current++;
      window.removeEventListener("focus", refresh);
    };
  }, []);
  async function request() {
    try {
      permit(await invoke<boolean>("dictation_access", { prompt: true }));
      report("");
    } catch (e) {
      report(explain(e));
    }
  }
  return (
    <>
      {allowed === false && (
        <div className="permission">
          <p>
            To type in other apps, allow Lisani in System Settings under Privacy &amp; Security →
            Accessibility.
          </p>
          <button type="button" className="secondary" onClick={request}>
            Request access
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

type Props = DictationOptions & { review?: () => void; forget?: () => void };

export function DictationSettings({ settings, shortcut, review, forget }: Props) {
  const { busy, key, available, error, set } = shortcut;
  const { dictation, write, reviewDictation } = settings;
  const model = useEnglishDownload();
  useInlineNotice("shortcut");
  return (
    <>
      <label className="setting">
        <span>
          Enable dictation
          <span className="sub">
            {mac
              ? "Speak into the focused field from the menu bar or a shortcut."
              : "Record from the tray and copy the text when you stop."}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Enable dictation"
          aria-checked={dictation}
          checked={dictation}
          disabled={busy}
          onChange={(e) => set({ dictation: e.target.checked })}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {dictation && (
        <>
          {model.status !== "installed" && <EnglishModel compact />}
          {available === false ? (
            <p className="hint" role="status">
              Global shortcuts aren’t available here. Start dictation from the tray.
            </p>
          ) : (
            <label className="setting">
              Global shortcut
              <select
                disabled={busy}
                value={key}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next === "letter" || next === "space" || next === "off")
                    void set({ shortcut: next });
                }}
              >
                <option value="letter">{mac ? "Ctrl + Option + D" : "Ctrl + Alt + D"}</option>
                <option value="space">Ctrl + Shift + Space</option>
                <option value="off">{mac ? "Menu bar only" : "Tray only"}</option>
              </select>
            </label>
          )}
          {available && key !== "off" && (
            <label className="setting">
              Shortcut behavior
              <select
                disabled={busy}
                value={settings.hold ? "hold" : "toggle"}
                onChange={(e) => set({ hold: e.target.value === "hold" })}
              >
                <option value="toggle">Press to start or stop</option>
                <option value="hold">Hold to talk</option>
              </select>
            </label>
          )}
          {mac && (
            <>
              <label className="setting">
                Write text
                <select
                  disabled={busy}
                  value={write}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === "live" || value === "final" || value === "copy")
                      void set({ write: value });
                  }}
                >
                  <option value="live">As I speak</option>
                  <option value="final">When I stop</option>
                  <option value="copy">I’ll copy it</option>
                </select>
              </label>
              {write !== "copy" && <Access />}
              {write === "live" && (
                <p className="hint">
                  In Rex, phrases already in the Codex prompt stay there if you cancel.
                </p>
              )}
            </>
          )}
          <label className="setting">
            <span>
              Review my delivery
              <span className="sub">
                {mac && write !== "copy"
                  ? "Keep the last take in memory for two minutes. Review it here or from the menu bar."
                  : "Listen back and ask for feedback when you stop."}
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label="Review my delivery"
              checked={reviewDictation}
              aria-checked={reviewDictation}
              disabled={busy}
              onChange={(e) => set({ reviewDictation: e.target.checked })}
            />
          </label>
          {reviewDictation && review && (
            <div className="chips">
              <button type="button" className="secondary" onClick={review} disabled={busy}>
                Review last dictation
              </button>
              <button
                type="button"
                className="icon"
                aria-label="Discard last dictation"
                title="Discard last dictation"
                onClick={forget}
              >
                <Trash2 />
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
