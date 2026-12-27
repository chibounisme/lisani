import { localize } from "../../i18n/translate";
import type { Moment } from "../../records/call";
import { catalog } from "../catalog";

export const labels = localize<Record<Moment["kind"], string>>(
  (language) => catalog[language].timeline.labels,
);
