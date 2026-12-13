import { describe, expect, it } from "vitest";
import { mergeBoards, parseBoard, parseServiceDetails, toDeparture } from "../src/lib/normalise";

const publicBoard = {
  GetDepBoardWithDetailsResult: {
    locationName: "London Kings Cross",
    crs: "KGX",
    platformAvailable: true,
    trainServices: {
      service: [
        {
          serviceID: "svc-edin==",
          std: "18:10",
          etd: "On time",
          operator: "London North Eastern Railway",
          operatorCode: "GR",
          length: 9,
          isReverseFormation: "true",
          origin: { location: [{ locationName: "London Kings Cross", crs: "KGX" }] },
          destination: { location: [{ locationName: "Edinburgh", crs: "EDB" }] },
          formation: {
            coaches: {
              coach: [
                { number: "A", coachClass: "Standard", loading: 20, loadingSpecified: true },
                { coachNumber: "M", coachClass: "First", toilet: { status: "InService" } },
              ],
            },
          },
          subsequentCallingPoints: [
            {
              callingPoint: [
                { locationName: "York", crs: "YRK", st: "20:05" },
                { locationName: "Edinburgh", crs: "EDB", st: "22:20" },
              ],
            },
          ],
        },
        {
          serviceID: "svc-leeds",
          std: "18:40",
          etd: "On time",
          platform: "4",
          operator: "London North Eastern Railway",
          operatorCode: "GR",
          origin: [{ locationName: "London Kings Cross", crs: "KGX" }],
          destination: [{ locationName: "Leeds", crs: "LDS" }],
        },
      ],
    },
  },
};

describe("RDM public normalisation", () => {
  it("unwraps the board, formation, reverse-formation flag and calling points", () => {
    const board = parseBoard(publicBoard);
    expect(board.crs).toBe("KGX");
    expect(board.services).toHaveLength(2);

    const edin = board.services[0];
    expect(edin?.serviceId).toBe("svc-edin==");
    expect(edin?.platform).toBeNull();
    expect(edin?.isReverseFormation).toBe(true);
    expect(edin?.coaches.map((coach) => coach.letter)).toEqual(["A", "M"]);
    expect(edin?.coaches[0]?.loading).toBe(20);
    expect(edin?.coaches[1]?.coachClass).toBe("First");
    expect(edin?.coaches[1]?.toilet).toBe(true);
    expect(edin?.destinationCrs).toBe("EDB");
    expect(edin?.subsequentCalls.map((call) => call.crs)).toEqual(["YRK", "EDB"]);

    const merged = toDeparture(edin!, null);
    expect(merged.confidence).toBe("none");
    expect(merged.formation?.source).toBe("live");
    expect(merged.formation?.isReverseFormation).toBe(true);
    expect(merged.formation?.coaches[1]?.letter).toBe("M");
  });

  it("treats a public platform as confirmed", () => {
    const leeds = parseBoard(publicBoard).services[1];
    expect(toDeparture(leeds!, null)).toMatchObject({
      platform: "4",
      confidence: "confirmed",
      destination: "Leeds",
    });
  });
});

describe("RDM staff normalisation", () => {
  const staffService = {
    rid: "202612130000123",
    trainid: "1S19",
    std: "18:10",
    etd: "On time",
    operator: "London North Eastern Railway",
    operatorCode: "GR",
    platform: "9",
    platformIsHidden: "true",
    origin: { locationName: "London Kings Cross", crs: "KGX" },
    destination: { locationName: "Edinburgh", crs: "EDB" },
    associations: [
      {
        category: "Linked-From",
        rid: "202612130000050",
        trainid: "1A23",
        origin: "Leeds",
        originCRS: "LDS",
        destination: "London Kings Cross",
        destCRS: "KGX",
      },
      {
        category: "Join",
        trainid: "1Z99",
        isCancelled: "true",
        origin: "Peterborough",
      },
    ],
  };

  it("reads hidden platforms and linked-from associations", () => {
    const parsed = parseServiceDetails(staffService);
    expect(parsed?.platform).toBe("9");
    expect(parsed?.platformHidden).toBe(true);
    expect(parsed?.headcode).toBe("1S19");
    expect(parsed?.associations).toEqual([
      expect.objectContaining({
        category: "linked-from",
        headcode: "1A23",
        origin: "Leeds",
        originCrs: "LDS",
        rid: "202612130000050",
      }),
    ]);
  });

  it("accepts the unreliable / not-reliable aliases from staff payloads", () => {
    const unreliable = parseServiceDetails({ ...staffService, platformIsHidden: false, platformIsUnreliable: true });
    const notReliable = parseServiceDetails({
      ...staffService,
      platformIsHidden: undefined,
      platformIsUnreliable: undefined,
      isReliablePlatform: false,
    });
    expect(unreliable?.platformHidden).toBe(true);
    expect(notReliable?.platformHidden).toBe(true);
  });

  it("keeps a public platform as confirmed and still attaches the staff association", () => {
    const pub = parseBoard(publicBoard).services[0]!;
    const staff = parseServiceDetails({ ...staffService, std: "18:10", platform: "9" })!;
    const merged = toDeparture({ ...pub, platform: "5", platformHidden: false }, staff);
    expect(merged.confidence).toBe("confirmed");
    expect(merged.platform).toBe("5");
    expect(merged.hintKey).toBe("linked-from:202612130000050");
    expect(merged.associations[0]?.headcode).toBe("1A23");
  });

  it("labels a staff-only platform as advisory", () => {
    const pub = parseBoard(publicBoard).services[0]!;
    const staff = parseServiceDetails(staffService)!;
    const merged = toDeparture(pub, staff);
    expect(merged.platform).toBe("9");
    expect(merged.confidence).toBe("advisory");
  });

  it("labels a linked-from association with no platform as an incoming-stock hint", () => {
    const pub = parseBoard(publicBoard).services[0]!;
    const staff = parseServiceDetails({ ...staffService, platform: null })!;
    const merged = toDeparture(pub, staff);
    expect(merged.platform).toBeNull();
    expect(merged.confidence).toBe("incoming-stock");
    expect(merged.hintKey).toContain("linked-from");
  });

  it("matches staff rows onto the public board by time, destination and operator", () => {
    const pub = parseBoard(publicBoard).services;
    const staff = [
      parseServiceDetails({
        ...staffService,
        std: "18:40",
        platform: "7",
        platformIsHidden: "true",
        destination: { locationName: "Leeds", crs: "LDS" },
        associations: [],
      })!,
    ];
    const board = mergeBoards(pub, staff);
    const leeds = board.find((service) => service.serviceId === "svc-leeds");
    expect(leeds?.platform).toBe("4");
    expect(leeds?.confidence).toBe("confirmed");
    const edin = board.find((service) => service.serviceId === "svc-edin==");
    expect(edin?.confidence).toBe("none");
  });
});
