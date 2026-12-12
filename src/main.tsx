import { AudioLines, Clock3, ShieldCheck } from "lucide-react";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { daily } from "./practice/exercises";
import { Session } from "./practice/Session";
import { Soundscape } from "./ui/Soundscape";
import "./styles.css";

function App() {
  const [practising, setPractising] = useState(false);
  if (practising) return <Session exercise={daily} onExit={() => setPractising(false)} />;
  return (
    <>
      <header className="toolbar" data-tauri-drag-region="">
        <strong>Lisani</strong>
        <span>
          <ShieldCheck /> On this Mac
        </span>
      </header>
      <main className="page">
        <h1>Today</h1>
        <section className="hero">
          <Soundscape />
          <div className="hero-copy">
            <p className="kicker">Daily practice</p>
            <h2>{daily.title}</h2>
            <p>{daily.intro}</p>
            <div className="actions">
              <button type="button" className="primary" onClick={() => setPractising(true)}>
                <AudioLines />
                Start practice
              </button>
              <span className="duration">
                <Clock3 />
                5–10 min
              </span>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
