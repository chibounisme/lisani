import type { Exercise } from "./exercises";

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
  call: [
    [
      /\b(morning|afternoon|evening|weekend|monday|tuesday|wednesday|thursday|friday)\b/i,
      "That time is booked. Which other days work for you?",
      "If I can only offer a cancellation list, how should I contact you?",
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

function afterRepair(text: string) {
  const parts = text.split(/\b(?:sorry|actually|i mean|let me rephrase|i meant|rather)\b[, .…]*/i);
  return parts.at(-1)?.trim() ?? "";
}

export function questionFor(exercise: Exercise, transcript: string, challenge: boolean): Question {
  const final = afterRepair(transcript);
  const prepared = { text: challenge ? exercise.challenge : exercise.followUp };
  if (final.length < 5) return prepared;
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

type LanguageNote = { evidence: string; suggestion: string; focus: string };

const edits = [
  [
    /\b(we|they|you) was\b/i,
    "Agreement",
    "In formal English, these pronouns usually take “were”. Listen back before changing your wording.",
  ],
  [
    /\b(he|she|it) don['’]t\b/i,
    "Agreement",
    "For a formal audience, try “doesn’t” with this subject.",
  ],
  [/\b(I|we|they) has\b/i, "Agreement", "For formal English, try “have” with this subject."],
  [
    /\bdue to the fact that\b/i,
    "Word choice",
    "Try “because” and listen for whether the reason is easier to follow.",
  ],
  [/\bat this point in time\b/i, "Word choice", "Would “now” carry the same meaning here?"],
  [
    /\bin (my|our) opinion[,]? (i|we) (think|believe)\b/i,
    "Opening",
    "Try keeping one introduction to your point.",
  ],
  [
    /\b(in order to)\b/i,
    "Word choice",
    "If you mean purpose, try “to” here and compare the two versions.",
  ],
  [
    /\b(very|really|so)(?:[ ,]+\1){2,}\b/i,
    "Emphasis",
    "Was this repetition deliberate? Try stressing the word that follows and compare.",
  ],
] as const;

export function languageNotes(text: string): LanguageNote[] {
  const final = afterRepair(text);
  return edits.flatMap(([pattern, focus, suggestion]) => {
    const evidence = final.match(pattern)?.[0];
    return evidence ? [{ focus, evidence, suggestion }] : [];
  });
}

export function wordsPerMinute(text: string, durationMs: number): number | null {
  const words = text.match(/[\p{L}\d]+(?:['’-][\p{L}\d]+)*/gu)?.length ?? 0;
  if (words < 8 || durationMs < 5000 || !Number.isFinite(durationMs)) return null;
  return Math.round((words * 60_000) / durationMs);
}
