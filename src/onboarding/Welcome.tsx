import type { ReactNode } from "react";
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
