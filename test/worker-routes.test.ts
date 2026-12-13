import { afterEach, describe, expect, it, vi } from "vitest";
import { clearMemoryPushSubscriptions } from "../worker/dispatch";
import type { Env } from "../worker/env";
import { handleRequest } from "../worker/index";
import { encryptPushPayload } from "../worker/webpush";
import { bytesToBase64Url } from "../src/lib/base64url";

const assets = {
  fetch: async () => new Response("asset-shell", { status: 200, headers: { "content-type": "text/html" } }),
};

function env(overrides: Partial<Env> = {}): Env {
  return { ASSETS: assets, MOCK_MODE: "true", ...overrides };
}

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  clearMemoryPushSubscriptions();
});

describe("worker routes in mock mode", () => {
  it("reports demo mode from health", async () => {
    const response = await handleRequest(new Request("http://sniper.test/api/health"), env());
    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toMatchObject({ ok: true, mock: true, staff: false });
  });

  it("returns a Kings Cross board with confirmed, advisory and incoming-stock services", async () => {
    const response = await handleRequest(new Request("http://sniper.test/api/departures?crs=kgx"), env());
    expect(response.status).toBe(200);
    const body = await bodyOf(response);
    const services = body.services as Array<{ serviceId: string; confidence: string; platform: string | null; isReverseFormation: boolean }>;
    expect(body.mock).toBe(true);
    expect(body.locationName).toBe("London Kings Cross");
    expect(services.find((service) => service.serviceId === "mock-kgx-edin")).toMatchObject({
      confidence: "incoming-stock",
      platform: null,
    });
    expect(services.find((service) => service.serviceId === "mock-kgx-leeds")).toMatchObject({
      confidence: "confirmed",
      platform: "4",
    });
    expect(services.find((service) => service.serviceId === "mock-kgx-aber")).toMatchObject({
      confidence: "advisory",
      platform: "8",
      isReverseFormation: true,
    });
  });

  it("rejects a missing or malformed CRS", async () => {
    expect((await handleRequest(new Request("http://sniper.test/api/departures"), env())).status).toBe(400);
    expect((await handleRequest(new Request("http://sniper.test/api/departures?crs=KING"), env())).status).toBe(400);
  });

  it("alerts when a watched platform appears and stays quiet on the next identical poll", async () => {
    const first = await handleRequest(
      new Request(
        "http://sniper.test/api/watch?crs=KGX&serviceId=mock-kgx-leeds&hasPrev=1&prevPlatform=&prevConfidence=none",
      ),
      env(),
    );
    const firstBody = await bodyOf(first);
    expect(firstBody.alert).toMatchObject({ kind: "allocated", platform: "4", confidence: "confirmed" });

    const second = await handleRequest(
      new Request(
        "http://sniper.test/api/watch?crs=KGX&serviceId=mock-kgx-leeds&hasPrev=1&prevPlatform=4&prevConfidence=confirmed",
      ),
      env(),
    );
    const secondBody = await bodyOf(second);
    expect(secondBody.alert).toBeNull();
    expect(secondBody.snapshot).toMatchObject({ platform: "4", confidence: "confirmed" });
  });

  it("resolves a live coach on the watch payload, including reverse formation", async () => {
    const edin = await bodyOf(
      await handleRequest(
        new Request("http://sniper.test/api/watch?crs=KGX&serviceId=mock-kgx-edin&coach=H"),
        env(),
      ),
    );
    const edinCoach = edin.coach as { formationSource: string; selected: { quiet: boolean; zone: string } };
    expect(edinCoach.formationSource).toBe("live");
    expect(edinCoach.selected.quiet).toBe(true);
    expect(edinCoach.selected.zone).toBe("Middle of the platform");

    const aber = await bodyOf(
      await handleRequest(
        new Request("http://sniper.test/api/watch?crs=KGX&serviceId=mock-kgx-aber&coach=A"),
        env(),
      ),
    );
    const aberCoach = aber.coach as { isReverseFormation: boolean; selected: { zone: string; letter: string } };
    expect(aberCoach.isReverseFormation).toBe(true);
    expect(aberCoach.selected.zone).toBe("Near buffer stops");
  });

  it("404s an unknown demo service and serves the app shell for other paths", async () => {
    expect(
      (await handleRequest(new Request("http://sniper.test/api/watch?crs=KGX&serviceId=nope"), env())).status,
    ).toBe(404);
    const page = await handleRequest(new Request("http://sniper.test/"), env());
    expect(await page.text()).toBe("asset-shell");
  });
});

