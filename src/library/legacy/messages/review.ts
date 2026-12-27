import { localize, message } from "../../../i18n/translate";
import { catalog } from "./catalog";

export const review = localize((language) => {
  const copy = catalog[language].review;
  return {
    ...copy,
    answer: (number: string) => message(language, copy.answer, { number }),
    expired: (number: string) => message(language, copy.expired, { number }),
    jump: (number: string) => message(language, copy.jump, { number }),
    pitchAt: (time: string) => message(language, copy.pitchAt, { time }),
    pitchChange: (rose: boolean, value: string) =>
      message(language, copy.pitchChange, { direction: rose ? "up" : "down", value }),
    endingAt: (time: string) => message(language, copy.endingAt, { time }),
    levelChange: (louder: boolean, value: string) =>
      message(language, copy.levelChange, { direction: louder ? "up" : "down", value }),
    phrase: (number: string, time: string) => message(language, copy.phrase, { number, time }),
  };
});
