import type { ContextLine, Scene } from "../conversation/api";
import brands from "../conversation/brands.json" with { type: "json" };
import type { Delivery, Span } from "../desktop";
import type { Language } from "../i18n/languages";
import type { Caption, LiveChunk, LiveGap } from "../live/session";

export const reviewVersion = 2;
export const legacyReviewVersion = 1;
export function knownReviewVersion(value: unknown) {
  return value === legacyReviewVersion || value === reviewVersion;
}

export const astra = "gpt-6.3-astra";
export const luna = "gpt-6-luna";
export type Reviewer = typeof astra | typeof luna;
export const reviewerName = (model: Reviewer) => brands.models[model];
export type Turn = Omit<Caption, "eventId"> & {
  id: string;
  original?: string;
  fragments?: (Span & { text: string })[];
};
export type Range = [number, number];
export type Track = LiveChunk["track"] | `retry-${string}`;
export type Chunk = Omit<LiveChunk, "track"> & { track: Track };
export type Measurement = Span & {
  kind: "speech" | "pause" | "mute" | "clipping" | "quiet" | "overlap" | "gap" | "cameraOff";
};
export type Citation = {
  turnId: string;
  quote?: string;
  evidenceId?: string;
  evidenceQuote?: string;
};
export type Verdict = Citation & {
  rating: "yes" | "partly" | "no" | "insufficient";
  reason: string;
};
export type Finding = Span &
  Citation & {
    kind:
      | "success"
      | "clarity"
      | "wording"
      | "repeat"
      | "restart"
      | "stretch"
      | "start"
      | "movement";
    quote: string;
    evidenceId: string;
    explanation: string;
    suggestion: string;
    strategy?: "none" | "request" | "answer" | "detail" | "separate" | "check";
    movement?: "none" | "lip_contact" | "lip_opening" | "jaw";
  };
export type Moment = Span & {
  id: string;
  kind: Finding["kind"] | "manual" | "pause" | "filler" | "overlap" | "clipping" | "quiet" | "pace";
  turnId?: string;
  text?: string;
};
export type ReviewResult = {
  complete?: boolean;
  language: string;
  findings: Finding[];
  goal: Verdict;
  clarity: Verdict;
  relevance: Verdict;
  videoFrames: number[];
  audioRanges?: Range[];
};
export type Assessment = {
  model: Reviewer;
  version: number;
  language: Language;
  detectedLanguage?: string;
  state: "pending" | "partial" | "complete" | "cancelled" | "failed" | "stale";
  checked: Range[];
  missing: Range[];
  audioMissing?: Range[];
  videoFrames: number[];
  audioRanges?: Range[];
  video?: boolean;
  issue?:
    | "unavailable"
    | "rejected"
    | "invalid"
    | "save"
    | "limit"
    | "quota"
    | "unsupported"
    | "media"
    | "stale"
    | "auth";
  findings: Finding[];
  goal?: Verdict;
  clarity?: Verdict;
  relevance?: Verdict;
};
export type Take = {
  track: `retry-${string}`;
  startMs: number;
  endMs: number;
  durationMs: number;
  createdMs: number;
};
export type Decision = { state?: "keep" | "dismiss"; difficulty?: "yes" | "no" | "unsure" };
export type ReviewFocus = "goal" | "clarity" | "delivery" | "pace" | "kept" | "difficult";
export type OpenReview = (id: string, atMs?: number, focus?: ReviewFocus) => void;
type Example = { kind: Moment["kind"]; atMs: number; quote?: string };
export type Outline = {
  id: string;
  createdMs: number;
  durationMs: number;
  status: "live" | "complete" | "partial";
  parentId?: string;
  parentAt?: number;
  scene: Scene;
  title?: string;
  language: string;
  video: boolean;
  speechMs: number;
  firstLine?: string;
  excerpts?: Partial<Record<"goal" | "clarity" | "delivery" | "pace", string>>;
  kept?: Example;
  difficult?: Example;
  result?: Pick<Assessment, "state" | "model" | "version"> & { verifiedDurationMs?: number };
  goal?: Verdict["rating"];
  clarity?: Verdict["rating"];
  ease?: "easy" | "mixed" | "hard";
  goalAt?: number;
  clarityAt?: number;
  delivery?: {
    speechMs: number;
    spanMs: number;
    atMs: number;
    pauses: number;
    pace?: { words: number; spanMs: number; atMs: number };
  };
  recoveredDurationMs?: number;
};
export type Measured = Span & { turnId: string; delivery: Delivery };
export type Call = Outline & {
  usageId?: number;
  version: 1;
  reviewVideo: boolean;
  languageEdited?: boolean;
  turns: Turn[];
  ranges: Record<LiveChunk["track"], Range[]>;
  gaps: LiveGap[];
  partnerSpeech?: Range[];
  playbackMatches?: Range[];
  measures: Measurement[];
  measured: Measured[];
  reflection?: string;
  moments: Moment[];
  decisions: Record<string, Decision>;
  takes: Take[];
  review?: Assessment;
  previousReview?: Assessment;
  recoveredRanges?: Record<string, Range[]>;
  recoveredCameraMs?: number[];
  trimmedTracks?: string[];
};
export type Launch = {
  title: string;
  scene: Scene;
  prior?: ContextLine[];
  parentId?: string;
  parentAt?: number;
};
export function blankCall(launch: Launch): Call {
  return {
    id: crypto.randomUUID(),
    createdMs: Date.now(),
    durationMs: 0,
    status: "live",
    scene: launch.scene,
    parentId: launch.parentId,
    parentAt: launch.parentAt,
    title: launch.title || undefined,
    language: "Unknown",
    video: false,
    speechMs: 0,
    version: 1,
    reviewVideo: false,
    turns: [],
    ranges: { you: [], partner: [], camera: [] },
    gaps: [],
    measures: [],
    measured: [],
    decisions: {},
    moments: [],
    takes: [],
  };
}
export function findingId(f: Finding) {
  return [f.turnId, f.kind, f.startMs, f.endMs].join("-");
}
