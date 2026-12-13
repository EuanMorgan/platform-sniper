import type { CoachClass } from "./types";

export interface FleetCoach {
  letter: string;
  coachClass: CoachClass;
  quiet?: boolean;
  unreserved?: boolean;
}

export interface Fleet {
  id: string;
  label: string;
  operatorCodes: string[];
  nameHints: string[];
  coaches: FleetCoach[];
}

const standard = (letter: string, extra?: { quiet?: boolean; unreserved?: boolean }): FleetCoach => ({
  letter,
  coachClass: "Standard",
  ...extra,
});

const first = (letter: string): FleetCoach => ({ letter, coachClass: "First" });
const mixed = (letter: string): FleetCoach => ({ letter, coachClass: "Mixed" });

/**
 * Usual intercity formations. Letters run from the A-end to the other end.
 * Quiet / unreserved flags follow the operators' published seating plans
 * (LNER quieter coach H on 9-car Azumas and unreserved coach C; Avanti quiet
 * coach A and unreserved C / C+G+U; GWR quiet coach A, and F on a 10-car).
 * Treated as "usual position", never as a live diagram.
 */
export const FLEETS: Fleet[] = [
  {
    id: "lner-azuma-5",
    label: "LNER Azuma (5-car)",
    operatorCodes: ["GR"],
    nameHints: ["lner", "london north eastern"],
    coaches: [standard("A"), standard("B"), standard("C", { unreserved: true }), mixed("D"), first("E")],
  },
  {
    id: "lner-azuma-9",
    label: "LNER Azuma (9-car)",
    operatorCodes: ["GR"],
    nameHints: ["lner", "london north eastern"],
    coaches: [
      standard("A"),
      standard("B"),
      standard("C", { unreserved: true }),
      standard("G"),
      standard("H", { quiet: true }),
      standard("J"),
      mixed("K"),
      first("L"),
      first("M"),
    ],
  },
  {
    id: "lner-azuma-10",
    label: "LNER Azuma (10-car)",
    operatorCodes: ["GR"],
    nameHints: ["lner", "london north eastern"],
    coaches: [
      standard("A"),
      standard("B"),
      standard("C", { unreserved: true }),
      mixed("D"),
      first("E"),
      standard("F"),
      standard("G"),
      standard("H"),
      mixed("K"),
      first("M"),
    ],
  },
  {
    id: "avanti-390-9",
    label: "Avanti Pendolino (9-car)",
    operatorCodes: ["VT"],
    nameHints: ["avanti"],
    coaches: [
      standard("A", { quiet: true }),
      standard("B"),
      standard("C", { unreserved: true }),
      standard("D"),
      standard("E"),
      standard("F"),
      first("H"),
      first("J"),
      first("K"),
    ],
  },
  {
    id: "avanti-390-11",
    label: "Avanti Pendolino (11-car)",
    operatorCodes: ["VT"],
    nameHints: ["avanti"],
    coaches: [
      standard("A", { quiet: true }),
      standard("B"),
      standard("C", { unreserved: true }),
      standard("D"),
      standard("E"),
      standard("F"),
      standard("U", { unreserved: true }),
      standard("G", { unreserved: true }),
      first("H"),
      first("J"),
      first("K"),
    ],
  },
  {
    id: "gwr-iet-5",
    label: "GWR IET (5-car)",
    operatorCodes: ["GW"],
    nameHints: ["gwr", "great western"],
    coaches: [standard("A", { quiet: true }), standard("B"), standard("C"), first("D"), first("E")],
  },
  {
    id: "gwr-iet-9",
    label: "GWR IET (9-car)",
    operatorCodes: ["GW"],
    nameHints: ["gwr", "great western"],
    coaches: [
      standard("A", { quiet: true }),
      standard("B"),
      standard("C"),
      standard("D"),
      standard("E"),
      standard("F"),
      first("G"),
      first("H"),
      first("J"),
    ],
  },
  {
    id: "gwr-iet-10",
    label: "GWR IET (10-car)",
    operatorCodes: ["GW"],
    nameHints: ["gwr", "great western"],
    coaches: [
      standard("A", { quiet: true }),
      standard("B"),
      standard("C"),
      first("D"),
      first("E"),
      standard("F", { quiet: true }),
      standard("G"),
      standard("H"),
      first("J"),
      first("K"),
    ],
  },
  {
    id: "xc-voyager-4",
    label: "CrossCountry Voyager (4-car)",
    operatorCodes: ["XC"],
    nameHints: ["crosscountry"],
    coaches: [standard("A"), standard("B"), standard("C"), first("D")],
  },
  {
    id: "xc-voyager-5",
    label: "CrossCountry Voyager (5-car)",
    operatorCodes: ["XC"],
    nameHints: ["crosscountry"],
    coaches: [standard("A"), standard("B"), standard("C"), standard("D"), first("E")],
  },
];

export function fleetById(id: string): Fleet | undefined {
  return FLEETS.find((fleet) => fleet.id === id);
}

export function fleetsForOperator(operatorCode: string | undefined, operator: string | undefined): Fleet[] {
  const code = operatorCode?.trim().toUpperCase() ?? "";
  const name = operator?.trim().toLowerCase() ?? "";
  return FLEETS.filter(
    (fleet) => fleet.operatorCodes.includes(code) || fleet.nameHints.some((hint) => name.includes(hint)),
  );
}

export function findFleet(
  operatorCode: string | undefined,
  operator: string | undefined,
  length: number | undefined,
): Fleet | null {
  if (!length) return null;
  return fleetsForOperator(operatorCode, operator).find((fleet) => fleet.coaches.length === length) ?? null;
}

/** Fleet whose letter set is exactly the live coach letters, for quiet/unreserved overlay. */
export function findFleetByLetters(
  operatorCode: string | undefined,
  operator: string | undefined,
  letters: string[],
): Fleet | null {
  const wanted = new Set(letters.map((letter) => letter.toUpperCase()));
  return (
    fleetsForOperator(operatorCode, operator).find((fleet) => {
      if (fleet.coaches.length !== wanted.size) return false;
      return fleet.coaches.every((coach) => wanted.has(coach.letter));
    }) ?? null
  );
}
