import { useEffect } from "react";
import type { PlatformAlert } from "../lib/types";

export function AlertFlash({ alert, onDone }: { alert: PlatformAlert; onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 1400);
    return () => window.clearTimeout(timer);
  }, [alert, onDone]);

  return (
    <div
      role="alert"
      data-testid="alert-flash"
      className="flash-in fixed inset-0 z-50 flex flex-col items-center justify-center bg-lime px-6 text-center text-bg"
    >
      <p className="text-sm font-bold tracking-[0.22em] uppercase">
        {alert.kind === "changed" ? "Platform changed" : alert.kind === "incoming-hint" ? "Stock hint" : "Platform"}
      </p>
      <p className="font-serif text-[8.5rem] leading-none font-semibold tracking-tight">
        {alert.platform ?? "TBC"}
      </p>
      <p className="mt-3 max-w-xs text-lg font-medium">{alert.message}</p>
    </div>
  );
}
