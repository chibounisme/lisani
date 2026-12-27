import { type ContextLine, containsKey } from "../../conversation/api";
import { sceneIssue } from "../../conversation/scenes";
import type { Language } from "../../i18n/languages";
import type { Call, Launch, Turn } from "../../records/call";
import { messages } from "./messages";

function contextBefore(call: Call, turn: Turn, position: number) {
  const lines: ContextLine[] = [];
  let length = 0;
  for (let i = position - 1; i >= 0 && lines.length < 5; i--) {
    const t = call.turns[i];
    if (
      !t ||
      t.endMs > turn.startMs ||
      !t.text.trim() ||
      containsKey(t.text) ||
      /[^\P{Cc}\t\r\n]/u.test(t.text)
    )
      break;
    if (!lines.length && t.speaker !== "partner") continue;
    length += Array.from(t.text).length;
    if (length > 3200) break;
    lines.unshift({ speaker: t.speaker, text: t.text });
  }
  return lines;
}

export function retryScene(call: Call, turn: Turn, language: Language): Launch | undefined {
  if (call.parentId || turn.speaker !== "you" || sceneIssue(call.scene)) return;
  const position = call.turns.findIndex((t) => t.id === turn.id);
  if (position < 0) return;
  const prior = contextBefore(call, turn, position);
  if (!prior.length && call.turns.slice(0, position).some((t) => t.speaker === "partner")) return;
  return {
    scene: call.scene,
    parentId: call.id,
    parentAt: turn.startMs,
    prior: prior.length ? prior : undefined,
    title: messages[language].title,
  };
}
