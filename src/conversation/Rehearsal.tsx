import { ArrowRight, Settings } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { callMessages } from "../i18n/conversation";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { changeView } from "../ui/changeView";
import { MicrophoneSetup, useMicrophoneSetup } from "../ui/MicrophoneSetup";
import type { Scene, Setup } from "./api";
import { PartnerPage } from "./PartnerPage";
import { SceneFields } from "./SceneFields";
import { SetupPanel } from "./SetupPanel";
import { sceneIssue } from "./scenes";
import { type Selection, usePartnerSetup } from "./usePartnerSetup";

type Props = {
  scene: Scene;
  change: (scene: Scene) => void;
  intro?: ReactNode;
  children?: ReactNode;
  device: string | null;
  selectDevice: (device: string | null) => void;
  settings: Selection;
  start: (setup: Setup, selection: Selection) => void;
};

export function Rehearsal({
  intro,
  children,
  scene,
  change,
  start,
  settings,
  device,
  selectDevice,
}: Props) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const partner = usePartnerSetup(settings);
  const [panel, show] = useState<"partner" | "microphone" | null>(null);
  const access = useMicrophoneSetup(device, partner.ready || panel === "microphone");
  const checking = partner.ready && access.checking;
  const composer = useRef<HTMLDivElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const partnerButton = useRef<HTMLButtonElement>(null);
  function configure() {
    changeView(() => show("partner"));
  }

  function close() {
    if (panel === "partner") {
      changeView(
        () => show(null),
        () => {
          const button = partnerButton.current ?? startButton.current;
          if (button && !button.disabled) button.focus();
          else
            composer.current
              ?.querySelector<HTMLElement>(issue === "missingScene" ? "textarea" : "input")
              ?.focus();
        },
      );
      return;
    }
    flushSync(() => show(null));
    startButton.current?.focus();
  }
  const issue = sceneIssue(scene);

  function begin() {
    if (issue || !partner.online) return;
    if (!partner.ready || !partner.setup) return configure();
    if (!access.ready) {
      show("microphone");
      return;
    }
    start(partner.setup, partner.selection);
  }

  if (panel === "partner") return <PartnerPage partner={partner} close={close} />;

  return (
    <>
      {intro}
      <div className="rehearsal">
        <div className="composer surface" ref={composer}>
          {!panel && <SceneFields scene={scene} change={change} />}
          <div className="bar" hidden={panel === "microphone"}>
            {!partner.connected && (
              <button type="button" ref={partnerButton} className="quiet" onClick={configure}>
                <Settings />
                {copy.setUp}
              </button>
            )}
            {partner.connected && partner.setup?.live && (
              <span className="hint">{recording[language].live}</span>
            )}
            <button
              ref={startButton}
              type="button"
              className="primary prominent"
              onClick={begin}
              disabled={panel === "microphone" || !!issue || !partner.online || checking}
            >
              {copy.start} <ArrowRight />
            </button>
          </div>
          {panel === "microphone" && (
            <SetupPanel title={copy.setupMic} close={close}>
              <MicrophoneSetup
                access={access}
                select={selectDevice}
                onContinue={close}
                onCancel={close}
              />
            </SetupPanel>
          )}
        </div>
        {!partner.online && <p role="status">{copy.reconnectStart}</p>}
      </div>
      {children}
    </>
  );
}
