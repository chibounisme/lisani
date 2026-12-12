import { useEffect, useRef, useState } from "react";
import { failure } from "./client";

export function useRequest(report: (error: string) => void) {
  const [pending, wait] = useState(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  async function request<T>(
    work: (signal: AbortSignal) => Promise<T>,
    accept: (result: T) => void,
  ) {
    if (active.current) return;
    const attempt = new AbortController();
    active.current = attempt;
    wait(true);
    try {
      const result = await work(attempt.signal);
      if (!attempt.signal.aborted) accept(result);
    } catch (error) {
      if (!attempt.signal.aborted) report(failure(error));
    } finally {
      active.current = null;
      wait(false);
    }
  }

  // A sent request can still be billed. Keep its button disabled until the native call returns.
  return { pending, request, stopWaiting: () => active.current?.abort() };
}
