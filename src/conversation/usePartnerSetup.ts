import { useEffect, useState } from "react";
import { useOpenAIKey } from "../openai/Access";
import type { Preferences } from "../preferences";
import { useSpeech } from "../settings/useSpeech";
import { useOnline } from "../ui/useOnline";
import { type Partner, readPartner, setupFor, usesTranscript } from "./partners";

export type Selection = Pick<Preferences, "partner" | "voice">;

export function usePartnerSetup(defaults: Selection, save?: (patch: Partial<Selection>) => void) {
  const { status, busy, preview } = useOpenAIKey();
  const [draft, setDraft] = useState<Selection>();
  const online = useOnline();
  const selection = draft ?? { partner: defaults.partner, voice: defaults.voice };
  const { partner } = selection;
  const enabled = partner.provider === "openai";
  const connected = enabled && status?.state === "ready";
  const setup = enabled ? setupFor(partner, status?.revision) : null;
  const needsEnglish = enabled && usesTranscript(partner.openai);
  const speech = useSpeech(needsEnglish);
  const checkingEnglish = needsEnglish && !speech.status;
  const ready = online && connected && !busy && (!needsEnglish || speech.status === "ready");

  const temporary = !save && enabled;
  useEffect(() => {
    if (!temporary) return;
    preview(true);
    return () => preview(false);
  }, [preview, temporary]);

  function update(patch: Partial<Selection>) {
    if (save) save(patch);
    else setDraft({ ...selection, ...patch });
  }

  function setPartner(patch: Partial<Partner>) {
    update({ partner: readPartner({ ...partner, ...patch }) });
  }

  return {
    selection,
    update,
    setup,
    ready,
    checkingEnglish,
    speech,
    connected,
    online,
    setPartner,
  };
}

export type PartnerSetup = ReturnType<typeof usePartnerSetup>;
