import { ChartNoAxesCombined, ChartPie, House, Layers, Settings } from "lucide-react";
import { useI18n } from "../i18n/useI18n";
import { mac } from "../platform";

const destinations = {
  today: House,
  practice: Layers,
  progress: ChartNoAxesCombined,
  usage: ChartPie,
  settings: Settings,
};

export type Page = keyof typeof destinations;

type Props = {
  page: Page;
  disabled: boolean;
  navigate: (page: Page) => void;
};

export function Sidebar({ page, disabled, navigate }: Props) {
  const { navigation, pages } = useI18n();
  function item(name: Page) {
    const Icon = destinations[name];
    return (
      <button
        type="button"
        disabled={disabled}
        aria-current={name === page ? "page" : undefined}
        aria-keyshortcuts={name === "usage" ? (mac ? "Meta+4" : "Control+4") : undefined}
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
        {item("usage")}
        {item("settings")}
      </nav>
    </aside>
  );
}
