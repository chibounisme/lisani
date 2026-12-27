import { localize, message } from "../../../i18n/translate";
import { catalog } from "./catalog";

export const historyTitles = localize((language) => {
  const copy = catalog[language].history;
  return {
    ...copy,
    test: (name: string) => message(language, copy.test, { name }),
    incomplete: (name: string) => message(language, copy.incomplete, { name }),
    retry: (name: string) => message(language, copy.retry, { name }),
    ai: (name: string) => message(language, copy.ai, { name }),
  };
});