describe("worker routes against RDM", () => {
  it("sends the public key only to the public board and never returns it", async () => {
    const calls: Array<{ url: string; apiKey: string | null }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({ url, apiKey: headers.get("x-apikey") });
      if (url.includes("GetDepartureBoard/KGX")) {
        return Response.json({
          crs: "KGX",
          locationName: "London Kings Cross",
          trainServices: [
            {
              serviceID: "live-1",
              std: "09:00",
              etd: "On time",
              platform: "5",
              operator: "London North Eastern Railway",
              operatorCode: "GR",
              length: 9,
              isReverseFormation: false,
              origin: [{ locationName: "London Kings Cross", crs: "KGX" }],
              destination: [{ locationName: "Edinburgh", crs: "EDB" }],
              formation: { coaches: [{ number: "A", coachClass: "Standard" }, { number: "M", coachClass: "First" }] },
            },
          ],
        });
      }
      return new Response("unused", { status: 404 });
    });

    const response = await handleRequest(new Request("http://sniper.test/api/departures?crs=KGX"), env({
      MOCK_MODE: "false",
      RDM_PUBLIC_API_KEY: "public-key-secret",
    }));
    expect(response.status).toBe(200);
    const raw = await response.text();
    expect(raw).not.toContain("public-key-secret");
    const body = JSON.parse(raw) as { services: Array<{ platform: string; confidence: string; formation: { isReverseFormation: boolean } }> };
    expect(body.services[0]).toMatchObject({ platform: "5", confidence: "confirmed" });
    expect(body.services[0]?.formation.isReverseFormation).toBe(false);
    expect(calls[0]?.url).toContain("GetDepartureBoard/KGX");
    expect(calls[0]?.apiKey).toBe("public-key-secret");
    expect(calls.some((call) => call.url.includes("staff"))).toBe(false);
  });

  it("keeps the public service when the staff board fails", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const key = new Headers(init?.headers).get("x-apikey");
      if (url.includes("GetServiceDetails")) {
        expect(key).toBe("public-key");
        return Response.json({
          serviceID: "live-1",
          std: "09:00",
          etd: "On time",
          operator: "London North Eastern Railway",
          operatorCode: "GR",
          origin: [{ locationName: "London Kings Cross", crs: "KGX" }],
          destination: [{ locationName: "Edinburgh", crs: "EDB" }],
        });
      }
      if (url.includes("GetDepartureBoardByCRS")) {
        expect(key).toBe("staff-key");
        return new Response("staff down", { status: 500 });
      }
      return new Response("no", { status: 404 });
    });

    const response = await handleRequest(
      new Request("http://sniper.test/api/watch?crs=KGX&serviceId=live-1&hasPrev=1&prevConfidence=none"),
      env({ MOCK_MODE: "false", RDM_PUBLIC_API_KEY: "public-key", RDM_STAFF_API_KEY: "staff-key" }),
    );
    expect(response.status).toBe(200);
    const body = await bodyOf(response);
    expect(body.service).toMatchObject({ platform: null, confidence: "none" });
    expect(body.warnings).toEqual([expect.stringContaining("500")]);
    expect(JSON.stringify(body)).not.toContain("staff-key");
  });

  it("merges a hidden staff platform into an advisory watch", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("GetServiceDetails")) {
        return Response.json({
          serviceID: "live-2",
          std: "10:15",
          etd: "On time",
          operator: "Avanti West Coast",
          operatorCode: "VT",
          length: 11,
          origin: [{ locationName: "London Euston", crs: "EUS" }],
          destination: [{ locationName: "Manchester Piccadilly", crs: "MAN" }],
        });
      }
      if (url.includes("GetDepartureBoardByCRS/EUS")) {
        return Response.json({
          trainServices: {
            service: {
              rid: "202612139999",
              trainid: "1H12",
              std: "10:15",
              operator: "Avanti West Coast",
              operatorCode: "VT",
              platform: "12",
              platformIsHidden: "true",
              destination: { locationName: "Manchester Piccadilly", crs: "MAN" },
              associations: {
                association: {
                  category: "Linked-From",
                  trainid: "1A10",
                  origin: "Birmingham New Street",
                  originCRS: "BHM",
                },
              },
            },
          },
        });
      }
      return new Response("no", { status: 404 });
    });

    const response = await handleRequest(
      new Request("http://sniper.test/api/watch?crs=EUS&serviceId=live-2"),
      env({ MOCK_MODE: "false", RDM_PUBLIC_API_KEY: "public-key", RDM_STAFF_API_KEY: "staff-key" }),
    );
    const body = await bodyOf(response);
    expect(body.service).toMatchObject({
      platform: "12",
      confidence: "advisory",
      hintKey: "linked-from:1A10",
    });
    const associations = (body.service as { associations: Array<{ originCrs?: string }> }).associations;
    expect(associations[0]?.originCrs).toBe("BHM");
  });
});

