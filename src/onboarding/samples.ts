import type { PreparedScene } from "../conversation/api";

export type Sample = {
  purpose: string;
  caller: string;
  goals: [string, ...string[]];
};

export const samples: [Sample, ...Sample[]] = [
  {
    purpose: "move an appointment",
    caller: "Dental receptionist",
    goals: ["fit it around work", "go with my sister", "see my usual dentist"],
  },
  {
    purpose: "practise an interview",
    caller: "Hiring manager",
    goals: ["explain my role", "discuss a setback", "ask about the job"],
  },
  {
    purpose: "talk to my manager",
    caller: "Manager",
    goals: ["get more time", "ask for support", "discuss a raise"],
  },
  {
    purpose: "say no to a friend",
    caller: "Friend asking for a favour",
    goals: ["keep my weekend free", "stick to my budget", "leave on time"],
  },
  {
    purpose: "speak up at work",
    caller: "Teammate",
    goals: ["flag a risk", "pitch an idea", "clear up a mix-up"],
  },
  {
    purpose: "make plans",
    caller: "Friend",
    goals: ["get home early", "include everyone", "try somewhere new"],
  },
];

export function sampleScene(sample: Sample, goal: string): PreparedScene {
  return {
    situation: `I want to ${sample.purpose} so that I can ${goal}.`,
    listener: sample.caller,
    goal,
  };
}
