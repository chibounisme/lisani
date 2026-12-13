import { invoke } from "@tauri-apps/api/core";
import { PanelLeft } from "lucide-react";
import { useRef, useState } from "react";
import { Breath } from "../breath/Breath";
import { audio, explain } from "../desktop";
import { Dictation } from "../dictation/Dictation";
import { DictationPage } from "../dictation/DictationPage";
import type { Request } from "../dictation/useDictation";
import { useShortcut } from "../dictation/useShortcut";
import { Drill } from "../drills/Drill";
import { navigation } from "../i18n/messages";
import { OpenAIAccess } from "../openai/Access";
import { daily, type Topic } from "../practice/exercises";
import { Session } from "../practice/Session";
import { Progress } from "../progress/Progress";
import { About } from "../settings/About";
import { Settings, type SettingsSection } from "../settings/Settings";
import { firstRun, Setup } from "../settings/Setup";
import { useMicTest } from "../settings/useMicTest";
import { Library, Today } from "./Library";
import type { Practice } from "./PracticeTools";
import { Rehearsal } from "./Rehearsal";
import { Shortcuts } from "./Shortcuts";
import { type Page, Sidebar } from "./Sidebar";
import { useMenu } from "./useMenu";
import { useSettings } from "./useSettings";

export function App() {
  const state = useSettings();
  return (
    <OpenAIAccess settings={state.settings} update={state.update}>
      <Desktop {...state} />
    </OpenAIAccess>
  );
}

function Desktop({ settings, update, warning, showWarning }: ReturnType<typeof useSettings>) {
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("general");
  const [page, setPage] = useState<Page>("today");
  const [topic, setTopic] = useState<Topic | null>(null);
  const [collapsed, collapse] = useState(false);
  const [dialog, show] = useState<"shortcuts" | "rehearsal" | "about" | null>(null);
  const [session, setSession] = useState<Practice | "setup" | Request | null>(() =>
    firstRun() ? "setup" : null,
  );
  const starting = useRef(false);
  const shortcut = useShortcut(settings, update);
  const mic = useRef(false);
  const micTest = useMicTest(settings.device, onMicActive);
  const testingMic = micTest.state.phase !== "ready";

  function onMicActive(active: boolean) {
    if (active && (mic.current || starting.current)) return false;
    mic.current = active;
    return true;
  }
  function navigate(to: Page) {
    if (session || document.querySelector("dialog[open]")) return;
    if (to !== "settings") setSettingsSection("general");
    setTopic(null);
    setPage(to);
  }
  async function start(exercise: Practice) {
    if (starting.current || mic.current) return;
    if (exercise === "breath") {
      setSession(exercise);
      return;
    }
    starting.current = true;
    show(null);
    try {
      await audio.begin();
      setSession(exercise);
    } catch (e) {
      setSession(null);
      showWarning(explain(e));
    } finally {
      starting.current = false;
    }
  }
  function dictate(source: "test" | "manual") {
    if (!starting.current) setSession({ source });
  }
  function toggleSidebar() {
    collapse((current) => !current);
  }
  useMenu((action) => {
    const modal = document.querySelector("dialog[open]");
    if (
      (action === "dictate" || action === "dictate-hold") &&
      (session || starting.current || mic.current || modal)
    ) {
      void invoke("decline_dictation").catch((error) => showWarning(explain(error)));
    }
    if (starting.current || modal || (mic.current && action.startsWith("dictat"))) return;
    if (action.startsWith("dictat") || action === "quit") {
      setSession((current) => {
        if (current === null && (action === "dictate" || action === "dictate-hold"))
          return { source: action === "dictate" ? "toggle" : "hold" };
        if (!current || typeof current !== "object" || !("source" in current)) return current;
        if (action === "quit") return { ...current, command: "quit" };
        if (current.command === "quit" || current.command === "cancel") return current;
        if (action === "dictation-cancel") return { ...current, command: "cancel" };
        if (
          action === "dictate" ||
          action === "dictation-stop" ||
          (action === "dictation-release" && current.source === "hold")
        )
          return { ...current, command: "stop" };
        return current;
      });
      return;
    }
    if (session) return;
    switch (action) {
      case "call":
      case "pacing":
        void start(action);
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
      case "start":
        void start(daily);
        break;
      case "sidebar":
        toggleSidebar();
        break;
      case "about":
      case "rehearsal":
      case "shortcuts":
        if (!mic.current) show(action);
        break;
    }
  });
  if (session && typeof session === "object" && "source" in session)
    return <Dictation request={session} settings={settings} onExit={() => setSession(null)} />;
  if (session === "breath") return <Breath onExit={() => setSession(null)} start={start} />;
  if (session === "setup")
    return (
      <Setup
        micTest={micTest}
        settings={settings}
        update={update}
        warning={warning}
        close={(error) => {
          if (error) showWarning(error);
          setSession(null);
        }}
      />
    );
  if (typeof session === "string")
    return <Drill mode={session} settings={settings} onExit={() => setSession(null)} />;
  if (session)
    return <Session exercise={session} settings={settings} onExit={() => setSession(null)} />;
  const sidebarLabel = collapsed ? navigation.showSidebar : navigation.hideSidebar;
  return (
    <div className="shell">
      <header className="topbar" data-tauri-drag-region="">
        <button
          type="button"
          aria-label={sidebarLabel}
          title={sidebarLabel}
          aria-expanded={!collapsed}
          aria-controls="sidebar"
          className="icon glass"
          onClick={toggleSidebar}
        >
          <PanelLeft />
        </button>
      </header>
      <Sidebar
        page={page}
        navigate={navigate}
        collapsed={collapsed}
        testingMic={testingMic}
        about={() => show("about")}
      />
      <div className="workspace">
        <main className="content" key={page} data-page={page}>
          <div className="page">
            {warning && <p role="alert">{warning}</p>}
            {page === "today" && <Today start={start} browse={() => navigate("practice")} />}
            {page === "practice" && <Library topic={topic} start={start} filter={setTopic} />}
            {page === "progress" && <Progress browse={() => navigate("practice")} />}
            {page === "dictation" && (
              <DictationPage
                settings={settings}
                shortcut={shortcut}
                start={() => dictate("manual")}
                configure={() => {
                  setSettingsSection("dictation");
                  navigate("settings");
                }}
              />
            )}
            {page === "settings" && (
              <Settings
                section={settingsSection}
                selectSection={setSettingsSection}
                shortcut={shortcut}
                dictate={() => dictate("test")}
                settings={settings}
                update={update}
                micTest={micTest}
              />
            )}
          </div>
        </main>
      </div>
      {dialog === "about" && <About close={() => show(null)} />}
      {dialog === "shortcuts" && <Shortcuts close={() => show(null)} />}
      {dialog === "rehearsal" && <Rehearsal start={start} close={() => show(null)} />}
    </div>
  );
}
