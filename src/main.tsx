import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { LanguageProvider } from "./i18n/LanguageProvider";
import { shell } from "./i18n/shell";
import { preferences } from "./preferences";
import { App } from "./shell/App";
import { Button } from "./ui/Button";
import { useAppearance } from "./ui/useAppearance";
import { WindowDrag } from "./ui/WindowDrag";
import "./styles.css";
import { mac } from "./platform";

async function setupStatus() {
  if (!isTauri()) return false;
  return invoke<boolean>("onboarding_complete").catch(() => undefined);
}

function Startup({ initial }: { initial?: boolean }) {
  const [complete, setComplete] = useState(initial);
  const [checking, check] = useState(false);
  if (complete !== undefined) return <App complete={complete} />;
  async function retry() {
    check(true);
    setComplete(await setupStatus());
    check(false);
  }
  return <StartupError checking={checking} retry={retry} />;
}

function StartupError({ checking, retry }: { checking: boolean; retry: () => void }) {
  const [{ appLanguage, theme }] = useState(preferences);
  useAppearance(theme);
  const copy = shell[appLanguage];
  return (
    <LanguageProvider language={appLanguage}>
      <div className="shell onboarding">
        <WindowDrag />
        <main className="content">
          <div className="welcome">
            <h1>{copy.openError}</h1>
            <Button variant="primary" disabled={checking} onClick={retry}>
              {copy.retryOpen}
            </Button>
          </div>
        </main>
      </div>
    </LanguageProvider>
  );
}

if (!isTauri() || getCurrentWebview().label === "main") {
  document.documentElement.toggleAttribute("data-glass", mac);
  document.documentElement.toggleAttribute("data-mac", mac);
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing application root");
  const complete = await setupStatus();
  createRoot(root).render(
    <StrictMode>
      <Startup initial={complete} />
    </StrictMode>,
  );
}
