import { describe, expect, it } from "vitest";
import { resolveCoachPosition } from "../src/lib/coach-position";
import { fleetById } from "../src/lib/fleets";
import { QUICK_PICKS } from "../src/lib/stations";
import type { CoachInfo } from "../src/lib/types";

function letters(id: string): CoachInfo[] {
  const fleet = fleetById(id);
  if (!fleet) throw new Error(id);
  return fleet.coaches.map((coach) => ({ letter: coach.letter, coachClass: coach.coachClass }));
}

describe("resolveCoachPosition", () => {
  it("places the rear coach by the buffer stops using a live formation", () => {
    const result = resolveCoachPosition({
      coachLetter: "E",
      operator: "London North Eastern Railway",
      operatorCode: "GR",
      formation: { coaches: letters("lner-azuma-5"), isReverseFormation: false },
      stationCrs: "KGX",
    });
    expect(result.formationSource).toBe("live");
    expect(result.orientation).toBe("terminus");
    expect(result.selected?.zone).toBe("Near buffer stops");
    expect(result.selected?.end).toBe("rear");
    expect(result.coaches[0]?.letter).toBe("A");
    expect(result.coaches[0]?.zone).toBe("Far end");
  });

  it("flips the diagram when Darwin says the formation is reversed", () => {
    const result = resolveCoachPosition({
      coachLetter: "E",
      operatorCode: "GR",
      formation: { coaches: letters("lner-azuma-5"), isReverseFormation: true },
      stationCrs: "KGX",
    });
    expect(result.isReverseFormation).toBe(true);
    expect(result.coaches[0]?.letter).toBe("E");
    expect(result.selected?.zone).toBe("Far end");
    expect(result.note.toLowerCase()).toContain("reverse");
  });

  it("falls back to the curated Azuma diagram and labels it as usual", () => {
    const result = resolveCoachPosition({
      coachLetter: "H",
      operator: "LNER",
      operatorCode: "GR",
      length: 9,
      stationCrs: "kgx",
    });
    expect(result.formationSource).toBe("usual");
    expect(result.headline).toBe("Usual position");
    expect(result.fleetLabel).toContain("Azuma");
    expect(result.selected?.quiet).toBe(true);
    expect(result.selected?.zone).toBe("Middle of the platform");
    expect(result.coaches.find((coach) => coach.letter === "C")?.unreserved).toBe(true);
    expect(result.coaches.map((coach) => coach.letter)).toEqual(["A", "B", "C", "G", "H", "J", "K", "L", "M"]);
  });

  it("reverses a curated diagram when the service is running the other way", () => {
    const result = resolveCoachPosition({
      coachLetter: "A",
      operatorCode: "GR",
      length: 9,
      isReverseFormation: true,
      stationCrs: "EUS",
    });
    expect(result.formationSource).toBe("usual");
    expect(result.coaches.at(-1)?.letter).toBe("A");
    expect(result.selected?.zone).toBe("Near buffer stops");
  });

  it("uses front/rear wording away from a London terminus", () => {
    const result = resolveCoachPosition({
      coachLetter: "M",
      operatorCode: "GR",
      length: 9,
      stationCrs: "YRK",
    });
    expect(result.orientation).toBe("direction");
    expect(result.selected?.zone).toBe("Rear");
    expect(result.note.toLowerCase()).not.toContain("buffer");
  });

  it("marks Avanti unreserved coaches on the 11-car Pendolino", () => {
    const result = resolveCoachPosition({
      coachLetter: "U",
      operator: "Avanti West Coast",
      operatorCode: "VT",
      length: 11,
      stationCrs: "EUS",
    });
    expect(result.fleetLabel).toContain("11-car");
    expect(result.selected?.unreserved).toBe(true);
    expect(result.coaches.find((coach) => coach.letter === "A")?.quiet).toBe(true);
    expect(result.coaches.find((coach) => coach.letter === "G")?.unreserved).toBe(true);
  });

  it("overlays quiet-coach info onto a live formation with the same letters", () => {
    const result = resolveCoachPosition({
      coachLetter: "A",
      operatorCode: "GW",
      operator: "Great Western Railway",
      formation: { coaches: letters("gwr-iet-5"), isReverseFormation: false },
      stationCrs: "PAD",
    });
    expect(result.formationSource).toBe("live");
    expect(result.headline).toBe("Live formation");
    expect(result.selected?.quiet).toBe(true);
    expect(result.selected?.zone).toBe("Far end");
  });

  it("says when the stock is unknown instead of inventing a diagram", () => {
    const result = resolveCoachPosition({
      coachLetter: "C",
      operator: "Mystery Rail",
      operatorCode: "ZZ",
      length: 8,
      stationCrs: "MAN",
    });
    expect(result.formationSource).toBe("unknown");
    expect(result.headline).toBe("Position unknown");
    expect(result.coaches).toEqual([]);
    expect(result.selected?.zone).toBe("Unknown");
    expect(result.selected?.letter).toBe("C");
  });

  it("keeps the quick-pick termini available", () => {
    expect(QUICK_PICKS).toEqual(["KGX", "EUS", "PAD", "STP", "WAT", "BHM", "MAN", "LDS", "EDB"]);
  });
});
