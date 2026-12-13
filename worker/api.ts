import { resolveCoachPosition } from "../src/lib/coach-position";
import { mockBoard, mockService } from "../src/lib/mock";
import { mergeBoards, parseBoard, parseServiceDetails, servicesMatch, toDeparture } from "../src/lib/normalise";
import { detectPlatformTransition, snapshotOf } from "../src/lib/platform-state";
import { stationByCrs } from "../src/lib/stations";
import type { Departure, PlatformConfidence, PlatformSnapshot } from "../src/lib/types";
import { deleteSubscription, dispatchAlert, saveSubscription } from "./dispatch";
import { isMockMode, staffEnabled, type Env } from "./env";
import { fetchPublicBoard, fetchPublicDetails, fetchStaffBoard, fetchStaffDetails, RdmError } from "./rdm";

const CONFIDENCE: PlatformConfidence[] = ["none", "incoming-stock", "advisory", "confirmed"];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
    },
  });
}

function error(message: string, status: number): Response {
  return json({ error: message }, status);
}

function readCrs(url: URL): string | Response {
  const crs = (url.searchParams.get("crs") ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/u.test(crs)) return error("crs must be a 3-letter station code", 400);
  return crs;
}

function previousSnapshot(url: URL): PlatformSnapshot | null {
  if (url.searchParams.get("hasPrev") !== "1") return null;
  const confidence = url.searchParams.get("prevConfidence");
  const safe = CONFIDENCE.find((item) => item === confidence) ?? "none";
  const platform = (url.searchParams.get("prevPlatform") ?? "").trim();
  const hint = (url.searchParams.get("prevHintKey") ?? "").trim();
  return {
    platform: platform || null,
    confidence: safe,
    hintKey: hint || null,
  };
}

async function liveBoard(env: Env, crs: string): Promise<{ services: Departure[]; warnings: string[] }> {
  const warnings: string[] = [];
  let publicPayload: unknown;
  try {
    publicPayload = await fetchPublicBoard(env, crs);
  } catch (cause) {
    const message = cause instanceof RdmError ? cause.message : "Public departure board failed";
    throw new RdmError(message, cause instanceof RdmError ? cause.status : 502);
  }
  const pub = parseBoard(publicPayload);
  let staffServices = parseBoard({}).services;
  if (staffEnabled(env)) {
    try {
      staffServices = parseBoard(await fetchStaffBoard(env, crs)).services;
    } catch (cause) {
      warnings.push(cause instanceof Error ? cause.message : "Staff board unavailable");
    }
  }
  return { services: mergeBoards(pub.services, staffServices), warnings };
}

async function liveService(env: Env, crs: string, serviceId: string, rid: string): Promise<{
  service: Departure;
  warnings: string[];
}> {
  const warnings: string[] = [];
  let parsed = null;
  try {
    parsed = parseServiceDetails(await fetchPublicDetails(env, serviceId));
  } catch (cause) {
    warnings.push(cause instanceof Error ? cause.message : "Service details unavailable");
  }

  if (!parsed) {
    const board = await liveBoard(env, crs);
    warnings.push(...board.warnings);
    const found = board.services.find((service) => service.serviceId === serviceId);
    if (!found) throw new RdmError("Service not on the departure board", 404);
    return { service: found, warnings };
  }

  const pub = parsed;
  let staff = null;
  if (staffEnabled(env)) {
    const staffRid = rid || pub.rid || "";
    if (staffRid) {
      try {
        staff = parseServiceDetails(await fetchStaffDetails(env, staffRid));
      } catch (cause) {
        warnings.push(cause instanceof Error ? cause.message : "Staff service details unavailable");
      }
    }
    if (!staff) {
      try {
        const board = parseBoard(await fetchStaffBoard(env, crs));
        staff = board.services.find((candidate) => servicesMatch(pub, candidate)) ?? null;
      } catch (cause) {
        warnings.push(cause instanceof Error ? cause.message : "Staff board unavailable");
      }
    }
  }

  return { service: toDeparture(pub, staff), warnings };
}

function watchBody(service: Departure, url: URL, mock: boolean, staff: boolean, warnings: string[]) {
  const snapshot = snapshotOf(service);
  const previous = previousSnapshot(url);
  const alert = previous ? detectPlatformTransition(previous, snapshot) : null;
  const coachLetter = url.searchParams.get("coach");
  const coach = resolveCoachPosition({
    coachLetter,
    operator: service.operator,
    operatorCode: service.operatorCode,
    length: service.length,
    formation: service.formation,
    isReverseFormation: service.isReverseFormation,
    stationCrs: url.searchParams.get("crs") ?? service.originCrs,
  });
  return {
    service,
    snapshot,
    alert,
    coach,
    mock,
    staff,
    warnings,
    polledAt: new Date().toISOString(),
  };
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("Body must be JSON");
  }
}

