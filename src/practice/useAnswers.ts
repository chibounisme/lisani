import { useEffect, useEffectEvent, useState } from "react";
import { audio, type Delivery, explain, type Segment, type Take } from "../desktop";

import {
  englishModel,
  refreshEnglishModel,
  useEnglishInstallation,
} from "../settings/englishDownload";

export type Answer = {
  missingModelAt?: number;
  take: Take | null;
  followUp?: boolean;
  text: string;
  pending: boolean;
  signal?: Delivery["signal"] | "unavailable";
  delivery?: Delivery;
  segments: Segment[];
  source?: "speaker" | "provider";
  message?: string;
  bookmark?: number;
};

export const quality = {
  interrupted:
    "Some audio is missing. You can listen back, but this take won’t be used for feedback.",
  noSpeech: "There wasn’t enough clear speech to measure. Check your input or try again.",
  quiet: "The recording was very quiet. Try moving the microphone closer.",
  clipping: "Parts of the recording reached the microphone limit. Try lowering the input level.",
};

export function useAnswers(english: boolean, initial: Answer[] = []) {
  const installation = useEnglishInstallation();
  const [answers, setAnswers] = useState<Answer[]>(initial);
  function update(id: number, patch: Partial<Answer>) {
    setAnswers((previous) =>
      previous.map((answer) => {
        if (answer.take?.id !== id || answer.source) return answer;
        return { ...answer, ...patch };
      }),
    );
  }

  async function transcribe(take: Take) {
    const requested = englishModel();
    update(take.id, { pending: true, message: undefined, missingModelAt: undefined });
    try {
      const segments = await audio.transcript(take.id);
      const text = segments.map((s) => s.text).join(" ");
      update(take.id, {
        text,
        segments,
        pending: false,
        message: text ? undefined : "Couldn’t make out the words. You can enter them yourself.",
      });
    } catch (error) {
      const status = await refreshEnglishModel();
      if (
        requested.status !== null &&
        status === "installed" &&
        requested.installation < englishModel().installation
      ) {
        update(take.id, { pending: false, missingModelAt: requested.installation });
        return;
      }
      const missing = status === "missing" || status === "damaged";
      update(take.id, {
        pending: false,
        missingModelAt: missing ? requested.installation : undefined,
        message: missing ? undefined : explain(error),
      });
    }
  }

  const retry = useEffectEvent(transcribe);
  useEffect(() => {
    if (!english) return;
    for (const answer of answers) {
      if (
        answer.take &&
        !answer.source &&
        !answer.pending &&
        answer.missingModelAt !== undefined &&
        answer.missingModelAt < installation
      ) {
        void retry(answer.take);
      }
    }
  }, [answers, english, installation]);

  function change(index: number, patch: Partial<Answer>) {
    setAnswers((list) => list.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  }

  return { answers, change, transcribe };
}
