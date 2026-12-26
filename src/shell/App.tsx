import { Activity, useLayoutEffect, useRef, useState } from "react";
import { Breath } from "../breath/Breath";
import { BreathSetup } from "../breath/BreathSetup";
import type { Rhythm } from "../breath/useGuide";
import { Conversation } from "../conversation/Conversation";
import type { Scenario } from "../conversation/scenarios";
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
import { Help, useHelp } from "./Help";
import { type Page, Sidebar } from "./Sidebar";
import { focusScenario, Offline, Today } from "./Today";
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
  const [page, setPage] = useState<Page>("today");
  const [selection, selectScenario] = useState<Scenario>();
  useUsageWarning();
  const content = useRef<HTMLElement>(null);
  const [collapsed, collapse] = useState(false);
  const [installing, setInstalling] = useState(false);
  const { help, openHelp, goBack, closeHelp } = useHelp(content);
  const [session, setSession] = useState<"call" | "breath" | null>(null);
  const [rhythm, setRhythm] = useState<Rhythm>({ minutes: 1, pace: 4 });
  const [quitRequested, requestQuit] = useState(false);
  const returnToScenario = useRef(false);
  useLayoutEffect(() => {
    if (!session && returnToScenario.current) {
      returnToScenario.current = false;
      focusScenario();
    }
  }, [session]);
  const conversation = useConversation(() => {
    returnToScenario.current = true;
    setSession(null);
  });
  const starting = useRef(false);
  const online = useOnline();
  function navigate(to: Page, after?: () => void) {
    if (to === "progress") notify({ id: "history", message: "" });
    if (!complete || session || starting.current || installing) return;
    if (!help && page === to && !document.activeViewTransition) {
      after?.();
      return;
    }
    changeView(() => {
      closeHelp();
      setPage(to);
    }, after);
  }
  function rehearse() {
    navigate("today", focusScenario);
  }
  function toggleSidebar() {
    const selector = collapsed ? ".sidebar .sidebar-toggle" : ".shell > .sidebar-toggle";
    changeView(
      () => collapse((hidden) => !hidden),
      () => document.querySelector<HTMLButtonElement>(selector)?.focus(),
    );
  }
  function focusBreathing() {
    document.querySelector<HTMLButtonElement>(".nav-breath, .shell > .sidebar-toggle")?.focus();
  }
  function returnFromBreak() {
    navigate("today", focusBreathing);
  }
  function breathe(next: Rhythm) {
    if (starting.current || installing || session) return;
    changeView(() => {
      setRhythm(next);
      setSession("breath");
    });
  }
  async function startCall() {
    if (!selection || starting.current || !online) return;
    starting.current = true;
    requestQuit(false);
    try {
      await audio.begin();
      notify({ id: "start", message: "" });
      await changeView(() => setSession("call"));
    } catch (e) {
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
      case "settings":
      case "today":
      case "progress":
      case "usage":
        navigate(action);
        break;
      case "breath":
        navigate("breath");
        break;
      case "sidebar":
        toggleSidebar();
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
    return <Onboarding settings={settings} update={update} finish={() => changeView(finish)} />;
  const reviewing = conversation.phase.kind === "review";
  const sidebar = (
    <Sidebar
      page={help ? "help" : page}
      navigate={navigate}
      disabled={installing || reviewing}
      help={() => openHelp("shortcuts")}
      collapsed={collapsed}
      toggle={toggleSidebar}
    />
  );
  if (session === "breath")
    return (
      <Breath
        rhythm={rhythm}
        onExit={(done) =>
          changeView(
            () => {
              setSession(null);
              if (done) setPage("today");
            },
            () => {
              if (done) focusBreathing();
            },
          )
        }
      />
    );
  if (session && selection)
    return (
      <div className={reviewing ? "shell reviewing" : undefined}>
        {reviewing && sidebar}
        <QuitRequest value={quitRequested ? () => requestQuit(false) : null}>
          <Conversation
            scene={selection.scene}
            title={selection[settings.appLanguage]}
            conversation={conversation}
            settings={settings}
            update={update}
          />
        </QuitRequest>
      </div>
    );
  const sky = !help && (page === "today" || page === "breath");
  return (
    <div className="shell" data-sky={sky || undefined}>
      {sky && <Waves still={false} />}
      <WindowDrag />
      {sidebar}
      <main className="content" ref={content} tabIndex={-1} key={page} data-page={help ?? page}>
        {help && (
          <Help
            onSelect={openHelp}
            topic={help}
            page={page}
            installing={installing}
            onInstall={setInstalling}
            goBack={goBack}
          />
        )}
        <Activity mode={help ? "hidden" : "visible"}>
          <div className="page">
            {!online && page === "today" && (
              <Offline progress={() => navigate("progress")} breathe={() => navigate("breath")} />
            )}
            {online && page === "today" && (
              <Today selected={selection} change={selectScenario} start={startCall} />
            )}
            {page === "breath" && (
              <BreathSetup previous={rhythm} start={breathe} back={returnFromBreak} />
            )}
            {page === "progress" && <Progress rehearse={online ? rehearse : undefined} />}
            {page === "usage" && <Usage />}
            {page === "settings" && <Settings settings={settings} update={update} />}
          </div>
        </Activity>
      </main>
      {!installing && <Notices viewProgress={() => navigate("progress")} />}
    </div>
  );
}
