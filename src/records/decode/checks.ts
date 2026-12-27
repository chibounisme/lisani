import type { Span } from "../../desktop";
import {
  type Assessment,
  astra,
  type Finding,
  knownReviewVersion,
  luna,
  type Measured,
  type Outline,
  type Range,
  type Take,
  type Turn,
} from "../call";

export const time = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;
export const text = (s: unknown): s is string => typeof s === "string";
export const span = (s: Span) => time(s?.startMs) && time(s.endMs) && s.startMs < s.endMs;
export const range = (r: Range) =>
  Array.isArray(r) && r.length === 2 && time(r[0]) && time(r[1]) && r[0] < r[1];
const ranges = (items: Range[], limit: number) =>
  Array.isArray(items) &&
  items.every((r, i) => range(r) && r[1] <= limit && (items[i - 1]?.[1] ?? 0) <= r[0]);
export const created = (n: number) => Number.isSafeInteger(n) && n >= 0 && n < 253_402_300_800_000;
export const knownReviewer = (name: string) => name === astra || name === luna;

export function turn(t: Turn) {
  return (
    span(t) &&
    !!t.id &&
    text(t.id) &&
    ["you", "partner"].includes(t.speaker) &&
    text(t.text) &&
    (t.original === undefined || text(t.original)) &&
    (t.fragments === undefined ||
      (Array.isArray(t.fragments) && t.fragments.every((f) => span(f) && text(f.text))))
  );
}

export function take(t: Take) {
  return (
    span(t) &&
    text(t.track) &&
    /^retry-[a-z0-9-]+$/i.test(t.track) &&
    created(t.createdMs) &&
    time(t.durationMs) &&
    t.durationMs > 0
  );
}

export function measured(m: Measured) {
  const d = m?.delivery;
  return (
    span(m) &&
    text(m.turnId) &&
    !!d &&
    ["usable", "quiet", "clipping", "noSpeech", "interrupted"].includes(d.signal) &&
    time(d.speechMs) &&
    time(d.spanMs) &&
    d.speechMs <= d.spanMs &&
    d.spanMs <= m.endMs - m.startMs &&
    Array.isArray(d.gaps) &&
    d.gaps.every((g) => span(g) && g.endMs <= m.endMs - m.startMs) &&
    (!d.pitchChange || (span(d.pitchChange) && Number.isFinite(d.pitchChange.semitones))) &&
    (!d.ending || (span(d.ending) && Number.isFinite(d.ending.differenceDb)))
  );
}

export const findingKinds = [
  "success",
  "clarity",
  "wording",
  "repeat",
  "restart",
  "stretch",
  "start",
  "movement",
];
export function finding(f: Finding) {
  return (
    span(f) &&
    findingKinds.includes(f.kind) &&
    text(f.turnId) &&
    text(f.quote) &&
    text(f.evidenceId) &&
    (f.evidenceQuote === undefined || text(f.evidenceQuote)) &&
    text(f.suggestion) &&
    text(f.explanation) &&
    (f.strategy === undefined ||
      ["none", "request", "answer", "detail", "separate", "check"].includes(f.strategy)) &&
    (f.movement === undefined || ["none", "lip_contact", "lip_opening", "jaw"].includes(f.movement))
  );
}

export function assessment(value: Assessment, duration: number) {
  return (
    knownReviewVersion(value?.version) &&
    knownReviewer(value.model) &&
    ["ar", "en"].includes(value.language) &&
    ["pending", "partial", "complete", "cancelled", "failed", "stale"].includes(value.state) &&
    (value.video === undefined || typeof value.video === "boolean") &&
    (value.issue === undefined ||
      [
        "unavailable",
        "rejected",
        "invalid",
        "save",
        "limit",
        "quota",
        "unsupported",
        "media",
        "stale",
        "auth",
      ].includes(value.issue)) &&
    ranges(value.checked, duration) &&
    ranges(value.missing, duration) &&
    (value.audioRanges === undefined || ranges(value.audioRanges, duration)) &&
    (value.audioMissing === undefined || ranges(value.audioMissing, duration)) &&
    Array.isArray(value.videoFrames) &&
    value.videoFrames.every((t) => time(t) && t < duration) &&
    Array.isArray(value.findings) &&
    [value.goal, value.clarity, value.relevance].every(
      (v) =>
        !v ||
        (text(v.reason) &&
          text(v.turnId) &&
          (v.quote === undefined || text(v.quote)) &&
          (v.evidenceId === undefined || text(v.evidenceId)) &&
          (v.evidenceQuote === undefined || text(v.evidenceQuote)) &&
          ["yes", "partly", "no", "insufficient"].includes(v.rating)),
    )
  );
}

export type Stored<T> = T & { metadataUnavailable?: boolean };
export const momentKinds = [
  ...findingKinds,
  "manual",
  "pause",
  "filler",
  "overlap",
  "clipping",
  "quiet",
  "pace",
];
export function readable(item: Stored<Outline>) {
  return (
    !item.metadataUnavailable &&
    text(item.scene?.situation) &&
    text(item.scene.listener) &&
    text(item.language) &&
    ["live", "partial", "complete"].includes(item.status) &&
    time(item.durationMs) &&
    created(item.createdMs)
  );
}
