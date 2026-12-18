import { useEffect, useEffectEvent, useState } from "react";
import type { Response } from "../conversation/benchmark";
import { audio, type Delivery, explain, type Segment, type Take } from "../desktop";
export type Answer = {
  take: Take;
  followUp?: boolean;
  text: string;
  pending: boolean;
  signal?: Delivery["signal"] | "unavailable";
  delivery?: Delivery;
  segments: Segment[];
  corrected?: boolean;
  message?: string;
  bookmark?: number;
};

export const quality = {
  interrupted: "Recording interrupted. Check your microphone and try again.",
  noSpeech: "There wasn’t enough clear speech to measure. Check your input or try again.",
  quiet: "The recording was very quiet. Try moving the microphone closer.",
  clipping: "Parts of the recording reached the microphone limit. Try lowering the input level.",
};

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

  async function transcribe(take: Take) {
    patchAnswer(take.id, { pending: true, message: undefined }, true);
    try {
      const segments = await audio.transcript(take.id);
      const text = segments.map((s) => s.text).join(" ");
      patchAnswer(
        take.id,
        {
          text,
          segments,
          pending: false,
          message: text ? undefined : "Couldn’t make out the words. You can enter them yourself.",
        },
        true,
      );
    } catch (error) {
      patchAnswer(take.id, { pending: false, message: explain(error) }, true);
    }
  }

  function complete(id: number) {
    keep((list) => list.map((r) => (r.answer.take.id === id ? { ...r, completed: true } : r)));
  }

  return { responses, keep, complete, patchAnswer, transcribe };
}

export function useTranscripts(
  responses: Response[],
  offset: number | undefined,
  transcribe: (take: Take) => Promise<void>,
) {
  const check = useEffectEvent(transcribe);
  useEffect(() => {
    if (offset == null) return;
    for (const item of responses) {
      const a = item.answer;
      if (
        item.offset !== offset ||
        item.language !== "English" ||
        a.pending ||
        a.text ||
        a.corrected ||
        a.message
      )
        continue;
      void check(a.take);
    }
  }, [responses, offset]);
}
