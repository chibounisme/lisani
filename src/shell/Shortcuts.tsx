import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { mac, recordKeys } from "../platform";

export function Shortcuts() {
  const { language, pages, navigation } = useI18n();
  const copy = shell[language];
  const shortcuts = [
    [copy.record, recordKeys],
    [copy.discard, "Esc"],
    [navigation.newRehearsal, mac ? "⌘ N" : "Ctrl N"],
    [copy.destinations, mac ? "⌘ 1, 3, 4" : "Ctrl 1, 3, 4"],
    [copy.sidebar, mac ? "⌃ ⌘ S" : "Ctrl Shift S"],
    [pages.settings, mac ? "⌘ ," : "Ctrl ,"],
    [copy.shortcuts, mac ? "⌘ /" : "Ctrl /"],
    [copy.escape, "Esc"],
  ];

  return (
    <dl className="settings-group shortcuts surface m-0">
      {shortcuts.map(([label, keys]) => (
        <div key={label} className="setting">
          <dt>{label}</dt>
          <dd>
            <kbd>{keys}</kbd>
          </dd>
        </div>
      ))}
    </dl>
  );
}
