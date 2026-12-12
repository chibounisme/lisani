import { useState } from "react";
import { actions, navigation } from "../i18n/messages";
import type { Exercise } from "../practice/exercises";
import { rehearsal } from "../practice/personal";
import { Dialog } from "../ui/Dialog";

export function Rehearsal({
  start,
  close,
}: {
  start: (exercise: Exercise) => void;
  close: () => void;
}) {
  const [situation, setSituation] = useState("");
  const [listener, setListener] = useState("");
  const [goal, setGoal] = useState("");
  const ready = situation.trim() && listener.trim() && goal.trim();
  return (
    <Dialog title={navigation.newRehearsal} onClose={close}>
      <p>Practise a conversation you have coming up. These details stay in this session.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) start(rehearsal(situation.trim(), listener.trim(), goal.trim()));
        }}
      >
        <label className="field">
          <bdi>What’s happening?</bdi>
          <textarea
            dir="auto"
            rows={3}
            maxLength={400}
            value={situation}
            placeholder="A deadline has moved."
            onChange={(e) => setSituation(e.target.value)}
          />
        </label>
        <label className="field">
          <bdi>Who’s listening?</bdi>
          <input
            type="text"
            dir="auto"
            placeholder="My team"
            maxLength={80}
            value={listener}
            onChange={(e) => setListener(e.target.value)}
          />
        </label>
        <label className="field">
          <bdi>What do you want to happen?</bdi>
          <input
            type="text"
            dir="auto"
            placeholder="Agree on a new plan"
            maxLength={180}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          />
        </label>
        <div className="actions">
          <button type="button" className="secondary" onClick={close}>
            {actions.cancel}
          </button>
          <button type="submit" className="primary" disabled={!ready}>
            Begin rehearsal
          </button>
        </div>
      </form>
    </Dialog>
  );
}
