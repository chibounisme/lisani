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
            {canWrite && (
              <button type="button" aria-pressed={!!setup.custom} onClick={() => edit(true)}>
                My own text
              </button>
            )}
          </fieldset>
        )}
      </div>
      {setup.test && <p className="hint">One attempt. Review at the end.</p>}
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
