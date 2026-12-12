import {
  AudioLines,
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesCombined,
  Compass,
  MessagesSquare,
  PanelLeft,
  Settings,
  Zap,
} from "lucide-react";
import logo from "../assets/lisani.png";
import { navigation, pages, skills } from "../i18n/messages";
import { type Topic, topics } from "../practice/exercises";

const destinations = {
  today: CalendarDays,
  practice: Compass,
  progress: ChartNoAxesCombined,
  settings: Settings,
};
export type Page = keyof typeof destinations;
export const icons = {
  impromptu: Zap,
  work: BriefcaseBusiness,
  everyday: MessagesSquare,
  expression: AudioLines,
};

type Props = {
  page: Page;
  topic: Topic | null;
  navigate: (page: Page, topic?: Topic) => void;
  toggle: () => void;
};

export function Sidebar({ page, topic, navigate, toggle }: Props) {
  function item(name: Page) {
    const Icon = destinations[name];
    return (
      <button
        key={name}
        type="button"
        aria-current={name === page && !topic ? "page" : undefined}
        onClick={() => navigate(name)}
      >
        <Icon />
        {pages[name]}
      </button>
    );
  }
  return (
    <aside className="sidebar">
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
      <div className="brand" data-tauri-drag-region="">
        <img src={logo} alt="" draggable={false} />
        Lisani
      </div>
      <nav aria-label={navigation.main}>
        {item("today")}
        {item("practice")}
        {item("progress")}
        <h2>{navigation.skills}</h2>
        {topics.map((name) => {
          const Icon = icons[name];
          return (
            <button
              key={name}
              type="button"
              aria-current={name === topic ? "page" : undefined}
              onClick={() => navigate("practice", name)}
            >
              <Icon />
              {skills[name]}
            </button>
          );
        })}
      </nav>
      <div className="sidebar-foot">{item("settings")}</div>
    </aside>
  );
}
