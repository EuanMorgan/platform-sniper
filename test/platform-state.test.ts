import { describe, expect, it } from "vitest";
import { DEMO_STEPS } from "../src/lib/demo";
import { detectPlatformTransition } from "../src/lib/platform-state";
import type { PlatformSnapshot } from "../src/lib/types";

const none: PlatformSnapshot = { platform: null, confidence: "none", hintKey: null };
const hint: PlatformSnapshot = { platform: "8", confidence: "incoming-stock", hintKey: "linked-from:1A23" };
const advisory: PlatformSnapshot = { platform: "8", confidence: "advisory", hintKey: "linked-from:1A23" };
const confirmed: PlatformSnapshot = { platform: "8", confidence: "confirmed", hintKey: null };

describe("detectPlatformTransition", () => {
  it("alerts when a platform is allocated out of TBC", () => {
    const alert = detectPlatformTransition(none, { platform: "5", confidence: "confirmed", hintKey: null });
    expect(alert?.kind).toBe("allocated");
    expect(alert?.platform).toBe("5");
    expect(alert?.message).toContain("5");
  });

  it("alerts when an advisory platform is confirmed", () => {
    const alert = detectPlatformTransition(advisory, confirmed);
    expect(alert?.kind).toBe("confirmed");
    expect(alert?.platform).toBe("8");
    expect(alert?.previousPlatform).toBe("8");
  });

  it("alerts when the platform number changes", () => {
    const alert = detectPlatformTransition(confirmed, { platform: "5", confidence: "confirmed", hintKey: null });
    expect(alert?.kind).toBe("changed");
    expect(alert?.previousPlatform).toBe("8");
    expect(alert?.platform).toBe("5");
    expect(alert?.message).toContain("8");
    expect(alert?.message).toContain("5");
  });

  it("does not emit a duplicate alert for the same observation", () => {
    const first = detectPlatformTransition(none, confirmed);
    expect(first).not.toBeNull();
    expect(detectPlatformTransition(confirmed, confirmed)).toBeNull();
    expect(detectPlatformTransition(advisory, advisory)).toBeNull();
    expect(detectPlatformTransition(hint, hint)).toBeNull();
  });

  it("alerts on an incoming-stock hint and not again for the same hint", () => {
    const alert = detectPlatformTransition(none, { ...hint, platform: null });
    expect(alert?.kind).toBe("incoming-hint");
    expect(
      detectPlatformTransition(
        { ...hint, platform: null },
        { ...hint, platform: null },
      ),
    ).toBeNull();
  });

  it("treats a platform change as the alert even when confidence also rises", () => {
    const alert = detectPlatformTransition(advisory, { platform: "5", confidence: "confirmed", hintKey: null });
    expect(alert?.kind).toBe("changed");
  });

  it("does not alert when the signal is downgraded or the platform disappears", () => {
    expect(detectPlatformTransition(confirmed, advisory)).toBeNull();
    expect(detectPlatformTransition(confirmed, none)).toBeNull();
  });

  it("walks the demo sequence once and then stays quiet", () => {
    const kinds = [];
    for (let index = 1; index < DEMO_STEPS.length; index += 1) {
      const previous = DEMO_STEPS[index - 1]?.snapshot;
      const next = DEMO_STEPS[index]?.snapshot;
      if (!previous || !next) throw new Error("missing demo step");
      kinds.push(detectPlatformTransition(previous, next)?.kind ?? null);
    }
    expect(kinds).toEqual(["incoming-hint", "allocated", "changed"]);
    const last = DEMO_STEPS.at(-1)?.snapshot;
    if (!last) throw new Error("missing last step");
    expect(detectPlatformTransition(last, last)).toBeNull();
  });
});
