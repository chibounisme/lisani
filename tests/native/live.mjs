// A deterministic peer for native smoke checks and virtual-clock tests.
// The loopback suite uses the webview's WebRTC, Web Audio and AudioWorklet instead.
window.installLiveFixture = () => {
  window.MediaStream = class {
    constructor(tracks) {
      this.tracks = tracks;
    }
    getTracks() {
      return this.tracks;
    }
    getAudioTracks() {
      return this.tracks.filter((t) => t.kind === "audio");
    }
  };
  window.AudioContext = class {
    state = "running";
    destination = {};
    audioWorklet = { async addModule() {} };
    get currentTime() {
      return performance.now() / 1000;
    }
    async resume() {
      this.state = "running";
    }
    async close() {
      this.state = "closed";
    }
    createMediaStreamDestination() {
      return { stream: new MediaStream([{ kind: "audio", stop() {} }]) };
    }
    createMediaStreamSource(media) {
      const track = media.getAudioTracks()[0];
      if (!track.remote) throw new Error("Partner recorder received a local track");
      return { connect: (tap) => tap.listen(track), disconnect() {} };
    }
    createConstantSource() {
      return {
        offset: { value: 1 },
        connect(destination) {
          this.destination = destination;
        },
        start() {
          if (!this.destination || this.offset.value !== 0) throw new Error("Expected silence");
        },
        stop() {},
        disconnect() {},
      };
    }
    createBuffer(channels, length, rate) {
      if (channels !== 1 || rate !== 16000) throw new Error("Expected mono 16 kHz");
      const samples = new Float32Array(length);
      return { duration: length / rate, getChannelData: () => samples };
    }
    createBufferSource() {
      return {
        connect(destination) {
          this.destination = destination;
        },
        start() {
          if (!this.destination) throw new Error("Missing destination");
          this.timer = setTimeout(() => this.onended?.(), this.buffer.duration * 1000);
        },
        stop() {
          clearTimeout(this.timer);
        },
        disconnect() {
          clearTimeout(this.timer);
        },
      };
    }
  };
  window.AudioWorkletNode = class {
    port = {
      postMessage: () => {
        this.flush();
        this.port.onmessage?.({ data: { done: true } });
      },
      close() {},
    };
    connect() {}
    listen(track) {
      this.track = track;
      this.at = Math.floor(performance.now());
      this.timer = setInterval(() => this.flush(), 40);
    }
    flush() {
      if (!this.track) return;
      const end = Math.floor(performance.now());
      while (this.at < end) {
        const ms = Math.min(end - this.at, 40);
        const data = new Int16Array(16 * ms);
        if (this.at < this.track.until) {
          for (let i = 0; i < data.length; i++)
            data[i] = Math.round(4400 * Math.sin((i * Math.PI) / 20));
        }
        this.port.onmessage?.({ data: { pcm: data.buffer, atMs: this.at } });
        this.at += ms;
      }
    }
    disconnect() {
      clearInterval(this.timer);
    }
  };
  window.Audio = class {
    async play() {
      if (!this.srcObject?.getAudioTracks()[0]?.remote) throw new Error("Missing remote audio");
    }
    pause() {}
  };
  if (!HTMLCanvasElement.prototype.captureStream) {
    HTMLCanvasElement.prototype.captureStream = () => ({
      getVideoTracks: () => [{ kind: "video", stop() {} }],
    });
  }

  class Channel extends EventTarget {
    readyState = "connecting";
    remote = { kind: "audio", remote: true, until: 0 };
    index = 0;
    partner = () => this.speak("audio");
    forward = (event) => this.emit(event.detail);
    drop = () => this.close();

    emit(message) {
      if (this.readyState !== "open") return;
      const data = JSON.stringify({ event_id: `test_${++this.index}`, ...message });
      const event = new MessageEvent("message", { data });
      this.onmessage?.(event);
      this.dispatchEvent(event);
    }
    caption(speaker, delta, start, end) {
      if (delta)
        this.emit({
          type: `session.${speaker}_transcript.delta`,
          delta,
          start_ms: start,
          end_ms: end,
        });
    }
    async speak(phase) {
      try {
        const response =
          (await window.simulateLive?.(phase)) ??
          (phase === "opening"
            ? { output: "Does Tuesday work for you?" }
            : {
                input: "Could we meet on Thursday?",
                output: "What time on Thursday works for you?",
              });
        const end = Math.max((this.previous ?? 0) + 12, Math.floor(performance.now() - this.start));
        this.remote.until = performance.now() + 320;
        this.caption(
          "input",
          response.input,
          Math.max((this.previous ?? 0) + 1, end - 400),
          end - 4,
        );
        if (response.late)
          setTimeout(() => this.caption("input", response.late, end - 4, end - 1), 1300);
        this.caption("output", response.output, phase === "opening" ? 0 : end - 2, end + 100);
        this.previous = end;
      } catch {
        this.emit({ type: "error" });
      }
    }
    open() {
      if (this.readyState !== "connecting") return;
      this.readyState = "open";
      this.start = performance.now();
      window.addEventListener("live-model-reply", this.partner);
      window.addEventListener("live-delta", this.forward);
      window.addEventListener("drop-live", this.drop);
      this.emit({
        type: "session.started",
        session: {
          id: "mock",
          model: "gpt-live-1.2",
          speech_eagerness: "low",
          audio: { output: { voice: "marin" } },
        },
      });
      void this.speak("opening");
    }
    send(data) {
      const { type, content } = JSON.parse(data);
      if (type === "session.close") {
        const end = Math.max(1, Math.floor(performance.now() - this.start));
        this.caption("input", sessionStorage.getItem("finalDelta"), end - 1, end);
        this.emit({ type: "session.closed" });
        return;
      }
      if (type === "session.instructions.append") sessionStorage.setItem("liveContext", content);
    }
    close() {
      if (this.readyState === "closed") return;
      window.removeEventListener("live-model-reply", this.partner);
      window.removeEventListener("live-delta", this.forward);
      window.removeEventListener("drop-live", this.drop);
      this.readyState = "closed";
      this.onclose?.();
    }
  }
  window.RTCRtpSender = { getCapabilities: () => ({ codecs: [{ mimeType: "video/H264" }] }) };
  window.RTCPeerConnection = class {
    channel = new Channel();
    iceGatheringState = "complete";
    video = false;
    addTrack(track) {
      return {
        track,
        async replaceTrack(next) {
          this.track = next;
        },
      };
    }
    addTransceiver(kind, params) {
      if (kind !== "video" || params.direction !== "sendonly") throw new Error("Unexpected track");
      this.video = true;
      return { sender: this.addTrack(null), currentDirection: "sendonly" };
    }
    createDataChannel(label) {
      if (label !== "oai-events") throw new Error("Unexpected data channel");
      return this.channel;
    }
    async createOffer() {
      const audio = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
      const video = "m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\n";
      const data = "m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
      return { type: "offer", sdp: audio + (this.video ? video : "") + data };
    }
    async setLocalDescription(offer) {
      this.localDescription = offer;
    }
    async setRemoteDescription(answer) {
      if (answer.type !== "answer" || !answer.sdp) throw new Error("Expected SDP answer");
      this.ontrack?.({ track: this.channel.remote });
      setTimeout(() => this.channel.open(), 0);
    }
    close() {
      this.channel.close();
    }
  };
};
