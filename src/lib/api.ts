import type { CoachPositionResult, Departure, PlatformAlert, PlatformSnapshot } from "./types";

export interface MetaResponse {
  mock: boolean;
  staff: boolean;
  pushover: boolean;
  vapidPublicKey: string | null;
  pollSeconds: number;
}

export interface BoardResponse {
  crs: string;
  locationName: string;
  generatedAt: string;
  mock: boolean;
  staff: boolean;
  warnings: string[];
  services: Departure[];
}

export interface WatchResponse {
  service: Departure;
  snapshot: PlatformSnapshot;
  alert: PlatformAlert | null;
  coach: CoachPositionResult;
  mock: boolean;
  staff: boolean;
  warnings: string[];
  polledAt: string;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // The body was not JSON.
  }
  return response.statusText || "Request failed";
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as T;
}

export function fetchMeta(): Promise<MetaResponse> {
  return getJson("/api/meta");
}

export function fetchBoard(crs: string): Promise<BoardResponse> {
  return getJson(`/api/departures?crs=${encodeURIComponent(crs)}`);
}

export function watchPath(input: {
  crs: string;
  serviceId: string;
  coach?: string;
  rid?: string;
  previous?: PlatformSnapshot | null;
}): string {
  const params = new URLSearchParams({
    crs: input.crs,
    serviceId: input.serviceId,
  });
  if (input.coach) params.set("coach", input.coach);
  if (input.rid) params.set("rid", input.rid);
  if (input.previous) {
    params.set("hasPrev", "1");
    params.set("prevPlatform", input.previous.platform ?? "");
    params.set("prevConfidence", input.previous.confidence);
    params.set("prevHintKey", input.previous.hintKey ?? "");
  }
  return `/api/watch?${params.toString()}`;
}

export function fetchWatch(input: Parameters<typeof watchPath>[0]): Promise<WatchResponse> {
  return getJson(watchPath(input));
}
