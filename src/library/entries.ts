import { scenarioTitle } from "../conversation/scenarios";
import { languageName, spokenLanguage } from "../conversation/spokenLanguage";
import { formats } from "../i18n/format";
import type { Language } from "../i18n/languages";
import { matches } from "../i18n/search";
import type { Outline } from "../records/call";
import { type HistoryItem, title } from "./legacy/history";
import { messages } from "./messages";

type Source = { call: Outline } | { practice: HistoryItem };
export type Entry = Source & {
  key: string;
  name: string;
  createdMs: number;
  durationMs: number;
  stamp: string;
  language: string;
};

export function callName(call: Outline, locale: Language) {
  if (call.parentId) return messages[locale].linked;
  const name = scenarioTitle(call.scene, locale);
  if (name !== call.scene.situation) return name;
  const label = typeof call.title === "string" ? call.title.trim() : "";
  return label || name.trim() || messages[locale].recovered;
}

export function spoken(value: string, locale: Language) {
  if (typeof value !== "string") return "";
  const normalized = spokenLanguage(value);
  return normalized === "Unknown" ? "" : languageName(normalized, locale);
}

export function entries(calls: Outline[], practices: HistoryItem[], locale: Language): Entry[] {
  const { stamp } = formats[locale];
  const originals = new Map(calls.filter((call) => !call.parentId).map((call) => [call.id, call]));
  const rows: Entry[] = calls.map((call) => ({
    call,
    key: `call-${call.id}`,
    name: callName(call.parentId ? (originals.get(call.parentId) ?? call) : call, locale),
    createdMs: call.createdMs,
    durationMs: call.durationMs,
    language: spoken(call.language, locale),
    stamp: stamp(call.createdMs),
  }));
  for (const practice of practices) {
    const { summary, createdMs } = practice;
    rows.push({
      practice,
      key: `practice-${practice.id}`,
      name: [
        title(practice, locale),
        practice.hasReview && practice.listener && `\u2068${practice.listener}\u2069`,
      ]
        .filter(Boolean)
        .join(" · "),
      createdMs,
      durationMs: summary?.conversation?.recordingMs ?? summary?.durationMs ?? 0,
      language: summary?.language ? spoken(summary.language, locale) : "",
      stamp: stamp(createdMs),
    });
  }
  return rows.sort((a, b) => b.createdMs - a.createdMs);
}

export function search(entries: Entry[], query: string) {
  if (!query.trim()) return entries;
  const match = matches(query);
  return entries.filter((row) => {
    const fields =
      "call" in row
        ? [
            row.call.scene.listener,
            row.call.firstLine,
            ...Object.values(row.call.excerpts ?? {}),
            row.call.kept?.quote,
            ...(row.call.parentId ? [] : [row.call.scene.situation, row.call.title]),
          ]
        : [row.practice.listener];
    return match([row.name, row.stamp, row.language, ...fields].join(" "));
  });
}
