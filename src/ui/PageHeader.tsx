import type { ReactNode } from "react";
import { AppLogo } from "./AppLogo";
import { StepTitle } from "./StepTitle";

type Props = { title: ReactNode; step?: boolean; subtitle?: string };

export function PageHeader({ title, step, subtitle }: Props) {
  return (
    <header className="page-header grid w-full justify-items-center text-center">
      <AppLogo />
      {step ? <StepTitle>{title}</StepTitle> : <h1 dir="auto">{title}</h1>}
      {subtitle && <p dir="auto">{subtitle}</p>}
    </header>
  );
}
