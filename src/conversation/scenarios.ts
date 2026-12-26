import {
  BriefcaseBusiness,
  CalendarDays,
  Clock3,
  Coffee,
  Hand,
  MessagesSquare,
} from "lucide-react";
import type { Language } from "../i18n/messages";
import type { Scene } from "./api";

// Keep the role and goal stable when the display or conversation language changes.
// Native history and comparison use these same scene fields.
export const scenarios = [
  {
    icon: Coffee,
    en: "Order a coffee",
    ar: "طلب قهوة",
    role: { en: "Barista", ar: "عامل المقهى" },
    scene: {
      listener: "Barista",
      situation: "I’m at the café counter. I want to order a coffee and specify my preferences.",
    },
  },
  {
    icon: CalendarDays,
    en: "Reschedule an appointment",
    ar: "تغيير موعد",
    role: { en: "Receptionist", ar: "موظف الاستقبال" },
    scene: {
      listener: "Receptionist",
      situation:
        "I’m calling the front desk. I want to move my Tuesday appointment to another day and confirm the new time.",
    },
  },
  {
    icon: Hand,
    en: "Introduce yourself to a new coworker",
    ar: "التعريف بنفسك لزميل جديد",
    role: { en: "Coworker", ar: "الزميل" },
    scene: {
      listener: "New coworker",
      situation:
        "We are meeting for the first time at work. I want to introduce myself and get to know my new coworker.",
    },
  },
  {
    icon: Clock3,
    en: "Ask your manager for more time",
    ar: "طلب مهلة إضافية من مديرك",
    role: { en: "Manager", ar: "المدير" },
    scene: {
      listener: "My manager",
      situation:
        "My manager is checking on a report due Friday. I want to explain the delay and ask for more time.",
    },
  },
  {
    icon: BriefcaseBusiness,
    en: "Interview for a job",
    ar: "مقابلة عمل",
    role: { en: "Interviewer", ar: "مسؤول التوظيف" },
    scene: {
      listener: "Job interviewer",
      situation:
        "I’m in a job interview. I want to explain my interest in the role and give examples of relevant experience.",
    },
  },
] as const;

export const openConversation = {
  icon: MessagesSquare,
  en: "Just talk",
  ar: "محادثة مفتوحة",
  scene: {
    listener: "Conversation partner",
    situation:
      "A casual conversation. I want to share what is on my mind and find out what you think. Let me choose the topic.",
  },
} as const;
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
