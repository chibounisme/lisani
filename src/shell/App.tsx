import { useRef, useState } from "react";
import { Breath } from "../breath/Breath";
import { Conversation } from "../conversation/Conversation";
import { conversationFor } from "../conversation/scenes";
import { audio, explain } from "../desktop";
import { Dictation } from "../dictation/Dictation";
import { useDictationMenu } from "../dictation/useDictationMenu";
import { useShortcut } from "../dictation/useShortcut";
import { Drill } from "../drills/Drill";
import { OpenAIAccess } from "../openai/Access";
import { daily } from "../practice/exercises";
import { Session } from "../practice/Session";
import { Progress } from "../progress/Progress";
import { About } from "../settings/About";
import { Settings, type SettingsSection } from "../settings/Settings";
import { firstRun, Setup } from "../settings/Setup";
import { useMicTest } from "../settings/useMicTest";
import { NoticeProvider, Notices } from "../ui/Notices";
import { Library, type LibraryView, Today } from "./Library";
import type { Practice } from "./PracticeTools";
import { Rehearsal } from "./Rehearsal";
import { Shortcuts } from "./Shortcuts";
import { type Page, Sidebar } from "./Sidebar";
import { useMenu } from "./useMenu";
import { useSettings } from "./useSettings";

export function App() {
  const state = useSettings();
  return (
    <NoticeProvider>
      <OpenAIAccess settings={state.settings} update={state.update}>
        <Desktop {...state} />
      </OpenAIAccess>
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
  const [library, setLibrary] = useState<LibraryView>({});
  const content = useRef<HTMLElement>(null);
  const [collapsed, collapse] = useState(false);
  const [dialog, show] = useState<"shortcuts" | "rehearsal" | "about" | null>(null);
  const [session, setSession] = useState<Practice | "setup" | null>(() =>
    firstRun() ? "setup" : null,
  );
  const starting = useRef(false);
  const shortcut = useShortcut(settings, update);
  const dictation = useDictationMenu(settings, showWarning);
  const mic = useRef(false);
  const micTest = useMicTest(settings.device, onMicActive);

  function onMicActive(active: boolean) {
    if (active && (mic.current || starting.current || dictation.request)) return false;
    mic.current = active;
    return true;
  }
  function navigate(to: Page) {
    if (session || document.querySelector("dialog[open]")) return;
    if (to !== "settings") setSettingsSection("general");
    setLibrary({});
    setPage(to);
  }
  function openDictation() {
    setSettingsSection("dictation");
    navigate("settings");
  }
  async function start(exercise: Practice) {
    if (starting.current || mic.current || dictation.request) return;
    if (exercise === "breath") {
      setSession(exercise);
      return;
    }
    starting.current = true;
    show(null);
    try {
      await audio.begin();
      dictation.forget?.();
      const partner = settings.partner.provider !== "off";
      setSession(partner ? (conversationFor(exercise) ?? exercise) : exercise);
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
    if (dictation.receive(action, blocked || mic.current)) return;
    if (blocked || dictation.request) return;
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
        if (document.activeElement?.closest(".sidebar")) content.current?.focus();
        collapse(!collapsed);
        break;
      case "about":
      case "rehearsal":
      case "shortcuts":
        if (!mic.current) show(action);
        break;
    }
  });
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
  if (session && "scene" in session)
    return (
      <Conversation
        scenario={session}
        settings={settings}
        update={update}
        onExit={() => setSession(null)}
      />
    );
  if (session)
    return <Session exercise={session} settings={settings} onExit={() => setSession(null)} />;
  return (
    <>
      <div className="shell" inert={!!dictation.request}>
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
            {micTest.state.phase === "retry" &&
              (page !== "settings" || settingsSection !== "general") && (
                <div className="actions">
                  <p role="alert">{micTest.state.error}</p>
                  <button type="button" className="secondary" onClick={() => void micTest.clear()}>
                    Retry close
                  </button>
                </div>
              )}
            {page === "today" && (
              <Today
                start={start}
                settings={settings}
                update={update}
                rehearse={() => show("rehearsal")}
              />
            )}
            {page === "practice" && (
              <Library
                view={library}
                start={start}
                update={setLibrary}
                partner={{ settings, update }}
                rehearse={() => show("rehearsal")}
              />
            )}
            {page === "progress" && <Progress browse={() => navigate("practice")} />}
            {page === "settings" && (
              <Settings
                section={settingsSection}
                about={() => show("about")}
                selectSection={setSettingsSection}
                shortcut={shortcut}
                review={dictation.review}
                forget={dictation.forget}
                settings={settings}
                update={update}
                micTest={micTest}
              />
            )}
          </div>
        </main>
        {!dictation.request && !dialog && micTest.state.phase === "ready" && (
          <Notices viewProgress={() => navigate("progress")} openDictation={openDictation} />
        )}
        {dialog === "about" && <About close={() => show(null)} />}
        {dialog === "shortcuts" && <Shortcuts close={() => show(null)} />}
        {dialog === "rehearsal" && (
          <Rehearsal
            withPartner={settings.partner.provider !== "off"}
            start={start}
            close={() => show(null)}
          />
        )}
      </div>
      {dictation.request && (
        <Dictation
          settings={settings}
          request={dictation.request}
          onExit={dictation.exit}
          showModel={() => {
            dictation.exit();
            openDictation();
          }}
        />
      )}
    </>
  );
}
