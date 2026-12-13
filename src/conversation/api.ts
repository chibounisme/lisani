import { Channel, invoke } from "@tauri-apps/api/core";
import type { setupFor } from "./partners";

export type Scene = { situation: string; listener: string; goal: string };
export type Setup = ReturnType<typeof setupFor> & { professional: boolean };
export type Turn =
  { kind: "opening" } | { kind: "audio"; id: number } | { kind: "text"; text: string };
export type Progress = { kind: "audio" } | { kind: "caption"; text: string };
export type Reply = { text: string; costUsd: number | null };

export function containsKey(text: string) {
  return /(?:\bsk-|sk-(?:proj-|or-v1-|svcacct-|[a-z0-9_-]{16})|bearer\s+|AQ\.|AIza)[a-z0-9_-]{8,}/i.test(
    text,
  );
}

export function replyIssue(text: string) {
  if (containsKey(text)) return "Remove API keys before sending your reply.";
  if (text.length > 2048) return "Shorten your reply to 2,048 characters.";
  return "";
}

export class ConversationClient {
  readonly setup: Setup;
  readonly readAloud: boolean;
  private readonly session: Promise<number>;
  private current = 0;
  closed = false;

  constructor(setup: Setup, scene: Scene | null, readAloud = true) {
    this.setup = setup;
    this.readAloud = readAloud;
    this.session = invoke<number>("begin_conversation", { setup, scene, confirmed: true });
  }

  async reply(turn: Turn, receive: (event: Progress) => void) {
    const id = await this.session;
    if (this.closed) return;
    const request = ++this.current;
    const progress = new Channel<Progress>();
    progress.onmessage = (event) => {
      if (!this.closed && request === this.current) receive(event);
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
