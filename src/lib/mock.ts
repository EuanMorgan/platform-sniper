import { fleetById } from "./fleets";
import { stationByCrs } from "./stations";
import { addMinutes, londonClock } from "./time";
import type { CoachInfo, Departure, FormationInfo } from "./types";

export interface MockBoard {
  crs: string;
  locationName: string;
  services: Departure[];
}

function coachesOf(fleetId: string): CoachInfo[] {
  const fleet = fleetById(fleetId);
  if (!fleet) return [];
  return fleet.coaches.map((coach) => ({
    letter: coach.letter,
    coachClass: coach.coachClass,
  }));
}

function liveFormation(fleetId: string, isReverseFormation: boolean): FormationInfo {
  const coaches = coachesOf(fleetId);
  return {
    coaches,
    length: coaches.length,
    isReverseFormation,
    source: "live",
  };
}

function depart(
  partial: Omit<Departure, "subsequentCalls" | "associations" | "isReverseFormation" | "formation" | "cancelled" | "hintKey"> &
    Partial<Pick<Departure, "subsequentCalls" | "associations" | "isReverseFormation" | "formation" | "cancelled" | "hintKey">>,
): Departure {
  return {
    subsequentCalls: [],
    associations: [],
    isReverseFormation: partial.formation?.isReverseFormation ?? partial.isReverseFormation ?? false,
    formation: partial.formation ?? null,
    cancelled: partial.cancelled ?? false,
    hintKey: partial.hintKey ?? null,
    ...partial,
  };
}

function kingsCross(now: string): Departure[] {
  return [
    depart({
      serviceId: "mock-kgx-edin",
      rid: "202612130000001",
      headcode: "1S12",
      operator: "London North Eastern Railway",
      operatorCode: "GR",
      origin: "London Kings Cross",
      originCrs: "KGX",
      destination: "Edinburgh",
      destinationCrs: "EDB",
      scheduledDeparture: addMinutes(now, 14),
      estimatedDeparture: "On time",
      platform: null,
      confidence: "incoming-stock",
      length: 9,
      formation: liveFormation("lner-azuma-9", false),
      associations: [
        {
          category: "linked-from",
          rid: "202612130000099",
          headcode: "1A23",
          origin: "Leeds",
          originCrs: "LDS",
          destination: "London Kings Cross",
          destinationCrs: "KGX",
        },
      ],
      hintKey: "linked-from:202612130000099",
      subsequentCalls: [
        { name: "York", crs: "YRK", time: addMinutes(now, 112) },
        { name: "Newcastle", crs: "NCL", time: addMinutes(now, 175) },
        { name: "Edinburgh", crs: "EDB", time: addMinutes(now, 250) },
      ],
    }),
    depart({
      serviceId: "mock-kgx-leeds",
      headcode: "1D15",
      operator: "London North Eastern Railway",
      operatorCode: "GR",
      origin: "London Kings Cross",
      originCrs: "KGX",
      destination: "Leeds",
      destinationCrs: "LDS",
      scheduledDeparture: addMinutes(now, 22),
      estimatedDeparture: "On time",
      platform: "4",
      confidence: "confirmed",
      length: 9,
      formation: liveFormation("lner-azuma-9", false),
      subsequentCalls: [
        { name: "Peterborough", crs: "PBO", time: addMinutes(now, 70) },
        { name: "Doncaster", crs: "DON", time: addMinutes(now, 110) },
        { name: "Leeds", crs: "LDS", time: addMinutes(now, 150) },
      ],
    }),
    depart({
      serviceId: "mock-kgx-aber",
      headcode: "1S19",
      operator: "London North Eastern Railway",
      operatorCode: "GR",
      origin: "London Kings Cross",
      originCrs: "KGX",
      destination: "Aberdeen",
      destinationCrs: "ABD",
      scheduledDeparture: addMinutes(now, 36),
      estimatedDeparture: "On time",
      platform: "8",
      confidence: "advisory",
      length: 9,
      formation: liveFormation("lner-azuma-9", true),
      associations: [
        {
          category: "linked-from",
          headcode: "1Y42",
          origin: "Newark North Gate",
          originCrs: "NNG",
        },
      ],
      hintKey: "linked-from:1Y42",
      subsequentCalls: [
        { name: "York", crs: "YRK", time: addMinutes(now, 140) },
        { name: "Edinburgh", crs: "EDB", time: addMinutes(now, 280) },
        { name: "Aberdeen", crs: "ABD", time: addMinutes(now, 400) },
      ],
    }),
    depart({
      serviceId: "mock-kgx-york",
      headcode: "1N82",
      operator: "London North Eastern Railway",
      operatorCode: "GR",
      origin: "London Kings Cross",
      originCrs: "KGX",
      destination: "York",
      destinationCrs: "YRK",
      scheduledDeparture: addMinutes(now, 48),
      estimatedDeparture: addMinutes(now, 57),
      platform: "6",
      confidence: "confirmed",
      length: 5,
      formation: liveFormation("lner-azuma-5", false),
      delayReason: "Awaiting a platform",
      subsequentCalls: [{ name: "York", crs: "YRK", time: addMinutes(now, 160) }],
    }),
    depart({
      serviceId: "mock-kgx-newcastle",
      headcode: "1N90",
      operator: "London North Eastern Railway",
      operatorCode: "GR",
      origin: "London Kings Cross",
      originCrs: "KGX",
      destination: "Newcastle",
      destinationCrs: "NCL",
      scheduledDeparture: addMinutes(now, 63),
      estimatedDeparture: "Cancelled",
      platform: null,
      confidence: "none",
      cancelled: true,
      length: 9,
    }),
  ];
}

