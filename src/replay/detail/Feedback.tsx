import { useI18n } from "../../i18n/useI18n";
import { update } from "../../records/archive";
import type { Call, Decision } from "../../records/call";
import { Button } from "../../ui/Button";
import { replay } from "../messages";
import type { Note } from "../timeline/notes";
import { detail } from "./messages";

function Difficulty({ call, id }: { call: Call; id: string }) {
  const copy = detail[useI18n().language];
  const decision = call.decisions[id];
  function answer(difficulty: Decision["difficulty"]) {
    const next = {
      ...decision,
      difficulty: decision?.difficulty === difficulty ? undefined : difficulty,
    };
    void update(call.id, { decisions: { ...call.decisions, [id]: next } });
  }
  return (
    <fieldset className="effort">
      <legend>{copy.question}</legend>
      <p>{copy.personal}</p>
      <div className="actions">
        {(["yes", "no", "unsure"] as const).map((d) => (
          <Button
            key={d}
            variant={decision?.difficulty === d ? "primary" : "secondary"}
            aria-pressed={decision?.difficulty === d}
            onClick={() => answer(d)}
          >
            {copy[d]}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

export function Feedback({ call, note }: { call: Call; note: Note }) {
  const copy = replay[useI18n().language];
  const decision = call.decisions[note.id];
  function decide(state?: Decision["state"]) {
    const decisions = { ...call.decisions, [note.id]: { ...decision, state } };
    void update(call.id, { decisions });
  }
  return (
    <>
      {note.kind !== "success" && decision?.state !== "dismiss" && (
        <Difficulty call={call} id={note.id} />
      )}
      <div className="actions">
        {decision?.state ? (
          <>
            <span className="hint">{decision.state === "keep" ? copy.kept : copy.hidden}</span>
            <Button variant="link" onClick={() => decide()}>
              {copy.restore}
            </Button>
          </>
        ) : (
          (["keep", "dismiss"] as const).map((state) => (
            <Button variant="quiet" key={state} onClick={() => decide(state)}>
              {copy[state]}
            </Button>
          ))
        )}
      </div>
    </>
  );
}
