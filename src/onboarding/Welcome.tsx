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

export type Profile = { name: string; gender: string };

type Props = {
  profile: Profile;
  change: (profile: Profile) => void;
  next: () => void;
};

export function ProfileForm({ profile, change, next }: Props) {
  const { language, actions, fieldDirection } = useI18n();
  const copy = onboarding[language];
  const name = profile.name.trim();
  const secret = containsKey(name);
  const valid = name && !secret && profile.gender;
  return (
    <>
      <PageHeader step title={copy.profile} />
      <form
        className="intro-form profile-form"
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
          dir={fieldDirection(profile.name)}
          autoComplete="off"
          spellCheck={false}
          required
          maxLength={60}
          value={profile.name}
          onChange={(event) => change({ ...profile, name: event.target.value })}
        />
        {secret && <p role="alert">{copy.secret}</p>}
        <select
          className="intro-field"
          aria-label={copy.gender}
          name="gender"
          required
          value={profile.gender}
          onChange={(event) => change({ ...profile, gender: event.target.value })}
        >
          <option value="" disabled>
            {copy.gender}
          </option>
          <option value="woman">{copy.woman}</option>
          <option value="man">{copy.man}</option>
          <option value="nonbinary">{copy.nonbinary}</option>
          <option value="other">{copy.other}</option>
          <option value="undisclosed">{copy.undisclosed}</option>
        </select>
        <button type="submit" className="intro-next" disabled={!valid}>
          {actions.continue} <ArrowRight />
        </button>
      </form>
    </>
  );
}
