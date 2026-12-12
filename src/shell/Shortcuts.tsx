import { Dialog } from "../ui/Dialog";

const shortcuts = [
  ["Start or finish recording", "⌘ Return"],
  ["New practice", "⌘ N"],
  ["New rehearsal", "⇧ ⌘ N"],
  ["Today, Practice, Progress", "⌘ 1, 2, 3"],
  ["Toggle sidebar", "⌃ ⌘ S"],
  ["Settings", "⌘ ,"],
  ["Keyboard shortcuts", "⌘ /"],
  ["Close a dialog or end practice", "Esc"],
];

export function Shortcuts({ close }: { close: () => void }) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={close}>
      <dl className="shortcuts">
        {shortcuts.map(([label, keys]) => (
          <div key={label} className="bar">
            <dt>{label}</dt>
            <dd>{keys}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
