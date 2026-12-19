import { Activity, useLayoutEffect, useRef, useState } from "react";
import { Breath } from "../breath/Breath";
import { BreathLauncher, changeBreathPage } from "../breath/BreathLauncher";
import type { Scene } from "../conversation/api";
import { Conversation } from "../conversation/Conversation";
import { emptyScene } from "../conversation/scenes";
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
  const [page, setPage] = useState<Page>("today");
  const [draft, setDraft] = useState<Scene>(emptyScene);
  useUsageWarning();
  const content = useRef<HTMLElement>(null);
  const [collapsed, collapse] = useState(false);
  const [installing, setInstalling] = useState(false);
  const opener = useRef<{ element: Element | null; scroll: number }>(null);
  const [help, show] = useState<Topic | null>(null);
  const [session, setSession] = useState<"review" | "breath" | null>(null);
  const [quitRequested, requestQuit] = useState(false);
  const returnToDraft = useRef(false);
  useLayoutEffect(() => {
    if (!session && returnToDraft.current) {
      returnToDraft.current = false;
      content.current?.querySelector("textarea")?.focus();
    }
  }, [session]);
  const conversation = useConversation((started) => {
    returnToDraft.current = true;
    if (started) setDraft(emptyScene);
    setSession(null);
  });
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
      setPage(to);
    }, after);
  }
  function rehearse() {
    navigate("today", () => content.current?.querySelector("textarea")?.focus());
  }
  function toggleBreath() {
    if (starting.current || installing) return;
    changeBreathPage(() => setSession(session === "breath" ? null : "breath"));
  }
  async function reviewScene() {
    if (starting.current || !online) return;
    starting.current = true;
    requestQuit(false);
    try {
      await audio.begin();
      notify({ id: "start", message: "" });
      await changeView(() => setSession("review"));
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
        finish={(situation) =>
          changeView(() => {
            setDraft({ ...emptyScene, situation });
            finish();
          })
        }
      />
    );
  if (session === "breath") return <Breath onExit={toggleBreath} />;
  if (session)
    return (
      <QuitRequest value={quitRequested ? () => requestQuit(false) : null}>
        <Conversation
          scene={draft}
          change={setDraft}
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
            {!online && page === "today" && <Offline />}
            {online && page === "today" && (
              <Today
                situation={draft.situation}
                change={(situation) => setDraft({ ...draft, situation })}
                review={reviewScene}
              />
            )}
            {page === "progress" && <Progress rehearse={online ? rehearse : undefined} />}
            {page === "usage" && <Usage />}
            {page === "settings" && (
              <Settings
                about={(button) => openHelp("about", button)}
                settings={settings}
                update={update}
              />
            )}
          </div>
        </Activity>
      </main>
      {!installing && <Notices viewProgress={() => navigate("progress")} />}
      {!help && page === "today" && <BreathLauncher open={toggleBreath} disabled={installing} />}
    </div>
  );
}
