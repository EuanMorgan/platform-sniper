# Platform Sniper

A mobile-first PWA that watches a UK departure and shouts the moment the platform is published, plus a diagram of where your reserved coach usually stops.

The browser talks only to a Cloudflare Worker. Rail Data Marketplace keys stay on the server. With no keys configured, the Worker serves a built-in demo board so the whole alert flow can be tried immediately.

## What you can do

1. Pick a station (search by name or CRS, or use the quick chips: KGX, EUS, PAD, STP, WAT, BHM, MAN, LDS, EDB).
2. Tap a departure and choose a coach letter.
3. Leave the watch screen open. It polls every 5 seconds.
4. When a platform appears, an advisory platform is confirmed, or the platform changes, the app flashes the number, plays a chime, vibrates where the phone allows it, and raises a notification.

Platform confidence is labelled:

| Label | Meaning |
| --- | --- |
| Confirmed | Platform is on the public Live Departure Board. |
| Advisory / Unconfirmed | Platform came from the Staff Version only (`platformIsHidden`, or the `platformIsUnreliable` / `isReliablePlatform` aliases). |
| Incoming stock hint | No platform yet, but a Staff Version join or linked-from association says which stock the train is formed from. |
| TBC | Nothing useful yet. |

The coach diagram uses Darwin `formation.coaches`, `length` and `isReverseFormation` when the TOC has published them. Otherwise it uses a small curated table (LNER Azuma 5/9/10, Avanti Pendolino 9/11, GWR IET 5/9/10, CrossCountry Voyager 4/5) and says **Usual position**. London termini (KGX, EUS, PAD, STP, WAT and the other big London terminals) are drawn with the rear of a departing train at the buffer stops. Other stations are front/rear in the direction of travel only. Unknown stock stays unknown.

**Test alert / Demo** plays TBC → incoming stock hint → platform allocated → platform changed, including sound and vibration. It does not need a key.

On iPhone, alerts after the screen locks need **Add to Home Screen** on iOS 16.4 or later. Web Push is wired for that installed PWA. Pushover is an optional louder backup.

Staff Version platforms can be suppressed on public boards. Darwin's terms say those suppressed platforms should not be shown to the public. This app is for personal use.

## Rail Data Marketplace setup

No key exists in this repo. Live data cannot be verified until you subscribe.

1. Create a free account at [raildata.org.uk](https://raildata.org.uk/).
2. Subscribe to these products (all free for personal use, public board allowance is large — 5 million requests per 4 weeks at the time of writing):
   - **Live Departure Board** (public LDBWS), for `GetDepartureBoard`
   - **Service Details** (public), for `GetServiceDetails`
   - **Live Departure Board – Staff Version** (LDBSVWS), for earlier / unconfirmed platforms and associations
   - **Query Services and Service Details** (staff), optional, for `GetServiceDetailsByRID`
3. Create a consumer. Copy the consumer key. The REST API expects it as the `x-apikey` header. Legacy SOAP OpenLDBWS tokens do not work on these endpoints.
4. Copy `.dev.vars.example` to `.dev.vars` and paste the keys:

   ```
   MOCK_MODE=false
   RDM_PUBLIC_API_KEY=your-public-consumer-key
   RDM_STAFF_API_KEY=your-staff-consumer-key
   ```

   Leave `MOCK_MODE` unset or `true`, or omit the public key, and the Worker stays on the demo board. A staff key is optional: if the staff call fails, the public board is still returned.

Default endpoints (override any of them in `.dev.vars` if your subscription slug differs):

| Feed | URL |
| --- | --- |
| Public departures | `https://api1.raildata.org.uk/1010-live-departure-board-dep1_2/LDBWS/api/20220120/GetDepartureBoard/{CRS}?numRows=20` |
| Public service | `https://api1.raildata.org.uk/1010-service-details1_2/LDBWS/api/20220120/GetServiceDetails/{serviceID}` |
| Staff board | `https://api1.raildata.org.uk/1010-live-departure-board---staff-version1_0/LDBSVWS/api/20220120/GetDepartureBoardByCRS/{CRS}/{yyyyMMddTHHmmss}` |
| Staff service | `https://api1.raildata.org.uk/1010-query-services-and-service-details1_0/LDBSVWS/api/20220120/GetServiceDetailsByRID/{rid}` |

The staff service slug is the likely RDM product path. If that call 404s, copy the URL from the RDM API explorer into `STAFF_DETAILS_URL`. The staff **board** is what v0 uses for associations when the service details call is missing; a failure there is reported as a warning and the public service is still shown.

`isReverseFormation` means the train is running the opposite way to its usual coach order. The diagram reverses that list so the left-hand end is the front in the direction of travel.

## Local development

```bash
npm install
npm test
npm run typecheck
npm run build

# API + demo board (or live RDM, from .dev.vars) on http://127.0.0.1:8787
npm run dev:worker

# Vite UI on http://127.0.0.1:5173, proxying /api to the Worker
npm run dev
```

`npm run dev:worker` also serves `dist/` once you have built, so `http://127.0.0.1:8787` is the full app. Use the Vite server when you want hot reload.

## Deploy

```bash
npm run build
npx wrangler secret put RDM_PUBLIC_API_KEY
npx wrangler secret put RDM_STAFF_API_KEY
# optional
npx wrangler secret put PUSHOVER_APP_TOKEN
npx wrangler secret put PUSHOVER_USER_KEY
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler deploy
```

`wrangler.toml` ships with `MOCK_MODE = "true"` so a deploy without keys still runs the demo. Set that var to `"false"` before you want live Darwin data. Secrets do not by themselves turn mock mode off.

Pushover priority defaults to `1` (high). Set `PUSHOVER_PRIORITY=2` for emergency priority, which repeats until acknowledged (`retry` 30s, `expire` 300s).

Web Push keys, from the `web-push` CLI (not a runtime dependency):

```bash
npx --yes web-push generate-vapid-keys
```

Put the public key (65-byte uncompressed P-256 point, base64url) and private key (32-byte scalar, base64url) in the VAPID secrets, and set `VAPID_SUBJECT` to a `mailto:` address. Subscriptions are kept in memory on the isolate unless you uncomment the `PUSH_KV` binding in `wrangler.toml` and create a KV namespace. Without KV, a subscription survives only as long as that isolate does.

## HTTP API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | `{ ok, mock, staff, pushover, vapidPublicKey }` |
| GET | `/api/meta` | Same, plus `pollSeconds` |
| GET | `/api/departures?crs=KGX` | Normalised departure board |
| GET | `/api/watch?crs=&serviceId=&coach=&hasPrev=1&prevPlatform=&prevConfidence=&prevHintKey=` | One service, coach diagram, and a transition alert |
| POST | `/api/alerts/dispatch` | `{ title, message, priority?, url? }` → Pushover and stored Web Push subscriptions |
| POST | `/api/push/subscribe` | Browser `PushSubscription` JSON |
| DELETE | `/api/push/subscribe` | `{ endpoint }` |

The first watch poll omits `hasPrev` and does not alert, so opening a train that already has a platform does not buzz. Later polls send the previous snapshot. An identical snapshot returns `"alert": null`.

## Tests

```bash
npm test
npm run typecheck
npm run build
```

Vitest covers the platform transition detector (including the demo sequence and duplicate suppression), public and staff response normalisation, the coach resolver (live, reversed, curated, unknown), and the Worker routes (mock board, RDM proxy headers, staff failure, Pushover, push subscription).

Live RDM behaviour is not covered by CI: formation coverage varies by TOC, and whether the Staff Version actually leads the public board has not been checked without keys.
