import { useI18n } from "../../i18n/useI18n";
import { update } from "../../records/archive";
import type { Call, Decision } from "../../records/call";
import { Button } from "../../ui/Button";
import { replay } from "../messages";
import type { Note } from "../timeline/notes";
import { detail } from "./messages";

function save(call: Call, note: Note, decision: Decision) {
  const decisions = { ...call.decisions, [note.id]: decision };
  // An older call can have a different overlap interval from the one just selected.
  if (note.kind === "overlap" && !call.moments.some((m) => m.id === note.id)) {
    const moments = [...call.moments, note].sort((a, b) => a.startMs - b.startMs);
    return update(call.id, { decisions, moments });
  }
  return update(call.id, { decisions });
}

function Difficulty({ call, note }: { call: Call; note: Note }) {
  const copy = detail[useI18n().language];
  const decision = call.decisions[note.id];
  function answer(difficulty: Decision["difficulty"]) {
    const next = {
      ...decision,
      difficulty: decision?.difficulty === difficulty ? undefined : difficulty,
    };
    void save(call, note, next);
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

export function Feedback({ call, note, personal }: { call: Call; note: Note; personal?: boolean }) {
  const { language } = useI18n();
  const copy = replay[language];
  const decision = call.decisions[note.id];
  function decide(state?: Decision["state"]) {
    void save(call, note, { ...decision, state });
  }
  return (
    <>
      {decision?.state !== "dismiss" && (
        <details className="experience" open={personal}>
          <summary>{detail[language].feeling}</summary>
          <Difficulty call={call} note={note} />
        </details>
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
