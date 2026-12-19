window.installLiveFixture = () => {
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

    open() {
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
      this.readyState = "closed";
      this.onclose?.();
      this.dispatchEvent(new Event("close"));
    }
  }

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
