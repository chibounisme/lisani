import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BreathWindow } from "./breath/BreathWindow";
import { Indicator } from "./dictation/Indicator";
import { App } from "./shell/App";
import "./styles.css";
import { mac } from "./platform";

const label = isTauri() ? getCurrentWebview().label : "main";
document.documentElement.toggleAttribute("data-glass", mac);
document.documentElement.toggleAttribute("data-mac", mac && label === "main");

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
createRoot(root).render(
  <StrictMode>
    {label === "indicator" ? <Indicator /> : label === "breath" ? <BreathWindow /> : <App />}
  </StrictMode>,
);
