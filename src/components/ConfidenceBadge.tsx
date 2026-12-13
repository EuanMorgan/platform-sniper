import { confidenceLabel } from "../lib/platform-state";
import type { PlatformConfidence } from "../lib/types";

const STYLES: Record<PlatformConfidence, string> = {
  confirmed: "bg-lime text-bg",
  advisory: "bg-amber text-bg",
  "incoming-stock": "bg-ice text-bg",
  none: "bg-panel-2 text-muted border border-line",
};

export function ConfidenceBadge({ confidence }: { confidence: PlatformConfidence }) {
  return (
    <span
      data-testid="confidence"
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase ${STYLES[confidence]}`}
    >
      {confidenceLabel(confidence)}
    </span>
  );
}
