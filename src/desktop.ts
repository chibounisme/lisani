import { invoke } from "@tauri-apps/api/core";

export type Take = {
  id: number;
  durationMs: number;
  waveform: number[];
  interrupted: boolean;
};

export type Microphone = { id: string; name: string; isDefault?: boolean };

export type Span = { startMs: number; endMs: number };
export type Segment = Span & { text: string };
export type Delivery = {
  signal: "usable" | "clipping" | "quiet" | "noSpeech" | "interrupted";
  speechMs: number;
  spanMs: number;
  pitchChange: (Span & { semitones: number }) | null;
  gaps: Span[];
  pitchHz: [number, number] | null;
  ending: (Span & { differenceDb: number }) | null;
};

export type MicAccess = "granted" | "denied" | "restricted" | "prompt" | "unknown";
export type Meter = {
  level: number;
  levels: number[];
  analyzedMs: number | null;
  interrupted: boolean;
  clipping: boolean;
  speech: boolean;
  recordingId: number;
};
export type Caption = { text: string; stable: string };

export const audio = {
  access: () => invoke<MicAccess>("microphone_access"),
  requestAccess: () => invoke<MicAccess>("request_microphone_access"),
  verifyInput: (deviceId: string | null, checkId: string) =>
    invoke<string>("verify_microphone_input", { deviceId, checkId }),
  cancelInputCheck: (checkId: string) => invoke<void>("cancel_microphone_check", { checkId }),
  openMicrophoneSettings: () => invoke<void>("open_microphone_settings"),
  preview: (recordingId: number) => invoke<Caption>("live_transcript", { recordingId }),
  begin: () => invoke<void>("begin_session"),
  inputs: () => invoke<Microphone[]>("microphones"),
  start: (deviceId: string | null) => invoke<string>("start_recording", { deviceId }),
  switchInput: (recordingId: number, deviceId: string | null) =>
    invoke<string>("switch_microphone", { recordingId, deviceId }),
  meter: () => invoke<Meter>("meter"),
  finish: () => invoke<Take>("finish_recording"),
  cancel: () => invoke<void>("cancel_recording"),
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
