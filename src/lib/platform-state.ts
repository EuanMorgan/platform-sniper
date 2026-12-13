import type { PlatformAlert, PlatformConfidence, PlatformSnapshot } from "./types";

const RANK: Record<PlatformConfidence, number> = {
  none: 0,
  "incoming-stock": 1,
  advisory: 2,
  confirmed: 3,
};

export function confidenceLabel(confidence: PlatformConfidence): string {
  switch (confidence) {
    case "confirmed":
      return "Confirmed";
    case "advisory":
      return "Advisory / Unconfirmed";
    case "incoming-stock":
      return "Incoming stock hint";
    case "none":
      return "TBC";
  }
}

/**
 * Compare two platform observations.
 * Alerts when a platform appears, a staff/incoming signal is upgraded to confirmed,
 * or the platform number changes. An identical repeat returns null.
 * A downgrade or a platform disappearing does not alert.
 */
export function detectPlatformTransition(
  previous: PlatformSnapshot,
  next: PlatformSnapshot,
): PlatformAlert | null {
  const samePlatform = previous.platform === next.platform;
  const sameConfidence = previous.confidence === next.confidence;
  const sameHint = (previous.hintKey ?? null) === (next.hintKey ?? null);
  if (samePlatform && sameConfidence && sameHint) return null;

  const platformChanged = Boolean(previous.platform && next.platform && previous.platform !== next.platform);
  const platformAppeared = Boolean(!previous.platform && next.platform);
  const confidenceUp = RANK[next.confidence] > RANK[previous.confidence];
  const hintChanged = Boolean(next.hintKey && (previous.hintKey ?? null) !== next.hintKey);

  if (!platformChanged && !platformAppeared && !confidenceUp && !hintChanged) return null;

  let kind: PlatformAlert["kind"];
  if (platformChanged) kind = "changed";
  else if (platformAppeared && next.confidence === "incoming-stock") kind = "incoming-hint";
  else if (platformAppeared) kind = "allocated";
  else if (next.confidence === "confirmed" && previous.confidence !== "confirmed" && next.platform) {
    kind = "confirmed";
  } else if (next.confidence === "incoming-stock" && (hintChanged || confidenceUp)) kind = "incoming-hint";
  else if (confidenceUp && next.platform) kind = "allocated";
  else if (hintChanged && !next.platform) kind = "incoming-hint";
  else return null;

  return {
    kind,
    platform: next.platform,
    previousPlatform: previous.platform,
    confidence: next.confidence,
    message: alertMessage(kind, previous, next),
  };
}

function alertMessage(
  kind: PlatformAlert["kind"],
  previous: PlatformSnapshot,
  next: PlatformSnapshot,
): string {
  switch (kind) {
    case "incoming-hint":
      return next.platform
        ? `Incoming stock hint: platform ${next.platform}`
        : "Incoming stock hint — platform still TBC";
    case "allocated":
      return `Platform ${next.platform ?? "unknown"} allocated (${confidenceLabel(next.confidence)})`;
    case "confirmed":
      return `Platform ${next.platform ?? "unknown"} confirmed`;
    case "changed":
      return `Platform changed from ${previous.platform ?? "TBC"} to ${next.platform ?? "TBC"}`;
  }
}

export function snapshotOf(service: {
  platform: string | null;
  confidence: PlatformConfidence;
  hintKey: string | null;
}): PlatformSnapshot {
  return {
    platform: service.platform,
    confidence: service.confidence,
    hintKey: service.hintKey,
  };
}
