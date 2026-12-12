import { audiences, directions, presentation, retell } from "./briefs";
import { appointment, deadline } from "./calls";
import type { Attempt, DrillMode, Turn, Variant } from "./modes";
import { emphasis, reading, voiceMessage } from "./readings";

export function firstTurn(
  mode: DrillMode,
  variant: Variant,
  alternate: boolean,
  passage: string,
): Turn {
  switch (mode) {
    case "call":
      return alternate ? deadline(variant) : appointment(variant);
    case "presentation":
      return presentation(variant);
    case "directions":
      return directions(variant);
    case "retell":
      return retell(variant);
    case "audience":
      return audiences(variant);
    case "emphasis":
      return emphasis(variant);
    case "pacing":
      return variant ? appointment(variant) : reading(false, alternate, passage);
    case "verse":
      return variant ? voiceMessage(variant) : reading(true, alternate, passage);
  }
}

export const alternates: Partial<Record<DrillMode, [string, string]>> = {
  call: ["Appointment", "Client deadline"],
  pacing: ["Phone call", "Work briefing"],
  verse: ["The last bus", "The morning train"],
};

export function turnsNeeded(turn: Turn): number {
  return (
    1 +
    Math.max(
      0,
      ...(turn.choices ?? []).map((choice) => ("next" in choice ? turnsNeeded(choice.next) : 0)),
    )
  );
}

export function continuation(entry: Attempt, attempts: number) {
  const choices = entry.turn.choices;
  if (
    !choices?.length ||
    entry.test ||
    entry.selection ||
    attempts + turnsNeeded(entry.turn) - 1 > 6
  )
    return;
  return choices.length === 1 ? choices[0] : "choose";
}
