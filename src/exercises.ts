export const daily = {
  id: "release",
  title: "Make the call",
  skill: "Technical discussions",
  intro: "Explain a difficult decision to a teammate, then respond to a follow-up.",
  prompt:
    "Your team can ship today, but two customers still can’t check out. What do you recommend?",
  followUp: "What would change your mind?",
  cue: "Try a decision, then one reason your listener can use.",
  review: "Could a teammate repeat your recommendation and its reason?",
};

export type Exercise = typeof daily;
