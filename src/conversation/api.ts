import { invoke } from "@tauri-apps/api/core";
import type { Segment } from "../desktop";
import { type Observation, parseReview } from "../live/analysis";
import { LivePeer } from "../live/peer";
import { supportsVideo } from "../live/video";
import type { Frame } from "../practice/moments";
import type { Assessment } from "./benchmark";
import type { setupFor } from "./partners";
import type { SpokenLanguage } from "./spokenLanguage";

export type Scene = { situation: string; listener: string };
export type Setup = ReturnType<typeof setupFor>;
export type Turn = { kind: "opening" | "feedback" } | { kind: "audio"; id: number };
export type Progress = { kind: "audio" } | { kind: "caption" | "input"; text: string };
export type Reply = {
  assessment?: Assessment;
  segments?: Segment[];
  frames?: Frame[];
  text: string;
};

export function containsKey(text: string) {
  return /(?:\bsk-|sk-(?:proj-|or-v1-|svcacct-|[a-z0-9_-]{16})|bearer\s+|AQ\.|AIza)[a-z0-9_-]{8,}/i.test(
    text,
  );
}

export class ConversationClient {
  private busy = false;
  readonly session: Promise<number>;
  private peer?: LivePeer;
  private closing?: Promise<void>;
  observations: Observation[] = [];
  spokenLanguage: SpokenLanguage = "Unknown";
  onDisconnect?: (cause: string) => void;
  readonly setup: Setup;
  private preview: boolean;
  readonly cameraAvailable: boolean;
  constructor(setup: Setup, scene: Scene | null) {
    this.setup = setup;
    this.preview = !scene;
    this.cameraAvailable = !!scene && supportsVideo();
    this.session = invoke<number>("begin_conversation", { setup, scene, confirmed: true });
  }

  listen(video: boolean, partner: () => void) {
    if (this.busy || this.closing || !this.peer) throw "This conversation has ended.";
    return this.peer.listen(video, partner);
  }

  stopListening() {
    this.peer?.stopListening();
  }

  async setCamera(confirmed: boolean) {
    const id = await this.session;
    if (!this.cameraAvailable || this.closing || this.busy) return false;
    return invoke<boolean>("camera_access", { id, confirmed });
  }

  async reply(turn: Turn, receive?: (event: Progress) => void): Promise<Reply | undefined> {
    const id = await this.session;
    if (this.closing) return;
    this.busy = true;
    try {
      this.peer ??= new LivePeer(id, this.preview, this.cameraAvailable);
      this.peer.onDisconnect = (cause) => {
        if (this.busy || this.closing) return;
        this.onDisconnect?.(cause);
      };
      const reply = await this.peer.request(turn, receive);
      if (this.closing) return;
      if (turn.kind !== "feedback") return reply;
      const result = parseReview(reply.text, this.peer.answers);
      if (!result) return { text: "" };
      const { text, assessment, observations } = result;
      await invoke("validate_review", { id, text, assessment });
      if (this.closing) return;
      this.observations = observations;
      this.spokenLanguage = result.language;
      return { text, assessment };
    } catch (error) {
      if (!this.closing) {
        await this.close();
        throw error;
      }
    } finally {
      this.busy = false;
    }
  }

  close() {
    if (this.busy) this.peer?.close();
    this.closing ??= this.end().catch((error) => {
      this.closing = undefined;
      throw error;
    });
    return this.closing;
  }

  private async end() {
    await this.peer?.finish().catch(() => this.peer?.close());
    const id = await this.session.catch(() => null);
    const { answers = 0, recordedMs = 0, videoMs = 0 } = this.peer ?? {};
    if (id !== null) await invoke("end_conversation", { id, answers, recordedMs, videoMs });
  }
}
