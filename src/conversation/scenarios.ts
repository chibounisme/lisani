import { BriefcaseBusiness, CalendarDays, Clock3, Coffee, Hand } from "lucide-react";
import type { Language } from "../i18n/messages";
import type { Scene } from "./api";

// Keep the role and goal stable when the display or conversation language changes.
// Native history and comparison use these same scene fields.
export const scenarios = [
  {
    icon: Coffee,
    en: "Order a coffee",
    ar: "طلب قهوة",
    scene: {
      listener: "Barista",
      situation: "I’m at the café counter. I want to order a coffee and specify my preferences.",
    },
  },
  {
    icon: CalendarDays,
    en: "Reschedule an appointment",
    ar: "تغيير موعد",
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
    scene: {
      listener: "Job interviewer",
      situation:
        "I’m in a job interview. I want to explain my interest in the role and give examples of relevant experience.",
    },
  },
] as const;

export type Scenario = (typeof scenarios)[number];

export function scenarioTitle(scene: Scene, language: Language) {
  return (
    scenarios.find(
      ({ scene: s }) => s.situation === scene.situation && s.listener === scene.listener,
    )?.[language] ?? scene.situation
  );
}
