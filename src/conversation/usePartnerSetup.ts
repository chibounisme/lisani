import { useEffect, useState } from "react";
import { useKeys } from "../openai/Access";
import { useOnline } from "../ui/useOnline";
import { type Options, type Partner, setupFor } from "./partners";

export function usePartnerSetup({ settings, update }: Options, temporary = false) {
  const { keys, preview } = useKeys();
  const [professional, agree] = useState(false);
  const online = useOnline();
  const partner = settings.partner;
  const provider = partner.provider;
  const access = provider === "off" ? undefined : keys[provider];
  const connected = access?.status?.state === "ready";
  const setup =
    provider === "off"
      ? null
      : {
          ...setupFor(partner, provider, access?.status?.revision),
          professional: provider === "gemini" && professional,
        };
  const ready = online && connected && !access?.busy && (provider !== "gemini" || professional);

  useEffect(() => {
    if (!temporary || provider === "off") return;
    preview(provider);
    return () => preview(null);
  }, [provider, preview, temporary]);

  function choose(next: Partner["provider"]) {
    agree(false);
    update({ partner: { ...partner, provider: next } });
  }

  return { settings, update, provider, setup, ready, connected, online, choose, agree };
}

export type PartnerSetup = ReturnType<typeof usePartnerSetup>;
