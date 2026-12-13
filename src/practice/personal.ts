import type { Exercise } from "./exercises";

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
  };
}
