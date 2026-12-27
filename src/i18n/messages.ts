import { formats } from "./format";
import ar from "./locales/ar/common.json" with { type: "json" };
import en from "./locales/en/common.json" with { type: "json" };
import { localize, message } from "./translate";

export const messages = localize((locale) => {
  const { sharing, keyMessages, timing, ...common } = { en, ar }[locale];
  const format = formats[locale];
  const provider = (template: string) => (name: string) => message(locale, template, { name });
  return {
    ...common,
    sharing: { voice: provider(sharing.voice) },
    keyMessages: {
      ...keyMessages,
      label: provider(keyMessages.label),
      replaceLabel: provider(keyMessages.replaceLabel),
      removeLabel: provider(keyMessages.removeLabel),
      removeTitle: provider(keyMessages.removeTitle),
      removePartner: provider(keyMessages.removePartner),
      replaced: provider(keyMessages.replaced),
      removed: provider(keyMessages.removed),
    },
    timing: {
      ...timing,
      seconds: (ms: number) =>
        message(locale, timing.seconds, { seconds: format.decimal(ms / 1000) }),
      paceValue: (wpm: number) => message(locale, timing.paceValue, { pace: format.count(wpm) }),
      comparison: (language: string, followUp: boolean) =>
        message(locale, followUp ? timing.followUpComparison : timing.firstComparison, {
          language,
        }),
      explanation: message(locale, timing.explanation, { threshold: format.decimal(0.4) }),
    },
  };
});
