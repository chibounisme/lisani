import { ArrowRight } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { partnerMessages } from "../i18n/Partner";
import { useI18n } from "../i18n/useI18n";
import { useOpenAIKey } from "../openai/Access";
import { PageHeader } from "../ui/PageHeader";
import type { KeyStep } from "../ui/SavedKeys";
import { useEscape } from "../ui/useEscape";
import { PartnerPicker } from "./PartnerSettings";
import type { PartnerSetup } from "./usePartnerSetup";

type Props = {
  partner: PartnerSetup;
  close: () => void;
  restart?: { disabled: boolean; start: () => void };
  children?: ReactNode;
};

export function PartnerPage({ partner, close, restart, children }: Props) {
  const { language, actions, pages } = useI18n();
  const copy = partnerMessages[language];
  const section = useRef<HTMLElement>(null);
  const [step, show] = useState<KeyStep>(null);
  const { pending } = useOpenAIKey();
  const keyDialog = pending === "add" || pending === "replace";
  useEscape(step !== "remove", () => {
    if (!keyDialog) close();
  });
  useLayoutEffect(() => {
    section.current?.closest("main")?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <>
      <PageHeader step title={pages.settings} />
      <section
        ref={section}
        aria-label={restart ? copy.change : copy.partner}
        className="w-full min-w-0 text-start"
      >
        <div className="settings surface">
          <PartnerPicker
            partner={partner}
            mode={restart ? "active" : "scene"}
            keys={{ step, show }}
          />
          {children}
        </div>
        {step !== "remove" && !keyDialog && (
          <div className="shortcuts-row">
            <button
              type="button"
              className={restart ? "secondary" : "primary prominent"}
              onClick={close}
            >
              {restart ? actions.cancel : copy.done}
            </button>
            {restart && (
              <button
                type="button"
                className="primary prominent"
                disabled={restart.disabled}
                onClick={restart.start}
              >
                {callMessages[language].start} <ArrowRight />
              </button>
            )}
          </div>
        )}
      </section>
    </>
  );
}
