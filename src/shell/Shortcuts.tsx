import { mac, recordKeys } from "../platform";
import { Dialog } from "../ui/Dialog";

const shortcuts = [
  ["Start or finish recording", recordKeys],
  ["New practice", mac ? "⌘ N" : "Ctrl N"],
  ["New rehearsal", mac ? "⇧ ⌘ N" : "Ctrl Shift N"],
  ["Today, Practice, Progress", mac ? "⌘ 1, 2, 3" : "Ctrl 1, 2, 3"],
  ["Toggle sidebar", mac ? "⌃ ⌘ S" : "Ctrl Shift S"],
  ["Settings", mac ? "⌘ ," : "Ctrl ,"],
  ["Keyboard shortcuts", mac ? "⌘ /" : "Ctrl /"],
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
