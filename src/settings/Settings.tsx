import { ProviderConnection } from "../conversation/PartnerSettings";
import type { Options } from "../conversation/partners";
import { usePartnerSetup } from "../conversation/usePartnerSetup";
import { useI18n } from "../i18n/useI18n";
import { cancelReviewsUsing } from "../insights/review/run";
import { luna } from "../records/call";
import { messages as review } from "../replay/analysis/messages";
import { LanguagePicker } from "../ui/LanguagePicker";
import { useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { Appearance } from "./Appearance";
import { CallSettings } from "./CallSettings";
import { MicCheck } from "./MicCheck";

export function Settings({ settings, update }: Options) {
  const { pages } = useI18n();
  const notify = useNotice();
  const change: Options["update"] = (patch) => {
    const stopped =
      (patch.partner?.provider === "off" && cancelReviewsUsing("provider")) ||
      (patch.reviewer === luna && cancelReviewsUsing("audio")) ||
      (patch.reviewVideo === false && cancelReviewsUsing("video"));
    if (stopped) notify({ id: "review-stopped", message: (l) => review[l].canceled });
    update(patch);
  };
  const partner = usePartnerSetup(settings, change);
  return (
    <>
      <PageHeader title={pages.settings} />
      <div className="settings">
        <div className="settings-group surface">
          <LanguagePicker change={(appLanguage) => update({ appLanguage })} />
          <Appearance theme={settings.theme} change={(theme) => update({ theme })} />
          <MicCheck settings={settings} update={update} />
        </div>
        <ProviderConnection partner={partner} />
        <CallSettings settings={settings} update={change} />
      </div>
    </>
  );
}
