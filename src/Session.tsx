import { X } from "lucide-react";
import { useState } from "react";
import { audio, explain, type Take } from "./desktop";
import type { Exercise } from "./exercises";
import { Dialog } from "./ui/Dialog";
import { Player } from "./ui/Player";
import { Recorder } from "./ui/Recorder";

export function Session({ exercise, onExit }: { exercise: Exercise; onExit: () => void }) {
  const [take, setTake] = useState<Take | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  async function discard() {
    try {
      await audio.clear();
      onExit();
    } catch (error) {
      setError(explain(error));
    }
  }
  return (
    <div className="session">
      <header className="toolbar" data-tauri-drag-region="">
        <span>{exercise.title}</span>
        <button
          type="button"
          className="icon"
          aria-label="End practice"
          onClick={() => setConfirm(true)}
        >
          <X />
        </button>
      </header>
      <main className="focus">
        <p className="kicker">{exercise.skill}</p>
        <h1>{take ? "Listen back" : exercise.prompt}</h1>
        {take ? (
          <>
            <Player take={take} />
            <p>{take.interrupted ? "Some audio is missing. Try another take." : exercise.review}</p>
            <button
              type="button"
              className="secondary"
              onClick={async () => {
                await audio.discard(take.id);
                setTake(null);
              }}
            >
              Try again
            </button>
          </>
        ) : (
          <Recorder device={null} onTake={setTake} />
        )}
      </main>
      {confirm && (
        <Dialog title="End this practice?" onClose={() => setConfirm(false)}>
          <p>Unsaved recordings and text will be discarded.</p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setConfirm(false)}>
              Continue
            </button>
            <button type="button" className="primary danger" onClick={discard}>
              Discard session
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
