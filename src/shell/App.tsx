import { Activity, useRef, useState } from "react";
import { Breath } from "../breath/Breath";
import { useGuide } from "../breath/useGuide";
import { openConversation, type Scenario } from "../conversation/scenarios";
import { LanguageProvider } from "../i18n/LanguageProvider";
import { Library } from "../library/Library";
import { Onboarding } from "../onboarding/Onboarding";
import { ProviderAccess } from "../openai/Access";
import type { Launch } from "../records/call";
import { Review } from "../replay/Review";
import { Room } from "../room/Room";
import { Settings } from "../settings/Settings";
import { changeView } from "../ui/changeView";
import { NoticeProvider, Notices } from "../ui/Notices";
import { useOnline } from "../ui/useOnline";
import { WindowDrag } from "../ui/WindowDrag";
import { Usage } from "../usage/Usage";
import { useUsageWarning } from "../usage/useUsageWarning";
import { Help, useHelp } from "./Help";
import { SaveBeforeQuit } from "./SaveBeforeQuit";
import { type Page, Sidebar } from "./Sidebar";
import { focusScenario, Offline, Today } from "./Today";
import { QuitRequest, useMenu } from "./useMenu";
import { useRoute } from "./useRoute";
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
      <ProviderAccess selected={complete ? state.settings.partner.provider : undefined}>
        <Desktop {...state} complete={complete} finish={() => setComplete(true)} />
      </ProviderAccess>
    </LanguageProvider>
  );
}

type Props = ReturnType<typeof useSettings> & { complete: boolean; finish: () => void };

function Desktop({ settings, update, complete, finish }: Props) {
  const route = useRoute();
  const { page, entry, call, starting } = route;
  const [selection, selectScenario] = useState<Scenario>(openConversation);
  useUsageWarning();
  const content = useRef<HTMLElement>(null);
  const [collapsed, collapse] = useState(false);
  const [installing, setInstalling] = useState(false);
  const { help, openHelp, goBack, closeHelp } = useHelp(content);
  const [busy, lock] = useState(false);
  const breathing = useGuide();
  const session = !!call || !!breathing.guide || busy;
  const [closing, closeAfterSave] = useState(false);
  const [quitRequested, requestQuit] = useState(false);
  const online = useOnline();
  function navigate(to: Page, after?: () => void) {
    if (!complete || session || starting.current || installing) return;
    if (!help && !entry && page === to && !document.activeViewTransition) {
      after?.();
      return;
    }
    changeView(() => {
      closeHelp();
      if (to !== "breath") breathing.stop();
      route.replace(to);
    }, after);
  }
  function rehearse() {
    navigate("today", focusScenario);
  }
  function toggleSidebar() {
    collapse((hidden) => !hidden);
    if (content.current?.contains(document.activeElement)) return;
    document.querySelector<HTMLButtonElement>(".sidebar-toggle")?.focus({ preventScroll: true });
  }
  function focusBreathing() {
    document
      .querySelector<HTMLButtonElement>(collapsed ? ".sidebar-toggle" : ".nav-breath")
      ?.focus({ preventScroll: true });
  }
  function returnFromBreak() {
    changeView(() => {
      breathing.stop();
      route.replace("today");
    }, focusBreathing);
  }
  function startCall(launch?: Launch) {
    requestQuit(false);
    void route.start(launch ?? { title: selection[settings.appLanguage], scene: selection.scene });
  }
  useMenu((action) => {
    if (closing) return;
    if (action === "quit" || action === "save-before-quit") {
      if (starting.current || session) requestQuit(true);
      else if (action === "save-before-quit" && !installing) closeAfterSave(true);
      return;
    }
    if (!complete || session || starting.current || installing) return;
    switch (action) {
      case "settings":
      case "today":
      case "breath":
      case "stats":
      case "progress":
      case "usage":
        navigate(action);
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
  const sky = !help && !entry && page === "today";
  const quit = quitRequested ? () => requestQuit(false) : null;
  return (
    <QuitRequest value={quit}>
      {call && <Room settings={settings} update={update} launch={call} leave={route.leave} />}
      <Activity mode={call ? "hidden" : "visible"}>
        <div
          className="shell"
          inert={closing}
          data-sky={sky || undefined}
          data-collapsed={collapsed || !!breathing.guide || undefined}
        >
          {sky && <Waves still={false} />}
          <WindowDrag />
          <Sidebar
            page={help ? "help" : page}
            navigate={navigate}
            disabled={installing || busy}
            inert={!!breathing.guide}
            help={() => openHelp("shortcuts")}
            collapsed={collapsed}
            toggle={toggleSidebar}
          />
          <main
            className={breathing.guide ? "content breath" : "content"}
            ref={content}
            tabIndex={-1}
            data-page={help ?? (entry ? "review" : page)}
          >
            {help && (
              <Help
                onSelect={openHelp}
                topic={help}
                page={entry ? "review" : page}
                installing={installing}
                onInstall={setInstalling}
                goBack={goBack}
              />
            )}
            <Activity mode={help ? "hidden" : "visible"}>
              {(["progress", "stats"] as const).map(
                (mode) =>
                  route.used.has(mode) && (
                    <Activity key={mode} mode={page === mode && !entry ? "visible" : "hidden"}>
                      <Library mode={mode} open={route.open} navigate={navigate} online={online} />
                    </Activity>
                  ),
              )}
              {page === "usage" && (
                <Activity mode={entry ? "hidden" : "visible"}>
                  <Usage open={route.open} practice={rehearse} />
                </Activity>
              )}
              {entry ? (
                <Review
                  key={entry.id}
                  {...entry}
                  source={route.source}
                  setReviewVideo={(reviewVideo) => update({ reviewVideo })}
                  settings={settings}
                  open={route.open}
                  back={route.back}
                  navigate={navigate}
                  lock={lock}
                  retry={(launch) => {
                    requestQuit(false);
                    void route.start(launch);
                  }}
                />
              ) : page === "breath" ? (
                <Breath {...breathing} back={returnFromBreak} />
              ) : (
                page !== "progress" &&
                page !== "usage" &&
                page !== "stats" && (
                  <div className={page === "settings" ? "page page-wide" : "page"} key={page}>
                    {!online && page === "today" && (
                      <Offline
                        progress={() => navigate("progress")}
                        breathe={() => navigate("breath")}
                      />
                    )}
                    {online && page === "today" && (
                      <Today
                        selected={selection}
                        change={selectScenario}
                        start={startCall}
                        inform={settings.informed ? undefined : settings.reviewer}
                      />
                    )}
                    {page === "settings" && <Settings settings={settings} update={update} />}
                  </div>
                )
              )}
            </Activity>
          </main>
          {!installing && !session && <Notices />}
        </div>
      </Activity>
      {closing && <SaveBeforeQuit stay={() => closeAfterSave(false)} />}
    </QuitRequest>
  );
}
