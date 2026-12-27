import type { Language } from "../../i18n/languages";
import { localize } from "../../i18n/translate";
import type { Finding } from "../../records/call";
import { catalog } from "../catalog";
import { labels } from "./labels";
import type { Note } from "./notes";

const tips = localize((language) => catalog[language].timeline.coaching);

export function observation(note: Note, language: Language) {
  const copy = tips[language];
  const { finding, kind } = note;
  if (finding) {
    const movement = finding.movement;
    if (kind === "movement")
      return movement && movement !== "none" ? copy[movement] : labels[language].movement;
    if (kind === "repeat" || kind === "restart" || kind === "stretch" || kind === "start")
      return copy[kind];
    if (finding.explanation) return finding.explanation;
  }
  return labels[language][kind];
}

export function strategy(finding: Finding | undefined, language: Language, difficult: boolean) {
  const action = finding?.strategy;
  if (finding?.kind === "clarity" && finding.evidenceId && action && action !== "none")
    return tips[language][action];
  if (difficult && !finding?.suggestion) return tips[language].practice;
}
