import { invoke } from "@tauri-apps/api/core";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { explain } from "../desktop";
import type { Hosted } from "./partners";

type Page =
  | Hosted
  | `${Hosted}Usage`
  | "localLicense"
  | "geminiTerms"
  | "ollama"
  | "ollamaPrivacy"
  | "pocket"
  | "kokoro";

export function ProviderLink({ page, children }: { page: Page; children: string }) {
  const [error, report] = useState("");
  return (
    <>
      <button
        type="button"
        className="link"
        onClick={() => {
          report("");
          invoke("open_provider_page", { page }).catch((cause) => report(explain(cause)));
        }}
      >
        {children} <ExternalLink />
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
