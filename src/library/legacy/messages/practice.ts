import { localize, message } from "../../../i18n/translate";
import { catalog } from "./catalog";

export const progress = localize((language) => {
  const copy = catalog[language].practice;
  const { notYet, partly, yes } = copy.levels;
  return {
    ...copy,
    levels: [notYet, partly, yes],
    aboutAnswer: (number: string) => message(language, copy.aboutAnswer, { number }),
    savedAnswer: (number: string) => message(language, copy.savedAnswer, { number }),
    marked: (time: string) => message(language, copy.marked, { time }),
  };
});
