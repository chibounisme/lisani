import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./shell/App";
import "./styles.css";
import { mac } from "./platform";

if (!isTauri() || getCurrentWebview().label === "main") {
  document.documentElement.toggleAttribute("data-glass", mac);
  document.documentElement.toggleAttribute("data-mac", mac);
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing application root");
  const complete = isTauri() && (await invoke<boolean>("onboarding_complete"));
  createRoot(root).render(
    <StrictMode>
      <App complete={complete} />
    </StrictMode>,
  );
}
