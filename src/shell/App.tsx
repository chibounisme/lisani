import { useRef, useState } from "react";
import { Breath } from "../breath/Breath";
import type { Setup } from "../conversation/api";
import { Conversation } from "../conversation/Conversation";
import { call, personal, type Scenario } from "../conversation/scenes";
import { useConversation } from "../conversation/useConversation";
import { audio, explain } from "../desktop";
import { Onboarding } from "../onboarding/Onboarding";
import { ProviderAccess } from "../openai/Access";
import { Progress } from "../progress/Progress";
import { About } from "../settings/About";
import { Settings, type SettingsSection } from "../settings/Settings";
import { changeView } from "../ui/changeView";
import { NoticeProvider, Notices } from "../ui/Notices";
import { useOnline } from "../ui/useOnline";
import { Library, type LibraryView } from "./Library";
import { Shortcuts } from "./Shortcuts";
import { type Page, Sidebar } from "./Sidebar";
import { Offline, Today } from "./Today";
import { useMenu } from "./useMenu";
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
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("general");
  const [page, setPage] = useState<Page>("today");
  const [draft, setDraft] = useState(personal.scene);
  const [intro, showIntro] = useState(settings.firstRun);
  const [library, setLibrary] = useState<LibraryView>(null);
  const content = useRef<HTMLElement>(null);
  const [collapsed, collapse] = useState(false);
  const [dialog, show] = useState<"shortcuts" | "about" | null>(null);
  const [session, setSession] = useState<Scenario | "breath" | null>(null);
  const conversation = useConversation(() => setSession(null));
  const starting = useRef(false);
  const online = useOnline();
  function dismissIntro() {
    showIntro(false);
    if (settings.firstRun) update({ firstRun: false });
  }
  function navigate(to: Page, after?: () => void) {
    if (session || starting.current || document.querySelector("dialog[open]")) return;
    if (!intro && page === to && !document.activeViewTransition) {
      after?.();
      return;
    }
    changeView(() => {
      if (intro) dismissIntro();
      if (to !== "settings") setSettingsSection("general");
      setLibrary(null);
      setPage(to);
    }, after);
  }
  function rehearse() {
    navigate("today", () => content.current?.querySelector("textarea")?.focus());
  }
  async function start(exercise: Scenario | "breath", setup?: Setup) {
    if (starting.current) return;
    if (exercise !== "breath" && !online) {
      navigate("today");
      return;
    }
    starting.current = true;
    try {
      if (exercise !== "breath") await audio.begin();
      await changeView(() => {
        if (intro) dismissIntro();
        show(null);
        setSession(exercise);
        if (exercise === "breath" || !setup) return;
        if (intro) setPage("today");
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
    const modal = document.querySelector("dialog[open]");
    const blocked = !!session || starting.current || !!modal;
    if (blocked) return;
    switch (action) {
      case "call":
        void start(call);
        break;
      case "settings":
      case "today":
      case "practice":
      case "progress":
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
        if (intro) dismissIntro();
        show(action);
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
      <Conversation
        scenario={session}
        conversation={conversation}
        settings={settings}
        update={update}
      />
    );
  return (
    <div className="shell">
      {settings.waves && <Waves still={page !== "today"} />}
      <header className="topbar" data-tauri-drag-region="" />
      {!collapsed && <Sidebar page={page} navigate={navigate} />}
      <main className="content" ref={content} tabIndex={-1} key={page} data-page={page}>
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
          {page === "settings" && (
            <Settings
              onSetup={() => changeView(() => showIntro(true))}
              section={settingsSection}
              about={() => show("about")}
              selectSection={(next) => {
                if (next !== settingsSection) changeView(() => setSettingsSection(next));
              }}
              settings={settings}
              update={update}
            />
          )}
        </div>
      </main>
      {!dialog && <Notices viewProgress={() => navigate("progress")} />}
      {dialog === "about" && <About close={() => show(null)} />}
      {dialog === "shortcuts" && <Shortcuts close={() => show(null)} />}
    </div>
  );
}
