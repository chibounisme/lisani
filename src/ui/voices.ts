export function voiceId(voice: SpeechSynthesisVoice) {
  return voice.voiceURI || `${voice.lang}:${voice.name}`;
}

export function englishVoices(engine = window.speechSynthesis) {
  if (!engine?.getVoices || typeof window.SpeechSynthesisUtterance !== "function") return [];
  let available: SpeechSynthesisVoice[];
  try {
    available = engine.getVoices();
  } catch (error) {
    if (error instanceof DOMException) return [];
    throw error;
  }
  const voices = new Map<string, SpeechSynthesisVoice>();
  for (const voice of available) {
    if (voice.localService === true && /^en(?:[-_][a-z0-9]+)*$/i.test(voice.lang))
      voices.set(voiceId(voice), voice);
  }
  return [...voices.values()];
}

export function resolveVoice(voices: SpeechSynthesisVoice[], preferred: string | null) {
  return (
    voices.find((voice) => voiceId(voice) === preferred) ??
    voices.find((voice) => voice.default) ??
    voices.find((voice) => voice.name === "Samantha") ??
    voices[0]
  );
}

export async function prepareVoice(
  engine: SpeechSynthesis,
  preferred: string | null,
  signal: AbortSignal,
) {
  const voice = resolveVoice(englishVoices(engine), preferred);
  if (voice || !engine?.addEventListener || signal.aborted) return voice;
  // Some webviews populate the voice list after the first getVoices call.
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(finish, 1500);
    function changed() {
      if (englishVoices(engine).length) finish();
    }
    function finish() {
      clearTimeout(timer);
      engine.removeEventListener("voiceschanged", changed);
      signal.removeEventListener("abort", finish);
      resolve();
    }
    engine.addEventListener("voiceschanged", changed);
    signal.addEventListener("abort", finish);
  });
  if (signal.aborted) return;
  return resolveVoice(englishVoices(engine), preferred);
}
