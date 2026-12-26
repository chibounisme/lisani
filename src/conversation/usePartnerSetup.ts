import { useState } from "react";
import { useI18n } from "../i18n/useI18n";
import { useProviderAccess } from "../openai/Access";
import type { Preferences } from "../preferences";
import { useOnline } from "../ui/useOnline";
import { type Partner, readPartner, setupFor } from "./partners";

export type Selection = Pick<Preferences, "partner">;

export function usePartnerSetup(defaults: Selection, save?: (patch: Partial<Selection>) => void) {
  const { language } = useI18n();
  const access = useProviderAccess();
  const { provider } = access;
  const [draft, setDraft] = useState<Selection>();
  const online = useOnline();
  const selection = draft ?? { partner: defaults.partner };
  const { partner } = selection;
  const enabled = partner.provider === provider.id;
  const connected = enabled && access.status?.state === "ready" && !access.rejected;
  const setup = enabled ? setupFor(partner, language, access.status?.revision) : null;
  const ready = online && connected && !access.busy;

  function update(patch: Partial<Selection>) {
    if (save) save(patch);
    else setDraft({ ...selection, ...patch });
  }

  function setPartner(patch: Partial<Partner>) {
    update({ partner: readPartner({ ...partner, ...patch }) });
  }

  return {
    selection,
    provider,
    access,
    setup,
    ready,
    connected,
    online,
    setPartner,
  };
}

export type PartnerSetup = ReturnType<typeof usePartnerSetup>;
