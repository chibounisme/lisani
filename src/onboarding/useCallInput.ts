import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { audio, explain } from "../desktop";
import { useMicrophoneSetup } from "../ui/MicrophoneSetup";

export function useCallInput(device: string | null, enabled: boolean) {
  const access = useMicrophoneSetup(device, enabled);
  const { current, fallback } = access.devices;
  const input = device ? current : fallback;
  const [checked, confirm] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  const pending = useRef<string>(null);

  const cancel = useCallback(() => {
    const id = pending.current;
    pending.current = null;
    if (id) void audio.cancelInputCheck(id).catch(explain);
  }, []);

  const inputId = enabled && access.ready ? input?.id : undefined;
  useLayoutEffect(() => {
    if (!inputId || inputId !== checked) confirm(undefined);
    setBusy(false);
    return cancel;
  }, [inputId, checked, cancel]);

  async function verify() {
    if (pending.current || !inputId) return;
    const id = crypto.randomUUID();
    pending.current = id;
    setBusy(true);
    report("");
    try {
      const verified = await audio.verifyInput(device, id);
      if (pending.current !== id) return;
      if (verified !== inputId) throw "Your microphone changed. Check the input again.";
      confirm(verified);
      return true;
    } catch (cause) {
      if (pending.current === id) {
        confirm(undefined);
        report(explain(cause));
        access.refresh();
        void access.devices.refresh();
        return false;
      }
    } finally {
      if (pending.current === id) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  const verified = !!checked && checked === inputId;
  return {
    access,
    error,
    verify,
    cancel: () => {
      cancel();
      setBusy(false);
      report("");
    },
    ready: access.ready && (access.status === "granted" || verified),
    verification: { checked: verified, check: verify, busy },
  };
}
