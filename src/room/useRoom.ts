import { use, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { Setup } from "../conversation/api";
import type { Options } from "../conversation/partners";
import type { Selection } from "../conversation/usePartnerSetup";
import { practice } from "../i18n/practice";
import { useI18n } from "../i18n/useI18n";
import { completeCall, discard } from "../insights/review/run";
import { LiveSession } from "../live/session";
import { useProviderAccess } from "../openai/Access";
import { astra, type Launch } from "../records/call";
import { Journal } from "../records/journal";
import { captionLines } from "../records/transcript";
import { QuitRequest } from "../shell/useMenu";
import { Finish, type FinishMode } from "./finish";
import { type Active, useDevices } from "./useDevices";

export type RoomProps = Options & { launch: Launch; leave: (id?: string) => void };
type Stage = "gate" | "connecting" | "live" | "ending" | "failed" | "unsaved";
export function useRoom({ settings, update, launch, leave }: RoomProps) {
  const { language, explain } = useI18n();
  const copy = practice[language];
  const access = useProviderAccess();
  const quit = use(QuitRequest);
  const [stage, show] = useState<Stage>("gate");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [error, report] = useState("");
  const [device, select] = useState(settings.device);
  const [speaking, speak] = useState(false);
  const [captions, display] = useState({ you: "", partner: "" });
  const current = useRef<Active>(undefined);
  const closing = useRef(false);
  const ending = useRef(new Finish());
  const interrupted = useRef(false);
  const videoReview = settings.reviewVideo && settings.reviewer === astra;
  const devices = useDevices(current, stage === "live");

  async function finish(mode: FinishMode = "save") {
    if (closing.current) return;
    closing.current = true;
    setConfirmDiscard(false);
    show("ending");
    const exit = ending.current;
    const active = current.current;
    try {
      const call = await exit.run(active, mode, interrupted.current);
      if (exit.quit) return;
      if (call) {
        const revision = active?.revision;
        const options =
          revision !== undefined && navigator.onLine && !exit.interrupted
            ? {
                revision,
                language,
                model: settings.reviewer,
                video: videoReview,
                reject: access.handleRejection,
              }
            : undefined;
        void completeCall(call, options);
      }
      leave(call?.id);
    } catch {
      closing.current = false;
      quit?.();
      show("unsaved");
      report(exit.releasing ? copy.releaseError : exit.removal ? copy.deleteError : copy.saveError);
    }
  }

  function problem() {
    if (closing.current) return;
    interrupted.current = true;
    void finish();
  }
  async function start(setup: Setup, selection: Selection) {
    if (closing.current || current.current) return;
    if (selection.partner !== settings.partner) update(selection);
    show("connecting");
    const journal = new Journal(launch, problem);
    const session = new LiveSession({ ...setup, prior: launch.prior }, launch.scene, {
      caption(value) {
        const turns = journal.caption(value, session.elapsedMs);
        if (turns) display(captionLines(turns));
      },
      chunk: (item) => journal.chunk(item),
      inputStarted: (atMs) => journal.mute(false, atMs),
      partnerAudio: (startMs: number, endMs: number) => journal.partnerAudio(startMs, endMs),
      gap(item) {
        journal.gap(item);
        if (item.track === "camera" && item.reason === "camera") devices.lostCamera();
      },
      speaking(active) {
        devices.partner(active);
        speak(active);
      },
      video(active) {
        if (active) journal.authorizeVideo(videoReview);
        devices.video(active);
      },
      videoDelayed: devices.videoDelayed,
      level: devices.level,
      paused: devices.interrupted,
      error: problem,
    });
    const created = journal.create();
    current.current = { session, journal, created, revision: setup.revision };
    let archived = false;
    try {
      await created;
      archived = true;
      if (closing.current) return;
      await session.start(device);
      if (closing.current) return;
      journal.setUsage(session.usageId);
      update({ informed: true });
      show("live");
    } catch (error) {
      if (closing.current) return;
      if (journal.hasContent) return problem();
      if (archived) {
        try {
          await discard(journal.id);
        } catch {
          if (closing.current) return;
          ending.current.requireDeletion();
          report(copy.deleteError);
          show("unsaved");
          return;
        }
        if (closing.current) return;
      }
      current.current = undefined;
      if (access.handleRejection(error, setup.revision)) show("gate");
      else {
        report(typeof error === "string" ? explain(error) : copy.openingError);
        show("failed");
      }
    }
  }

  const quitting = !!quit;
  const stop = useEffectEvent(() => {
    if (closing.current) {
      ending.current.quitAfterSave();
      quit?.();
      return;
    }
    devices.pause();
    setConfirmDiscard(false);
  });
  useLayoutEffect(() => {
    if (quitting) stop();
  }, [quitting]);
  const timeout = useEffectEvent(() => {
    quit?.();
    interrupted.current = true;
    void finish();
  });
  useEffect(() => {
    if (!devices.muted || stage !== "live") return;
    const timer = setTimeout(timeout, 180_000);
    return () => clearTimeout(timer);
  }, [devices.muted, stage]);

  function toggleCamera() {
    devices.report("");
    void devices.want(!devices.camera);
  }

  function askDiscard() {
    if (stage === "live") devices.pause();
    setConfirmDiscard(true);
  }

  return {
    stage,
    ending,
    confirmDiscard,
    askDiscard,
    cancelDiscard: () => setConfirmDiscard(false),
    devices,
    device,
    select,
    settings,
    update,
    launch,
    quit,
    current,
    finish,
    start,
    error,
    speaking,
    captions,
    videoReview,
    toggleCamera,
  };
}
export type State = ReturnType<typeof useRoom>;
