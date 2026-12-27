import { errorCode } from "../i18n/errors";
import { Feed } from "./feed";

// Only native capture supplies live audio.
export class ClipStream {
  readonly context = new AudioContext();
  readonly destination = this.context.createMediaStreamDestination();
  private silence = this.context.createConstantSource();

  constructor() {
    // A disconnected destination can send no RTP. Live needs audio time to
    // advance before the first question and while muted.
    this.silence.offset.value = 0;
    this.silence.connect(this.destination);
    this.silence.start();
  }

  async resume() {
    if (this.context.state !== "running") await this.context.resume();
    if (this.context.state !== "running") throw errorCode("output");
  }

  feed() {
    return new Feed(this.context, this.destination);
  }

  close() {
    this.silence.stop();
    this.silence.disconnect();
    for (const track of this.destination.stream.getTracks()) track.stop();
    void this.context.close();
  }
}
