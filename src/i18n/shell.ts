import ar from "./locales/ar/shell.json" with { type: "json" };
import en from "./locales/en/shell.json" with { type: "json" };
import { localize, message } from "./translate";

export const shell = localize((language) => {
  const copy = { en, ar }[language];
  return {
    ...copy,
    back: (page: string) => message(language, copy.back, { page }),
    downloading: (mb: string) => message(language, copy.downloading, { mb }),
    newVersion: (version: string) => message(language, copy.newVersion, { version }),
  };
});
