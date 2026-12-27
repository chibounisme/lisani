import { audio } from "../desktop";
import { discard } from "../insights/review/run";
import type { Call } from "../records/call";
import type { Active } from "./useDevices";

export type FinishMode = "save" | "discard" | "quit";

// Once deletion is requested, neither a failed disk operation nor a window
// close may turn a retry into a save and a paid review.
export class Finish {
  private deleting = false;
  private quitting = false;
  private stopped = false;
  private stored = false;
  private call?: Call;
  private partial = false;
  get removal() {
    return this.deleting;
  }
  get releasing() {
    return this.stored;
  }
  get quit() {
    return this.quitting;
  }
  get interrupted() {
    return this.partial;
  }

  quitAfterSave() {
    this.quitting = true;
  }

  requireDeletion() {
    if (this.deleting) return;
    this.deleting = true;
    this.stored = false;
    this.call = undefined;
  }

  async run(active: Active | undefined, mode: FinishMode, interrupted: boolean) {
    this.quitting ||= mode === "quit";
    this.partial ||= interrupted;
    if (mode === "discard") this.requireDeletion();
    if (active && !this.stored) {
      const { session, created, journal } = active;
      if (!this.stopped) {
        await session.close().catch(() => {
          this.partial = true;
        });
        this.stopped = true;
      }
      if (
        await created.then(
          () => true,
          () => false,
        )
      ) {
        if (this.deleting || !journal.hasContent) {
          this.requireDeletion();
          await journal.abandon();
          await discard(journal.id);
        } else {
          journal.setUsage(session.usageId);
          this.call = await journal.finish(session.elapsedMs, !this.partial);
        }
      }
    }
    this.stored = true;
    const quit = this.quitting;
    await audio.clear(quit);
    // A Quit can arrive while native audio teardown is already in flight.
    if (!quit && this.quitting) await audio.clear(true);
    return this.call;
  }
}
