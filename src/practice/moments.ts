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

export function visualEvidence(
  frames: Frame[] | undefined,
  { startMs, endMs }: Pick<Moment, "startMs" | "endMs">,
) {
  const samples = frames?.filter((f) => f.atMs >= startMs && f.atMs < endMs);
  return (
    !!samples &&
    samples.length >= 3 &&
    samples.every((f, i) => i === 0 || f.atMs - (samples[i - 1]?.atMs ?? 0) <= 400)
  );
}
