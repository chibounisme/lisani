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
  context?: string;
  cue: string;
  review: string;
  question: string;
  reference: string;
  partner?: { name: string; words: string; phone?: boolean };
  choices?: Choice[];
  line?: string;
  private?: boolean;
  emphasis?: string;
  source?: string;
  seats?: [number, number, number];
  shortfall?: number;
  map?: MapCard;
};

export function spokenPrompt(turn: Turn) {
  return turn.partner?.words ?? [turn.prompt, turn.context].filter(Boolean).join(" ");
}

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
