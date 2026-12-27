import { localize, message } from "../../i18n/translate";
import { catalog } from "../catalog";

export const messages = localize((language) => {
  const copy = catalog[language].retry;
  return {
    ...copy,
    pauseAfter: (word: string) => message(language, copy.pauseAfter, { word }),
    take: (number: string) => message(language, copy.take, { number }),
  };
});
