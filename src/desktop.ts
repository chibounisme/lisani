import { invoke } from "@tauri-apps/api/core";

export type Take = {
  id: number;
  durationMs: number;
  waveform: number[];
  interrupted: boolean;
};

export type Microphone = { id: string; name: string };

export type Span = { startMs: number; endMs: number };
export type Segment = Span & { text: string };
export type Delivery = {
  signal: "usable" | "clipping" | "quiet" | "noSpeech" | "interrupted";
  speechMs: number;
  gaps: Span[];
  pitchHz: [number, number] | null;
  ending: (Span & { differenceDb: number }) | null;
};

export const audio = {
  begin: () => invoke<void>("begin_session"),
  inputs: () => invoke<Microphone[]>("microphones"),
  start: (deviceId: string | null) => invoke<void>("start_recording", { deviceId }),
  meter: () => invoke<{ level: number; interrupted: boolean }>("meter"),
  finish: () => invoke<Take>("finish_recording"),
  delivery: (id: number) => invoke<Delivery>("delivery", { id }),
  transcript: (id: number) => invoke<Segment[]>("transcribe", { id }),
  play: (id: number, owner: string, startMs: number, endMs: number) =>
    invoke<void>("play_clip", { id, owner, startMs, endMs }),
  position: (owner: string) => invoke<number | null>("position", { owner }),
  stop: (owner?: string) => invoke<void>("stop_playback", { owner }),
  discard: (id: number) => invoke<void>("discard_clip", { id }),
  clear: (quit = false) => invoke<void>("clear_session", { quit }),
};

export function explain(error: unknown) {
  return typeof error === "string" ? error : "That didn’t work. Please try again.";
}
