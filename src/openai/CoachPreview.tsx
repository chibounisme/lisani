import { useState } from "react";
import type { Span } from "../desktop";
import { format } from "../i18n/format";
import { timingSummary } from "../i18n/messages";
import { keyboardScroll } from "../ui/keyboardScroll";
import { coachingEstimate, type Goal, goals } from "./client";
import { RequestActions } from "./RequestActions";

export type Timing = { takeId: number; durationMs: number; speechMs: number; gap?: Span };

export type CoachingInput = { text: string; task: string; timing?: Timing };

type Props = CoachingInput & {
  pending: boolean;
  close: () => void;
  send: (goal: Goal, include: boolean) => void;
};

export function CoachPreview({ text, task, timing, pending, close, send }: Props) {
  const [include, choose] = useState(false);
  const [goal, select] = useState<Goal>("auto");
  const cost = coachingEstimate(text, task, include ? timing : undefined);
  const gap = timing?.gap;
  return (
    <div className="openai-preview">
      <label className="bar">
        Focus
        <select
          value={goal}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.value;
            if (next === "auto" || next === "clarity" || next === "wording" || next === "pacing")
              select(next);
          }}
        >
          <option value="auto">{goals.auto}</option>
          <option value="clarity">{goals.clarity}</option>
          <option value="wording">{goals.wording}</option>
          {gap && (
            <option value="pacing" disabled={!include}>
              {goals.pacing}
            </option>
          )}
        </select>
      </label>
      <div>
        <h3>Task</h3>
        <p dir="auto">{task}</p>
      </div>
      <div>
        <h3>Your words</h3>
        <p dir="auto" ref={keyboardScroll} className="quotation">
          {text}
        </p>
      </div>
      {timing && (
        <label className="include-timing">
          <input
            type="checkbox"
            aria-label="Include timing"
            checked={include}
            disabled={pending}
            onChange={(e) => {
              choose(e.target.checked);
              if (!e.target.checked && goal === "pacing") select("auto");
            }}
          />
          <span>
            {gap ? "Include timing for pacing" : "Include timing"}
            <span className="sub">{timingSummary(timing)}</span>
          </span>
        </label>
      )}
      <p>About US${format.dollars(cost)} with your API key. Your audio stays here.</p>
      <p className="hint">
        OpenAI may keep text in abuse monitoring logs for up to 30 days. The actual cost depends on
        usage and pricing.
      </p>
      <RequestActions
        kind="text"
        pending={pending}
        close={close}
        send={() => send(goal, include)}
      />
    </div>
  );
}
