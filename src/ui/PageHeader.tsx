import type { ReactNode } from "react";
import { StepTitle } from "./StepTitle";

type Props = { title: ReactNode; step?: boolean };

export function PageHeader({ title, step }: Props) {
  return (
    <header className="page-header">
      {step ? <StepTitle>{title}</StepTitle> : <h1 dir="auto">{title}</h1>}
    </header>
  );
}
