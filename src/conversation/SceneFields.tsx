import { type Ref, useId } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import type { Scene } from "./api";
import { listenerLimit, sceneIssue, situationLimit } from "./scenes";

export function SituationField({
  value,
  change,
  ref,
}: {
  value: string;
  change: (text: string) => void;
  ref?: Ref<HTMLTextAreaElement>;
}) {
  const { rehearsal, fieldDirection } = useI18n();
  return (
    <textarea
      ref={ref}
      aria-label={rehearsal.question}
      dir={fieldDirection(value)}
      rows={2}
      maxLength={situationLimit}
      required
      value={value}
      placeholder={rehearsal.example}
      onChange={(event) => change(event.target.value)}
    />
  );
}

export function SceneFields({ scene, change }: { scene: Scene; change: (scene: Scene) => void }) {
  const { language, fieldDirection } = useI18n();
  const copy = callMessages[language];
  const hint = useId();
  const issue = sceneIssue(scene);
  const error = issue === "onePerson" && !scene.listener.trim() ? undefined : issue;
  return (
    <div className="scene-fields">
      <label className="grid gap-2 text-control font-medium">
        {copy.listener}
        <input
          type="text"
          required
          maxLength={listenerLimit}
          autoComplete="off"
          dir={fieldDirection(scene.listener)}
          value={scene.listener}
          aria-describedby={hint}
          aria-invalid={error === "onePerson" || undefined}
          placeholder={copy.personHint}
          onChange={(e) => change({ ...scene, listener: e.target.value })}
        />
      </label>
      <p id={hint} className="hint">
        {copy.oneRole}
      </p>
      <SituationField
        value={scene.situation}
        change={(situation) => change({ ...scene, situation })}
      />
      {error && <p role="alert">{copy[error]}</p>}
    </div>
  );
}
