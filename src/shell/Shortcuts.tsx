import { mac, recordKeys } from "../platform";

const shortcuts = [
  ["Start or finish recording", recordKeys],
  ["Discard current recording", "Esc"],
  ["New rehearsal", mac ? "⌘ N" : "Ctrl N"],
  ["Today, Practice, Progress, Usage", mac ? "⌘ 1, 2, 3, 4" : "Ctrl 1, 2, 3, 4"],
  ["Toggle sidebar", mac ? "⌃ ⌘ S" : "Ctrl Shift S"],
  ["Settings", mac ? "⌘ ," : "Ctrl ,"],
  ["Keyboard shortcuts", mac ? "⌘ /" : "Ctrl /"],
  ["Go back, cancel or end practice", "Esc"],
];

export function Shortcuts() {
  return (
    <dl className="shortcuts surface m-0 px-5 py-3">
      {shortcuts.map(([label, keys]) => (
        <div key={label} className="bar">
          <dt>{label}</dt>
          <dd>
            <kbd>{keys}</kbd>
          </dd>
        </div>
      ))}
    </dl>
  );
}
