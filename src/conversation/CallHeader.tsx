import { useEffect, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import type { useCallCamera } from "./useCallCamera";

type Props = {
  title: string;
  camera: Pick<ReturnType<typeof useCallCamera>, "enabled" | "visible" | "canvas">;
  paused: boolean;
};

export function CallHeader({ title, camera, paused }: Props) {
  const { format, language } = useI18n();
  const copy = callMessages[language];
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const id = setInterval(() => setElapsed(performance.now() - start), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <header className="call-header">
      {camera.enabled && (
        <div className="camera-preview">
          <canvas
            ref={camera.canvas}
            width={320}
            height={240}
            role="img"
            aria-label={copy.selfView}
            hidden={!camera.visible || paused}
          />
          {(paused || !camera.visible) && (
            <p role="status">{paused ? copy.cameraPaused : copy.cameraStarting}</p>
          )}
        </div>
      )}
      <strong dir="auto">{title}</strong>
      <span dir="ltr">{format.duration(elapsed)}</span>
    </header>
  );
}
