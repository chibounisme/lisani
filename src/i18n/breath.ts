import ar from "./locales/ar/breath.json" with { type: "json" };
import en from "./locales/en/breath.json" with { type: "json" };
import { localize, message } from "./translate";

export const breath = localize((language) => {
  const copy = { en, ar }[language];
  return {
    ...copy,
    seconds: (seconds: number) => message(language, copy.seconds, { seconds }),
  };
});
