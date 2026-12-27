import { useEffect, useState } from "react";
import { audio } from "../desktop";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { drainWrites } from "../records/archive";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

export function SaveBeforeQuit({ stay }: { stay: () => void }) {
  const { language, actions } = useI18n();
  const copy = shell[language].quitChanges;
  const [failed, fail] = useState(false);
  const [waiting, show] = useState(false);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => show(true), 350);
    void drainWrites()
      .then(() => (active ? audio.clear(true) : undefined))
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  if (!failed && !waiting) return null;
  return (
    <Dialog title={failed ? copy.failed : copy.saving} onClose={stay}>
      {failed && <p>{copy.help}</p>}
      <div className="actions">
        <Button onClick={stay}>{actions.cancel}</Button>
        {failed && (
          <Button variant="danger" onClick={() => audio.clear(true).catch(stay)}>
            {copy.leave}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
