import { Check, KeyRound } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { callMessages } from "../i18n/conversation";
import { partnerMessages } from "../i18n/Partner";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { SavedKeys } from "../ui/SavedKeys";
import { PartnerOptions } from "./PartnerOptions";
import { ProviderLink } from "./ProviderLink";
import { names, type Options } from "./partners";
import { type PartnerSetup, usePartnerSetup } from "./usePartnerSetup";

type SettingsProps = Options & { section: "providers" | "conversation" };

export function PartnerSettings({ settings, update, section }: SettingsProps) {
  const partner = usePartnerSetup(settings, update);
  return section === "conversation" ? (
    <PartnerOptions partner={partner} />
  ) : (
    <ProviderConnection partner={partner} settings />
  );
}

type Props = {
  partner: PartnerSetup;
  settings?: boolean;
  practice?: { paused: boolean; start: () => void; cancel: () => void };
};

function focusCancel(button: HTMLButtonElement | null) {
  if (button) button.autofocus = true;
}

export function ProviderConnection({ partner, settings, practice }: Props) {
  const { language, sharing, keyMessages, actions, explain } = useI18n();
  const copy = partnerMessages[language];
  const call = callMessages[language];
  const { provider, access, connected, setPartner } = partner;
  const { status, error, pending, busy, locked, rejected, change } = access;
  const saved = status && status.state !== "missing";
  const attempt = useRef<AbortController | null>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useLayoutEffect(() => () => attempt.current?.abort(), []);
  useLayoutEffect(() => {
    if (practice?.paused) attempt.current?.abort();
  }, [practice?.paused]);
  useLayoutEffect(() => {
    if (refocus.current && !busy) {
      refocus.current = false;
      primary.current?.focus();
    }
  });

  async function connect() {
    if (busy || attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    const ok = await change(rejected ? "replace" : { connect: controller.signal });
    attempt.current = null;
    if (controller.signal.aborted) return;
    refocus.current = true;
    if (ok) setPartner({ provider: provider.id });
  }

  function removed() {
    refocus.current = true;
    if (settings) setPartner({ provider: "off" });
  }

  const disconnect = settings && partner.setup && (
    <Button
      ref={connected ? primary : undefined}
      variant={connected ? "secondary" : "link"}
      disabled={busy}
      onClick={() => setPartner({ provider: "off" })}
    >
      {copy.disconnect}
    </Button>
  );

  function action() {
    if (connected) {
      if (!practice) return disconnect;
      return (
        <Button ref={primary} variant="primary" disabled={!partner.ready} onClick={practice.start}>
          {call.start}
        </Button>
      );
    }
    const label = rejected ? keyMessages.replace : error ? keyMessages.retry : copy.connect;
    return (
      <Button
        ref={primary}
        variant="primary"
        aria-haspopup="dialog"
        disabled={busy}
        onClick={connect}
      >
        {busy ? copy.connecting : label}
      </Button>
    );
  }

  return (
    <>
      <div className="provider-connection">
        <div className={practice ? "provider-details" : "settings-group surface"}>
          <div className="setting">
            {practice ? (
              <span>{copy.model}</span>
            ) : (
              <span>
                <strong>
                  <bdi>{provider.name}</bdi>
                </strong>
                <span className="sub">
                  <bdi>{names[provider.model]}</bdi>
                </span>
              </span>
            )}
            {practice ? <bdi>{names[provider.model]}</bdi> : action()}
          </div>
          <div className="setting">
            {pending === "inspect" || pending === "restore" ? (
              <span role="status">{keyMessages.checking}</span>
            ) : saved && !rejected ? (
              <span className="flex items-center gap-2" role="status">
                {connected ? <Check /> : <KeyRound />} {keyMessages.saved}
              </span>
            ) : (
              <ProviderLink page={provider.keysPage}>{keyMessages.get}</ProviderLink>
            )}
            {(settings || saved) && (
              <SavedKeys
                access={access}
                manage={!!saved && (!!partner.setup || !!error || rejected)}
                onRemove={removed}
              />
            )}
          </div>
        </div>
        {!connected && !busy && disconnect}
        {error && <p role="alert">{explain(error)}</p>}
        {!error && rejected && <p role="alert">{copy.rejected(provider.name)}</p>}
        {practice && !partner.online && <p role="status">{call.reconnectStart}</p>}
        <p className="hint">{sharing.voice(provider.name)}</p>
        {!practice && connected && (
          <ProviderLink page={provider.usagePage}>{copy.usage}</ProviderLink>
        )}
      </div>
      {practice && (
        <div className="actions">
          <Button ref={focusCancel} disabled={locked} onClick={practice.cancel}>
            {actions.cancel}
          </Button>
          {action()}
        </div>
      )}
    </>
  );
}
