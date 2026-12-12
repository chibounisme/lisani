import { PanelLeft, SquarePen } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { audio, explain } from "../desktop";
import { daily, type Exercise, type Topic } from "../practice/exercises";
import { Session } from "../practice/Session";
import { type Preferences, preferences, savePreferences } from "../preferences";
import { Progress } from "../progress/Progress";
import { Settings } from "../settings/Settings";
import { Library, Today } from "./Library";
import { Rehearsal } from "./Rehearsal";
import { Shortcuts } from "./Shortcuts";
import { type Page, Sidebar } from "./Sidebar";
import { useMenu } from "./useMenu";

export function App() {
  const [page, setPage] = useState<Page>("Today");
  const [topic, setTopic] = useState<Topic | null>(null);
  const [collapsed, collapse] = useState(false);
  const [rehearsal, custom] = useState(false);
  const [help, showHelp] = useState(false);
  const [session, setSession] = useState<Exercise | null>(null);
  const [settings, setSettings] = useState(preferences);
  const [warning, showWarning] = useState("");

  useLayoutEffect(() => {
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const root = document.documentElement;
      root.dataset.theme =
        settings.theme === "system" ? (dark.matches ? "dark" : "light") : settings.theme;
      root.classList.toggle("large", settings.largeText);
    };
    apply();
    dark.addEventListener("change", apply);
    return () => dark.removeEventListener("change", apply);
  }, [settings.theme, settings.largeText]);

  function update(patch: Partial<Preferences>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      savePreferences(next);
      showWarning("");
    } catch {
      showWarning("Couldn’t save your preferences. Changes apply until you quit.");
    }
  }
  function navigate(to: Page, skill?: Topic) {
    if (session || document.querySelector("dialog[open]")) return;
    setTopic(skill ?? null);
    setPage(to);
  }
  async function start(exercise: Exercise) {
    custom(false);
    try {
      await audio.begin();
      setSession(exercise);
    } catch (e) {
      showWarning(explain(e));
    }
  }
  useMenu((action) => {
    if (session) return;
    switch (action) {
      case "settings":
        navigate("Settings");
        break;
      case "today":
        navigate("Today");
        break;
      case "practice":
        navigate("Practice");
        break;
      case "progress":
        navigate("Progress");
        break;
      case "start":
        void start(daily);
        break;
      case "sidebar":
        collapse(!collapsed);
        break;
      case "rehearsal":
        custom(true);
        break;
      case "shortcuts":
        showHelp(true);
        break;
    }
  });
  if (session)
    return <Session exercise={session} settings={settings} onExit={() => setSession(null)} />;
  return (
    <div className="shell">
      {!collapsed && (
        <Sidebar page={page} topic={topic} navigate={navigate} toggle={() => collapse(true)} />
      )}
      <div className="workspace">
        <header className="topbar" data-tauri-drag-region="">
          {collapsed && (
            <button
              type="button"
              aria-label="Show sidebar"
              title="Show sidebar"
              className="icon"
              onClick={() => collapse(false)}
            >
              <PanelLeft />
            </button>
          )}
          <button className="quiet new" type="button" onClick={() => custom(true)}>
            <SquarePen />
            New rehearsal
          </button>
        </header>
        <main className="content" key={topic ?? page}>
          <div className="page">
            {warning && <p role="alert">{warning}</p>}
            {page === "Today" && <Today start={start} browse={() => navigate("Practice")} />}
            {page === "Practice" && <Library topic={topic} start={start} />}
            {page === "Progress" && <Progress browse={() => navigate("Practice")} />}
            {page === "Settings" && <Settings settings={settings} update={update} />}
          </div>
        </main>
      </div>
      {help && <Shortcuts close={() => showHelp(false)} />}
      {rehearsal && <Rehearsal start={start} close={() => custom(false)} />}
    </div>
  );
}
