import type { Exercise, Partner } from "./exercises";
import { afterRepair, hasNonLatinText } from "./feedback";
import { shared, situations } from "./listenerCues";

export type Question = { text: string; evidence?: string };

const times =
  /\b(?:(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today)(?:\s+(?:morning|afternoon|evening))?|morning|afternoon|evening|weekend)\b/gi;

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
    /\b(?:not|no|never|cannot|unavailable|bad|badly|poorly|impossible|busy|except|avoid|booked|unable|unfortunately|wish|if|unless|conflicts?|worst|problem|difficult)\b|n['’]t\b/i;
  if (matches?.length !== 1 || rejected.test(offer)) return;
  const time = matches[0];
  const [before = "", after = ""] = offer.split(time);
  if (offer.trim() === time) return time;
  if (/\b(?:free|available|prefer|how about)(?: on| for)?\s+$/i.test(before)) return time;
  const request =
    /\b(?:can|could) (?:(?:i|we|you) )?(?:do|make|meet|come|move|try|take)(?: it| the appointment)?(?: on| to| for)?\s+$/i;
  if (request.test(before)) return time;
  const works =
    /^\s+(?:works|(?:would|will|could|should|can) work|(?:is|would be) (?:perfect|good|fine|ideal|possible))\b/i;
  if (works.test(after)) return time;
  if (/\b(?:would|could|does)\s+$/i.test(before) && /^\s+work\b/i.test(after)) return time;
}

function declinedOption(text: string) {
  const before =
    /(?:\b(?:skip|avoid|without|no|not|never|cannot|ruled? out)|n['’]t)(?:\s+(?:run|do|use|need|try|recommend|going to|want to))?(?:\s+(?:a|the|any|our))?\s+$/i;
  const after =
    /^\s+(?:(?:is|are|would be) (?:not|impossible|unavailable|unnecessary)|(?:is|are|was)n['’]t)\b/i;
  for (const match of text.matchAll(/\b(?:tests?|testing|roll ?back|undo|revert)\b/gi)) {
    if (
      before.test(text.slice(Math.max(0, match.index - 60), match.index)) ||
      after.test(text.slice(match.index + match[0].length))
    )
      return true;
  }
  return false;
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
  if (declinedOption(final)) return ask(exercise);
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
