import {
  BriefcaseBusiness,
  CalendarDays,
  Clock3,
  Coffee,
  Hand,
  MessagesSquare,
} from "lucide-react";
import { roles, titles } from "../i18n/conversation";
import type { Language } from "../i18n/languages";
import { localize } from "../i18n/translate";
import type { Scene } from "./api";
import scenes from "./presetScenes.json" with { type: "json" };

// History and Stats match the saved scene, independent of the interface language.
function preset(id: keyof typeof roles.en, icon: typeof Coffee) {
  return {
    icon,
    scene: scenes[id],
    ...localize((language) => titles[language][id]),
    role: localize((language) => roles[language][id]),
  };
}

export const scenarios = [
  preset("coffee", Coffee),
  preset("appointment", CalendarDays),
  preset("coworker", Hand),
  preset("manager", Clock3),
  preset("interview", BriefcaseBusiness),
] as const;

export const openConversation = {
  icon: MessagesSquare,
  ...localize((language) => titles[language].open),
  scene: scenes.open,
};

export const choices = [openConversation, ...scenarios];
export type Scenario = (typeof choices)[number];

export function scenarioTitle(scene: Scene, language: Language) {
  return (
    choices.find(
      ({ scene: s }) => s.situation === scene.situation && s.listener === scene.listener,
    )?.[language] ?? scene.situation
  );
}

export function listenerName(scene: Scene, language: Language, fallback: string) {
  const preset = scenarios.find(
    ({ scene: s }) => s.listener === scene.listener && s.situation === scene.situation,
  );
  return preset?.role[language] ?? fallback;
}
