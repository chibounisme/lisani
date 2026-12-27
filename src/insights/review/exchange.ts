import {
  type Call,
  type Citation,
  type Finding,
  knownReviewVersion,
  legacyReviewVersion,
  type Turn,
  type Verdict,
} from "../../records/call";
import phrases from "./clarifications.json" with { type: "json" };
import { clean, exactQuote, figuresMatch, normalize, omitsNegation } from "./quotes";

type Outcome = "goal" | "clarity" | "relevance";

const interference = new RegExp(`(?:^| )(?:${phrases.interference.join("|")})(?: |$)`, "u");
const repeatOnly = new RegExp(`^(?:${phrases.repeatOnly.join("|")})$`, "u");

function words(text: string) {
  return normalize(text.toLowerCase().replaceAll("’", "'"))
    .replace(/[^\p{L}\p{N}']+/gu, " ")
    .trim();
}

function includes(text: string, choices: string[]) {
  const padded = ` ${text} `;
  return choices.some((choice) => padded.includes(` ${choice} `));
}

function requested(line: string, reply: string) {
  const text = words(reply);
  if (
    includes(text, phrases.request) ||
    (includes(text, phrases.choice) && includes(text, phrases.or)) ||
    (text.startsWith("which ") && text.endsWith(" do you mean"))
  )
    return true;
  const [which, detail, extra] = text.split(" ");
  return (
    !!which &&
    !!detail &&
    !extra &&
    /[?؟]$/u.test(reply) &&
    phrases.which.includes(which) &&
    words(line).split(" ").includes(detail)
  );
}

function unresolved(kind: Outcome, line: string, quote: string, reply: Turn) {
  // Check the full reply even if the excerpt omits the cause or a retraction.
  const text = words(reply.text);
  if (includes(text, phrases.withdrawn) || interference.test(text)) return false;
  if (kind === "clarity") return !repeatOnly.test(words(quote)) && requested(line, quote);
  return includes(words(quote), kind === "goal" ? phrases.unresolved : phrases.redirect);
}

function confirms(line: string, quote: string, reply: Turn) {
  const text = words(reply.text);
  return (
    !interference.test(text) &&
    !requested(line, quote) &&
    (!requested(line, reply.text) || includes(text, phrases.withdrawn))
  );
}

function mentionsListener(text: string) {
  const normalized = words(text.replace(/['’]/gu, " "));
  return (
    includes(normalized, phrases.listener) ||
    phrases.listenerArabic.some((fragment) => normalized.includes(fragment))
  );
}

const roots =
  /^(?:stutt|stamm|twitch|diagnos|patholog|therap|clinical|tourette|anxi|nerv|fear|panic|stress|confid|embarrass|emotion|struggl|relax|frighten|shak|trembl|overwhelm|(?:dis|dys)?fluen|pronunc|accent|hesitat|paus|breath|inhal|exhal|blink|vocal|slurr|grimac|bégai|bégay)/iu;
const claims =
  /^(?:tics?|spasms?|blocks?|disorders?|syndromes?|symptoms?|cures?|afraid|scared|tentative|shy|insecure|tense|tension|worried|ashamed|fillers?|repetitions?|voice|facial|face|lips?|jaw|eyes?|mouth|eyebrows?|body|tongue|throat|sounded|hoarse|camera|video|audio|pitch|volume|tone|gaze|gestures?|posture|visage|lèvres?|mâchoire|respiration)$/iu;
const arabicClaims =
  /تات[ائ]|تلعثم|لثغ|تشنج|تشخيص|اضطراب|متلازم|علاج|مرض|متوتر|توتر|قلق|خوف|خائف|عصبي|مرتبك|ارتباك|تردد|خجول|خجل|واثق|ثقتك|الثقة|ثقة|طلاقة|توقفك|لهج|نطق|حروف|مخارج|تنفس|انفاس|شهيق|زفير|صوت|نبر|حرك|وجهك|الوجه|عين[يا]ك|شفت|شفاه|الفك|فكك|رمش|ملامح|كاميرا|فيديو|حنجر|لسانك|جسمك|جسدك|رهاب|لجلج|تلعتم/u;

function grounded(call: Call, text: string, turn: Turn, reply?: Turn, positive = true) {
  if (!clean(text) || /["“”«»]/u.test(text)) return false;
  const normalized = normalize(text);
  if (!reply && mentionsListener(text)) return false;
  if (positive && includes(words(text), phrases.criticism)) return false;
  if (
    arabicClaims.test(normalized) ||
    normalized.split(/[^\p{L}\p{N}\p{M}_]+/u).some((word) => roots.test(word) || claims.test(word))
  )
    return false;
  const arabic = text.match(/(?=\p{L})\p{Script=Arabic}/gu)?.length ?? 0;
  const latin = text.match(/[a-zA-Z]/g)?.length ?? 0;
  const language = call.review?.language ?? (arabic > latin ? "ar" : "en");
  const localized =
    language === "ar" ? arabic >= 3 && arabic > latin : latin >= 3 && latin > arabic;
  return localized && figuresMatch(text, turn.text, reply?.text);
}

function cited(turn: Turn, quote: string) {
  return clean(quote, 240) && exactQuote(turn.text, quote) && !omitsNegation(turn.text, quote);
}

function immediateReply(call: Call, turn: Turn) {
  const reply = call.turns[call.turns.indexOf(turn) + 1];
  if (reply?.speaker !== "partner" || reply.startMs < turn.endMs || !reply.text.trim()) return;
  if (
    call.turns.some(
      (t) => t !== turn && t !== reply && t.startMs >= turn.startMs && t.startMs <= reply.startMs,
    )
  )
    return;
  return reply;
}

function proof(call: Call, turn: Turn, item: Citation, legacy: boolean) {
  if (!item.evidenceId && !item.evidenceQuote) return {};
  const reply = immediateReply(call, turn);
  if (!reply || reply.id !== item.evidenceId) return;
  const quote = item.evidenceQuote ?? (legacy ? reply.text.trim() : "");
  if (cited(reply, quote)) return { reply, quote };
}

export function textFinding(
  call: Call,
  turn: Turn,
  f: Finding,
  legacy: boolean,
): Finding | undefined {
  if (!f.quote || omitsNegation(turn.text, f.quote)) return;
  const evidence = proof(call, turn, f, legacy);
  if (!evidence) return;
  const { reply, quote } = evidence;
  if (f.kind === "clarity") {
    if (
      !quote ||
      !reply ||
      (legacy && quote !== reply.text.trim()) ||
      !unresolved("clarity", turn.text, quote, reply) ||
      !["request", "answer", "detail", "separate", "check"].includes(f.strategy ?? "")
    )
      return;
    return { ...f, evidenceQuote: quote, explanation: quote };
  }
  if (f.kind === "wording" && reply) return;
  if (!grounded(call, f.explanation, turn, reply, f.kind === "success")) return;
  return quote ? { ...f, evidenceQuote: quote } : f;
}

export function verdict(
  call: Call,
  proposed: Verdict,
  kind: Outcome,
  version: number,
): Verdict | undefined {
  if (
    !knownReviewVersion(version) ||
    !proposed ||
    !["yes", "partly", "no"].includes(proposed.rating)
  )
    return;
  const turn = call.turns.find((t) => t.id === proposed.turnId && t.speaker === "you");
  if (!turn) return;
  const legacy = version === legacyReviewVersion && proposed.rating === "yes";
  const quote = proposed.quote ?? (legacy ? turn.text.trim() : "");
  if (!cited(turn, quote)) return;
  const evidence = proof(call, turn, proposed, legacy);
  if (!evidence) return;
  if (proposed.rating === "yes") {
    if (
      kind === "clarity" &&
      !legacy &&
      (!evidence.reply || !confirms(turn.text, evidence.quote, evidence.reply))
    )
      return;
    if (!grounded(call, proposed.reason, turn, evidence.reply)) return;
    return { ...proposed, quote, evidenceQuote: evidence.quote ?? proposed.evidenceQuote };
  }
  if (
    !evidence.quote ||
    evidence.reply !== call.turns.at(-1) ||
    !unresolved(kind, turn.text, evidence.quote, evidence.reply)
  )
    return;
  return { ...proposed, reason: evidence.quote };
}
