import { invoke } from "@tauri-apps/api/core";
import { useEffect, useSyncExternalStore } from "react";
import type { Assessment, Call, Chunk, Outline, Track } from "./call";
import { readSummary } from "./decode/outline";
import { readRecord } from "./decode/record";
import { recover, withoutTracks } from "./recovery";
import { outline } from "./summary";
import { protectChanges } from "./unsaved";

const current = new Map<string, Call>();
const writes = new Map<string, Promise<void>>();
const errors = new Set<string>();
const trimmed = new Map<string, Set<string>>();
const unverified = new Set<string>();
let version = 0;
let removal = 0;
const readers = new Map<string, number>();
export function retain(id: string) {
  readers.set(id, (readers.get(id) ?? 0) + 1);
  return () => {
    const count = (readers.get(id) ?? 1) - 1;
    if (count) readers.set(id, count);
    else readers.delete(id);
  };
}
const observers = new Set<() => void>();

function changed() {
  version++;
  for (const cb of observers) cb();
}
function subscribe(cb: () => void) {
  observers.add(cb);
  return () => {
    observers.delete(cb);
  };
}

export function useRevision() {
  return useSyncExternalStore(subscribe, () => version);
}
export function cached(id: string) {
  return current.get(id);
}
export function useRecord(id: string) {
  useEffect(() => retain(id), [id]);
  const call = useSyncExternalStore(subscribe, () => current.get(id));
  const unsaved = useSyncExternalStore(subscribe, () => errors.has(id));
  return { call, unsaved };
}
export function remember(call: Call) {
  current.delete(call.id);
  current.set(call.id, withoutTracks(call, trimmed.get(call.id)));
  for (const [id, entry] of current) {
    if (current.size <= 12) break;
    if (
      id === call.id ||
      readers.has(id) ||
      writes.has(id) ||
      errors.has(id) ||
      entry.review?.state === "pending"
    )
      continue;
    current.delete(id);
    trimmed.delete(id);
  }
  changed();
}

function protectPending() {
  protectChanges([...writes.keys(), ...errors].some((id) => current.has(id)));
}

export function persist(call: Call, create = false) {
  const { id } = call;
  if (current.has(id)) protectChanges(true);
  const previous = writes.get(id) ?? Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() => {
      const meta = withoutTracks(call, trimmed.get(id));
      return invoke<void>(create ? "archive_create" : "archive_update", {
        id,
        meta,
        summary: outline(meta),
      });
    });
  writes.set(id, next);
  function settle(failed: boolean) {
    if (writes.get(id) !== next) return;
    writes.delete(id);
    if (!failed) unverified.delete(id);
    const unsaved = errors.has(id);
    if (failed && !create) errors.add(id);
    else errors.delete(id);
    protectPending();
    if (unsaved !== errors.has(id)) changed();
  }
  void next.then(
    () => settle(false),
    () => settle(true),
  );
  return next;
}

export function update(id: string, patch: Partial<Call>) {
  const previous = current.get(id);
  if (!previous) return;
  const call = { ...previous, ...patch };
  remember(call);
  return persist(call);
}

export async function drainWrites() {
  while (writes.size) await Promise.allSettled([...writes.values()]);
  protectPending();
  if (errors.size) throw new Error("Not saved");
}

export async function saved(id: string) {
  while (writes.has(id)) await writes.get(id)?.catch(() => {});
  if (errors.has(id)) throw new Error("Not saved");
}

function reviewChanged(before?: Assessment, after?: Assessment) {
  if (before?.state !== after?.state || before?.findings.length !== after?.findings.length)
    return true;
  if (!before || after?.state !== "complete") return false;
  return (["goal", "clarity", "relevance"] as const).some((key) => {
    const claim = before[key];
    return claim && (!after[key] || claim.quote !== after[key]?.quote);
  });
}

function canRefresh(data: Call, record: Call) {
  // A summary refresh must not discard personal fields the current decoder skipped.
  return (
    data.reflection === record.reflection &&
    data.ease === record.ease &&
    (!data.previousReview || !!record.previousReview) &&
    Object.keys(data.decisions ?? {}).length === Object.keys(record.decisions).length
  );
}

export async function openCall(id: string): Promise<Call> {
  const revision = removal;
  const prior = current.get(id);
  if (prior) return prior;
  const data = await invoke<Call>("archive_open", { id });
  if (revision !== removal) return openCall(id);
  const newer = current.get(id);
  if (newer) return newer;
  const { call: record, damaged } = readRecord(data, id);
  if (record.trimmedTracks?.length) trimmed.set(id, new Set(record.trimmedTracks));
  const call = recover(record);
  remember(call);
  if (
    !damaged &&
    canRefresh(data, record) &&
    (unverified.has(id) ||
      data.status !== call.status ||
      reviewChanged(record.review, call.review) ||
      reviewChanged(record.previousReview, call.previousReview) ||
      data.turns.length !== call.turns.length ||
      data.gaps.length !== call.gaps.length ||
      data.takes.length !== call.takes.length ||
      data.video !== call.video)
  )
    void persist(call);
  return call;
}

export async function listCalls(): Promise<Outline[]> {
  const revision = removal;
  const items = await invoke<Outline[]>("archive_list");
  if (revision !== removal) return listCalls();
  const all = new Map<string, Outline>();
  for (const item of items) {
    if (typeof item?.id !== "string" || !item.id) continue;
    const summary = readSummary(item);
    if (item.result?.state === "complete" && summary.result?.state === "partial")
      unverified.add(item.id);
    else unverified.delete(item.id);
    all.set(item.id, summary);
  }
  for (const item of current.values()) all.set(item.id, outline(item));
  return [...all.values()].sort((a, b) => b.createdMs - a.createdMs);
}
export function append(id: string, chunks: Chunk[]) {
  return invoke<void>("archive_append", { id, chunks });
}
export async function readMedia(
  id: string,
  startMs: number,
  endMs: number,
  track?: Track,
  reduceEcho = false,
): Promise<Chunk[]> {
  const revision = removal;
  const chunks = await invoke<Chunk[]>("archive_media", {
    id,
    startMs: Math.max(0, Math.floor(startMs)),
    endMs: Math.ceil(endMs),
    track,
    reduceEcho,
  });
  return revision === removal ? chunks : readMedia(id, startMs, endMs, track, reduceEcho);
}
export async function trim(id: string, track: Track) {
  await invoke<void>("archive_trim", { id, track, confirmed: true });
  removal++;
  const call = current.get(id);
  if (!call) return;
  const tracks = trimmed.get(id) ?? new Set<string>();
  tracks.add(track);
  trimmed.set(id, tracks);
  remember(call);
  await persist(call);
}
export async function remove(id?: string) {
  const deleted = await invoke<string[] | undefined>(id ? "archive_remove" : "archive_clear", {
    id,
    confirmed: true,
  });
  removal++;
  const ids = new Set([id, ...(deleted ?? [])]);
  let count = 0;
  while (count !== ids.size) {
    count = ids.size;
    for (const c of current.values()) if (c.parentId && ids.has(c.parentId)) ids.add(c.id);
  }
  for (const key of new Set([...current.keys(), ...errors, ...writes.keys(), ...unverified])) {
    if (id && !ids.has(key)) continue;
    writes.delete(key);
    current.delete(key);
    errors.delete(key);
    unverified.delete(key);
    trimmed.delete(key);
  }
  protectPending();
  changed();
}
