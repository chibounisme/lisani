import { ChartNoAxesCombined, House, Layers, Settings } from "lucide-react";
import { navigation, pages } from "../i18n/messages";

const destinations = {
  today: House,
  practice: Layers,
  progress: ChartNoAxesCombined,
  settings: Settings,
};

export type Page = keyof typeof destinations;

type Props = {
  page: Page;
  navigate: (page: Page) => void;
};

export function Sidebar({ page, navigate }: Props) {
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
      <nav aria-label={navigation.main} data-tauri-drag-region="">
        {item("today")}
        {item("practice")}
        {item("progress")}
        {item("settings")}
      </nav>
    </aside>
  );
}
