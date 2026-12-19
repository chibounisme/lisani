import { invoke } from "@tauri-apps/api/core";
import { ArrowRight, Settings } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { callMessages } from "../i18n/conversation";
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
  start: (setup: Setup, selection: Selection, camera: boolean) => void;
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
  const [camera, setCamera] = useState<"off" | "pending" | "on" | "denied">("off");
  const checking = partner.ready && access.checking;
  const startButton = useRef<HTMLButtonElement>(null);
  const partnerButton = useRef<HTMLButtonElement>(null);
  function configure() {
    changeView(() => show("partner"));
  }

  function close() {
    if (panel === "partner") {
      changeView(
        () => show(null),
        () => partnerButton.current?.focus(),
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
    start(partner.setup, partner.selection, camera === "on");
  }

  if (panel === "partner") return <PartnerPage partner={partner} close={close} />;

  return (
    <>
      {intro}
      <div className="rehearsal">
        <div className="composer surface">
          {!panel && <SceneFields scene={scene} change={change} />}
          {!panel && (
            <label className="flex gap-2 items-center text-sm">
              <input
                type="checkbox"
                checked={camera === "on"}
                disabled={camera === "pending"}
                onChange={async (event) => {
                  if (!event.currentTarget.checked) return setCamera("off");
                  setCamera("pending");
                  const granted = await invoke<boolean>("camera_access", { confirmed: true }).catch(
                    () => false,
                  );
                  setCamera(granted ? "on" : "denied");
                }}
              />
              {language === "ar"
                ? "إرسال لقطات الكاميرا مع الردود إلى OpenAI لهذه المحادثة"
                : "Share camera frames with OpenAI for this conversation"}
            </label>
          )}
          {camera === "denied" && (
            <p role="alert">
              {language === "ar"
                ? "الكاميرا غير متاحة. يمكنك المتابعة بالصوت فقط."
                : "Camera unavailable. You can continue with audio alone."}
            </p>
          )}
          <div className="bar" hidden={panel === "microphone"}>
            <button type="button" ref={partnerButton} className="quiet" onClick={configure}>
              <Settings />
              {partner.setup ? copy.settings : copy.setUp}
            </button>
            <button
              ref={startButton}
              type="button"
              className="primary prominent"
              onClick={begin}
              disabled={
                panel === "microphone" ||
                !!issue ||
                !partner.online ||
                camera === "pending" ||
                checking
              }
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
        {!panel && partner.online && <p>{copy.cost}</p>}
        {!partner.online && <p role="status">{copy.reconnectStart}</p>}
      </div>
      {children}
    </>
  );
}
