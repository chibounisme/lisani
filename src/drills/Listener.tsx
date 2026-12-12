import { useState } from "react";
import type { Take } from "../desktop";
import { Dialog } from "../ui/Dialog";
import { Player } from "../ui/Player";
import type { Turn } from "./modes";
import { Street } from "./Visuals";

export function Listener({
  turn,
  take,
  heard,
  close,
}: {
  turn: Turn;
  take: Take | null;
  heard: (value: string) => void;
  close: () => void;
}) {
  const [text, set] = useState("");
  const street = turn.map;
  return (
    <Dialog title="Listener check" onClose={close}>
      <p>
        {take
          ? "Play this answer for someone who hasn’t seen the task."
          : "Ask someone who heard the answer aloud."}{" "}
        Their response stays in this session.
      </p>
      {take && <Player take={take} />}
      {street ? (
        <div className="listener-question">
          <Street map={street} marked={false} />
          <h3>{turn.question}</h3>
          <div className="actions">
            {street.shops.map((shop) => (
              <button type="button" className="secondary" key={shop} onClick={() => heard(shop)}>
                Beside the {shop.toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <label className="field">
          {turn.question}
          <textarea
            value={text}
            rows={3}
            onChange={(e) => set(e.target.value)}
            maxLength={500}
            dir="auto"
          />
        </label>
      )}
      <div className="actions">
        <button type="button" className="quiet" onClick={() => heard("Unclear")}>
          Unclear
        </button>
        {!street && (
          <button
            type="button"
            className="primary"
            disabled={!text.trim()}
            onClick={() => heard(text.trim())}
          >
            Compare with task
          </button>
        )}
      </div>
    </Dialog>
  );
}

type Pair = { target: string; take: Take };

export function Shuffle({
  first,
  second,
  close,
}: {
  first: Pair;
  second: Pair;
  close: () => void;
}) {
  const [order] = useState(() => (Math.random() < 0.5 ? [first, second] : [second, first]));
  const [guesses, guess] = useState<Record<number, string>>({});
  const [revealed, reveal] = useState(false);
  return (
    <Dialog title="Which detail changed?" onClose={close}>
      <p>
        Listen to the sound of each line. Choose the correction you hear, even if both sound the
        same.
      </p>
      {order.map(({ take, target }, i) => (
        <section className="listener-question" key={take.id}>
          <Player take={take} />
          <label className="field">
            Recording {i + 1}
            <select
              disabled={revealed}
              value={guesses[take.id] ?? ""}
              onChange={(event) => guess({ ...guesses, [take.id]: event.target.value })}
            >
              <option value="">Choose a detail</option>
              <option>{first.target}</option>
              <option>{second.target}</option>
              <option>Unclear</option>
            </select>
          </label>
          {revealed && <p>Intended correction: {target}</p>}
        </section>
      ))}
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={order.some(({ take }) => !guesses[take.id])}
          onClick={() => (revealed ? close() : reveal(true))}
        >
          {revealed ? "Return to review" : "Reveal intentions"}
        </button>
      </div>
    </Dialog>
  );
}
