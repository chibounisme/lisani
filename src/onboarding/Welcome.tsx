import type { ReactNode } from "react";
import { containsKey } from "../conversation/api";
import { onboarding } from "../i18n/Onboarding";
import { useI18n } from "../i18n/useI18n";
import { AppLogo } from "../ui/AppLogo";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";

export function Welcome({ next, children }: { next: () => void; children: ReactNode }) {
  const copy = onboarding[useI18n().language];
  return (
    <div className="welcome">
      <AppLogo />
      <PageHeader step title={copy.welcome} />
      {children}
      <Button variant="primary" onClick={next}>
        {copy.getStarted}
      </Button>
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
        <Button type="submit" variant="primary" disabled={!valid}>
          {actions.continue}
        </Button>
      </form>
    </>
  );
}
