import { useI18n } from "../i18n/useI18n";
import { Button } from "./Button";
import { useOnline } from "./useOnline";
export function NewRehearsal({ open }: { open: () => void }) {
  const { navigation } = useI18n();
  if (!useOnline()) return null;
  return (
    <Button
      variant="primary"
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        open();
      }}
    >
      {navigation.newRehearsal}
    </Button>
  );
}
