import { invoke } from "@tauri-apps/api/core";
import { audio, type Meter, type Take } from "../desktop";
import type { Chunk } from "../live/feed";
import type { Preview } from "../live/video";
import { turnLimit, unusableTurn } from "../ui/turn";
import type { ConversationClient } from "./api";

type Listener = {
  update: (name: string, meter: Meter) => void;
  problem: (error: unknown) => void;
  take: (take: Take) => Promise<void>;
};

export function canListen() {
  return (
    !document.hidden &&
    document.hasFocus() &&
    navigator.onLine &&
    !document.querySelector("dialog[open]")
  );
}

export class Listening {
  private ended = false;
  private opening?: Promise<string>;
  private timer?: ReturnType<typeof setTimeout>;
  private limit?: ReturnType<typeof setTimeout>;
  private cancel?: Promise<void>;

  private client: ConversationClient;
  private listener: Listener;
  constructor(client: ConversationClient, listener: Listener) {
    this.client = client;
    this.listener = listener;
  }

  async start(device: string | null, preview?: Preview) {
    try {
      if (this.ended) return;
      const liveId = await this.client.openInput(this);
      if (this.ended) return;
      if (!canListen()) throw "interrupted";
      this.opening = audio.start(device, !!preview, liveId);
      const name = await this.opening;
      if (this.ended) return;
      const { recordingId } = await audio.meter();
      if (this.ended) return;
      if (!canListen()) throw "interrupted";
      const dialogue = this.client.listen(preview, (throughMs) =>
        this.complete(liveId, recordingId, throughMs),
      );
      this.limit = setTimeout(() => this.fail("limit"), turnLimit);
      let last = performance.now();
      let previous = -1;
      const poll = async () => {
        try {
          const { live, ...meter } = await invoke<Meter & { live: Chunk }>("meter", {
            liveId,
            recordingId,
            confirmed: true,
          });
          if (this.ended) return;
          const time = meter.analyzedMs;
          if (
            !canListen() ||
            meter.recordingId !== recordingId ||
            meter.interrupted ||
            !live ||
            (time !== null && (!Number.isFinite(time) || time < previous)) ||
            performance.now() - last > 500
          )
            throw "interrupted";
          if (time !== null && time > previous) {
            last = performance.now();
            previous = time;
          }
          dialogue.push(live, meter.speech);
          this.listener.update(name, meter);
          this.timer = setTimeout(poll, 25);
        } catch (error) {
          this.fail(error);
        }
      };
      await poll();
    } catch (error) {
      this.fail(error);
    }
  }

  private clear() {
    clearTimeout(this.timer);
    clearTimeout(this.limit);
  }

  private async complete(liveId: number, recordingId: number, throughMs: number) {
    if (this.ended) return;
    if (!canListen()) return this.fail("interrupted");
    try {
      const take = await audio.finish(liveId, recordingId, throughMs);
      const error = unusableTurn(take);
      if (this.ended || error || !canListen()) {
        await audio.discard(take.id);
        if (!this.ended) this.fail(error ?? "interrupted");
        return;
      }
      clearTimeout(this.limit);
      this.limit = setTimeout(() => this.fail("limit"), turnLimit);
      await this.listener.take(take);
    } catch (error) {
      this.fail(error);
    }
  }

  private fail(error: unknown) {
    if (this.ended) return;
    void this.stop();
    this.listener.problem(error);
  }

  stop() {
    if (!this.ended) {
      this.ended = true;
      this.clear();
      this.client.stopSending(this);
      const opening = this.opening;
      if (opening) {
        this.cancel = audio
          .cancel()
          .catch(async () => {
            // The native opening request may not have arrived yet.
            try {
              await opening;
            } catch {
              return;
            }
            await audio.cancel();
          })
          .catch(this.listener.problem);
      }
    }
    return this.cancel;
  }
}
