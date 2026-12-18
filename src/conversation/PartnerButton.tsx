import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Popover } from "../ui/Popover";
import { PartnerPicker } from "./PartnerSettings";
import { providers } from "./partners";
import type { PartnerSetup } from "./usePartnerSetup";

type Props = {
  partner: PartnerSetup;
  open: boolean;
  toggle: (value: boolean) => void;
};

export function PartnerButton({ partner, open, toggle }: Props) {
  const { provider } = partner;
  return (
    <Popover
      className="quiet partner-button"
      title="Conversation partner"
      open={open}
      toggle={toggle}
      trigger={
        <>
          <SlidersHorizontal />
          {provider === "off" ? "Set up AI partner" : providers[provider]}
          <ChevronDown />
        </>
      }
    >
      <PartnerPicker partner={partner} />
    </Popover>
  );
}
