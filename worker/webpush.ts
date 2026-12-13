import { base64UrlToBytes, bytesToBase64Url } from "../src/lib/base64url";

export interface PushSubscriptionKeys {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

/** A fresh ArrayBuffer, which the DOM WebCrypto types accept. */
function raw(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const size = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", raw(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: raw(salt), info: raw(info) },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

async function importEcdhPublic(bytes: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw(bytes), { name: "ECDH", namedCurve: "P-256" }, true, []);
}

async function importVapidPrivate(keys: VapidKeys): Promise<CryptoKey> {
  const pub = base64UrlToBytes(keys.publicKey);
  const priv = base64UrlToBytes(keys.privateKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID public key must be a 65-byte uncompressed P-256 point");
  if (priv.length !== 32) throw new Error("VAPID private key must be 32 bytes");
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: bytesToBase64Url(pub.slice(1, 33)),
    y: bytesToBase64Url(pub.slice(33, 65)),
    d: bytesToBase64Url(priv),
  };
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}

async function vapidJwt(endpoint: string, keys: VapidKeys): Promise<string> {
  const audience = new URL(endpoint).origin;
  const header = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = bytesToBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: keys.subject,
      }),
    ),
  );
  const signingInput = `${header}.${payload}`;
  const key = await importVapidPrivate(keys);
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(signingInput)),
  );
  return `${signingInput}.${bytesToBase64Url(signature)}`;
}

/** RFC 8291 aes128gcm body, the encoding current browsers expect. */
export async function encryptPushPayload(
  subscription: PushSubscriptionKeys,
  payload: Uint8Array,
): Promise<Uint8Array> {
  const userPublic = base64UrlToBytes(subscription.keys.p256dh);
  const auth = base64UrlToBytes(subscription.keys.auth);
  if (userPublic.length !== 65 || auth.length !== 16) {
    throw new Error("Push subscription keys are the wrong length");
  }

  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const localPublic = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: await importEcdhPublic(userPublic) }, local.privateKey, 256),
  );
  const keyInfo = concat([new TextEncoder().encode("WebPush: info\0"), userPublic, localPublic]);
  const ikm = await hkdf(auth, shared, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const contentKey = await hkdf(salt, ikm, new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, new TextEncoder().encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", raw(contentKey), "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: raw(nonce) },
      aes,
      raw(concat([payload, new Uint8Array([2])])),
    ),
  );

  const header = new Uint8Array(21 + localPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = localPublic.length;
  header.set(localPublic, 21);
  return concat([header, ciphertext]);
}

export async function sendWebPush(
  subscription: PushSubscriptionKeys,
  message: { title: string; body: string; url?: string },
  keys: VapidKeys,
): Promise<void> {
  const jwt = await vapidJwt(subscription.endpoint, keys);
  const body = await encryptPushPayload(
    subscription,
    new TextEncoder().encode(JSON.stringify({ title: message.title, body: message.body, url: message.url ?? "/" })),
  );
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: "60",
      urgency: "high",
      authorization: `vapid t=${jwt}, k=${keys.publicKey}`,
    },
    body: raw(body),
  });
  if (!response.ok) {
    const detail = (await response.text()).replace(/\s+/gu, " ").slice(0, 140);
    throw new Error(`Web Push ${response.status}${detail ? `: ${detail}` : ""}`);
  }
}
