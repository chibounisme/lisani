import { spokenLanguage } from "../../conversation/spokenLanguage";
import { type Assessment, blankCall, type Call, type Range } from "../call";
import {
  assessment,
  finding,
  measured,
  momentKinds,
  range,
  readable,
  type Stored,
  span,
  take,
  text,
  time,
  turn,
} from "./checks";
import { readSummary } from "./outline";

const tracks = ["you", "partner", "camera"];
const measureKinds = [
  "speech",
  "pause",
  "mute",
  "clipping",
  "quiet",
  "overlap",
  "gap",
  "cameraOff",
];
export function readRecord(data: Stored<Call>, id: string) {
  if (data?.id !== id || (!data.metadataUnavailable && data.version !== 1))
    throw new Error("Unknown format");
  let damaged = !readable(data);
  function list<T>(values: T[], valid: (value: T) => boolean) {
    if (!Array.isArray(values)) {
      damaged = true;
      return [];
    }
    const safe = values.filter(valid);
    if (safe.length !== values.length) damaged = true;
    return safe;
  }
  const base = readSummary(data);
  const call = blankCall({
    title: base.title ?? "",
    scene: base.scene,
    parentId: base.parentId,
    parentAt: base.parentAt,
  });
  call.id = id;
  call.createdMs = base.createdMs;
  call.language = base.language;
  call.status = data.status;
  call.durationMs = base.durationMs;
  call.video = base.video;
  call.speechMs = base.speechMs;
  call.usageId = Number.isSafeInteger(data.usageId) ? data.usageId : undefined;
  call.reflection = text(data.reflection) ? data.reflection : undefined;
  call.ease = base.ease;
  call.reviewVideo = data.reviewVideo === true;
  call.languageEdited = data.languageEdited === true;
  const ids = new Set<string>();
  call.turns = list(data.turns, (t) => {
    if (!turn(t) || ids.has(t.id) || t.endMs > call.durationMs) return false;
    ids.add(t.id);
    return true;
  });
  call.gaps = list(data.gaps, (g) => span(g) && tracks.includes(g.track));
  call.measures = list(data.measures, (m) => span(m) && measureKinds.includes(m.kind));
  call.measured = list(data.measured, (m) => measured(m) && ids.has(m.turnId));
  call.moments = list(
    data.moments,
    (m) =>
      span(m) &&
      text(m.id) &&
      momentKinds.includes(m.kind) &&
      (m.text === undefined ||
        (text(m.text) &&
          call.turns.some((t) => t.id === m.turnId && t.text.includes(m.text ?? "")))),
  );
  call.takes = list(data.takes, take);
  if (data.partnerSpeech) call.partnerSpeech = list(data.partnerSpeech, range);
  if (data.playbackMatches)
    call.playbackMatches = list(
      data.playbackMatches,
      (item) => range(item) && item[1] <= call.durationMs,
    );
  if (data.decisions && typeof data.decisions === "object") {
    call.decisions = Object.fromEntries(
      Object.entries(data.decisions).filter(
        ([, v]) =>
          v &&
          typeof v === "object" &&
          (v.state === undefined || v.state === "keep" || v.state === "dismiss") &&
          (v.difficulty === undefined || ["yes", "no", "unsure"].includes(v.difficulty)),
      ),
    );
  }
  for (const track of ["you", "partner", "camera"] as const) {
    call.ranges[track] = list(data.ranges?.[track], range);
  }
  function reviewed(value: Assessment) {
    if (!assessment(value, call.durationMs)) {
      damaged = true;
      return;
    }
    const label = value.detectedLanguage;
    const detectedLanguage =
      text(label) && !label.includes("+") ? spokenLanguage(label) : undefined;
    return { ...value, detectedLanguage, findings: list(value.findings, finding) };
  }
  if (data.review) call.review = reviewed(data.review);
  if (data.previousReview && !["stale", "complete"].includes(call.review?.state ?? "")) {
    const previous = data.previousReview;
    if (["complete", "partial"].includes(previous.state)) call.previousReview = reviewed(previous);
    else damaged = true;
  }
  if (data.recoveredRanges) {
    const available: Record<string, Range[]> = {};
    for (const [key, spans] of Object.entries(data.recoveredRanges)) {
      if (key === "you" || key === "partner" || key.startsWith("retry-"))
        available[key] = list(spans, range);
    }
    call.recoveredRanges = available;
  }
  if (data.recoveredCameraMs) call.recoveredCameraMs = list(data.recoveredCameraMs, time);
  if (data.trimmedTracks) call.trimmedTracks = list(data.trimmedTracks, text);
  if (damaged || base.durationMs > data.durationMs) call.status = "partial";
  return { call, damaged };
}
