import type { Scene } from "./api";
import firstCall from "./introduction.json" with { type: "json" };

export const situationLimit = 600;

export type Scenario = {
  id: string;
  title: string;
  scene: Scene;
};

export const call = {
  id: "drill-call",
  title: "Practice call",
  scene: {
    situation:
      "You can’t make Tuesday’s appointment. The dentist is free Thursday morning or Friday afternoon.",
    listener: "A dental receptionist",
    goal: "Move an appointment and confirm the new time.",
  },
} as const satisfies Scenario;

export const scenarios = [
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
] as const satisfies readonly Scenario[];

export const introduction = {
  id: "introduction",
  title: "Your first call",
  scene: firstCall,
} as const satisfies Scenario;

// The introduction has a history title but isn't offered in Practice.
export const preparedScenarios = [...scenarios, introduction] as const;

export const personal: Scenario = {
  id: "personal",
  title: "New rehearsal",
  scene: { situation: "" },
};
