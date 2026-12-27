import { localize, message } from "../../i18n/translate";
import { catalog } from "../catalog";

export const detail = localize((language) => {
  const copy = catalog[language].detail;
  return {
    ...copy,
    speech: (duration: string) => message(language, copy.speech, { duration }),
    pace: (rate: string) => message(language, copy.pace, { rate }),
    pitch: (value: string) => message(language, copy.pitch, { value }),
    ending: (value: string) => message(language, copy.ending, { value }),
    frames: (count: string) => message(language, copy.frames, { count }),
  };
});
