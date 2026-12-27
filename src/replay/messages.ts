import { recording } from "../i18n/setup";
import { localize, message } from "../i18n/translate";
import { catalog } from "./catalog";

export const replay = localize((language) => {
  const copy = catalog[language].common;
  return {
    ...copy,
    backTo: { progress: copy.backHistory, stats: copy.backStats, usage: copy.backUsage },
    microphone: recording[language].microphone,
    search: catalog[language].timeline.search,
    playLine: (time: string) => message(language, copy.playLine, { time }),
    inspect: (time: string) => message(language, copy.inspect, { time }),
    partialDuration: (duration: string) => message(language, copy.partialDuration, { duration }),
    replyDuration: (duration: string) => message(language, copy.replyDuration, { duration }),
    replyPace: (rate: string) => message(language, copy.replyPace, { rate }),
    quote: (text: string) => message(language, copy.quote, { text }),
  };
});
