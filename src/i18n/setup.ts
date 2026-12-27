import ar from "./locales/ar/setup.json" with { type: "json" };
import en from "./locales/en/setup.json" with { type: "json" };
import { localize, message } from "./translate";

const setup = { en, ar };

export const onboarding = localize((language) => {
  const copy = setup[language].onboarding;
  return { ...copy, existing: (name: string) => message(language, copy.existing, { name }) };
});

export const partnerMessages = localize((language) => {
  const copy = setup[language].partner;
  return { ...copy, rejected: (name: string) => message(language, copy.rejected, { name }) };
});

export const recording = localize((language) => {
  const copy = setup[language].recording;
  return {
    ...copy,
    shortcut: (action: string, keys: string) => message(language, copy.shortcut, { action, keys }),
    defaultInput: (name?: string) =>
      name ? message(language, copy.namedInput, { name }) : copy.defaultInput,
  };
});