interface Special {
  destination: string;
  destinationCrs: string;
  operator: string;
  operatorCode: string;
  /** Curated/live fleet id. Null keeps the stock unknown so we don't invent a diagram. */
  fleetId: string | null;
  headcode: string;
  via: Array<[string, string]>;
}

const SPECIAL: Record<string, Special[]> = {
  EUS: [
    {
      destination: "Manchester Piccadilly",
      destinationCrs: "MAN",
      operator: "Avanti West Coast",
      operatorCode: "VT",
      fleetId: "avanti-390-11",
      headcode: "1H12",
      via: [
        ["Milton Keynes Central", "MKC"],
        ["Stoke-on-Trent", "SOT"],
        ["Manchester Piccadilly", "MAN"],
      ],
    },
    {
      destination: "Glasgow Central",
      destinationCrs: "GLC",
      operator: "Avanti West Coast",
      operatorCode: "VT",
      fleetId: "avanti-390-9",
      headcode: "1S35",
      via: [
        ["Preston", "PRE"],
        ["Carlisle", "CAR"],
        ["Glasgow Central", "GLC"],
      ],
    },
  ],
  PAD: [
    {
      destination: "Bristol Temple Meads",
      destinationCrs: "BRI",
      operator: "Great Western Railway",
      operatorCode: "GW",
      fleetId: "gwr-iet-9",
      headcode: "1B22",
      via: [
        ["Reading", "RDG"],
        ["Bath Spa", "BTH"],
        ["Bristol Temple Meads", "BRI"],
      ],
    },
    {
      destination: "Penzance",
      destinationCrs: "PNZ",
      operator: "Great Western Railway",
      operatorCode: "GW",
      fleetId: "gwr-iet-10",
      headcode: "1C80",
      via: [
        ["Exeter St Davids", "EXD"],
        ["Plymouth", "PLY"],
        ["Penzance", "PNZ"],
      ],
    },
  ],
  STP: [
    {
      destination: "Nottingham",
      destinationCrs: "NOT",
      operator: "East Midlands Railway",
      operatorCode: "EM",
      fleetId: null,
      headcode: "1B40",
      via: [
        ["Leicester", "LEI"],
        ["Nottingham", "NOT"],
      ],
    },
  ],
  WAT: [
    {
      destination: "Southampton Central",
      destinationCrs: "SOU",
      operator: "South Western Railway",
      operatorCode: "SW",
      fleetId: null,
      headcode: "1W24",
      via: [
        ["Woking", "WOK"],
        ["Southampton Central", "SOU"],
      ],
    },
  ],
  BHM: [
    {
      destination: "Edinburgh",
      destinationCrs: "EDB",
      operator: "CrossCountry",
      operatorCode: "XC",
      fleetId: "xc-voyager-5",
      headcode: "1S45",
      via: [
        ["Derby", "DBY"],
        ["York", "YRK"],
        ["Edinburgh", "EDB"],
      ],
    },
    {
      destination: "Plymouth",
      destinationCrs: "PLY",
      operator: "CrossCountry",
      operatorCode: "XC",
      fleetId: "xc-voyager-4",
      headcode: "1V50",
      via: [
        ["Bristol Temple Meads", "BRI"],
        ["Exeter St Davids", "EXD"],
        ["Plymouth", "PLY"],
      ],
    },
  ],
  MAN: [
    {
      destination: "London Euston",
      destinationCrs: "EUS",
      operator: "Avanti West Coast",
      operatorCode: "VT",
      fleetId: "avanti-390-11",
      headcode: "1A45",
      via: [
        ["Stoke-on-Trent", "SOT"],
        ["Milton Keynes Central", "MKC"],
        ["London Euston", "EUS"],
      ],
    },
  ],
  LDS: [
    {
      destination: "London Kings Cross",
      destinationCrs: "KGX",
      operator: "London North Eastern Railway",
      operatorCode: "GR",
      fleetId: "lner-azuma-9",
      headcode: "1A20",
      via: [
        ["Doncaster", "DON"],
        ["Peterborough", "PBO"],
        ["London Kings Cross", "KGX"],
      ],
    },
  ],
  EDB: [
    {
      destination: "London Kings Cross",
      destinationCrs: "KGX",
      operator: "London North Eastern Railway",
      operatorCode: "GR",
      fleetId: "lner-azuma-9",
      headcode: "1E15",
      via: [
        ["Newcastle", "NCL"],
        ["York", "YRK"],
        ["London Kings Cross", "KGX"],
      ],
    },
  ],
};

