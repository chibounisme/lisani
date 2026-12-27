import { useEffect, useState } from "react";
import { day } from "./totals";

export function useLocalDay() {
  const [today, change] = useState(() => day(Date.now()));
  useEffect(() => {
    let timer: number;
    function refresh() {
      const now = Date.now();
      change(day(now));
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, day(now, 1) - now);
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return today;
}
