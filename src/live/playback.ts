// Captions can finish before speech. When the browser exposes inbound levels,
// keep playback open while the partner is still audible. The turn deadline still applies.
export async function drainSpeech(peer: RTCPeerConnection, signal: AbortSignal) {
  if (typeof peer.getStats !== "function") return;
  while (!signal.aborted) {
    const stats = await peer.getStats().catch(() => undefined);
    let audible = false;
    stats?.forEach((item) => {
      if (item.type === "inbound-rtp" && item.kind === "audio" && item.audioLevel > 0.01)
        audible = true;
    });
    if (!audible) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
