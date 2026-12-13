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
  const [recheckOnRedo, setRecheckOnRedo] = useState(false);
  const latest = answers.at(-1);
  const checkInput = recheckOnRedo || (!!latest?.signal && latest.signal in quality);

  function update(id: number, part: "audio" | "words", patch: Partial<Answer>) {
    setAnswers((previous) =>
      previous.map((answer) => {
        if (answer.take?.id !== id) return answer;
        if (answer.source)
          return part === "words" ? answer : { ...answer, ...patch, pending: false };
        return { ...answer, ...patch };
      }),
    );
  }

  async function analyse(take: Take) {
    const part = "audio";
    try {
      if (take.interrupted) {
        update(take.id, part, {
          signal: "interrupted",
          message: quality.interrupted,
          pending: false,
        });
        return;
      }
      const delivery = await audio.delivery(take.id);
      if (delivery.signal !== "usable") {
        update(take.id, part, {
          signal: delivery.signal,
          message: quality[delivery.signal],
          pending: false,
        });
        return;
      }
      update(take.id, part, { delivery, signal: delivery.signal, pending: english });
      if (english) await transcribe(take);
    } catch (error) {
      update(take.id, part, { signal: "unavailable", pending: false, message: explain(error) });
    }
  }

  async function transcribe(take: Take) {
    const part = "words";
    const requested = englishModel();
    update(take.id, part, { pending: true, message: undefined, missingModelAt: undefined });
    try {
      const segments = await audio.transcript(take.id);
      const text = segments.map((s) => s.text).join(" ");
      update(take.id, part, {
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
        update(take.id, part, { pending: false, missingModelAt: requested.installation });
        return;
      }
      const missing = status === "missing" || status === "damaged";
      update(take.id, part, {
        pending: false,
        missingModelAt: missing ? requested.installation : undefined,
        message: missing
          ? "Add English to transcribe this recording, or enter your words below."
          : explain(error),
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

  function add(take: Take | null, text = "", followUp = false) {
    const next: Answer = { take, text, followUp, pending: Boolean(take), segments: [] };
    setRecheckOnRedo(false);
    setAnswers((list) => [...list, next]);
    if (take) void analyse(take);
  }

  function change(index: number, patch: Partial<Answer>) {
    setAnswers((list) => list.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  }

  async function undo() {
    const take = latest?.take;
    if (take) await audio.discard(take.id);
    setRecheckOnRedo(checkInput);
    setAnswers((list) => list.slice(0, -1));
  }

  return { answers, add, change, undo, transcribe, checkInput };
}
