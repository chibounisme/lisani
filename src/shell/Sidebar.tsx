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
  disabled: boolean;
  navigate: (page: Page) => void;
};

export function Sidebar({ page, navigate, disabled }: Props) {
  function item(name: Page) {
    const Icon = destinations[name];
    return (
      <button
        type="button"
        disabled={disabled}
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
