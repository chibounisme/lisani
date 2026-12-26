export function installLocalPeer(video: boolean) {
  const remote = new RTCPeerConnection({ iceServers: [] });
  const context = new AudioContext();
  const silence = context.createMediaStreamDestination();
  // Decode the incoming clip without playing it through the speakers.
  const sink = context.createGain();
  sink.gain.value = 0;
  sink.connect(context.destination);
  const meter = context.createAnalyser();
  const samples = new Float32Array(meter.fftSize);
  meter.connect(sink);
  remote.ontrack = ({ track }) => {
    if (track.kind === "audio")
      context.createMediaStreamSource(new MediaStream([track])).connect(meter);
  };
  const track = silence.stream.getAudioTracks()[0];
  if (track) remote.addTrack(track);
  remote.ondatachannel = ({ channel }) => {
    let start = 0;
    let answerStart = 0;
    let poll = 0;
    const send = (type: string, fields = {}) => channel.send(JSON.stringify({ type, ...fields }));
    const output = (delta: string) => {
      const now = Math.round(performance.now() - start) + (answerStart ? 700 : 0);
      send("session.output_transcript.delta", { delta, start_ms: now, end_ms: now + 100 });
    };

    // In live calls the remote peer reacts to received audio without a finish cue.
    window.addEventListener(
      "observe-live",
      () => {
        const listen = window.setInterval(() => {
          meter.getFloatTimeDomainData(samples);
          sessionStorage.setItem(
            "live-signal",
            samples.some((value) => Math.abs(value) > 0.02) ? "tone" : "quiet",
          );
          if (channel.readyState !== "open") return clearInterval(listen);
          void remote.getStats().then((stats) =>
            stats.forEach((report) => {
              if (
                report.type === "inbound-rtp" &&
                report.kind === "video" &&
                report.packetsReceived > 0
              )
                sessionStorage.setItem("live-video", "received");
            }),
          );
        }, 60);
        window.addEventListener("reply-live", () => {
          const end = Math.round(performance.now() - start);
          send("session.input_transcript.delta", {
            delta: "Thursday works.",
            start_ms: end - 150,
            end_ms: end,
          });
          output("What time on Thursday?");
        });
      },
      { once: true },
    );

    const open = () => {
      start = performance.now();
      send("session.started", { session: { model: "gpt-live-1.2" } });
    };
    if (channel.readyState === "open") open();
    else channel.onopen = open;
    channel.onmessage = ({ data }) => {
      const { type, content, event_id } = JSON.parse(data);
      if (type === "session.close") {
        send("session.closed");
        return;
      }
      if (content.startsWith("Open")) {
        // Live needs an active input stream even when the partner speaks first.
        const waitForAudio = async () => {
          if (channel.readyState !== "open") return;
          let packets = 0;
          let energy = 0;
          (await remote.getStats()).forEach((report) => {
            if (report.type === "inbound-rtp" && report.kind === "video" && report.packetsReceived)
              sessionStorage.setItem("earlyVideo", "yes");
            if (report.type === "inbound-rtp" && report.kind === "audio") {
              packets = report.packetsReceived;
              energy = report.totalAudioEnergy;
            }
          });
          sessionStorage.setItem("openingPackets", String(packets));
          if (packets < 5) return void setTimeout(waitForAudio, 100);
          sessionStorage.setItem("openingEnergy", String(energy));
          output("Does Tuesday work for you?");
        };
        void waitForAudio();
      }
      if (content.startsWith("Begin")) {
        sessionStorage.setItem("clip-cue", "yes");
        poll = window.setInterval(() => {
          meter.getFloatTimeDomainData(samples);
          if (samples.some((sample) => Math.abs(sample) > 0.02))
            sessionStorage.setItem("heardTone", "yes");
        }, 100);
        answerStart = Math.round(performance.now() - start) + 700;
        send("session.instructions.appended", {
          client_event_id: event_id,
          start_ms: answerStart - 1,
          end_ms: answerStart,
        });
      }
      if (content.startsWith("Finish")) {
        clearInterval(poll);
        void remote.getStats().then((stats) =>
          stats.forEach((report) => {
            if (report.type === "inbound-rtp" && report.packetsReceived > 0) {
              sessionStorage.setItem(`received-${report.kind}`, "yes");
            }
          }),
        );
        send("session.input_transcript.delta", {
          delta: "I I prefer",
          start_ms: answerStart + 100,
          end_ms: answerStart + 1000,
        });
        send("session.input_transcript.delta", {
          delta: " Thursday.",
          start_ms: answerStart + 4250,
          end_ms: answerStart + 4800,
        });
        output("What time on Thursday?");
      }
      if (content.startsWith("Review"))
        output(
          "Review one. Language English. Clarity yes answer one. The date was clear. Relevance yes answer one. The answer addressed availability. Goal insufficient answer zero. A specific goal was missing. Next. Try offering a specific time. Marker Visual answer one at Thursday. End review.",
        );
    };
  };
  sessionStorage.setItem("cameraAccess", "yes");
  const invoke = window.conversation;
  window.conversation = (command, args) => {
    if (command === "live_offer")
      return (async () => {
        await context.resume();
        await invoke(command, args);
        // Keep candidates on the loopback interface without relying on multicast DNS.
        const local = (s: string) => s.replace(/[a-z0-9-]+\.local\b/gi, "127.0.0.1");
        await remote.setRemoteDescription({
          type: "offer",
          sdp: local(Reflect.get(args, "sdp")),
        });
        await remote.setLocalDescription(await remote.createAnswer());
        if (remote.iceGatheringState !== "complete")
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 2000);
            remote.onicegatheringstatechange = () => {
              if (remote.iceGatheringState === "complete") resolve();
            };
          });
        sessionStorage.setItem(
          "negotiated",
          remote
            .getTransceivers()
            .map((t) => t.receiver.track.kind)
            .sort()
            .join(","),
        );
        return local(remote.localDescription?.sdp ?? "");
      })();
    if (command === "live_media") {
      const bytes = Array.from({ length: 16000 * 5 }, (_, i) => {
        const sample = Math.round(Math.sin(i / 9) * 10000);
        return String.fromCharCode(sample & 255, (sample >> 8) & 255);
      });
      if (!video) return Promise.resolve({ audio: btoa(bytes.join("")), frames: [] });
      const card = document.createElement("canvas");
      const brush = card.getContext("2d");
      const frames = Array.from({ length: 25 }, (_, i) => {
        if (brush) {
          brush.fillStyle = i % 2 ? "green" : "orange";
          brush.fillRect(0, 0, 160, 120);
        }
        return { atMs: i * 200, jpeg: card.toDataURL("image/jpeg").split(",")[1] };
      });
      return Promise.resolve({ audio: btoa(bytes.join("")), frames });
    }
    return invoke(command, args);
  };
  window.addEventListener("pagehide", () => {
    remote.close();
    void context.close();
  });
}
