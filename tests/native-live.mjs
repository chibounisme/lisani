window.installLiveFixture = () => {
  // Some test webviews lack Web Audio or media streams. Keep the simulated peer's
  // clock tied to the PCM duration and leave real transport tests on native APIs.
  if (
    !window.AudioContext?.prototype.createMediaStreamDestination ||
    !window.AudioContext?.prototype.createConstantSource ||
    !window.MediaStream ||
    !window.Audio
  ) {
    window.MediaStream = class {
      constructor(tracks) {
        this.tracks = tracks;
      }
      getTracks() {
        return this.tracks;
      }
      getAudioTracks() {
        return this.tracks.filter((track) => track.kind === "audio");
      }
    };
    window.AudioContext = class {
      state = "running";
      get currentTime() {
        return performance.now() / 1000;
      }
      createMediaStreamDestination() {
        return { stream: new MediaStream([{ kind: "audio", stop() {} }]) };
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
            this.timer = setTimeout(() => this.onended(), this.buffer.duration * 1000);
          },
          disconnect() {
            clearTimeout(this.timer);
          },
        };
      }
      close() {
        this.state = "closed";
      }
    };
    window.Audio = class {
      async play() {
        if (!this.srcObject?.getAudioTracks().length) throw new Error("Missing audio");
      }
      pause() {}
    };
  }
  if (!HTMLCanvasElement.prototype.captureStream) {
    HTMLCanvasElement.prototype.captureStream = () => ({
      getVideoTracks: () => [{ kind: "video", stop() {} }],
    });
  }

  function defaults(content) {
    if (content.startsWith("Preview")) return { output: "Hello!" };
    if (content.startsWith("Open")) return { output: "Does Tuesday work for you?" };
    if (content.startsWith("Finish answer")) {
      return { input: "Could we meet on Thursday?", output: "How about Thursday?" };
    }
    if (content.startsWith("Review")) {
      return {
        output:
          "Review one. Clarity yes answer one. The final choice was clear. Relevance yes answer one. The response addressed the question. Goal partly answer one. One detail still needs confirmation. Next. Try offering a specific time. End review.",
      };
    }
    return {};
  }

  class Channel extends EventTarget {
    readyState = "connecting";
    start = 0;
    answer = 0;

    partner = () => {
      const now = Math.round(performance.now() - this.start);
      this.emit({
        type: "session.input_transcript.delta",
        delta: "Could we meet on Thursday?",
        start_ms: now - 10,
        end_ms: now + 1,
      });
      this.emit({
        type: "session.output_transcript.delta",
        delta: "What time on Thursday works for you?",
        start_ms: now + 1,
        end_ms: now + 100,
      });
    };

    open() {
      window.addEventListener("live-model-reply", this.partner);
      if (this.readyState !== "connecting") return;
      this.readyState = "open";
      this.start = performance.now();
      this.onopen?.();
      this.dispatchEvent(new Event("open"));
      this.emit({
        type: "session.started",
        session: { id: "mock", model: "gpt-live-1.2", speech_eagerness: "low" },
      });
    }

    emit(message) {
      if (this.readyState !== "open") return;
      const event = new MessageEvent("message", { data: JSON.stringify(message) });
      this.onmessage?.(event);
      this.dispatchEvent(event);
    }

    async send(data) {
      const { type, content, event_id } = JSON.parse(data);
      if (type === "session.close") {
        this.emit({ type: "session.closed" });
        return;
      }
      if (type !== "session.instructions.append") return;
      const end = Math.round(performance.now() - this.start);
      if (content.startsWith("Begin answer")) {
        this.answer = end;
        this.emit({
          type: "session.instructions.appended",
          client_event_id: event_id,
          start_ms: end - 1,
          end_ms: end,
        });
      }
      let response;
      try {
        response = (await window.simulateLive?.(content)) ?? defaults(content);
      } catch {
        this.emit({ type: "error" });
        return;
      }
      for (const kind of ["input", "output"]) {
        if (!response[kind]) continue;
        this.emit({
          type: `session.${kind}_transcript.delta`,
          delta: response[kind],
          start_ms: kind === "input" ? this.answer : end,
          end_ms: kind === "input" ? end : end + 100,
        });
      }
    }

    close() {
      if (this.readyState === "closed") return;
      window.removeEventListener("live-model-reply", this.partner);
      this.readyState = "closed";
      this.onclose?.();
      this.dispatchEvent(new Event("close"));
    }
  }

  // The fixture offers H.264 even on hosts without a native video encoder.
  window.RTCRtpSender = {
    getCapabilities: () => ({ codecs: [{ mimeType: "video/H264" }] }),
  };

  window.RTCPeerConnection = class extends EventTarget {
    channel = new Channel();
    iceGatheringState = "complete";
    connectionState = "new";
    video = false;

    addTrack(track) {
      if (track?.kind === "audio") this.track = track;
      return {
        track,
        async replaceTrack(next) {
          this.track = next;
        },
      };
    }

    addTransceiver(kind) {
      if (kind === "video") this.video = true;
      return { sender: this.addTrack(null) };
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
      this.connectionState = "connected";
      window.addEventListener("drop-live", () => this.channel.close(), { once: true });
      if (!window.sessionStorage.getItem("conversationSilent"))
        this.ontrack?.({ track: this.track });
      setTimeout(() => this.channel.open(), 0);
    }

    close() {
      this.connectionState = "closed";
      this.channel.close();
    }
  };
};
