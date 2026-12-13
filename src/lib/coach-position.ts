import { findFleet, findFleetByLetters, type Fleet, type FleetCoach } from "./fleets";
import { LONDON_TERMINI } from "./stations";
import type { CoachClass, CoachInfo, CoachPositionResult, CoachSlot } from "./types";

export interface CoachPositionInput {
  coachLetter?: string | null;
  operator?: string;
  operatorCode?: string;
  length?: number;
  formation?: { coaches: CoachInfo[]; isReverseFormation: boolean } | null;
  isReverseFormation?: boolean;
  stationCrs: string;
}

const GENERIC_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "U"];

/**
 * Darwin sets `isReverseFormation` when the train is running the opposite way
 * to its usual coach order. The stored list is the usual order; reversing it
 * puts index 0 at the front in the direction of travel.
 */
export function travelOrder(coaches: CoachInfo[], isReverseFormation: boolean): CoachInfo[] {
  const copy = coaches.map((coach) => ({ ...coach, letter: coach.letter.toUpperCase() }));
  return isReverseFormation ? copy.reverse() : copy;
}

function endOf(index: number, count: number): CoachSlot["end"] {
  if (count <= 1) return "middle";
  const ratio = index / (count - 1);
  if (ratio <= 0.25) return "front";
  if (ratio >= 0.75) return "rear";
  return "middle";
}

function zoneFor(end: CoachSlot["end"], terminus: boolean): string {
  if (terminus) {
    if (end === "front") return "Far end";
    if (end === "rear") return "Near buffer stops";
    return "Middle of the platform";
  }
  if (end === "front") return "Front";
  if (end === "rear") return "Rear";
  return "Middle";
}

function overlay(coach: CoachInfo, fleetCoach: FleetCoach | undefined): CoachInfo {
  return {
    ...coach,
    coachClass: coach.coachClass === "Unknown" && fleetCoach ? fleetCoach.coachClass : coach.coachClass,
    quiet: coach.quiet ?? fleetCoach?.quiet ?? false,
    unreserved: coach.unreserved ?? fleetCoach?.unreserved ?? false,
  };
}

function fromFleet(fleet: Fleet): CoachInfo[] {
  return fleet.coaches.map((coach) => ({
    letter: coach.letter,
    coachClass: coach.coachClass,
    quiet: coach.quiet ?? false,
    unreserved: coach.unreserved ?? false,
  }));
}

function slotDetail(slot: CoachSlot): string {
  const bits: string[] = [];
  if (slot.quiet) bits.push("Quieter coach");
  if (slot.unreserved) bits.push("Unreserved");
  if (slot.coachClass === "First") bits.push("First Class");
  if (slot.coachClass === "Mixed") bits.push("First and Standard");
  return bits.join(" · ");
}

export function coachChoices(input: CoachPositionInput): string[] {
  const resolved = resolveCoachPosition({ ...input, coachLetter: null });
  if (resolved.coaches.length > 0) return resolved.coaches.map((coach) => coach.letter);
  return GENERIC_LETTERS;
}

export function resolveCoachPosition(input: CoachPositionInput): CoachPositionResult {
  const crs = input.stationCrs.trim().toUpperCase();
  const terminus = LONDON_TERMINI.has(crs);
  const orientation: CoachPositionResult["orientation"] = terminus ? "terminus" : "direction";
  const liveCoaches = input.formation?.coaches ?? [];
  const reversed = Boolean(input.formation?.isReverseFormation || input.isReverseFormation);

  let formationSource: CoachPositionResult["formationSource"] = "unknown";
  let fleetLabel: string | null = null;
  let ordered: CoachInfo[] = [];

  if (liveCoaches.length > 0) {
    formationSource = "live";
    const fleet = findFleetByLetters(
      input.operatorCode,
      input.operator,
      liveCoaches.map((coach) => coach.letter),
    );
    fleetLabel = fleet?.label ?? null;
    const byLetter = new Map(fleet?.coaches.map((coach) => [coach.letter, coach]) ?? []);
    ordered = travelOrder(
      liveCoaches.map((coach) => overlay(coach, byLetter.get(coach.letter.toUpperCase()))),
      reversed,
    );
  } else {
    const length = input.length && input.length > 0 ? input.length : undefined;
    const fleet = findFleet(input.operatorCode, input.operator, length);
    if (fleet) {
      formationSource = "usual";
      fleetLabel = fleet.label;
      ordered = travelOrder(fromFleet(fleet), reversed);
    }
  }

  if (ordered.length === 0) {
    const letter = input.coachLetter?.trim().toUpperCase() || null;
    return {
      coaches: [],
      selected: letter
        ? {
            letter,
            coachClass: "Unknown" as CoachClass,
            quiet: false,
            unreserved: false,
            end: "middle",
            zone: "Unknown",
            detail: `Coach ${letter} isn't on a diagram we have for this stock.`,
          }
        : null,
      formationSource: "unknown",
      orientation: "unknown",
      isReverseFormation: reversed,
      fleetLabel: null,
      headline: "Position unknown",
      note: "Darwin didn't return a coach list, and there's no curated diagram for this operator and length.",
    };
  }

  const coaches: CoachSlot[] = ordered.map((coach, index) => {
    const end = endOf(index, ordered.length);
    return {
      letter: coach.letter,
      coachClass: coach.coachClass,
      quiet: Boolean(coach.quiet),
      unreserved: Boolean(coach.unreserved),
      ...(coach.loading !== undefined ? { loading: coach.loading } : {}),
      end,
      zone: zoneFor(end, terminus),
    };
  });

  const wanted = input.coachLetter?.trim().toUpperCase() ?? "";
  const found = coaches.find((coach) => coach.letter === wanted) ?? null;
  const selected = found
    ? { ...found, detail: slotDetail(found) }
    : wanted
      ? {
          letter: wanted,
          coachClass: "Unknown" as CoachClass,
          quiet: false,
          unreserved: false,
          end: "middle" as const,
          zone: "Not on this diagram",
          detail: `Coach ${wanted} isn't in this formation.`,
        }
      : null;

  const reverseNote = reversed ? " Darwin has this service in reverse formation, so the usual order is flipped." : "";
  const fleetNote = fleetLabel ? `${fleetLabel}. ` : "";

  if (formationSource === "usual") {
    return {
      coaches,
      selected,
      formationSource,
      orientation,
      isReverseFormation: reversed,
      fleetLabel,
      headline: "Usual position",
      note: terminus
        ? `${fleetNote}At this London terminus the rear of a departing train is usually beside the concourse and the buffer stops. This is a diagram, not a live berth reading.${reverseNote}`
        : `${fleetNote}Shown front to rear in the direction of travel. Platform ends vary here, so this doesn't name a physical end of the platform.${reverseNote}`,
    };
  }

  return {
    coaches,
    selected,
    formationSource,
    orientation,
    isReverseFormation: reversed,
    fleetLabel,
    headline: "Live formation",
    note: terminus
      ? `Coach order is from Darwin. Which end meets the buffer stops is the usual layout for a train leaving this terminus, not a live sensor.${reverseNote}`
      : `Coach order is from Darwin, front to rear in the direction of travel. This station isn't in the terminus table, so the diagram doesn't guess a physical end.${reverseNote}`,
  };
}
