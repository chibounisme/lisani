import { Phone, Wind } from "lucide-react";
import type { Scene, Setup } from "../conversation/api";
import type { Options } from "../conversation/partners";
import { Rehearsal } from "../conversation/Rehearsal";
import { call, type Scenario } from "../conversation/scenes";
import { AppLogo } from "../ui/AppLogo";

type Props = Options & {
  scene: Scene;
  change: (scene: Scene) => void;
  rehearse: (setup: Setup) => void;
  start: (exercise: Scenario | "breath") => void;
};

export function Today({ start, rehearse, ...props }: Props) {
  return (
    <div className="today">
      <AppLogo />
      <h1>What do you want to say?</h1>
      <Rehearsal {...props} start={rehearse} />
      <div className="shortcuts-row">
        <button type="button" onClick={() => start(call)}>
          <Phone /> {call.title}
        </button>
        <button type="button" onClick={() => start("breath")}>
          <Wind /> Quick breath
        </button>
      </div>
    </div>
  );
}

export function Offline({ breathe }: { breathe: () => void }) {
  return (
    <div className="today">
      <AppLogo />
      <h1>You’re offline</h1>
      <p>Reconnect to rehearse.</p>
      <button type="button" className="primary" onClick={breathe}>
        <Wind /> Quick breath
      </button>
    </div>
  );
}
