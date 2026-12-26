import type { setupFor } from "./partners";

export type Scene = { situation: string; listener: string };
export type ContextLine = { speaker: "you" | "partner"; text: string };
export type Setup = ReturnType<typeof setupFor> & { prior?: ContextLine[] };

export function containsKey(text: string) {
  return /(?:\bsk-|sk-(?:proj-|or-v1-|svcacct-|[a-z0-9_-]{16})|bearer\s+|AQ\.|AIza)[a-z0-9_-]{8,}/i.test(
    text,
  );
}
