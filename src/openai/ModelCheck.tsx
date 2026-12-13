import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { failure } from "./client";

export function ModelCheck({ revision }: { revision: number }) {
  const [purpose, select] = useState("coach");
  const [pending, setPending] = useState(false);
  const [message, report] = useState("");
  const [error, fail] = useState("");
  async function check() {
    if (pending) return;
    setPending(true);
    report("");
    fail("");
    try {
      await invoke("check_openai_model", { revision, purpose, confirmed: true });
      report("Model found. Billing and permission to send requests are untested.");
    } catch (err) {
      fail(failure(err));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="openai-check">
      <p>Check the selected model with OpenAI. This sends your key and no practice data.</p>
      <div className="actions">
        <select
          aria-label="Model to check"
          disabled={pending}
          value={purpose}
          onChange={(event) => {
            select(event.target.value);
            report("");
            fail("");
          }}
        >
          <option value="coach">Coaching · gpt-6-luna</option>
          <option value="transcribe">Transcription · gpt-transcribe</option>
        </select>
        <button type="button" className="secondary" onClick={check} disabled={pending}>
          {pending ? "Checking…" : "Check model"}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