export async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/+$/u, "") || "/";
  const mock = isMockMode(env);

  if (request.method === "GET" && path === "/api/health") {
    return json({
      ok: true,
      mock,
      staff: staffEnabled(env),
      pushover: Boolean(env.PUSHOVER_APP_TOKEN && env.PUSHOVER_USER_KEY),
      vapidPublicKey: env.VAPID_PUBLIC_KEY || null,
    });
  }

  if (request.method === "GET" && path === "/api/meta") {
    return json({
      mock,
      staff: staffEnabled(env),
      pushover: Boolean(env.PUSHOVER_APP_TOKEN && env.PUSHOVER_USER_KEY),
      vapidPublicKey: env.VAPID_PUBLIC_KEY || null,
      pollSeconds: 5,
    });
  }

  if (request.method === "GET" && path === "/api/departures") {
    const crs = readCrs(url);
    if (crs instanceof Response) return crs;
    if (mock) {
      const board = mockBoard(crs);
      return json({
        crs: board.crs,
        locationName: board.locationName,
        generatedAt: new Date().toISOString(),
        mock: true,
        staff: false,
        warnings: [],
        services: board.services,
      });
    }
    try {
      const board = await liveBoard(env, crs);
      const known = stationByCrs(crs);
      return json({
        crs,
        locationName: known?.name ?? crs,
        generatedAt: new Date().toISOString(),
        mock: false,
        staff: staffEnabled(env),
        warnings: board.warnings,
        services: board.services,
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Departure board failed";
      return error(message, cause instanceof RdmError ? 502 : 502);
    }
  }

  if (request.method === "GET" && path === "/api/watch") {
    const crs = readCrs(url);
    if (crs instanceof Response) return crs;
    const serviceId = (url.searchParams.get("serviceId") ?? "").trim();
    if (!serviceId) return error("serviceId is required", 400);
    if (mock) {
      const service = mockService(crs, serviceId);
      if (!service) return error("Service not on the demo board", 404);
      return json(watchBody(service, url, true, false, []));
    }
    try {
      const rid = (url.searchParams.get("rid") ?? "").trim();
      const found = await liveService(env, crs, serviceId, rid);
      return json(watchBody(found.service, url, false, staffEnabled(env), found.warnings));
    } catch (cause) {
      if (cause instanceof RdmError && cause.status === 404) return error(cause.message, 404);
      const message = cause instanceof Error ? cause.message : "Watch failed";
      return error(message, 502);
    }
  }

  if (request.method === "POST" && path === "/api/alerts/dispatch") {
    let body: unknown;
    try {
      body = await readJson(request);
    } catch (cause) {
      return error(cause instanceof Error ? cause.message : "Invalid JSON", 400);
    }
    const record = body && typeof body === "object" ? (body as { title?: unknown; message?: unknown; url?: unknown; priority?: unknown }) : {};
    const title = typeof record.title === "string" ? record.title.trim() : "";
    const message = typeof record.message === "string" ? record.message.trim() : "";
    if (!title || !message) return error("title and message are required", 400);
    const priority = typeof record.priority === "number" ? record.priority : undefined;
    const target = typeof record.url === "string" ? record.url : undefined;
    const channels = await dispatchAlert(env, {
      title,
      message,
      ...(target ? { url: target } : {}),
      ...(priority !== undefined ? { priority } : {}),
    });
    return json({ ok: channels.some((channel) => channel.status === "sent"), channels });
  }

  if (path === "/api/push/subscribe" && (request.method === "POST" || request.method === "DELETE")) {
    let body: unknown;
    try {
      body = await readJson(request);
    } catch (cause) {
      return error(cause instanceof Error ? cause.message : "Invalid JSON", 400);
    }
    try {
      if (request.method === "DELETE") {
        const removed = await deleteSubscription(env, body);
        return json({ removed });
      }
      const saved = await saveSubscription(env, body);
      return json(saved);
    } catch (cause) {
      return error(cause instanceof Error ? cause.message : "Invalid subscription", 400);
    }
  }

  return error("Not found", 404);
}
