import { invoke } from "@tauri-apps/api/core";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { explain as errorText } from "../desktop";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";

type Page = "openai" | "openaiUsage" | "openaiPricing";

export function ProviderLink({ page, children }: { page: Page; children: string }) {
  const { explain } = useI18n();
  const [error, report] = useState("");
  return (
    <>
      <Button
        variant="link"
        onClick={() => {
          report("");
          invoke("open_provider_page", { page }).catch((cause) => report(errorText(cause)));
        }}
      >
        {children} <ExternalLink />
      </Button>
      {error && <span role="alert">{explain(error)}</span>}
    </>
  );
}
