import { ArrowLeft } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { replay } from "../replay/messages";
import { About } from "../settings/About";
import { Button } from "../ui/Button";
import { changeView } from "../ui/changeView";
import { useEscape } from "../ui/useEscape";
import { Shortcuts } from "./Shortcuts";
import type { Page } from "./Sidebar";

type Props = {
  page: Page | "review";
  installing: boolean;
  onInstall: (installing: boolean) => void;
  goBack: () => void;
};

export function Help({ page, installing, onInstall, goBack }: Props) {
  const { language, pages } = useI18n();
  const copy = shell[language];
  useEscape(!installing, goBack);
  return (
    <div className="page page-wide">
      <header className="library-heading">
        <h1 id="help" tabIndex={-1}>
          {copy.help}
        </h1>
        <Button variant="quiet" disabled={installing} onClick={goBack} aria-keyshortcuts="Escape">
          <ArrowLeft /> {page === "review" ? replay[language].backReview : copy.back(pages[page])}
        </Button>
      </header>
      <div className="settings">
        <About onInstall={onInstall} />
        <Shortcuts />
      </div>
    </div>
  );
}

export function useHelp(content: RefObject<HTMLElement | null>) {
  const opener = useRef<{ element: Element | null; scroll: number }>(null);
  const [help, show] = useState(false);
  function openHelp(topic?: "about" | "shortcuts") {
    function focus() {
      content.current?.scrollTo(0, 0);
      const heading = document.getElementById(topic ? `help-${topic}` : "help");
      heading?.focus({ preventScroll: true });
      if (topic === "shortcuts") heading?.scrollIntoView({ block: "start" });
    }
    if (help) return focus();
    opener.current = { element: document.activeElement, scroll: content.current?.scrollTop ?? 0 };
    changeView(() => show(true), focus);
  }
  function goBack() {
    changeView(() => show(false), restoreOpener);
  }
  function restoreOpener() {
    const target = opener.current?.element;
    content.current?.scrollTo(0, opener.current?.scroll ?? 0);
    if (
      target instanceof HTMLElement &&
      target.isConnected &&
      target !== document.body &&
      !target.closest("[inert]")
    )
      target.focus({ preventScroll: true });
    else content.current?.focus({ preventScroll: true });
    opener.current = null;
  }
  return {
    help,
    openHelp,
    goBack,
    closeHelp: () => {
      opener.current = null;
      show(false);
    },
  };
}
