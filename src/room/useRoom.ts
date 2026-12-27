import { use, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { Setup } from "../conversation/api";
import type { Options } from "../conversation/partners";
import type { Selection } from "../conversation/usePartnerSetup";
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
  const { language } = useI18n();
  const access = useProviderAccess();
  const quit = use(QuitRequest);
  const [stage, show] = useState<Stage>("gate");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [openingError, report] = useState<string>();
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
                video: call.reviewVideo,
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
    journal.authorizeVideo(videoReview);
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
      video: devices.video,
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
      // A rejected key can return a paused room to setup with a new session.
      if (devices.muted) {
        journal.mute(true, 0);
        await session.mute(true);
        if (closing.current) return;
      }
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
          show("unsaved");
          return;
        }
        if (closing.current) return;
      }
      current.current = undefined;
      if (access.handleRejection(error, setup.revision)) show("gate");
      else {
        report(typeof error === "string" ? error : undefined);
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

  function setReviewVideo(enabled: boolean) {
    if (settings.reviewer !== astra || closing.current) return;
    current.current?.journal.authorizeVideo(enabled);
    update({ reviewVideo: enabled });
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
    openingError,
    speaking,
    captions,
    videoReview,
    setReviewVideo,
    toggleCamera,
  };
}
export type State = ReturnType<typeof useRoom>;