function fromSpecial(crs: string, stationName: string, now: string, specs: Special[]): Departure[] {
  return specs.map((spec, index) => {
    const formation = spec.fleetId ? liveFormation(spec.fleetId, false) : null;
    const offset = 12 + index * 18;
    const incoming = index === 1;
    const advisory = index === 0 && specs.length > 1 && crs === "BHM";
    return depart({
      serviceId: `mock-${crs.toLowerCase()}-${spec.destinationCrs.toLowerCase()}`,
      headcode: spec.headcode,
      operator: spec.operator,
      operatorCode: spec.operatorCode,
      origin: stationName,
      originCrs: crs,
      destination: spec.destination,
      destinationCrs: spec.destinationCrs,
      scheduledDeparture: addMinutes(now, offset),
      estimatedDeparture: "On time",
      platform: incoming ? null : advisory ? "5" : String(3 + index),
      confidence: incoming ? "incoming-stock" : advisory ? "advisory" : "confirmed",
      ...(formation ? { length: formation.length } : {}),
      formation: incoming ? null : formation,
      ...(incoming
        ? {
            associations: [
              {
                category: "linked-from" as const,
                headcode: "5Z99",
                origin: "Empty stock",
              },
            ],
            hintKey: "linked-from:5Z99",
          }
        : {}),
      subsequentCalls: spec.via.map(([name, code], callIndex) => ({
        name,
        crs: code,
        time: addMinutes(now, offset + (callIndex + 1) * 40),
      })),
    });
  });
}

function generic(crs: string, stationName: string, now: string): Departure[] {
  const formation = liveFormation("xc-voyager-5", false);
  return [
    depart({
      serviceId: `mock-${crs.toLowerCase()}-a`,
      headcode: "1M10",
      operator: "CrossCountry",
      operatorCode: "XC",
      origin: stationName,
      originCrs: crs,
      destination: "Birmingham New Street",
      destinationCrs: "BHM",
      scheduledDeparture: addMinutes(now, 11),
      estimatedDeparture: "On time",
      platform: "2",
      confidence: "confirmed",
      length: formation.length,
      formation,
      subsequentCalls: [{ name: "Birmingham New Street", crs: "BHM", time: addMinutes(now, 70) }],
    }),
    depart({
      serviceId: `mock-${crs.toLowerCase()}-b`,
      headcode: "1V20",
      operator: "CrossCountry",
      operatorCode: "XC",
      origin: stationName,
      originCrs: crs,
      destination: "Bristol Temple Meads",
      destinationCrs: "BRI",
      scheduledDeparture: addMinutes(now, 27),
      estimatedDeparture: "On time",
      platform: null,
      confidence: "incoming-stock",
      length: 4,
      associations: [{ category: "linked-from", headcode: "1M88", origin: "Derby", originCrs: "DBY" }],
      hintKey: "linked-from:1M88",
    }),
    depart({
      serviceId: `mock-${crs.toLowerCase()}-c`,
      headcode: "1E30",
      operator: "CrossCountry",
      operatorCode: "XC",
      origin: stationName,
      originCrs: crs,
      destination: "Leeds",
      destinationCrs: "LDS",
      scheduledDeparture: addMinutes(now, 41),
      estimatedDeparture: "On time",
      platform: "4",
      confidence: "advisory",
      length: 5,
      formation,
    }),
  ];
}

export function mockBoard(crs: string, now = new Date()): MockBoard {
  const code = crs.trim().toUpperCase();
  const station = stationByCrs(code);
  const locationName = station?.name ?? code;
  const clock = londonClock(now).hhmm;
  const specials = SPECIAL[code];
  const services =
    code === "KGX"
      ? kingsCross(clock)
      : specials
        ? fromSpecial(code, locationName, clock, specials)
        : generic(code, locationName, clock);
  return { crs: code, locationName, services };
}

export function mockService(crs: string, serviceId: string, now = new Date()): Departure | null {
  return mockBoard(crs, now).services.find((service) => service.serviceId === serviceId) ?? null;
}
