import ar from "./locales/ar/conversation.json" with { type: "json" };
import en from "./locales/en/conversation.json" with { type: "json" };
import { localize, message } from "./translate";

const conversation = { en, ar };

export const callMessages = localize((language) => {
  const copy = conversation[language].call;
  return { ...copy, connect: (name: string) => message(language, copy.connect, { name }) };
});

export const situation = localize((language) => conversation[language].situation);
export const titles = localize((language) => conversation[language].titles);
export const roles = localize((language) => conversation[language].roles);
