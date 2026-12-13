import { bytesToBase64Url } from "../src/lib/base64url";
import type { Env, PushStore } from "./env";
import { sendWebPush, type PushSubscriptionKeys, type VapidKeys } from "./webpush";

export interface DispatchRequest {
  title: string;
  message: string;
  url?: string;
  priority?: number;
}

export interface ChannelResult {
  channel: "pushover" | "web-push";
  status: "sent" | "skipped" | "failed";
  detail?: string;
}

const memorySubs = new Map<string, PushSubscriptionKeys>();

export function clearMemoryPushSubscriptions(): void {
  memorySubs.clear();
}

async function subscriptionKey(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return `sub:${bytesToBase64Url(new Uint8Array(digest))}`;
}

function parseSubscription(value: unknown): PushSubscriptionKeys | null {
  if (!value || typeof value !== "object") return null;
  const record = value as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };
  if (typeof record.endpoint !== "string" || !record.endpoint.startsWith("https://")) return null;
  const p256dh = record.keys?.p256dh;
  const auth = record.keys?.auth;
  if (typeof p256dh !== "string" || typeof auth !== "string" || !p256dh || !auth) return null;
  return { endpoint: record.endpoint, keys: { p256dh, auth } };
}

async function readStore(store: PushStore | undefined): Promise<PushSubscriptionKeys[]> {
  const found = new Map<string, PushSubscriptionKeys>();
  for (const [endpoint, subscription] of memorySubs) found.set(endpoint, subscription);
  if (!store) return [...found.values()];
  const listed = await store.list({ prefix: "sub:" });
  for (const key of listed.keys) {
    const raw = await store.get(key.name);
    if (!raw) continue;
    try {
      const parsed = parseSubscription(JSON.parse(raw) as unknown);
      if (parsed) found.set(parsed.endpoint, parsed);
    } catch {
      // Ignore a corrupt KV record rather than failing the whole dispatch.
    }
  }
  return [...found.values()];
}

export async function saveSubscription(env: Env, value: unknown): Promise<{ stored: boolean; durable: boolean }> {
  const subscription = parseSubscription(value);
  if (!subscription) throw new Error("A push subscription needs an https endpoint plus keys.p256dh and keys.auth");
  memorySubs.set(subscription.endpoint, subscription);
  if (env.PUSH_KV) {
    const key = await subscriptionKey(subscription.endpoint);
    await env.PUSH_KV.put(key, JSON.stringify(subscription));
    return { stored: true, durable: true };
  }
  return { stored: true, durable: false };
}

export async function deleteSubscription(env: Env, value: unknown): Promise<boolean> {
  const endpoint =
    value && typeof value === "object" && "endpoint" in value && typeof value.endpoint === "string"
      ? value.endpoint
      : "";
  if (!endpoint) return false;
  memorySubs.delete(endpoint);
  if (env.PUSH_KV) await env.PUSH_KV.delete(await subscriptionKey(endpoint));
  return true;
}

async function sendPushover(env: Env, request: DispatchRequest): Promise<void> {
  const priority = request.priority ?? Number(env.PUSHOVER_PRIORITY ?? "1");
  const body = new URLSearchParams({
    token: env.PUSHOVER_APP_TOKEN ?? "",
    user: env.PUSHOVER_USER_KEY ?? "",
    title: request.title.slice(0, 250),
    message: request.message.slice(0, 1024),
    priority: String(Number.isFinite(priority) ? priority : 1),
    url: request.url ?? "",
    url_title: "Open Platform Sniper",
  });
  if (priority === 2) {
    body.set("retry", "30");
    body.set("expire", "300");
  }
  const response = await fetch("https://api.pushover.net/1/messages.json", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    const detail = (await response.text()).replace(/\s+/gu, " ").slice(0, 160);
    throw new Error(`Pushover ${response.status}${detail ? `: ${detail}` : ""}`);
  }
}

function vapidFromEnv(env: Env): VapidKeys | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  return {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT || "mailto:platform-sniper@localhost",
  };
}

export async function dispatchAlert(env: Env, request: DispatchRequest): Promise<ChannelResult[]> {
  const results: ChannelResult[] = [];

  if (env.PUSHOVER_APP_TOKEN && env.PUSHOVER_USER_KEY) {
    try {
      await sendPushover(env, request);
      results.push({ channel: "pushover", status: "sent" });
    } catch (error) {
      results.push({
        channel: "pushover",
        status: "failed",
        detail: error instanceof Error ? error.message : "Pushover failed",
      });
    }
  } else {
    results.push({ channel: "pushover", status: "skipped", detail: "Pushover tokens are not set" });
  }

  const vapid = vapidFromEnv(env);
  const subscriptions = await readStore(env.PUSH_KV);
  if (!vapid) {
    results.push({
      channel: "web-push",
      status: "skipped",
      detail: subscriptions.length
        ? "VAPID keys are not set"
        : "VAPID keys are not set and there are no subscriptions",
    });
    return results;
  }
  if (subscriptions.length === 0) {
    results.push({ channel: "web-push", status: "skipped", detail: "No push subscriptions stored" });
    return results;
  }

  const sent: string[] = [];
  const failed: string[] = [];
  for (const subscription of subscriptions.slice(0, 20)) {
    try {
      await sendWebPush(subscription, { title: request.title, body: request.message, url: request.url }, vapid);
      sent.push(subscription.endpoint);
    } catch (error) {
      failed.push(error instanceof Error ? error.message : "send failed");
    }
  }
  if (sent.length > 0 && failed.length === 0) {
    results.push({ channel: "web-push", status: "sent", detail: `${sent.length} device${sent.length === 1 ? "" : "s"}` });
  } else if (sent.length > 0) {
    results.push({ channel: "web-push", status: "sent", detail: `${sent.length} sent, ${failed.length} failed` });
  } else {
    results.push({ channel: "web-push", status: "failed", detail: failed[0] ?? "Web Push failed" });
  }
  return results;
}
