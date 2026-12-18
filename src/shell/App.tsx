import { Activity, useRef, useState } from "react";
import { Breath } from "../breath/Breath";
import { BreathLauncher, changeBreathPage } from "../breath/BreathLauncher";
import type { Setup } from "../conversation/api";
import { Conversation } from "../conversation/Conversation";
import { call, introduction, personal, type Scenario } from "../conversation/scenes";
import { useConversation } from "../conversation/useConversation";
import { audio, explain } from "../desktop";
import { LanguageProvider } from "../i18n/LanguageProvider";
import { Onboarding } from "../onboarding/Onboarding";
import { ProviderAccess } from "../openai/Access";
import { Progress } from "../progress/Progress";
import { Settings } from "../settings/Settings";
import { changeView } from "../ui/changeView";
import { NoticeProvider, Notices, useNotice } from "../ui/Notices";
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

export function App({ complete }: { complete: boolean }) {
  return (
    <NoticeProvider>
      <MainWindow complete={complete} />
    </NoticeProvider>
  );
}

function MainWindow({ complete: initial }: { complete: boolean }) {
  const state = useSettings();
  const [complete, setComplete] = useState(initial);
  return (
    <LanguageProvider language={state.settings.appLanguage}>
      <ProviderAccess enabled={complete && state.settings.partner.provider === "openai"}>
        <Desktop {...state} complete={complete} finish={() => setComplete(true)} />
      </ProviderAccess>
    </LanguageProvider>
  );
}

type Props = ReturnType<typeof useSettings> & { complete: boolean; finish: () => void };

function Desktop({ settings, update, complete, finish }: Props) {
  const notify = useNotice();
  const [route, setRoute] = useState<Page | "partner-setup">("today");
  const page = route === "partner-setup" ? "settings" : route;
  const [draft, setDraft] = useState(personal.scene);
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
  function navigate(to: Page, after?: () => void) {
    if (!complete || session || starting.current || installing) return;
    if (!help && page === to && !document.activeViewTransition) {
      after?.();
      return;
    }
    changeView(() => {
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
  function toggleBreath() {
    if (starting.current || installing) return;
    changeBreathPage(() => setSession(session === "breath" ? null : "breath"));
  }
  async function start(exercise: Scenario, setup?: Setup) {
    if (starting.current) return;
    if (!online) {
      if (!complete) changeView(finish);
      else navigate("today");
      return;
    }
    starting.current = true;
    requestQuit(false);
    try {
      await audio.begin();
      notify({ id: "start", message: "" });
      await changeView(() => {
        if (!complete) finish();
        show(null);
        setSession(exercise);
        if (!setup) return;
        setDraft(personal.scene);
        conversation.start(setup, exercise.scene);
      });
    } catch (e) {
      if (!complete) finish();
      setSession(null);
      notify({ id: "start", error: true, message: explain(e) });
    } finally {
      starting.current = false;
    }
  }
  useMenu((action) => {
    // Native practice can start before the view transition mounts PracticeSession.
    if (action === "quit" && (starting.current || session)) requestQuit(true);
    if (!complete || session || starting.current || installing) return;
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
        toggleBreath();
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
  if (!complete)
    return (
      <Onboarding
        settings={settings}
        update={update}
        start={(setup) => start(introduction, setup)}
        finish={() => changeView(finish)}
      />
    );
  if (session === "breath") return <Breath onExit={toggleBreath} />;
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
            {!online && (page === "today" || page === "practice") && <Offline />}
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
      {!help && (page === "today" || page === "practice") && (
        <BreathLauncher open={toggleBreath} disabled={installing} />
      )}
    </div>
  );
}
