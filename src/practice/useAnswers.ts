import { useState } from "react";
import type { Response } from "../conversation/benchmark";
import type { Delivery, Segment, Take } from "../desktop";
import type { Frame, Moment } from "./moments";

export type Answer = {
  take: Take;
  followUp?: boolean;
  text: string;
  pending: boolean;
  signal?: Delivery["signal"] | "unavailable";
  delivery?: Delivery;
  segments: Segment[];
  moments?: Moment[];
  frames?: Frame[];
  corrected?: boolean;
  message?: string;
  bookmark?: number;
};

export function recordedAnswer(take: Take, delivery: Delivery): Answer {
  return { take, delivery, signal: delivery.signal, pending: false, text: "", segments: [] };
}

export function useAnswers() {
  const [responses, keep] = useState<Response[]>([]);
  function patchAnswer(id: number, patch: Partial<Answer>, transcript = false) {
    keep((previous) =>
      previous.map((r) => {
        if (r.answer.take.id !== id || (transcript && r.answer.corrected)) return r;
        return { ...r, answer: { ...r.answer, ...patch } };
      }),
    );
  }

  function complete(id: number) {
    keep((list) => list.map((r) => (r.answer.take.id === id ? { ...r, completed: true } : r)));
  }

  return { responses, keep, complete, patchAnswer };
}
