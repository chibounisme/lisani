import ar from "../i18n/locales/ar/library.json" with { type: "json" };
import en from "../i18n/locales/en/library.json" with { type: "json" };
import { localize, message } from "../i18n/translate";

const catalog = { en, ar };

export const messages = localize((language) => {
  const copy = catalog[language];
  return {
    ...copy,
    deleteEntry: (name: string, time: string) =>
      message(language, copy.deleteEntry, { name, time }),
    quote: (text: string) => message(language, copy.quote, { text }),
  };
});
