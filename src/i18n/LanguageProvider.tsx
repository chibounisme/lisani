import { type PropsWithChildren, useLayoutEffect } from "react";
import type { Language } from "./messages";
import { AppLanguage } from "./useI18n";

export function LanguageProvider({
  language,
  children,
}: PropsWithChildren<{ language: Language }>) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);
  return <AppLanguage value={language}>{children}</AppLanguage>;
}
