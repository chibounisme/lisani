import { ChartNoAxesCombined, Compass, Info, Mic, Settings, Sun } from "lucide-react";
import { navigation, pages } from "../i18n/messages";

const destinations = {
  today: Sun,
  practice: Compass,
  progress: ChartNoAxesCombined,
  dictation: Mic,
  settings: Settings,
};

export type Page = keyof typeof destinations;

type Props = {
  page: Page;
  navigate: (page: Page) => void;
  collapsed: boolean;
  testingMic: boolean;
  about: () => void;
};

export function Sidebar({ page, navigate, collapsed, testingMic, about }: Props) {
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
    <aside id="sidebar" className="sidebar" hidden={collapsed} data-tauri-drag-region="">
      <nav aria-label={navigation.main}>
        {item("today")}
        {item("practice")}
        {item("progress")}
        {item("dictation")}
      </nav>
      <div className="sidebar-foot">
        {item("settings")}
        <button
          type="button"
          className="about-button"
          aria-haspopup="dialog"
          disabled={testingMic}
          onClick={about}
        >
          <Info />
          About Lisani
        </button>
      </div>
    </aside>
  );
}
