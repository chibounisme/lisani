import type { Exercise } from "./exercises";

export const free: Exercise = {
  id: "free",
  skill: "impromptu",
  title: "Speak freely",
  intro: "Record a thought in your own words.",
  prompt: "What’s on your mind?",
  cue: "Imagine one person listening. Start with the part you most want them to remember.",
  review: "Which sentence best captures your point?",
  realWorld: "Try that sentence as the opening of a conversation today.",
  followUp: "What makes that important to you?",
  challenge: "How would you explain that to someone who sees it differently?",
  friendly: {
    followUp: "I’d love to hear an example. What comes to mind?",
    challenge: "What might a friend see differently?",
  },
};

export function rehearsal(situation: string, listener: string, goal: string): Exercise {
  return {
    id: "personal",
    skill: "everyday",
    title: "Your rehearsal",
    intro: goal,
    prompt: situation,
    listener,
    cue: `What would help ${listener} understand your goal? ${goal}`,
    followUp: "What would you like me to do next?",
    challenge: "I’m not convinced yet. What makes this important?",
    friendly: {
      followUp: "How can I help with the next step?",
      challenge: "I’d like to understand what’s at stake. Why does this matter to you?",
    },
    review: `Did your answer move you closer to your goal? ${goal}`,
    realWorld: "Try the opening line you chose in the real conversation.",
  };
}
