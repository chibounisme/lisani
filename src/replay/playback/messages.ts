import { localize, message } from "../../i18n/translate";
import { catalog } from "../catalog";

export const messages = localize((language) => {
  const copy = catalog[language].playback;
  return {
    ...copy,
    privateTake: (number: string) =>
      number ? message(language, copy.numberedPrivateTake, { number }) : copy.privateTake,
  };
});
