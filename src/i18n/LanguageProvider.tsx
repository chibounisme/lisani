import { type PropsWithChildren, useLayoutEffect } from "react";
import { directions, type Language } from "./languages";
import { shell } from "./shell";
import { AppLanguage } from "./useI18n";

export function LanguageProvider({
  language,
  children,
}: PropsWithChildren<{ language: Language }>) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = directions[language];
    document.title = shell[language].appName;
  }, [language]);
  return <AppLanguage value={language}>{children}</AppLanguage>;
}
