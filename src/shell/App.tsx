import { Activity, useRef, useState } from "react";
import { Breath } from "../breath/Breath";
import type { Setup } from "../conversation/api";
import { Conversation } from "../conversation/Conversation";
import { call, personal, type Scenario } from "../conversation/scenes";
import { useConversation } from "../conversation/useConversation";
import { audio, explain } from "../desktop";
import { Onboarding } from "../onboarding/Onboarding";
import { ProviderAccess } from "../openai/Access";
import { Progress } from "../progress/Progress";
import { Settings } from "../settings/Settings";
import { changeView } from "../ui/changeView";
import { NoticeProvider, Notices } from "../ui/Notices";
import { useOnline } from "../ui/useOnline";
import { WindowDrag } from "../ui/WindowDrag";
import { Usage } from "../usage/Usage";
import { useUsageWarning } from "../usage/useUsageWarning";
import { Help, type Topic } from "./Help";
import { Library, type LibraryView } from "./Library";
import { type Page, Sidebar } from "./Sidebar";
import { Offline, Today } from "./Today";
import { QuitRequest, useMenu } from "./useMenu";
import { useSettings } from "./useSettings";
import { Waves } from "./Waves";

export function App() {
  const state = useSettings();
  return (
    <NoticeProvider>
      <ProviderAccess settings={state.settings}>
        <Desktop {...state} />
      </ProviderAccess>
    </NoticeProvider>
  );
}

function Desktop({
  settings,
  update,
  warning,
  showWarning,
  retrySave,
}: ReturnType<typeof useSettings>) {
  const [route, setRoute] = useState<Page | "partner-setup">("today");
  const page = route === "partner-setup" ? "settings" : route;
  const [draft, setDraft] = useState(personal.scene);
  const [intro, showIntro] = useState(settings.firstRun);
  useUsageWarning();
  const [library, setLibrary] = useState<LibraryView>(null);
  const content = useRef<HTMLElement>(null);
  const [collapsed, collapse] = useState(false);
  const [installing, setInstalling] = useState(false);
  const opener = useRef<{ element: Element | null; scroll: number }>(null);
  const [help, show] = useState<Topic | null>(null);
  const [session, setSession] = useState<Scenario | "breath" | null>(null);
  const [quitRequested, requestQuit] = useState(false);
  const conversation = useConversation(() => setSession(null));
  const starting = useRef(false);
  const online = useOnline();
  function openHelp(topic: Topic, from = document.activeElement) {
    if (help === topic) return;
    if (!help) opener.current = { element: from, scroll: content.current?.scrollTop ?? 0 };
    changeView(() => {
      if (intro) dismissIntro();
      show(topic);
      content.current?.scrollTo(0, 0);
    });
  }
  function goBack() {
    changeView(() => show(null), restoreOpener);
  }
  function restoreOpener() {
    const target = opener.current?.element;
    content.current?.scrollTo(0, opener.current?.scroll ?? 0);
    if (target instanceof HTMLElement && target.isConnected && target !== document.body)
      target.focus({ preventScroll: true });
    else content.current?.focus({ preventScroll: true });
    opener.current = null;
  }
  function dismissIntro() {
    showIntro(false);
    if (settings.firstRun) update({ firstRun: false });
  }
  function navigate(to: Page, after?: () => void) {
    if (session || starting.current || installing) return;
    if (!intro && !help && page === to && !document.activeViewTransition) {
      after?.();
      return;
    }
    changeView(() => {
      if (intro) dismissIntro();
      show(null);
      setLibrary(null);
      setRoute(to);
    }, after);
  }
  function rehearse() {
    navigate("today", () => content.current?.querySelector("textarea")?.focus());
  }
  function openPartner() {
    if (starting.current) return;
    changeView(() => setRoute("partner-setup"));
  }
  async function start(exercise: Scenario | "breath", setup?: Setup) {
    if (starting.current) return;
    if (exercise !== "breath" && !online) {
      navigate("today");
      return;
    }
    starting.current = true;
    requestQuit(false);
    try {
      if (exercise !== "breath") await audio.begin();
      await changeView(() => {
        if (intro) dismissIntro();
        show(null);
        setSession(exercise);
        if (exercise === "breath" || !setup) return;
        if (intro) setRoute("today");
        else setDraft(personal.scene);
        conversation.start(setup, exercise.scene);
      });
    } catch (e) {
      if (intro) dismissIntro();
      setSession(null);
      showWarning(explain(e));
    } finally {
      starting.current = false;
    }
  }
  useMenu((action) => {
    // Native practice can start before the view transition mounts PracticeSession.
    if (action === "quit" && (starting.current || session)) requestQuit(true);
    if (session || starting.current || installing) return;
    switch (action) {
      case "call":
        void start(call);
        break;
      case "settings":
      case "today":
      case "practice":
      case "progress":
      case "usage":
        navigate(action);
        break;
      case "breath":
        void start("breath");
        break;
      case "sidebar":
        if (document.activeElement?.closest(".sidebar")) content.current?.focus();
        changeView(() => collapse((hidden) => !hidden));
        break;
      case "rehearsal":
        rehearse();
        break;
      case "about":
      case "shortcuts":
        openHelp(action);
        break;
    }
  });
  if (intro)
    return (
      <Onboarding
        settings={settings}
        update={update}
        start={(setup, scene) => start({ ...personal, scene }, setup)}
        leave={() => navigate("today")}
      />
    );
  if (session === "breath") return <Breath onExit={() => changeView(() => setSession(null))} />;
  if (session)
    return (
      <QuitRequest value={quitRequested ? () => requestQuit(false) : null}>
        <Conversation
          scenario={session}
          conversation={conversation}
          settings={settings}
          update={update}
        />
      </QuitRequest>
    );
  return (
    <div className="shell">
      <Waves still={page !== "today" || !!help} />
      <WindowDrag />
      {!collapsed && <Sidebar page={page} navigate={navigate} disabled={installing} />}
      <main className="content" ref={content} tabIndex={-1} key={page} data-page={help ?? page}>
        {help && (
          <Help
            key={help}
            topic={help}
            page={page}
            installing={installing}
            onInstall={setInstalling}
            goBack={goBack}
          />
        )}
        <Activity mode={help ? "hidden" : "visible"}>
          <div className="page">
            {warning && (
              <div className="actions">
                <p role="alert">{warning}</p>
                <button
                  type="button"
                  className="secondary"
                  onClick={retrySave ?? (() => showWarning(""))}
                >
                  {retrySave ? "Retry save" : "Dismiss"}
                </button>
              </div>
            )}
            {!online && (page === "today" || page === "practice") && (
              <Offline breathe={() => void start("breath")} />
            )}
            {online && page === "today" && (
              <Today
                openPartner={openPartner}
                scene={draft}
                change={setDraft}
                rehearse={(setup) => void start({ ...personal, scene: draft }, setup)}
                start={start}
                settings={settings}
                update={update}
              />
            )}
            {online && page === "practice" && (
              <Library view={library} start={start} update={setLibrary} rehearse={rehearse} />
            )}
            {page === "progress" && <Progress rehearse={online ? rehearse : undefined} />}
            {page === "usage" && <Usage />}
            {page === "settings" && (
              <Settings
                onSetup={() => changeView(() => showIntro(true))}
                backToToday={route === "partner-setup" ? rehearse : undefined}
                about={(button) => openHelp("about", button)}
                settings={settings}
                update={update}
              />
            )}
          </div>
        </Activity>
      </main>
      {!installing && <Notices viewProgress={() => navigate("progress")} />}
    </div>
  );
}
