import { useEffect, useEffectEvent, useState } from "react";
import type { Response } from "../conversation/benchmark";
import { audio, type Delivery, type Segment, type Take } from "../desktop";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";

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

export function useAnswers() {
  const { language, explain } = useI18n();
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
          message: text ? undefined : review[language].unrecognized,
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
