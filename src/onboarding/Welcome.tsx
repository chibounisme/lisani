import { ArrowRight } from "lucide-react";
import { containsKey } from "../conversation/api";
import { onboarding } from "../i18n/Onboarding";
import { useI18n } from "../i18n/useI18n";
import { PageHeader } from "../ui/PageHeader";

export function Welcome({ next }: { next: () => void }) {
  const copy = onboarding[useI18n().language];
  return (
    <div className="welcome">
      <PageHeader step title={copy.welcome} subtitle={copy.subtitle} />
      <button type="button" className="intro-next" onClick={next}>
        {copy.getStarted} <ArrowRight />
      </button>
    </div>
  );
}

type Props = {
  name: string;
  change: (name: string) => void;
  next: () => void;
};

export function ProfileForm({ name, change, next }: Props) {
  const { language, actions, fieldDirection } = useI18n();
  const copy = onboarding[language];
  const secret = containsKey(name.trim());
  const valid = name.trim() && !secret;
  return (
    <>
      <PageHeader step title={copy.profile} />
      <form
        className="intro-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) next();
        }}
      >
        <input
          className="intro-field"
          aria-label={copy.name}
          placeholder={copy.name}
          name="name"
          type="text"
          dir={fieldDirection(name)}
          autoComplete="off"
          spellCheck={false}
          required
          maxLength={60}
          value={name}
          onChange={(event) => change(event.target.value)}
        />
        {secret && <p role="alert">{copy.secret}</p>}
        <button type="submit" className="intro-next" disabled={!valid}>
          {actions.continue} <ArrowRight />
        </button>
      </form>
    </>
  );
}
