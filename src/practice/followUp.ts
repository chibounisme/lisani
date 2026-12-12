import type { Exercise, Partner } from "./exercises";
import { afterRepair, hasNonLatinText } from "./feedback";
import { shared, situations } from "./listenerCues";

export type Question = { text: string; evidence?: string };

const times =
  /\b(?:morning|afternoon|evening|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today)\b/gi;

function offeredTime(text: string) {
  const last =
    text
      .split(/[.!?…]+|\bbut\b/i)
      .map((part) => part.trim())
      .filter(Boolean)
      .at(-1) ?? "";
  const offer = last.split(/\b(?:instead of|rather than)\b/i)[0] ?? "";
  const matches = offer.match(times);
  const rejected =
    /\b(?:not|no|never|cannot|unavailable|bad|impossible|busy|except|avoid|booked|unable|unfortunately)\b|n['’]t\b/i;
  if (matches?.length !== 1 || rejected.test(offer)) return;
  const proposed = /\b(works?|free|can|could|prefer|available|how about|would|good|possible)\b/i;
  if (offer.trim() === matches[0] || proposed.test(offer)) return matches[0];
}

const appointment: Partner = {
  followUp: "I can check that. Is there a second time that would work?",
  challenge: "I can only offer a cancellation list. How should I contact you?",
  friendly: {
    followUp: "Let me check for you. Is there another time that suits you too?",
    challenge: "I can put you on our cancellation list. What’s the best way to reach you?",
  },
};

const lastPoint: Partner = {
  followUp: "Could you tell me a little more about that last point?",
  challenge: "How would you explain that to someone who disagrees?",
  friendly: {
    followUp: "I’d like to understand that last part a little better. Could you say more?",
    challenge: "Imagine a friend sees it differently. How would you explain your view to them?",
  },
};

export function questionFor(
  exercise: Exercise,
  transcript: string,
  { challenge, friendly }: { challenge?: boolean; friendly?: boolean } = {},
): Question {
  function ask(partner: Partner, evidence?: string): Question {
    const replies = friendly ? partner.friendly : partner;
    const text = challenge ? replies.challenge : replies.followUp;
    return evidence ? { text, evidence } : { text };
  }

  const final = afterRepair(transcript);
  if (final.length < 5 || hasNonLatinText(final)) return ask(exercise);
  if (exercise.id === "call" && final.match(times)) {
    const evidence = offeredTime(final);
    return evidence ? ask(appointment, evidence) : ask(exercise);
  }
  if (
    /\b(skip|avoid|without|no|not|don['’]t need)\s+(?:a |the |any )?tests?\b|\btests? (?:is|are) not\b/i.test(
      final,
    )
  )
    return ask(exercise);
  for (const cue of [...(situations[exercise.id] ?? []), ...shared]) {
    const evidence = final.match(cue.pattern)?.[0];
    if (evidence) return ask(cue, evidence);
  }
  const idea = final
    .split(/[.!?…]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .at(-1);
  return idea && idea.length <= 92 && idea.split(/\s+/).length >= 4
    ? ask(lastPoint, idea)
    : ask(exercise);
}
