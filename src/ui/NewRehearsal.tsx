import { ArrowRight } from "lucide-react";
import { navigation } from "../i18n/messages";

export function NewRehearsal({ open }: { open: () => void }) {
  return (
    <button
      type="button"
      className="primary prominent"
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        open();
      }}
    >
      {navigation.newRehearsal} <ArrowRight />
    </button>
  );
}
