import {
  AudioLines,
  ChartNoAxesCombined,
  ChartPie,
  CircleHelp,
  History,
  PanelLeft,
  Settings,
  Wind,
} from "lucide-react";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { mac } from "../platform";
import { AppLogo } from "../ui/AppLogo";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";

const destinations = {
  today: AudioLines,
  breath: Wind,
  progress: History,
  stats: ChartNoAxesCombined,
  usage: ChartPie,
  settings: Settings,
  help: CircleHelp,
};

export type Page = Exclude<keyof typeof destinations, "help">;
const shortcuts = {
  today: "1",
  breath: "2",
  progress: "3",
  stats: "5",
  usage: "4",
  settings: ",",
  help: "/",
};
type Props = {
  page: keyof typeof destinations;
  disabled: boolean;
  inert: boolean;
  collapsed: boolean;
  toggle: () => void;
  navigate: (page: Page) => void;
  help: () => void;
};

export function Sidebar({ page, disabled, inert, collapsed, toggle, navigate, help }: Props) {
  const { navigation, pages, language } = useI18n();
  const copy = shell[language];
  const control = (
    <IconButton
      className="sidebar-toggle"
      inert={collapsed && inert}
      aria-hidden={(collapsed && inert) || undefined}
      label={collapsed ? copy.show : copy.hide}
      aria-expanded={!collapsed}
      onClick={toggle}
    >
      <PanelLeft />
    </IconButton>
  );
  if (collapsed) return control;
  return (
    <aside
      className="sidebar"
      inert={inert}
      aria-hidden={inert || undefined}
      data-tauri-drag-region=""
    >
      {control}
      <div className="brand" data-tauri-drag-region="">
        <AppLogo />
        <span aria-hidden="true">{copy.appName}</span>
      </div>
      <nav aria-label={navigation.main} data-tauri-drag-region="">
        {Object.entries(destinations).map(([id, Icon]) => {
          const name = id as keyof typeof destinations;
          const label = name === "help" ? copy.help : pages[name];
          return (
            <Button
              key={id}
              variant="plain"
              className={`nav-${id}`}
              disabled={disabled}
              aria-label={label}
              aria-current={page === name ? "page" : undefined}
              aria-keyshortcuts={(mac ? "Meta+" : "Control+") + shortcuts[name]}
              onClick={() => (name === "help" ? help() : navigate(name))}
            >
              <Icon />
              <span>{label}</span>
            </Button>
          );
        })}
      </nav>
    </aside>
  );
}
