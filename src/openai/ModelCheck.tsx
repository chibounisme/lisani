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
      report(
        "OpenAI returned the model details. Billing and permission to use it are still untested.",
      );
    } catch (err) {
      fail(failure(err));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="openai-check">
      <h3>Optional model check</h3>
      <p>
        Send your key and the selected model name to OpenAI. This lookup uses no practice data or
        paid generation. A restricted key can work even if the lookup fails.
      </p>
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
