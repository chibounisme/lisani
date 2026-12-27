import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { keys } from "../platform";

export function Shortcuts() {
  const { language, pages, navigation } = useI18n();
  const copy = shell[language];
  const shortcuts = [
    [copy.record, keys.record],
    [navigation.newRehearsal, keys.practice],
    [copy.destinations, keys.pages],
    [copy.pauseBreath, copy.space],
    [copy.sidebar, keys.sidebar],
    [pages.settings, keys.settings],
    [copy.shortcuts, keys.help],
    [copy.escape, keys.escape],
  ];

  return (
    <dl className="settings-group shortcuts surface m-0">
      {shortcuts.map(([label, shortcut]) => (
        <div key={label} className="setting">
          <dt>{label}</dt>
          <dd>
            <kbd>{shortcut}</kbd>
          </dd>
        </div>
      ))}
    </dl>
  );
}