describe("alert dispatch", () => {
  it("posts to Pushover when tokens are set and skips Web Push without VAPID keys", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(input));
      const params = new URLSearchParams(String(init?.body ?? ""));
      expect(params.get("token")).toBe("app-token");
      expect(params.get("user")).toBe("user-key");
      expect(params.get("message")).toContain("Platform 5");
      expect(params.get("priority")).toBe("1");
      return Response.json({ status: 1 });
    });

    const response = await handleRequest(
      new Request("http://sniper.test/api/alerts/dispatch", {
        method: "POST",
        body: JSON.stringify({ title: "Platform 5", message: "Platform 5 confirmed" }),
      }),
      env({ PUSHOVER_APP_TOKEN: "app-token", PUSHOVER_USER_KEY: "user-key" }),
    );
    const body = await bodyOf(response);
    expect(calls).toEqual(["https://api.pushover.net/1/messages.json"]);
    expect(body.channels).toEqual([
      { channel: "pushover", status: "sent" },
      expect.objectContaining({ channel: "web-push", status: "skipped" }),
    ]);
  });

  it("stores a push subscription and rejects a broken one", async () => {
    const ok = await handleRequest(
      new Request("http://sniper.test/api/push/subscribe", {
        method: "POST",
        body: JSON.stringify({
          endpoint: "https://push.example/device",
          keys: { p256dh: "pub", auth: "auth" },
        }),
      }),
      env(),
    );
    expect(await bodyOf(ok)).toEqual({ stored: true, durable: false });

    const bad = await handleRequest(
      new Request("http://sniper.test/api/push/subscribe", {
        method: "POST",
        body: JSON.stringify({ endpoint: "http://insecure.example" }),
      }),
      env(),
    );
    expect(bad.status).toBe(400);
  });

  it("encrypts a Web Push payload", async () => {
    const keys = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const encrypted = await encryptPushPayload(
      {
        endpoint: "https://push.example/device",
        keys: { p256dh: bytesToBase64Url(raw), auth: bytesToBase64Url(auth) },
      },
      new TextEncoder().encode("platform 5"),
    );
    expect(encrypted.length).toBeGreaterThan(80);
    expect(encrypted[20]).toBe(65);
  });
});
