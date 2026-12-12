import { useState } from "react";
import type { DrillMode } from "./modes";
import { alternates } from "./plans";
import { OwnText } from "./Visuals";

export type Setup = { test: boolean; alternate: boolean; passage: string; custom?: boolean };

export function StartOptions({
  mode,
  setup,
  update,
}: {
  mode: DrillMode;
  setup: Setup;
  update: (setup: Setup) => void;
}) {
  const [editing, edit] = useState(false);
  const variants = alternates[mode];
  const canWrite = !setup.test && (mode === "pacing" || mode === "verse");
  return (
    <>
      <div className="bar">
        <fieldset className="tabs" aria-label="Exercise mode">
          <button
            type="button"
            aria-pressed={!setup.test}
            onClick={() => update({ ...setup, test: false })}
          >
            Practice
          </button>
          <button
            type="button"
            aria-pressed={setup.test}
            onClick={() => update({ ...setup, test: true })}
          >
            Test
          </button>
        </fieldset>
        <div className="chips">
          {variants && (canWrite || mode === "call") && (
            <fieldset className="tabs" aria-label="Choose material">
              {variants.map((label, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={!setup.custom && setup.alternate === (i === 1)}
                  onClick={() => update({ ...setup, alternate: i === 1, custom: false })}
                >
                  {label}
                </button>
              ))}
            </fieldset>
          )}
          {canWrite && (
            <button
              type="button"
              aria-pressed={!!setup.custom}
              className="link"
              onClick={() => edit(true)}
            >
              My own text
            </button>
          )}
        </div>
      </div>
      {setup.test ? (
        <p className="hint">
          One attempt. Keep your access aids. Feedback waits until the end. A retry is practice.
        </p>
      ) : mode === "call" ? (
        <p className="hint">
          Simulated call. No number is dialled. Use Read aloud to hear the other person.
        </p>
      ) : null}
      {editing && (
        <OwnText
          value={setup.passage}
          close={() => edit(false)}
          save={(passage) => {
            edit(false);
            update({ ...setup, passage, custom: true });
          }}
        />
      )}
    </>
  );
}
