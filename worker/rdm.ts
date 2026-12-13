import { darwinTimestamp } from "../src/lib/time";
import type { Env } from "./env";

export const RDM_DEFAULTS = {
  publicBoard:
    "https://api1.raildata.org.uk/1010-live-departure-board-dep1_2/LDBWS/api/20220120/GetDepartureBoard",
  publicDetails:
    "https://api1.raildata.org.uk/1010-service-details1_2/LDBWS/api/20220120/GetServiceDetails",
  staffBoard:
    "https://api1.raildata.org.uk/1010-live-departure-board---staff-version1_0/LDBSVWS/api/20220120/GetDepartureBoardByCRS",
  staffDetails:
    "https://api1.raildata.org.uk/1010-query-services-and-service-details1_0/LDBSVWS/api/20220120/GetServiceDetailsByRID",
};

function trimBase(url: string): string {
  return url.replace(/\/+$/u, "");
}

export function publicBoardUrl(env: Env, crs: string): string {
  const base = trimBase(env.PUBLIC_BOARD_URL || RDM_DEFAULTS.publicBoard);
  const url = new URL(`${base}/${encodeURIComponent(crs)}`);
  url.searchParams.set("numRows", "20");
  return url.toString();
}

export function publicDetailsUrl(env: Env, serviceId: string): string {
  const base = trimBase(env.PUBLIC_DETAILS_URL || RDM_DEFAULTS.publicDetails);
  return `${base}/${encodeURIComponent(serviceId)}`;
}

export function staffBoardUrl(env: Env, crs: string, now = new Date()): string {
  const base = trimBase(env.STAFF_BOARD_URL || RDM_DEFAULTS.staffBoard);
  const url = new URL(`${base}/${encodeURIComponent(crs)}/${darwinTimestamp(now)}`);
  url.searchParams.set("numRows", "20");
  return url.toString();
}

export function staffDetailsUrl(env: Env, rid: string): string {
  const base = trimBase(env.STAFF_DETAILS_URL || RDM_DEFAULTS.staffDetails);
  return `${base}/${encodeURIComponent(rid)}`;
}

export class RdmError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "RdmError";
    this.status = status;
  }
}

async function rdmGet(url: string, apiKey: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: {
      "x-apikey": apiKey,
      accept: "application/json",
      "user-agent": "PlatformSniper/0.1",
    },
    signal: AbortSignal.timeout(8000),
  });
  const body = await response.text();
  if (!response.ok) {
    const snippet = body.replace(/\s+/gu, " ").slice(0, 180);
    throw new RdmError(`RDM ${response.status}${snippet ? `: ${snippet}` : ""}`, response.status);
  }
  if (!body) return {};
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new RdmError("RDM returned a non-JSON body", response.status);
  }
}

export function fetchPublicBoard(env: Env, crs: string): Promise<unknown> {
  return rdmGet(publicBoardUrl(env, crs), env.RDM_PUBLIC_API_KEY ?? "");
}

export function fetchPublicDetails(env: Env, serviceId: string): Promise<unknown> {
  return rdmGet(publicDetailsUrl(env, serviceId), env.RDM_PUBLIC_API_KEY ?? "");
}

export function fetchStaffBoard(env: Env, crs: string): Promise<unknown> {
  return rdmGet(staffBoardUrl(env, crs), env.RDM_STAFF_API_KEY ?? "");
}

export function fetchStaffDetails(env: Env, rid: string): Promise<unknown> {
  return rdmGet(staffDetailsUrl(env, rid), env.RDM_STAFF_API_KEY ?? "");
}
