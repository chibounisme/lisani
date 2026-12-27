import type { Language } from "../i18n/languages";
import ar from "../i18n/locales/ar/replay.json" with { type: "json" };
import en from "../i18n/locales/en/replay.json" with { type: "json" };

export const catalog: Record<Language, typeof en> = { en, ar };
