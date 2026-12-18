import { ArrowLeft } from "lucide-react";
import { pages } from "../i18n/messages";
import { About } from "../settings/About";
import { PageHeader } from "../ui/PageHeader";
import { useEscape } from "../ui/useEscape";
import { Shortcuts } from "./Shortcuts";
import type { Page } from "./Sidebar";

export type Topic = "about" | "shortcuts";

type Props = {
  topic: Topic;
  page: Page;
  installing: boolean;
  onInstall: (installing: boolean) => void;
  goBack: () => void;
};

export function Help({ topic, page, installing, onInstall, goBack }: Props) {
  useEscape(!installing, goBack);
  return (
    <div className="page">
      <PageHeader step title={topic === "about" ? "About Lisani" : "Keyboard shortcuts"} />
      {topic === "about" ? <About onInstall={onInstall} /> : <Shortcuts />}
      <div className="shortcuts-row">
        <button type="button" className="shortcut" disabled={installing} onClick={goBack}>
          <ArrowLeft /> Back to {pages[page]}
        </button>
      </div>
    </div>
  );
}
