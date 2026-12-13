import { DoorClosed, MapPin, Store } from "lucide-react";
import { useCallback, useState } from "react";
import { format } from "../i18n/format";
import { Dialog } from "../ui/Dialog";
import type { MapCard, PauseMarks } from "./modes";
import "../styles/drill-material.css";

export function Street({ map, marked }: { map: MapCard; marked: boolean }) {
  return (
    <div className="street-plan">
      <div className="frontage">
        {map.shops.map((shop, i) => (
          <div key={shop}>
            <span>
              <Store />
              {shop}
            </span>
            <span className={marked && i === map.door ? "chosen-door" : ""}>
              {marked && i === map.door ? (
                <>
                  <MapPin />
                  Use this door
                </>
              ) : (
                <>
                  <DoorClosed />
                  Entrance
                </>
              )}
            </span>
          </div>
        ))}
      </div>
      <strong>{map.street}</strong>
    </div>
  );
}

export function Seats({ counts }: { counts: [number, number, number] }) {
  const [show, toggle] = useState(true);
  const labels = ["Current room", "Registered", "Larger room"];
  return (
    <>
      {show && (
        <section className="seat-chart">
          <h2>Event registration</h2>
          {counts.map((n, i) => (
            <div key={n}>
              <span>{labels[i]}</span>
              <span className="capacity" aria-hidden="true">
                <span style={{ width: `${(100 * n) / counts[2]}%` }} />
              </span>
              <strong>{format.count(n)}</strong>
            </div>
          ))}
        </section>
      )}
      <button type="button" className="link" aria-expanded={show} onClick={() => toggle(!show)}>
        {show ? "Hide visual" : "Show visual"}
      </button>
    </>
  );
}

export function passageText(text: string) {
  return text.replaceAll(" / ", " ");
}

export function Reading({
  line,
  editable,
  marks,
  update,
}: {
  line: string;
  editable: boolean;
  marks?: PauseMarks;
  update: (value: PauseMarks) => void;
}) {
  const [draft, edit] = useState<string | null>(null);
  const [scrollable, setScrollable] = useState(false);
  const measure = useCallback((passage: HTMLElement | null) => {
    if (!passage) return;
    const observer = new ResizeObserver(() =>
      setScrollable(passage.scrollHeight > passage.clientHeight),
    );
    observer.observe(passage);
    return () => observer.disconnect();
  }, []);
  const { line: marked, shown } = marks ?? { line, shown: false };
  const changed = draft !== null && passageText(draft) !== passageText(line);
  const visible = shown ? marked : passageText(marked);
  return (
    <div className="reading-card">
      <section
        ref={measure}
        className="reading-line"
        dir="auto"
        aria-label="Reading passage"
        tabIndex={scrollable ? 0 : undefined}
      >
        <span aria-hidden="true">{visible}</span>
        <span className="visually-hidden">{passageText(marked)}</span>
      </section>
      {editable && (
        <div className="chips">
          <button
            className="link"
            type="button"
            aria-pressed={shown}
            onClick={() => update({ line: marked, shown: !shown })}
          >
            {shown ? "Hide marks" : "Show marks"}
          </button>
          <button className="quiet" type="button" onClick={() => edit(marked)}>
            Move a mark
          </button>
          {shown && <span className="hint">Pause at a slash if you like.</span>}
        </div>
      )}
      {draft !== null && (
        <Dialog title="Choose where to pause" onClose={() => edit(null)}>
          <label className="field">
            Put a slash between words, with a space on each side.
            <textarea
              dir="auto"
              rows={6}
              value={draft}
              onChange={(event) => edit(event.target.value)}
            />
          </label>
          {changed && (
            <p role="alert">Keep the original words. Use a space before and after each slash.</p>
          )}
          <div className="actions">
            <button type="button" className="secondary" onClick={() => edit(passageText(line))}>
              Clear marks
            </button>
            <button
              type="button"
              className="primary"
              disabled={changed}
              onClick={() => {
                update({ line: draft, shown: true });
                edit(null);
              }}
            >
              Use marks
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export function OwnText({
  value,
  save,
  close,
}: {
  value: string;
  save: (text: string) => void;
  close: () => void;
}) {
  const [text, set] = useState(value);
  return (
    <Dialog title="Read your own words" onClose={close}>
      <label className="field">
        Your passage
        <textarea
          dir="auto"
          rows={6}
          maxLength={4000}
          value={text}
          onChange={(event) => set(event.target.value)}
        />
      </label>
      <p>This passage stays on your device. Use a spaced slash ( / ) to mark a pause.</p>
      <div className="actions">
        <button type="button" className="secondary" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={!text.trim()}
          onClick={() => save(text.trim())}
        >
          Use my words
        </button>
      </div>
    </Dialog>
  );
}
