import { useI18n } from "../i18n/useI18n";
import { Button } from "./Button";
export function NewRehearsal({ open }: { open: () => void }) {
  const { navigation } = useI18n();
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
