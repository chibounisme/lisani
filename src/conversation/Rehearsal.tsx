import { useLayoutEffect, useRef } from "react";
import type { Scene } from "./api";

export function Rehearsal({ scene, change }: { scene: Scene; change: (scene: Scene) => void }) {
  const first = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    first.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="rehearsal">
      <label className="field">
        <span className="visually-hidden">What’s happening?</span>
        <textarea
          dir="auto"
          ref={first}
          rows={3}
          maxLength={400}
          required
          value={scene.situation}
          placeholder="I need to ask my manager for more time."
          onChange={(e) => change({ ...scene, situation: e.target.value })}
        />
      </label>
      <details>
        <summary>
          Listener and goal <span className="hint">Optional</span>
        </summary>
        <label className="field">
          Who’s listening?
          <input
            dir="auto"
            type="text"
            placeholder="My manager"
            maxLength={80}
            value={scene.listener}
            onChange={(e) => change({ ...scene, listener: e.target.value })}
          />
        </label>
        <label className="field">
          Your goal
          <input
            dir="auto"
            type="text"
            placeholder="Agree on a new deadline"
            maxLength={180}
            value={scene.goal}
            onChange={(e) => change({ ...scene, goal: e.target.value })}
          />
        </label>
      </details>
    </div>
  );
}
