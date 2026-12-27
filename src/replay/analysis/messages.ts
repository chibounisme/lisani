import { localize, message } from "../../i18n/translate";
import { catalog } from "../catalog";

export const messages = localize((language) => {
  const copy = catalog[language].analysis;
  return {
    ...copy,
    progress: (percent: string) => message(language, copy.progress, { percent }),
    video: (count: string) => message(language, copy.video, { count }),
    gap: (speaker: string) => message(language, copy.gap, { speaker }),
  };
});
