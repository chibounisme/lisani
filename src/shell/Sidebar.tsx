import { ChartNoAxesCombined, Compass, Mic, PanelLeft, Settings, Sun } from "lucide-react";
import { navigation, pages } from "../i18n/messages";

const destinations = {
  today: Sun,
  practice: Compass,
  progress: ChartNoAxesCombined,
  settings: Settings,
};

export type Page = keyof typeof destinations;

type Props = {
  page: Page;
  navigate: (page: Page) => void;
  dictate: () => void;
  toggle: () => void;
};

export function Sidebar({ page, navigate, dictate, toggle }: Props) {
  function item(name: Page) {
    const Icon = destinations[name];
    return (
      <button
        type="button"
        aria-current={name === page ? "page" : undefined}
        onClick={() => navigate(name)}
      >
        <Icon />
        {pages[name]}
      </button>
    );
  }
  return (
    <aside className="sidebar" data-tauri-drag-region="">
      <div className="sidebar-top" data-tauri-drag-region="">
        <button
          type="button"
          className="icon"
          aria-label={navigation.hideSidebar}
          title={navigation.hideSidebar}
          onClick={toggle}
        >
          <PanelLeft />
        </button>
      </div>
      <nav aria-label={navigation.main}>
        {item("today")}
        {item("practice")}
        {item("progress")}
        <button type="button" onClick={dictate}>
          <Mic />
          Dictation
        </button>
      </nav>
      <div className="sidebar-foot">{item("settings")}</div>
    </aside>
  );
}
