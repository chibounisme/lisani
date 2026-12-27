import { ProviderConnection } from "../conversation/PartnerSettings";
import type { Options } from "../conversation/partners";
import { usePartnerSetup } from "../conversation/usePartnerSetup";
import { useI18n } from "../i18n/useI18n";
import { LanguagePicker } from "../ui/LanguagePicker";
import { PageHeader } from "../ui/PageHeader";
import { Appearance } from "./Appearance";
import { CallSettings } from "./CallSettings";
import { MicCheck } from "./MicCheck";

export function Settings({ settings, update }: Options) {
  const { pages } = useI18n();
  const partner = usePartnerSetup(settings, update);
  return (
    <>
      <PageHeader title={pages.settings} />
      <div className="settings preferences">
        <div className="settings-group">
          <LanguagePicker change={(appLanguage) => update({ appLanguage })} />
          <Appearance theme={settings.theme} change={(theme) => update({ theme })} />
        </div>
        <div className="settings-group">
          <MicCheck settings={settings} update={update} />
          <CallSettings settings={settings} update={update} />
        </div>
        <ProviderConnection partner={partner} />
      </div>
    </>
  );
}
