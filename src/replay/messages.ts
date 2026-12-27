import { recording } from "../i18n/setup";
import { localize, message } from "../i18n/translate";
import { catalog } from "./catalog";

export const replay = localize((language) => {
  const copy = catalog[language].common;
  return {
    ...copy,
    microphone: recording[language].microphone,
    search: catalog[language].timeline.search,
    inspect: (time: string) => message(language, copy.inspect, { time }),
    quote: (text: string) => message(language, copy.quote, { text }),
  };
});
