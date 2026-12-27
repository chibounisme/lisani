import type { Turn } from "./call";

function joined(left: Turn, right: Turn): Turn | undefined {
  if (!left.fragments?.length || !right.fragments?.length) return;
  for (const turn of [left, right]) {
    if (
      turn.fragments
        ?.map((f) => f.text)
        .join("")
        .trim() !== turn.text
    )
      return;
  }
  if (/[.!?؟。！]["'”»)]*$/u.test(left.text)) return;
  const fragments = [...left.fragments, ...right.fragments];
  const text = fragments
    .map((f) => f.text)
    .join("")
    .trim();
  if (text !== `${left.text} ${right.text}`) return;
  return { ...left, text, fragments, endMs: right.endMs };
}

// A delayed final word can land between the first two packets of a reply.
// This is only a candidate. The two independent recordings must also agree.
export function crossedCaptions(turns: Turn[], i: number) {
  const line = turns[i],
    first = turns[i + 1],
    tail = turns[i + 2],
    rest = turns[i + 3];
  if (
    !line ||
    !first ||
    !tail ||
    !rest ||
    line.speaker !== "you" ||
    first.speaker !== "partner" ||
    tail.speaker !== "you" ||
    rest.speaker !== "partner"
  )
    return;
  if (
    line.endMs > first.startMs ||
    tail.startMs < first.endMs ||
    first.endMs - first.startMs > 400 ||
    tail.startMs - line.endMs > 600 ||
    tail.endMs - tail.startMs > 400 ||
    rest.startMs < tail.endMs ||
    rest.startMs - tail.endMs > 200
  )
    return;
  const answer = joined(line, tail),
    reply = joined(first, rest);
  if (answer && reply) return [answer, reply] as const;
}
