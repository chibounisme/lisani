import type { Exercise } from "./exercises";
import { afterRepair, hasNonLatinText } from "./feedback";

export type Question = { text: string; evidence?: string };

type ListenerCue = [RegExp, string, string];

const situations: Record<string, ListenerCue[]> = {
  release: [
    [
      /\b(check ?out|payment|paying|pay)\b/i,
      "What would you want to see at checkout before deciding?",
      "How would you handle the checkout issue if the deadline couldn't move?",
    ],
    [
      /\b(tests?|test(ed|ing)?|verify|check)\b/i,
      "What would convince you that the test covers the problem?",
      "Suppose the tests pass but a customer still has trouble. What would you do?",
    ],
    [
      /\b(roll ?back|revert|undo)\b/i,
      "When would you roll the change back?",
      "What would you do if a rollback also failed?",
    ],
    [
      /\b(customers?|clients?|users?)\b/i,
      "What would you tell those customers?",
      "How would you decide which customers to contact first?",
    ],
  ],
  review: [
    [
      /\b(tests?|test(ed|ing)?|verify)\b/i,
      "How would you know the test would have caught the original bug?",
      "What would you check if the test passed before the fix?",
    ],
    [
      /\b(logs?|traces?|metrics)\b/i,
      "Which signal would you look at first?",
      "What would you try if that signal looked normal?",
    ],
  ],
  plans: [
    [
      /\b(tomorrow|another day|reschedule|next week)\b/i,
      "Could we talk for a few minutes tonight instead?",
      "What if this is our only chance to meet for a while?",
    ],
  ],
  quote: [
    [
      /\b(revised|new|updated)\b/i,
      "Which day do you need that version? Say the request again with the day in focus.",
      "I thought the old version was fine. Which copy should I send?",
    ],
  ],
};

const shared: ListenerCue[] = [
  [
    /\b(because|since|the reason|so that)\b/i,
    "Could you give me an example of what you mean?",
    "What would make you reconsider that reason?",
  ],
  [
    /\b(tomorrow|yesterday|today|last week|next week)\b/i,
    "Which part of that timing matters most?",
    "What would change if you had one less day?",
  ],
  [
    /\b(i think|i would|i’d|i'd|i suggest|i recommend|we should|i prefer)\b/i,
    "What makes you lean that way?",
    "What’s the strongest reason to choose a different option?",
  ],
];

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

export function questionFor(exercise: Exercise, transcript: string, challenge: boolean): Question {
  const final = afterRepair(transcript);
  const prepared = { text: challenge ? exercise.challenge : exercise.followUp };
  if (final.length < 5 || hasNonLatinText(final)) return prepared;
  if (exercise.id === "call" && final.match(times)) {
    const evidence = offeredTime(final);
    if (!evidence) return prepared;
    return {
      evidence,
      text: challenge
        ? "I can only offer a cancellation list. How should I contact you?"
        : "I can check that. Is there a second time that would work?",
    };
  }
  if (
    /\b(skip|avoid|without|no|not|don['’]t need)\s+(?:a |the |any )?tests?\b|\btests? (?:is|are) not\b/i.test(
      final,
    )
  )
    return prepared;
  const prompts = situations[exercise.id] ?? [];
  for (const [pattern, normal, hard] of [...prompts, ...shared]) {
    const evidence = final.match(pattern)?.[0];
    if (evidence) return { text: challenge ? hard : normal, evidence };
  }
  const idea = final
    .split(/[.!?…]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .at(-1);
  if (idea && idea.length <= 92 && idea.split(/\s+/).length >= 4) {
    return {
      text: challenge
        ? "How would you explain that to someone who disagrees?"
        : "Could you tell me a little more about that last point?",
      evidence: idea,
    };
  }
  return prepared;
}
