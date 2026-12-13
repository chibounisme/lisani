import { Pencil, Square } from "lucide-react";
import { useState } from "react";
import { audio, explain } from "../desktop";
import { format } from "../i18n/format";
import { PracticeBar } from "../practice/PracticeBar";
import { ReadAloud, stopSpeaking } from "../ui/ReadAloud";
import { Recorder } from "../ui/Recorder";
import { StepTitle } from "../ui/StepTitle";
import { CheckWords } from "./CheckWords";
import { ConversationReview } from "./ConversationReview";
import { PartnerSettings } from "./PartnerSettings";
import { names, type Options, providers, usesText } from "./partners";
import type { Scenario } from "./scenes";
import { useConversation } from "./useConversation";

export function Conversation({
  scenario,
  settings,
  update,
  onExit,
}: Options & {
  scenario: Scenario;
  onExit: () => void;
}) {
  const { phase, setup, answers, cost, start, recorded, type, edit, discard, end, mute } =
    useConversation(scenario.scene);
  const [mic, recording] = useState(false);
  const [device, select] = useState(settings.device);
  const [error, report] = useState("");
  const partner = settings.partner;
  const hosted = partner.provider !== "off" && partner.provider !== "local";
  const hasAnswers = answers.length > 0;
  const ready = phase.kind === "ready";
  const speaking = phase.kind === "partner";
  const closing = phase.kind === "closing";
  const editing = phase.kind === "edit";
  const checking = phase.kind === "checking";
  const name = partner.provider === "off" ? "" : providers[partner.provider];

  async function close(quit = false) {
    stopSpeaking();
    await audio.clear(quit);
    onExit();
  }
  function finish() {
    if (hasAnswers) void end("review");
    else void close().catch((e) => report(explain(e)));
  }
  if (phase.kind === "review")
    return (
      <ConversationReview
        responses={answers}
        scenario={scenario}
        settings={settings}
        close={close}
      />
    );

  return (
    <div className="session conversation">
      <PracticeBar
        busy={mic || closing || checking}
        hasAnswers={hasAnswers || editing}
        close={close}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {phase.kind === "setup" ? (
        <main className="page conversation-start">
          <StepTitle>{scenario.title}</StepTitle>
          <p dir="auto">{scenario.scene.situation}</p>
          <dl className="conversation-scene">
            <dt>Listener</dt>
            <dd dir="auto">{scenario.scene.listener}</dd>
            <dt>Your goal</dt>
            <dd dir="auto">{scenario.scene.goal}</dd>
          </dl>
          {hasAnswers && (
            <p role="status">
              Starting again shares only this scene. Your earlier answers stay available for review.
            </p>
          )}
          <PartnerSettings settings={settings} update={update} start={start} />
          {hasAnswers && (
            <button className="quiet" type="button" onClick={finish}>
              Review my answers
            </button>
          )}
        </main>
      ) : editing ? (
        <CheckWords answer={phase.answer} note={phase.note} submit={edit} />
      ) : (
        <main className="focus" aria-label={scenario.title}>
          {setup && (
            <p className="subject">
              <bdi>
                {name} · {names[setup.model]}
              </bdi>
            </p>
          )}
          {closing && <p role="status">Ending conversation…</p>}
          {speaking && (
            <>
              <p role="status">
                {phase.speaking ? "Partner speaking…" : "Waiting for your partner…"}
              </p>
              {phase.line && (
                <p className="spoken-line" dir="auto">
                  {phase.line}
                </p>
              )}
              <button type="button" className="secondary" onClick={() => void end("setup")}>
                <Square />
                Stop reply
              </button>
              <p className="hint">Stopping ends this conversation.</p>
            </>
          )}
          {checking && (
            <>
              <p role="status">Checking your recording…</p>
              <button type="button" className="quiet" onClick={() => void discard()}>
                Discard recording
              </button>
            </>
          )}
          {phase.kind === "failed" && (
            <>
              <StepTitle>Conversation ended</StepTitle>
              <p role="alert">{phase.error}</p>
              {hosted && (
                <p className="hint">
                  The request may have reached {name}. Check usage before trying again.
                </p>
              )}
              <button type="button" className="primary" onClick={() => void end("setup")}>
                Set up a new conversation
              </button>
            </>
          )}
          {ready && setup && (
            <>
              <StepTitle>
                {phase.waiting ? "Continue when you’re ready" : phase.line || "Your turn"}
              </StepTitle>
              {phase.error && <p role="alert">{phase.error}</p>}
              {phase.textOnly && (
                <p role="status">
                  Your partner sent text without audio. You can use an installed voice to read it.
                </p>
              )}
              <Recorder
                device={device}
                selectDevice={select}
                turn={{ ...partner, reviewWords: usesText(setup.model) }}
                onActive={(active) => {
                  if (active) mute();
                  recording(active);
                }}
                onTake={recorded}
                checkInput={!!phase.error}
                english={settings.english && settings.captions && setup.language === "English"}
              >
                <div className="actions conversation-actions">
                  {(setup.voice === "system" || phase.textOnly) && (
                    <ReadAloud
                      text={phase.line}
                      rate={setup.speed}
                      voice={settings.voice}
                      automatic={phase.auto}
                    />
                  )}
                  <button type="button" className="quiet" onClick={type}>
                    <Pencil />
                    Type a reply
                  </button>
                </div>
                <div className="actions conversation-actions">
                  <button type="button" className="quiet" onClick={() => void end("setup")}>
                    Change partner
                  </button>
                  <button type="button" className="quiet" onClick={finish}>
                    End conversation
                  </button>
                </div>
              </Recorder>
            </>
          )}
          {(speaking || phase.kind === "failed") && (
            <button type="button" className="quiet" onClick={finish}>
              End conversation
            </button>
          )}
          {ready && answers.length === 6 && (
            <p className="hint">Only your last six answers stay available for review.</p>
          )}
          {ready && hosted && cost !== null && cost > 0 && (
            <p className="hint">
              Estimated API cost <bdi>US${format.dollars(cost)}</bdi>
            </p>
          )}
        </main>
      )}
    </div>
  );
}
