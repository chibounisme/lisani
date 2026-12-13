import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Dialog } from "../ui/Dialog";
import { PartnerSettings } from "./PartnerSettings";
import { type Options, providers } from "./partners";

export function PartnerButton(props: Options) {
  const [open, show] = useState(false);
  const provider = props.settings.partner.provider;
  return (
    <>
      <button
        type="button"
        className="quiet partner-button"
        aria-haspopup="dialog"
        onClick={() => show(true)}
      >
        <SlidersHorizontal />
        {provider === "off" ? "Set up AI conversations" : `Partner · ${providers[provider]}`}
      </button>
      {open && (
        <Dialog title="Conversation partner" onClose={() => show(false)}>
          <PartnerSettings {...props} />
          <div className="actions">
            <button type="button" className="secondary" onClick={() => show(false)}>
              Done
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
