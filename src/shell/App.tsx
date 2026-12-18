import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Breath } from "../breath/Breath";
import type { Setup } from "../conversation/api";
import { Conversation } from "../conversation/Conversation";
import { enterConversation } from "../conversation/enterConversation";
import { call, personal, type Scenario } from "../conversation/scenes";
import { useConversation } from "../conversation/useConversation";
import { audio, explain } from "../desktop";
import { ProviderAccess } from "../openai/Access";
import { Progress } from "../progress/Progress";
import { About } from "../settings/About";
import { Settings, type SettingsSection } from "../settings/Settings";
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
  const conversation = useConversation();
  const [library, setLibrary] = useState<LibraryView>(null);
  const content = useRef<HTMLElement>(null);
  const [collapsed, collapse] = useState(false);
  const [dialog, show] = useState<"shortcuts" | "about" | null>(null);
  const [session, setSession] = useState<Scenario | "breath" | null>(null);
  const starting = useRef(false);
  const online = useOnline();
  function navigate(to: Page) {
    if (session || starting.current || document.querySelector("dialog[open]")) return;
    if (to !== "settings") setSettingsSection("general");
    setLibrary(null);
    setPage(to);
  }
  function rehearse() {
    flushSync(() => navigate("today"));
    content.current?.querySelector("textarea")?.focus();
  }
  async function start(exercise: Scenario | "breath", setup?: Setup) {
    if (starting.current) return;
    if (exercise === "breath") {
      setSession(exercise);
      return;
    }
    if (!online) {
      navigate("today");
      return;
    }
    starting.current = true;
    try {
      await audio.begin();
      show(null);
      if (!setup) {
        setSession(exercise);
        return;
      }
      await enterConversation(() => {
        setSession(exercise);
        setDraft(personal.scene);
        conversation.start(setup, exercise.scene);
      });
    } catch (e) {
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
        collapse(!collapsed);
        break;
      case "rehearsal":
        rehearse();
        break;
      case "about":
      case "shortcuts":
        show(action);
        break;
    }
  });
  if (session === "breath") return <Breath onExit={() => setSession(null)} />;
  if (session)
    return (
      <Conversation
        scenario={session}
        conversation={conversation}
        settings={settings}
        update={update}
        onExit={() => setSession(null)}
      />
    );
  return (
    <div className="shell">
      {page === "today" && settings.waves && <Waves />}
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
              section={settingsSection}
              about={() => show("about")}
              selectSection={setSettingsSection}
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
