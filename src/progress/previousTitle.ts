// Saved summaries contain identifiers, not copies of the original titles.
const prompts = new Map([
  ["discussion", "A difference of opinion"],
  ["release", "Ship or wait?"],
  ["tool", "One thing you’d miss"],
  ["turn", "A change of plan"],
  ["describe", "Find another word"],
  ["review", "Defend a fix"],
  ["plans", "Say what works for you"],
  ["train", "A useful voice note"],
  ["outage", "Hand over an incident"],
  ["quote", "Change the emphasis"],
  ["directions", "Room between ideas"],
  ["deadline", "Land the last words"],
]);
const titles = {
  booking: "Correct a booking",
  presentation: "Present and take questions",
  directions: "Give directions",
  retell: "Retell a message",
  emphasis: "Change emphasis",
  audience: "Switch audiences",
  pacing: "Pace a sentence",
};

export function previousTitle(id: string) {
  const prompt = prompts.get(id);
  if (prompt) return prompt;

  for (const [mode, title] of Object.entries({
    ...titles,
    call: "Practice call",
    verse: "Read a verse",
  })) {
    if (id === `test-${mode}`) return `${title} · Without cues`;
    if (id === `incomplete-${mode}`) return `${title} · Incomplete`;
    if (id === `drill-${mode}`) return title;
  }
}
