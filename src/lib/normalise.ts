import type {
  AssociationCategory,
  AssociationInfo,
  CallingPoint,
  CoachClass,
  CoachInfo,
  Departure,
  FormationInfo,
  ParsedService,
  PlatformConfidence,
} from "./types";

export interface ParsedBoard {
  crs: string;
  locationName: string;
  platformAvailable: boolean;
  services: ParsedService[];
}

const ROOT_WRAPPERS = [
  "GetDepartureBoardResult",
  "GetDepBoardWithDetailsResult",
  "GetServiceDetailsResult",
  "GetDepartureBoardByCRSResult",
  "GetServiceDetailsByRIDResult",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}

/** XML-to-JSON feeds wrap a single child or a list under a noun key (`service`, `coach`, `location`). */
function childList(value: unknown, childKey: string): unknown[] {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return value == null ? [] : [value];
  if (childKey in value) return asList(value[childKey]);
  return [value];
}

function flagTrue(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

function flagFalse(value: unknown): boolean {
  return value === false || value === "false" || value === 0 || value === "0";
}

function unwrapRoot(payload: unknown): Record<string, unknown> {
  let current = isRecord(payload) ? payload : {};
  for (const key of ROOT_WRAPPERS) {
    const inner = current[key];
    if (isRecord(inner)) current = inner;
  }
  return current;
}

function platformText(value: unknown): string | null {
  const raw = text(value);
  if (!raw || raw === "-" || raw.toLowerCase() === "null") return null;
  return raw;
}

function coachClass(value: unknown): CoachClass {
  const raw = text(value).toLowerCase();
  if (raw === "first") return "First";
  if (raw === "standard") return "Standard";
  if (raw === "mixed") return "Mixed";
  return "Unknown";
}

function associationCategory(value: unknown): AssociationCategory | null {
  const raw = text(value).toLowerCase().replaceAll(/[\s_]+/g, "-");
  if (raw === "join" || raw === "jj") return "join";
  if (raw === "divide" || raw === "split" || raw === "vv") return "divide";
  if (raw === "linked-from" || raw === "linkedfrom" || raw === "previous") return "linked-from";
  if (raw === "linked-to" || raw === "linkedto" || raw === "next") return "linked-to";
  return null;
}

function reasonText(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (!isRecord(value)) return undefined;
  const raw = text(value.value ?? value.text ?? value.reason);
  return raw || undefined;
}

function parseLocation(value: unknown): { name: string; crs: string } {
  const first = childList(value, "location")[0];
  if (!isRecord(first)) return { name: "", crs: "" };
  return {
    name: text(first.locationName ?? first.name),
    crs: text(first.crs).toUpperCase(),
  };
}

function parseCoach(value: unknown): CoachInfo | null {
  if (!isRecord(value)) return null;
  const letter = text(value.number ?? value.coachNumber).toUpperCase();
  if (!letter) return null;
  const loadingSpecified = value.loadingSpecified;
  const loadingValue = Number(value.loading);
  const loading =
    Number.isFinite(loadingValue) && !flagFalse(loadingSpecified) ? loadingValue : undefined;
  const toiletRecord = isRecord(value.toilet) ? value.toilet : null;
  const toiletStatus = text(toiletRecord?.status ?? toiletRecord?.value).toLowerCase();
  const toilet =
    value.toilet == null
      ? undefined
      : toiletStatus !== "notinuse" && toiletStatus !== "none" && toiletStatus !== "notavailable";
  return {
    letter,
    coachClass: coachClass(value.coachClass),
    ...(loading !== undefined ? { loading } : {}),
    ...(toilet !== undefined ? { toilet } : {}),
  };
}

function parseCoaches(formation: unknown): CoachInfo[] {
  if (!isRecord(formation)) return [];
  return childList(formation.coaches, "coach")
    .map(parseCoach)
    .filter((coach): coach is CoachInfo => coach !== null);
}

function parseAssociations(value: unknown): AssociationInfo[] {
  return childList(value, "association").flatMap((item) => {
    if (!isRecord(item)) return [];
    if (flagTrue(item.isCancelled)) return [];
    const category = associationCategory(item.category ?? item.type ?? item.associationCategory);
    if (!category) return [];
    const rid = text(item.rid);
    const uid = text(item.uid);
    const headcode = text(item.trainid ?? item.headcode ?? item.trainId);
    const origin = text(item.origin);
    const originCrs = text(item.originCRS ?? item.originCrs).toUpperCase();
    const destination = text(item.destination);
    const destinationCrs = text(item.destCRS ?? item.destinationCrs ?? item.destCrs).toUpperCase();
    return [
      {
        category,
        ...(rid ? { rid } : {}),
        ...(uid ? { uid } : {}),
        ...(headcode ? { headcode } : {}),
        ...(origin ? { origin } : {}),
        ...(originCrs ? { originCrs } : {}),
        ...(destination ? { destination } : {}),
        ...(destinationCrs ? { destinationCrs } : {}),
      },
    ];
  });
}

function parseCalls(value: unknown): CallingPoint[] {
  const lists = childList(value, "callingPointList");
  const calls: CallingPoint[] = [];
  for (const list of lists) {
    const points = isRecord(list) ? childList(list.callingPoint ?? list, "callingPoint") : childList(list, "callingPoint");
    for (const point of points) {
      if (!isRecord(point)) continue;
      const name = text(point.locationName);
      if (!name) continue;
      calls.push({
        name,
        crs: text(point.crs).toUpperCase(),
        time: text(point.st ?? point.et ?? ""),
      });
    }
  }
  return calls;
}

function optionalLength(value: unknown): number | undefined {
  const length = Number(value);
  if (!Number.isFinite(length) || length <= 0) return undefined;
  return length;
}

export function parseService(value: unknown): ParsedService | null {
  if (!isRecord(value)) return null;
  const destination = parseLocation(value.destination);
  const origin = parseLocation(value.origin);
  const serviceId = text(value.serviceID ?? value.serviceId);
  const rid = text(value.rid);
  const headcode = text(value.trainid ?? value.headcode ?? value.trainId);
  const id = serviceId || rid || headcode;
  if (!id) return null;
  const cancelled = flagTrue(value.isCancelled) || text(value.etd).toLowerCase() === "cancelled";
  const length = optionalLength(value.length);
  const coaches = parseCoaches(value.formation);
  const platformHidden =
    flagTrue(value.platformIsHidden) ||
    flagTrue(value.platformIsUnreliable) ||
    flagFalse(value.isReliablePlatform);
  const delayReason = reasonText(value.delayReason);
  return {
    serviceId: serviceId || id,
    ...(rid ? { rid } : {}),
    ...(headcode ? { headcode } : {}),
    operator: text(value.operator) || "Unknown operator",
    operatorCode: text(value.operatorCode).toUpperCase(),
    origin: origin.name,
    originCrs: origin.crs,
    destination: destination.name || "Unknown destination",
    destinationCrs: destination.crs,
    scheduledDeparture: text(value.std),
    estimatedDeparture: cancelled ? "Cancelled" : text(value.etd) || "On time",
    platform: platformText(value.platform),
    platformHidden,
    cancelled,
    ...(length !== undefined ? { length } : {}),
    isReverseFormation: flagTrue(value.isReverseFormation),
    coaches,
    associations: parseAssociations(value.associations),
    ...(delayReason ? { delayReason } : {}),
    subsequentCalls: parseCalls(value.subsequentCallingPoints ?? value.subsequentLocations),
  };
}

function extractServices(root: Record<string, unknown>): unknown[] {
  const bucket = root.trainServices ?? root.services;
  if (Array.isArray(bucket)) return bucket;
  if (isRecord(bucket)) return childList(bucket.service ?? bucket, "service");
  if (root.service) return childList(root.service, "service");
  return [];
}

export function parseBoard(payload: unknown): ParsedBoard {
  const root = unwrapRoot(payload);
  const services = extractServices(root)
    .map(parseService)
    .filter((service): service is ParsedService => service !== null);
  return {
    crs: text(root.crs).toUpperCase(),
    locationName: text(root.locationName),
    platformAvailable: !flagFalse(root.platformAvailable),
    services,
  };
}

export function parseServiceDetails(payload: unknown): ParsedService | null {
  const root = unwrapRoot(payload);
  const direct = parseService(root);
  if (direct) return direct;
  const nested = extractServices(root)[0];
  return nested ? parseService(nested) : null;
}

function incomingAssociation(associations: AssociationInfo[]): AssociationInfo | undefined {
  return associations.find((item) => item.category === "linked-from" || item.category === "join");
}

function hintKeyFor(association: AssociationInfo | undefined): string | null {
  if (!association) return null;
  const id = association.rid || association.headcode || association.origin || "stock";
  return `${association.category}:${id}`;
}

function dedupeAssociations(items: AssociationInfo[]): AssociationInfo[] {
  const seen = new Set<string>();
  const result: AssociationInfo[] = [];
  for (const item of items) {
    const key = `${item.category}|${item.rid ?? ""}|${item.headcode ?? ""}|${item.origin ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function servicesMatch(left: ParsedService, right: ParsedService): boolean {
  if (left.rid && right.rid && left.rid === right.rid) return true;
  if (left.serviceId && right.serviceId && left.serviceId === right.serviceId) return true;
  if (
    left.headcode &&
    right.headcode &&
    left.headcode === right.headcode &&
    left.scheduledDeparture &&
    left.scheduledDeparture === right.scheduledDeparture
  ) {
    return true;
  }
  return Boolean(
    left.scheduledDeparture &&
      left.scheduledDeparture === right.scheduledDeparture &&
      left.destinationCrs &&
      left.destinationCrs === right.destinationCrs &&
      left.operatorCode &&
      left.operatorCode === right.operatorCode,
  );
}

/**
 * Public board platform → confirmed.
 * Staff-only platform (including `platformIsHidden` / unreliable aliases) → advisory.
 * Linked-from or join association and still no platform → incoming stock hint.
 */
export function toDeparture(pub: ParsedService, staff: ParsedService | null): Departure {
  const associations = dedupeAssociations([...(staff?.associations ?? []), ...pub.associations]);
  const incoming = incomingAssociation(associations);
  let platform: string | null = null;
  let confidence: PlatformConfidence = "none";

  if (pub.platform && !pub.platformHidden) {
    platform = pub.platform;
    confidence = "confirmed";
  } else if (staff?.platform) {
    platform = staff.platform;
    confidence = "advisory";
  } else if (pub.platform && pub.platformHidden) {
    platform = pub.platform;
    confidence = "advisory";
  } else if (incoming) {
    confidence = "incoming-stock";
  }

  const coaches = pub.coaches.length > 0 ? pub.coaches : (staff?.coaches ?? []);
  const isReverseFormation = pub.isReverseFormation || Boolean(staff?.isReverseFormation);
  const length = pub.length ?? staff?.length ?? (coaches.length > 0 ? coaches.length : undefined);
  const formation: FormationInfo | null =
    coaches.length > 0
      ? {
          coaches,
          length: coaches.length,
          isReverseFormation,
          source: "live",
        }
      : null;

  const rid = pub.rid || staff?.rid;
  const headcode = pub.headcode || staff?.headcode;
  const delayReason = pub.delayReason || staff?.delayReason;

  return {
    serviceId: pub.serviceId,
    ...(rid ? { rid } : {}),
    ...(headcode ? { headcode } : {}),
    operator: pub.operator,
    operatorCode: pub.operatorCode || staff?.operatorCode || "",
    origin: pub.origin || staff?.origin || "",
    originCrs: pub.originCrs || staff?.originCrs || "",
    destination: pub.destination,
    destinationCrs: pub.destinationCrs || staff?.destinationCrs || "",
    scheduledDeparture: pub.scheduledDeparture || staff?.scheduledDeparture || "",
    estimatedDeparture: pub.cancelled ? "Cancelled" : pub.estimatedDeparture,
    platform,
    confidence,
    cancelled: pub.cancelled,
    ...(length !== undefined ? { length } : {}),
    isReverseFormation,
    formation,
    associations,
    hintKey: hintKeyFor(incoming),
    ...(delayReason ? { delayReason } : {}),
    subsequentCalls: pub.subsequentCalls.length > 0 ? pub.subsequentCalls : (staff?.subsequentCalls ?? []),
  };
}

export function mergeBoards(publicServices: ParsedService[], staffServices: ParsedService[]): Departure[] {
  return publicServices.map((service) => {
    const staff = staffServices.find((candidate) => servicesMatch(service, candidate)) ?? null;
    return toDeparture(service, staff);
  });
}
