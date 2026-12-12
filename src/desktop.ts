import { invoke } from "@tauri-apps/api/core";

export type Take = {
  id: number;
  durationMs: number;
  waveform: number[];
  interrupted: boolean;
};

export type Microphone = { id: string; name: string };

export const audio = {
  inputs: () => invoke<Microphone[]>("microphones"),
  start: (deviceId: string | null) => invoke<void>("start_recording", { deviceId }),
  meter: () => invoke<{ level: number; interrupted: boolean }>("meter"),
  finish: () => invoke<Take>("finish_recording"),
  play: (id: number, startMs: number, endMs: number) =>
    invoke<void>("play_clip", { id, startMs, endMs }),
  position: () => invoke<number | null>("position"),
  stop: () => invoke<void>("stop_playback"),
  discard: (id: number) => invoke<void>("discard_clip", { id }),
  clear: () => invoke<void>("clear_session"),
};

export function explain(error: unknown) {
  return typeof error === "string" ? error : "That didn’t work. Please try again.";
}

export function duration(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
