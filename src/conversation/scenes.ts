import type { Scene } from "./api";

export const situationLimit = 400;

export type Scenario = {
  id: string;
  title: string;
  intro: string;
  scene: Scene;
};

export const scenarios: Scenario[] = [
  {
    id: "interview",
    title: "Job interview",
    intro: "Explain your role in a project.",
    scene: {
      situation:
        "You’re interviewing for a job on a small team. The hiring manager wants to hear about one project.",
      listener: "A hiring manager",
      goal: "Explain what I did and what changed as a result.",
    },
  },
  {
    id: "discussion",
    title: "A difference of opinion",
    intro: "Find a compromise on opening hours.",
    scene: {
      situation:
        "A community room closes at six. The group is discussing opening it later. Extra hours cost money and volunteers are scarce.",
      listener: "A neighbor considering both sides",
      goal: "Explain my position, hear an objection and explore a compromise.",
    },
  },
  {
    id: "boundary",
    title: "A difficult conversation",
    intro: "Say no to a last-minute request.",
    scene: {
      situation: "A friend needs help moving this weekend. You already have plans.",
      listener: "A friend with a moving deadline",
      goal: "Say that I can’t help this weekend and set a boundary.",
    },
  },
  {
    id: "release",
    title: "Ship or wait?",
    intro: "Make a release decision with a teammate.",
    scene: {
      situation: "Your team can ship today, but two customers still can’t check out.",
      listener: "The teammate responsible for the release",
      goal: "Recommend whether to ship and explain why.",
    },
  },
  {
    id: "plans",
    title: "Say what works for you",
    intro: "Agree on a new time with a friend.",
    scene: {
      situation: "A friend wants to meet two hours later. You need an early night.",
      listener: "A friend making plans",
      goal: "Find another time that works for both of us.",
    },
  },
];

export const call: Scenario = {
  id: "drill-call",
  title: "Practice call",
  intro: "Move an appointment and check the new time.",
  scene: {
    listener: "A dental receptionist",
    situation:
      "You need to move your Tuesday appointment. The dentist has openings on Thursday morning and Friday afternoon.",
    goal: "Move an appointment and check the new time.",
  },
};

export const personal: Scenario = {
  id: "personal",
  title: "New rehearsal",
  intro: "",
  scene: { situation: "", listener: "", goal: "" },
};

export function description(scene: Scene): Scene {
  return {
    situation: scene.situation.trim(),
    listener: scene.listener.trim() || "The person I’m speaking to in this situation",
    goal: scene.goal.trim() || "Practise this conversation",
  };
}
