import type { PlatformSnapshot } from "./types";

export interface DemoStep {
  title: string;
  detail: string;
  snapshot: PlatformSnapshot;
}

/** TBC → incoming stock hint → platform allocated (staff, unconfirmed) → platform changed. */
export const DEMO_STEPS: DemoStep[] = [
  {
    title: "TBC",
    detail: "Nothing on the public board yet.",
    snapshot: { platform: null, confidence: "none", hintKey: null },
  },
  {
    title: "Incoming stock hint",
    detail: "Staff association: formed from 1A23 off Leeds. Likely platform 8.",
    snapshot: { platform: "8", confidence: "incoming-stock", hintKey: "linked-from:1A23" },
  },
  {
    title: "Platform allocated",
    detail: "Staff Version has platform 8, still marked unconfirmed.",
    snapshot: { platform: "8", confidence: "advisory", hintKey: "linked-from:1A23" },
  },
  {
    title: "Platform changed",
    detail: "Public board now shows platform 5.",
    snapshot: { platform: "5", confidence: "confirmed", hintKey: null },
  },
];

export const DEMO_SERVICE_ID = "mock-kgx-edin";
export const DEMO_CRS = "KGX";
export const DEMO_COACH = "H";
