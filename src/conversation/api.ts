import { Channel, invoke } from "@tauri-apps/api/core";
import type { Assessment } from "./benchmark";
import type { setupFor } from "./partners";

export type PreparedScene = { situation: string; listener: string; goal: string };
export type Scene = { situation: string } | PreparedScene;
export type Setup = ReturnType<typeof setupFor>;
export type Turn = { kind: "opening" | "feedback" } | { kind: "audio"; id: number };
export type Progress = { kind: "audio" } | { kind: "caption"; text: string };
export type Reply = { assessment?: Assessment; text: string; costUsd: number | null };

export function containsKey(text: string) {
  return /(?:\bsk-|sk-(?:proj-|or-v1-|svcacct-|[a-z0-9_-]{16})|bearer\s+|AQ\.|AIza)[a-z0-9_-]{8,}/i.test(
    text,
  );
}

export function transcriptIssue(text: string) {
  if (!text.trim() || text.includes("\0"))
    return "Couldn’t make out the words. Please record again.";
  if (containsKey(text))
    return "The transcript looks like it contains an API key. Please record again.";
  if (new TextEncoder().encode(text).length > 8192) return "Try a shorter recording.";
  return "";
}

export class ConversationClient {
  readonly setup: Setup;
  private readonly session: Promise<number>;
  private current = 0;
  closed = false;

  constructor(setup: Setup, scene: Scene | null) {
    this.setup = setup;
    this.session = invoke<number>("begin_conversation", { setup, scene, confirmed: true });
  }

  async reply(turn: Turn, receive?: (event: Progress) => void) {
    const id = await this.session;
    if (this.closed) return;
    const request = ++this.current;
    const progress = new Channel<Progress>();
    progress.onmessage = (event) => {
      if (!this.closed && request === this.current) receive?.(event);
    };
    try {
      const result = await invoke<Reply>("conversation_reply", { id, turn, progress });
      if (!this.closed) return result;
    } finally {
      if (request === this.current) this.current++;
    }
  }

  async close() {
    this.closed = true;
    const id = await this.session.catch(() => null);
    if (id !== null) await invoke("end_conversation", { id });
  }
}
