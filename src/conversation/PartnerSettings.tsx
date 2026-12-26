import { partnerMessages } from "../i18n/Partner";
import { useI18n } from "../i18n/useI18n";
import { ProviderKey } from "../ui/ProviderKey";
import { type KeyPanel, SavedKeys } from "../ui/SavedKeys";
import { SettingSwitch } from "../ui/SettingSwitch";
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
    <PartnerPicker partner={partner} />
  );
}

type PickerProps = { partner: PartnerSetup; keys?: KeyPanel };

export function PartnerPicker({ partner, keys }: PickerProps) {
  const { language, sharing } = useI18n();
  const copy = partnerMessages[language];
  return (
    <>
      <div className="settings-group surface">
        <SettingSwitch
          label={copy.useOpenAI}
          checked={!!partner.setup}
          onChange={(enabled) => {
            keys?.show(null);
            partner.setPartner({ provider: enabled ? "openai" : "off" });
          }}
        />
        {partner.setup ? (
          <>
            <div className="setting">
              <span>{copy.model}</span>
              <bdi>{names[partner.setup.model]}</bdi>
            </div>
            <ProviderKey keys={keys} />
          </>
        ) : (
          <SavedKeys keys={keys} />
        )}
      </div>
      <div className="grid justify-items-start gap-2">
        <p className="hint">{partner.setup ? sharing.voice : copy.needsKey}</p>
        {partner.connected && <ProviderLink page="openaiUsage">{copy.usage}</ProviderLink>}
      </div>
    </>
  );
}
