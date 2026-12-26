import { useEffect, useState } from "react";
import { audio } from "../desktop";
import { useI18n } from "../i18n/useI18n";
import { drainWrites } from "../records/archive";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

const words = {
  en: {
    saving: "Saving your changes…",
    failed: "Some changes haven’t been saved",
    help: "Stay in Lisani and try saving again, or quit and lose the unsaved changes.",
    leave: "Quit without saving",
  },
  ar: {
    saving: "جارٍ حفظ تغييراتك…",
    failed: "تعذّر حفظ بعض التغييرات",
    help: "ابقَ في لساني وحاول الحفظ مجدّدًا، أو اخرج وستفقد التغييرات التي لم تُحفظ.",
    leave: "الخروج دون حفظ",
  },
};

export function SaveBeforeQuit({ stay }: { stay: () => void }) {
  const { language, actions } = useI18n();
  const copy = words[language];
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
