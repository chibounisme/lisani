import { localize, message } from "../../../i18n/translate";
import { catalog } from "./catalog";

export const benchmark = localize((language) => {
  const copy = catalog[language].benchmark;
  return {
    ...copy,
    semitones: (value: string) => message(language, copy.semitones, { value }),
    decibels: (value: string) => message(language, copy.decibels, { value }),
    ai: (label: string) => message(language, copy.ai, { label }),
    answers: (count: number) => message(language, copy.answers, { count }),
    detection: (share: string, count: number) =>
      message(language, copy.detection, { share, count }),
    compare: (date: string) => message(language, copy.compare, { date }),
    previous: (date: string) => message(language, copy.previous, { date }),
    rates: (threshold: string) => message(language, copy.rates, { threshold }),
  };
});
