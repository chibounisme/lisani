export type Frame = { atMs: number; jpeg: string };

export type Moment = {
  kind:
    | "repetition"
    | "prolongation"
    | "block"
    | "visual"
    | "articulation"
    | "grammar"
    | "clarity"
    | "pace"
    | "filler"
    | "pause"
    | "restart";
  startMs: number;
  endMs: number;
  original?: string;
  suggestion?: string;
  status?: "confirmed" | "dismissed";
};
