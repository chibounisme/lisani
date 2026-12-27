import {
  type CSSProperties,
  memo,
  type PointerEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { coords, move, type Position, readPosition, savePosition, snap } from "./previewPosition";

type Props = {
  canvas: RefObject<HTMLCanvasElement | null>;
  controls: RefObject<HTMLDivElement | null>;
  visible: boolean;
  muted: boolean;
};

type Point = { x: number; y: number };
type Drag = { id: number; button: HTMLButtonElement; start: Point; grab: Point };
type Pointer = PointerEvent<HTMLButtonElement>;

function fraction(value: number, extent: number) {
  return Math.max(0, Math.min(1, value / Math.max(1, extent)));
}

export const CameraPreview = memo(function CameraPreview({
  canvas,
  controls,
  visible,
  muted,
}: Props) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const [position, dock] = useState(readPosition);
  const [floating, float] = useState<Point>();
  const preview = useRef<HTMLDivElement>(null);
  const extra = useRef(0);
  const drag = useRef<Drag | undefined>(undefined);
  const dragged = useRef(false);
  const { x, y } = floating ?? coords(position);
  const side = !!floating || position.edge === "right" || position.edge === "left";

  useLayoutEffect(() => {
    const tile = preview.current;
    const stage = tile?.parentElement;
    const footer = controls.current;
    if (!tile || !stage || !footer) return;
    const measure = () => {
      const area = stage.getBoundingClientRect();
      const bar = footer.getBoundingClientRect();
      const { width, height } = tile.getBoundingClientRect();
      const clearance = Math.min(bar.left - area.left, area.right - bar.right);
      extra.current = clearance >= width + 8 ? Math.max(0, bar.bottom - area.bottom) : 0;
      tile.style.setProperty("--side-travel", `${extra.current}px`);
      stage.style.setProperty("--camera-height", `${height}px`);
    };
    const resize = new ResizeObserver(measure);
    for (const node of [tile, stage, footer]) resize.observe(node);
    measure();
    return () => {
      resize.disconnect();
      stage.style.removeProperty("--camera-height");
    };
  }, [controls]);

  const cancel = useCallback((event?: Pointer) => {
    const gesture = drag.current;
    if (!gesture || (event && event.pointerId !== gesture.id)) return;
    const { button, id } = gesture;
    drag.current = undefined;
    dragged.current = true;
    float(undefined);
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
  }, []);

  useLayoutEffect(() => {
    if (muted) cancel();
    const defocus = () => cancel();
    window.addEventListener("blur", defocus);
    return () => window.removeEventListener("blur", defocus);
  }, [muted, cancel]);

  function place(next: Position) {
    if (next.edge === position.edge && next.offset === position.offset) return;
    dock(next);
    savePosition(next);
  }

  function grab(event: Pointer) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    const { clientX, clientY, pointerId, currentTarget } = event;
    const rect = currentTarget.getBoundingClientRect();
    currentTarget.setPointerCapture(pointerId);
    dragged.current = false;
    drag.current = {
      id: pointerId,
      button: currentTarget,
      start: { x: clientX, y: clientY },
      grab: { x: clientX - rect.left, y: clientY - rect.top },
    };
  }

  function follow(event: Pointer, release = false) {
    const gesture = drag.current;
    if (gesture?.id !== event.pointerId) return;
    const { start, grab } = gesture;
    const { clientX, clientY } = event;
    if (!dragged.current && Math.hypot(clientX - start.x, clientY - start.y) < 4) return;
    const stage = preview.current?.parentElement?.getBoundingClientRect();
    if (!stage) return;
    dragged.current = true;
    const rect = event.currentTarget.getBoundingClientRect();
    const width = stage.width - rect.width;
    const height = stage.height - rect.height;
    const left = clientX - stage.left - grab.x;
    const top = clientY - stage.top - grab.y;
    if (release) place(snap(left, top, width, height, extra.current));
    else float({ x: fraction(left, width), y: fraction(top, height + extra.current) });
  }

  return (
    <div
      ref={preview}
      className="camera-preview"
      data-edge={position.edge}
      data-dragging={!!floating}
      style={{ "--preview-x": x, "--preview-y": y, "--side-y": side ? y : 0 } as CSSProperties}
    >
      <canvas
        width={640}
        height={480}
        ref={canvas}
        role="img"
        aria-label={copy.selfView}
        hidden={!visible || muted}
      />
      {(!visible || muted) && (
        <p role="status">{muted ? copy.cameraPaused : copy.cameraStarting}</p>
      )}
      <Button
        variant="plain"
        className="camera-move"
        aria-label={copy.movePreview}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
        title={copy.movePreviewHint}
        onPointerDown={grab}
        onPointerMove={(event) => follow(event)}
        onPointerUp={(event) => {
          if (drag.current?.id !== event.pointerId) return;
          follow(event, true);
          drag.current = undefined;
          float(undefined);
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onClick={(event) => {
          if (!event.detail || !dragged.current) place(move(position));
        }}
        onKeyDown={(event) => {
          if (drag.current || event.altKey || event.ctrlKey || event.metaKey) return;
          const next = move(position, event.key);
          if (!next) return;
          event.preventDefault();
          place(next);
        }}
      />
    </div>
  );
});
