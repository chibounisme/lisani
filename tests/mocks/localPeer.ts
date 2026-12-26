// A local SDP exchange with synthetic tones in both directions, no device prompts.
export function installLocalPeer(video: boolean) {
  const remote = new RTCPeerConnection({ iceServers: [] });
  const context = new AudioContext();
  const partner = context.createMediaStreamDestination();
  const tone = context.createOscillator();
  const gain = context.createGain();
  tone.frequency.value = 620;
  gain.gain.value = 0.1;
  tone.connect(gain).connect(partner);
  tone.start();
  const track = partner.stream.getAudioTracks()[0];
  if (track) remote.addTrack(track);

  // Neither incoming PCM nor generated partner audio should reach a speaker.
  window.Audio = class extends Audio {
    volume = 0;
  };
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
  remote.ondatachannel = ({ channel }) => {
    let start = 0;
    const send = (type: string, fields = {}) => channel.send(JSON.stringify({ type, ...fields }));
    const stats = async () => {
      let packets = 0;
      let energy = 0;
      (await remote.getStats()).forEach((report) => {
        if (report.type !== "inbound-rtp") return;
        if (report.kind === "audio") {
          packets = report.packetsReceived;
          energy = report.totalAudioEnergy;
        }
        if (report.kind === "video" && report.packetsReceived > 0) {
          sessionStorage.setItem(start ? "live-video" : "earlyVideo", "received");
          sessionStorage.setItem("videoPackets", String(report.packetsReceived));
        }
      });
      return { packets, energy };
    };

    const open = async () => {
      const { packets, energy } = await stats();
      if (channel.readyState !== "open") return;
      if (packets < 5) return void setTimeout(open, 80);
      sessionStorage.setItem("openingPackets", String(packets));
      sessionStorage.setItem("openingEnergy", String(energy));
      start = performance.now();
      send("session.started", { session: { model: "gpt-live-1.2", speech_eagerness: "low" } });
      send("session.output_transcript.delta", {
        delta: "Does Tuesday work for you?",
        start_ms: 0,
        end_ms: 200,
      });
      const listen = window.setInterval(() => {
        if (channel.readyState !== "open") return clearInterval(listen);
        meter.getFloatTimeDomainData(samples);
        sessionStorage.setItem(
          "live-signal",
          samples.some((v) => Math.abs(v) > 0.02) ? "tone" : "quiet",
        );
        void stats();
      }, 60);
      window.addEventListener("reply-live", () => {
        const end = Math.max(20, Math.round(performance.now() - start));
        send("session.input_transcript.delta", {
          delta: "Thursday works.",
          start_ms: Math.max(1, end - 140),
          end_ms: end,
        });
        send("session.output_transcript.delta", {
          delta: "What time on Thursday?",
          start_ms: end - 10,
          end_ms: end + 100,
        });
      });
    };
    if (channel.readyState === "open") void open();
    else channel.onopen = open;
    channel.onmessage = ({ data }) => {
      const { type, content } = JSON.parse(data);
      if (type === "session.close") send("session.closed");
      if (/^(Begin|Open|Finish|Review)/.test(content)) sessionStorage.setItem("clip-cue", "yes");
    };
  };
  sessionStorage.setItem("cameraAccess", video ? "yes" : "no");
  const invoke = window.conversation;
  window.conversation = (command, args) => {
    if (command !== "live_offer") return invoke(command, args);
    return (async () => {
      await context.resume();
      const info = (await invoke(command, args)) as { usageId?: number };
      const local = (s: string) => s.replace(/[a-z0-9-]+\.local\b/gi, "127.0.0.1");
      await remote.setRemoteDescription({ type: "offer", sdp: local(args.sdp ?? "") });
      await remote.setLocalDescription(await remote.createAnswer());
      if (remote.iceGatheringState !== "complete")
        await new Promise<void>((resolve) => {
          const timeout = setTimeout(resolve, 2000);
          remote.onicegatheringstatechange = () => {
            if (remote.iceGatheringState === "complete") {
              clearTimeout(timeout);
              resolve();
            }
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
      return { ...info, sdp: local(remote.localDescription?.sdp ?? ""), video };
    })();
  };
  window.addEventListener("pagehide", () => {
    remote.close();
    tone.stop();
    void context.close();
  });
}
