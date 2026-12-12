import { useState } from "react";
import { audio, type Delivery, explain, type Segment, type Take } from "../desktop";

export type Answer = {
  take: Take | null;
  text: string;
  pending: boolean;
  delivery?: Delivery;
  segments: Segment[];
  source?: "speaker" | "provider";
  message?: string;
  bookmark?: number;
};

const quality = {
  interrupted:
    "Some audio is missing. You can listen back, but this take won’t be used for feedback.",
  noSpeech: "There wasn’t enough clear speech to measure. Check your input or try again.",
  quiet: "The recording was very quiet. Try moving the microphone closer.",
  clipping: "Parts of the recording reached the microphone limit. Try lowering the input level.",
};

export function useAnswers(english: boolean) {
  const [answers, setAnswers] = useState<Answer[]>([]);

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
    let part: "audio" | "words" = "audio";
    try {
      if (take.interrupted) {
        update(take.id, part, { message: quality.interrupted, pending: false });
        return;
      }
      const delivery = await audio.delivery(take.id);
      if (delivery.signal !== "usable") {
        update(take.id, part, { message: quality[delivery.signal], pending: false });
        return;
      }
      update(take.id, part, { delivery, pending: english });
      if (!english) return;
      part = "words";
      const segments = await audio.transcript(take.id);
      const text = segments.map((s) => s.text).join(" ");
      update(take.id, part, {
        text,
        segments,
        pending: false,
        message: text ? undefined : "Couldn’t make out the words. You can enter them yourself.",
      });
    } catch (error) {
      update(take.id, part, { pending: false, message: explain(error) });
    }
  }

  function add(take: Take | null, text = "") {
    const next: Answer = { take, text, pending: Boolean(take), segments: [] };
    setAnswers((list) => [...list, next]);
    if (take) void analyse(take);
  }

  function change(index: number, patch: Partial<Answer>) {
    setAnswers((list) => list.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  }

  async function undo() {
    const take = answers.at(-1)?.take;
    if (take) await audio.discard(take.id);
    setAnswers((list) => list.slice(0, -1));
  }

  return { answers, add, change, undo };
}
