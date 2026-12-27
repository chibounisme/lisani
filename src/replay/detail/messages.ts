import { localize, message } from "../../i18n/translate";
import { catalog } from "../catalog";

export const detail = localize((language) => {
  const copy = catalog[language].detail;
  return {
    ...copy,
    partialSpeech: (duration: string) => message(language, copy.partialSpeech, { duration }),
    measuredRange: (start: string, end: string) =>
      message(language, copy.measuredRange, { start, end }),
    speech: (duration: string) => message(language, copy.speech, { duration }),
    pace: (rate: string) => message(language, copy.pace, { rate }),
    pitch: (value: string) => message(language, copy.pitch, { value }),
    ending: (value: string) => message(language, copy.ending, { value }),
    frames: (count: string) => message(language, copy.frames, { count }),
  };
});
