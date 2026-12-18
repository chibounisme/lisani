import { historyTitles } from "../i18n/history";
import type { Language } from "../i18n/messages";
import { sceneTitle } from "../i18n/scenes";

// Saved summaries contain identifiers, not copies of the original titles.
function archived(language: Language) {
  const copy = historyTitles[language];
  const names = new Map(Object.entries(copy.prompts));
  const modes = { ...copy.modes, call: sceneTitle(language, "drill-call") };
  for (const [mode, title] of Object.entries(modes)) {
    names.set(`test-${mode}`, copy.test(title));
    names.set(`incomplete-${mode}`, copy.incomplete(title));
    names.set(`drill-${mode}`, title);
  }
  return names;
}

const titles = { en: archived("en"), ar: archived("ar") };

export function previousTitle(id: string, language: Language) {
  return titles[language].get(id);
}
