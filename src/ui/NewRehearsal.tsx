import { ArrowRight } from "lucide-react";
import { useI18n } from "../i18n/useI18n";

export function NewRehearsal({ open }: { open: () => void }) {
  const { navigation } = useI18n();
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
