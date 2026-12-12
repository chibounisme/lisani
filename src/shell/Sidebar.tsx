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
import { type Topic, topics } from "../practice/exercises";

const destinations = {
  Today: CalendarDays,
  Practice: Compass,
  Progress: ChartNoAxesCombined,
  Settings,
};
export type Page = keyof typeof destinations;
export const icons = {
  "On the spot": Zap,
  "At work": BriefcaseBusiness,
  "Everyday life": MessagesSquare,
  "Pace & expression": AudioLines,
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
        {name}
      </button>
    );
  }
  return (
    <aside className="sidebar">
      <div className="sidebar-top" data-tauri-drag-region="">
        <button
          type="button"
          className="icon"
          aria-label="Hide sidebar"
          title="Hide sidebar"
          onClick={toggle}
        >
          <PanelLeft />
        </button>
      </div>
      <div className="brand" data-tauri-drag-region="">
        <img src={logo} alt="" draggable={false} />
        Lisani
      </div>
      <nav aria-label="Main">
        {item("Today")}
        {item("Practice")}
        {item("Progress")}
        <h2>Skills</h2>
        {topics.map((name) => {
          const Icon = icons[name];
          return (
            <button
              key={name}
              type="button"
              aria-current={name === topic ? "page" : undefined}
              onClick={() => navigate("Practice", name)}
            >
              <Icon />
              {name}
            </button>
          );
        })}
      </nav>
      <div className="sidebar-foot">{item("Settings")}</div>
    </aside>
  );
}
