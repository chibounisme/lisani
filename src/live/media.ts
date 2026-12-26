import { Feed } from "./feed";
import type { Preview } from "./video";

// Only native capture supplies live audio.
export class ClipStream {
  private context = new AudioContext();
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
    if (this.context.state !== "running") throw "Can’t play audio. Check your output device.";
  }

  feed(camera?: Preview & { sender: RTCRtpSender }) {
    return new Feed(this.context, this.destination, camera);
  }

  close() {
    this.silence.stop();
    this.silence.disconnect();
    for (const track of this.destination.stream.getTracks()) track.stop();
    void this.context.close();
  }
}
