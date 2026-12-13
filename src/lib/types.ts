export type PlatformConfidence = "none" | "incoming-stock" | "advisory" | "confirmed";

export type AlertKind = "allocated" | "confirmed" | "changed" | "incoming-hint";

export type CoachClass = "First" | "Standard" | "Mixed" | "Unknown";

export interface PlatformSnapshot {
  platform: string | null;
  confidence: PlatformConfidence;
  hintKey: string | null;
}

export interface PlatformAlert {
  kind: AlertKind;
  platform: string | null;
  previousPlatform: string | null;
  confidence: PlatformConfidence;
  message: string;
}

export interface CoachInfo {
  letter: string;
  coachClass: CoachClass;
  /** 0–100 when Darwin sent a loading figure. */
  loading?: number;
  toilet?: boolean;
  quiet?: boolean;
  unreserved?: boolean;
}

export interface FormationInfo {
  coaches: CoachInfo[];
  length: number;
  isReverseFormation: boolean;
  source: "live" | "curated";
}

export type AssociationCategory = "join" | "divide" | "linked-from" | "linked-to";

export interface AssociationInfo {
  category: AssociationCategory;
  rid?: string;
  uid?: string;
  headcode?: string;
  origin?: string;
  originCrs?: string;
  destination?: string;
  destinationCrs?: string;
}

export interface CallingPoint {
  name: string;
  crs: string;
  time: string;
}

export interface Departure {
  serviceId: string;
  rid?: string;
  headcode?: string;
  operator: string;
  operatorCode: string;
  origin: string;
  originCrs: string;
  destination: string;
  destinationCrs: string;
  scheduledDeparture: string;
  estimatedDeparture: string;
  platform: string | null;
  confidence: PlatformConfidence;
  cancelled: boolean;
  length?: number;
  isReverseFormation: boolean;
  formation: FormationInfo | null;
  associations: AssociationInfo[];
  hintKey: string | null;
  delayReason?: string;
  subsequentCalls: CallingPoint[];
}

/** A service parsed from one RDM payload, before public/staff merge. */
export interface ParsedService {
  serviceId: string;
  rid?: string;
  headcode?: string;
  operator: string;
  operatorCode: string;
  origin: string;
  originCrs: string;
  destination: string;
  destinationCrs: string;
  scheduledDeparture: string;
  estimatedDeparture: string;
  platform: string | null;
  /** Staff `platformIsHidden`, or the public-feed aliases for an unconfirmed platform. */
  platformHidden: boolean;
  cancelled: boolean;
  length?: number;
  isReverseFormation: boolean;
  coaches: CoachInfo[];
  associations: AssociationInfo[];
  delayReason?: string;
  subsequentCalls: CallingPoint[];
}

export interface CoachSlot {
  letter: string;
  coachClass: CoachClass;
  quiet: boolean;
  unreserved: boolean;
  loading?: number;
  end: "front" | "middle" | "rear";
  zone: string;
}

export interface CoachPositionResult {
  coaches: CoachSlot[];
  selected: (CoachSlot & { detail: string }) | null;
  formationSource: "live" | "usual" | "unknown";
  /** How the physical platform end was chosen. */
  orientation: "terminus" | "direction" | "unknown";
  isReverseFormation: boolean;
  fleetLabel: string | null;
  headline: string;
  note: string;
}
