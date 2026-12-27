import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { keys, pageKeys } from "../platform";

export function Shortcuts() {
  const { language, pages, navigation } = useI18n();
  const copy = shell[language];
  const destinations = Object.entries(pages).map(([id, label]) => [
    label,
    `${keys.modifier} ${pageKeys[id as keyof typeof pages]}`,
  ]);
  const actions = [
    [navigation.newRehearsal, keys.practice],
    [copy.record, keys.record],
    [copy.pauseBreath, copy.space],
    [copy.escape, keys.escape],
    [copy.sidebar, keys.sidebar],
    [copy.help, `${keys.modifier} ${pageKeys.help}`],
  ];

  return (
    <section className="shortcuts" aria-labelledby="help-shortcuts">
      <h2 id="help-shortcuts" tabIndex={-1}>
        {copy.shortcuts}
      </h2>
      <div className="shortcut-lists">
        {Object.entries({ destinations, actions }).map(([name, group]) => (
          <dl className="settings-group m-0" key={name}>
            {group.map(([label, shortcut]) => (
              <div key={label} className="setting">
                <dt>{label}</dt>
                <dd>
                  <kbd>{shortcut}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    </section>
  );
}
