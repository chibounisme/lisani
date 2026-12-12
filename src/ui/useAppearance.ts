import { useLayoutEffect } from "react";
import type { Preferences } from "../preferences";

export function useAppearance({ theme, largeText }: Pick<Preferences, "theme" | "largeText">) {
  useLayoutEffect(() => {
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const root = document.documentElement;
      root.dataset.theme = theme === "system" ? (dark.matches ? "dark" : "light") : theme;
      root.classList.toggle("large", largeText);
    };
    apply();
    dark.addEventListener("change", apply);
    return () => dark.removeEventListener("change", apply);
  }, [theme, largeText]);
}
