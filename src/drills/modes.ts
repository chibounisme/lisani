export const titles = {
  call: "Practice call",
  presentation: "Present and take questions",
  directions: "Give directions",
  retell: "Retell a message",
  emphasis: "Change emphasis",
  audience: "Switch audiences",
  pacing: "Pace a sentence",
  verse: "Read a verse",
};

export type DrillMode = keyof typeof titles;
export type Variant = 0 | 1 | 2 | 3;

export function drillTitle(id: string) {
  for (const [mode, title] of Object.entries(titles)) {
    if (id === `test-${mode}`) return `${title} · Test`;
    if (id === `incomplete-${mode}`) return `${title} · Test incomplete`;
    if (id === `drill-${mode}`) return title;
  }
}

export type MapCard = {
  street: string;
  shops: [string, string];
  door: 0 | 1;
};

export type Turn = {
  label: string;
  prompt: string;
  cue: string;
  review: string;
  question: string;
  reference: string;
  partner?: { name: string; words: string };
  choices?: Choice[];
  line?: string;
  private?: boolean;
  emphasis?: string;
  source?: string;
  seats?: [number, number, number];
  shortfall?: number;
  map?: MapCard;
};

export type Choice = { label: string; match?: RegExp } & ({ next: Turn } | { reply: string });

export type PauseMarks = { line: string; shown: boolean };

export type Attempt = {
  turn: Turn;
  test: boolean;
  selection?: Choice;
  single?: boolean;
  incomplete?: boolean;
  listener?: string;
  marks?: PauseMarks;
  note?: string;
};

export const nextSteps: Record<DrillMode, string> = {
  call: "In your next call, compare the final agreement with what you asked for.",
  presentation:
    "Before sharing your slides, ask someone what they would do after hearing your opening.",
  directions: "Give a friend directions to a new place. Ask which landmark they would look for.",
  retell: "Pass on a short message in your own words. Check the action, place and time.",
  emphasis: "When you correct a detail, ask which word your listener heard you change.",
  audience: "Explain a change to two people. Ask each of them what they need to do next.",
  pacing: "Try your own request on a call. Leave time to think before you confirm the details.",
  verse: "Try a voice message without a script. Ask which detail your friend heard you change.",
};
