import { type DrillMode, titles } from "../drills/modes";
import type { Exercise, Topic } from "../practice/exercises";
import type { Scene } from "./api";

export type Scenario = {
  id: string;
  title: string;
  skill: Topic;
  intro: string;
  review: string;
  scene: Scene;
};

export const scenarios: Scenario[] = [
  {
    id: "interview",
    title: "Job interview",
    skill: "work",
    intro: "Describe a project and answer questions about your contribution.",
    scene: {
      situation:
        "You’re interviewing for a job on a small team. The hiring manager wants to hear about one project.",
      listener: "A hiring manager",
      goal: "Explain what I did and what changed as a result.",
    },
    review: "Which part of your answer shows the work you did yourself?",
  },
  {
    id: "discussion",
    title: "A difference of opinion",
    skill: "impromptu",
    intro: "Decide whether a community space should stay open later.",
    scene: {
      situation:
        "A community room closes at six. The group is discussing opening it later. Extra hours cost money and volunteers are scarce.",
      listener: "A neighbor considering both sides",
      goal: "Explain my position, hear an objection and explore a compromise.",
    },
    review: "Did you have a chance to address your neighbor’s concern?",
  },
  {
    id: "boundary",
    title: "A difficult conversation",
    skill: "everyday",
    intro: "Decline a last-minute request without taking on another commitment.",
    scene: {
      situation: "A friend needs help moving this weekend. You already have plans.",
      listener: "A friend with a moving deadline",
      goal: "Say that I can’t help this weekend and set a boundary.",
    },
    review: "Which words made your answer clear?",
  },
];

const roles: Record<string, string> = {
  release: "The teammate responsible for today’s release",
  tool: "A curious friend",
  turn: "A friend who wants to hear what happened",
  describe: "A person trying to find the object using the caller’s clues",
  review: "A teammate reviewing a proposed fix",
  outage: "The engineer taking over the shift",
  call: "A dental receptionist who can offer alternative appointment times",
  plans: "A friend making plans",
  train: "A friend waiting near a closed café",
  quote: "A colleague preparing the quote",
  directions: "A visitor following directions",
  deadline: "A teammate planning the handoff",
};

function drill(mode: DrillMode): Scenario | undefined {
  const scene = guided[mode];
  if (!scene) return;
  return {
    id: `drill-${mode}`,
    title: titles[mode],
    skill: mode === "presentation" || mode === "audience" ? "work" : "everyday",
    intro: scene.goal,
    scene,
    review: "Did you get the response you wanted?",
  };
}

const guided: Partial<Record<DrillMode, Scene>> = {
  call: {
    listener: "A dental receptionist",
    situation:
      "You need to move your Tuesday appointment. The dentist has openings on Thursday morning and Friday afternoon.",
    goal: "Move an appointment and check the new time.",
  },
  presentation: {
    listener: "A team lead deciding whether to support a trial",
    situation:
      "You want to shorten the weekly meeting. Your team lead worries people will miss important decisions.",
    goal: "Pitch a shorter meeting and defend the proposal.",
  },
  audience: {
    listener: "A customer waiting for an explanation",
    situation:
      "A change slowed the app down. Your team reversed it. A customer wants to know how the incident affected them.",
    goal: "Explain the incident without technical jargon.",
  },
  directions: {
    listener: "A visitor walking from the station",
    situation:
      "A visitor needs to find the library. From the station, turn left at the market, cross the bridge and take the second right.",
    goal: "Guide a visitor from the station to the library.",
  },
  retell: {
    listener: "A colleague who missed the morning meeting",
    situation:
      "The meeting moved from Tuesday to Friday at four. The team needs to bring draft plans.",
    goal: "Pass along a change of plan.",
  },
};

export function conversationFor(practice: Exercise | Scenario | DrillMode) {
  if (typeof practice === "string") return drill(practice);
  if ("scene" in practice) return practice;
  const { id, title, skill, intro, review, listener, prompt } = practice;
  const scene = {
    situation: prompt,
    listener: listener ?? roles[id] ?? "A conversation partner",
    goal: id === "release" ? "Recommend whether to ship and explain your reason." : intro,
  };
  return { id, title, skill, intro, review, scene };
}
