import type { Scene } from "./api";

export const situationLimit = 400;

export type Scenario = {
  id: string;
  title: string;
  scene: Scene;
};

export const call: Scenario = {
  id: "drill-call",
  title: "Practice call",
  scene: {
    situation:
      "You can’t make Tuesday’s appointment. The dentist is free Thursday morning or Friday afternoon.",
    listener: "A dental receptionist",
    goal: "Move an appointment and confirm the new time.",
  },
};

export const scenarios: Scenario[] = [
  call,
  {
    id: "interview",
    title: "Job interview",
    scene: {
      situation: "The hiring manager asks about a project you worked on with a team.",
      listener: "A hiring manager",
      goal: "Explain your role in a project and what changed.",
    },
  },
  {
    id: "boundary",
    title: "Say no to a friend",
    scene: {
      situation: "A friend needs help moving this weekend. You already have plans.",
      listener: "A friend",
      goal: "Decline a request to help with a move.",
    },
  },
];

export const personal: Scenario = {
  id: "personal",
  title: "New rehearsal",
  scene: { situation: "", listener: "", goal: "" },
};

export function description(scene: Scene): Scene {
  return {
    situation: scene.situation.trim(),
    listener: scene.listener.trim() || "The person I’m speaking to in this situation",
    goal: scene.goal.trim() || "Practise this conversation",
  };
}
