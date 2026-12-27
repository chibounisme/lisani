import { ArrowLeft } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { replay } from "../replay/messages";
import { About } from "../settings/About";
import { Button } from "../ui/Button";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/SegmentedControl";
import { useEscape } from "../ui/useEscape";
import { Shortcuts } from "./Shortcuts";
import type { Page } from "./Sidebar";

type Topic = "about" | "shortcuts";

type Props = {
  topic: Topic;
  page: Page | "review";
  installing: boolean;
  onInstall: (installing: boolean) => void;
  onSelect: (topic: Topic) => void;
  goBack: () => void;
};

export function Help({ topic, page, installing, onInstall, onSelect, goBack }: Props) {
  const { language, pages } = useI18n();
  const copy = shell[language];
  useEscape(!installing, goBack);
  return (
    <div className="page">
      <PageHeader step title={copy.help} />
      <div className="settings">
        <SegmentedControl
          label={copy.help}
          disabled={installing}
          options={[
            { id: "shortcuts", label: copy.shortcuts },
            { id: "about", label: copy.about },
          ]}
          value={topic}
          onSelect={onSelect}
        />
        {topic === "about" ? <About onInstall={onInstall} /> : <Shortcuts />}
        <div className="actions">
          <Button variant="link" disabled={installing} onClick={goBack}>
            <ArrowLeft /> {page === "review" ? replay[language].backReview : copy.back(pages[page])}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function useHelp(content: RefObject<HTMLElement | null>) {
  const opener = useRef<{ element: Element | null; scroll: number }>(null);
  const [help, show] = useState<Topic | null>(null);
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
      show(null);
    },
  };
}
