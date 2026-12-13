# Launch-day runbook (Show HN Dec 8, Product Hunt Dec 9)

One page: what to watch, what is normal, and how to add capacity. Cloud runs 8 app pods
(`slatebox-prod`), one Mongo (`mongo-0`) and one relay on the single node `k8s-2tb` (20 cores,
115 GiB), behind Cloudflare and the `roscoe-k8s` tunnel.

## What a first visit costs (measured on test, 2026-12-03)

`scripts/load/launch-load.mjs`, 200 visitors over 90 s (13 first visits a second, a mix of `/`,
`/new` and a public slate, a quarter of them with the enterprise code fetch): 0 errors, test pod
0.38 cores, Mongo 0.1 cores, prod unchanged (watch p95 171 ms).

| Step | p50 | p95 | Notes |
| --- | --- | --- | --- |
| Page HTML (`/`, `/new`, `/canvas/<id>`) | 245 ms | 450-620 ms | not cached by the CDN (DYNAMIC) |
| App bundle (1.85 MB gzip) | 134 ms | 240 ms | CDN HIT for any request carrying the sticky cookie |
| Live connection ready (DDP) | 0.95 s | 1.9 s | almost all of it is the socket opening through Cloudflare and the tunnel |
| All of a public slate's subscriptions ready | 1.2 s | 2.4 s | |
| Enterprise code fetch (POST, 1.7 MB, 480 KB gzip) | 650 ms | 1.6 s | never cached by the CDN; about 33 ms of the server's event loop each |
| `fonts.css`, font files, logo | 190 ms | 440 ms | REVALIDATED: back to the server on every visit |

Server CPU is about 30 ms per first visit with a quarter of the code fetches, about 55 ms with all of
them (as real browsers do). A pod runs on one core, so before this release a pod is full at about
18 first visits a second, and 8 pods at about 145.

## What this release changes (feat/launch-hardening)

- **The enterprise code answer is kept in memory** (`server/launch/dynamic-import-cache.mjs`). Same
  request, same build: answered from memory, gzipped once. Bench (`scripts/load/dynamic-import-bench.mjs`,
  the real 1.7 MB answer): 39.8 → 0.6 ms of CPU per request, 94 → 3218 requests a second, p95 244 → 8 ms.
  Checked in the test pod against Meteor's own handler: the same bytes, 1-3 ms from memory against
  21 ms (plain) to 33 ms (gzip) from Meteor.
  First-visit CPU drops to about 21 ms: about 48 first visits a second per pod, 380 for 8 pods.
  Off with `SLATEBOX_DYNAMIC_IMPORT_CACHE=0`.
- **Public files get a CDN life**: fonts a week, `fonts.css`, logos and pictures an hour
  (`server/launch/static-cache.mjs`). After the ship, `fonts.css` should show `cf-cache-status: HIT`.
- **The busy page**: when a pod's event loop is slower than 1 s (p99) for two 2-second windows, new
  page loads get a small "busy" page (503, `Retry-After: 10`) that reloads by itself in 10-20 s.
  Open slates, the live connection, the API, MCP, sign-in and health checks are never turned away.
  The log says `[busy] on` / `[busy] off`. Tune with `SLATEBOX_BUSY_LAG_MS` (0 turns it off).
  The ingress sticky cookie comes back with the busy page, so its reload returns to the same pod:
  added pods take visitors who have not arrived yet, not the ones already waiting (proposal 4 below
  ends that, since the page would no longer get the cookie).
- **Guests per address**: 60 a minute per visitor address (plus the existing 10 per connection).
- **Indexes (launch-indexes-001, at boot, idempotent)**: `slates.shareId` (Cloud has it already; test
  and self-hosted servers scanned every slate about ten times per public slate visit: 12,341 slates,
  778 MB, 22 ms per scan at Cloud's size), comments by slate, messages by person and by slate, access
  rows by person, guest receipts.

## Watch (every 15 minutes during the windows, every minute when it climbs)

```sh
kubectl --context roscoe-k8s top pods -n slatebox                      # app pods: under 700m each is fine
kubectl --context roscoe-k8s -n slatebox logs -l app=slatebox-prod --since=5m | grep -E '\[busy\]|launch-indexes|dynamic-import-cache'
curl -s -o /dev/null -w '%{http_code} %{time_total}\n' https://app.slatebox.com/   # under 0.5 s
curl -sI https://app.slatebox.com/fonts/fonts.css | grep -i cf-cache-status       # HIT after the ship
# the page links fonts.<hash>.css (2026-12-13, scripts/fonts-css-hash.mjs): kept a year, immutable
curl -sI "https://app.slatebox.com$(curl -s https://app.slatebox.com/ | grep -o '/fonts/fonts\.[0-9a-f]\{10\}\.css' | head -1)" | grep -iE 'cache-control|cf-cache-status'
```

Cloudflare analytics: requests, cached %, 5xx. Mongo: `kubectl top pod mongo-0 -n slatebox` under 2 cores.
To measure again (TEST only, never prod): `node scripts/load/launch-load.mjs --slate <public shareId>
--vus 200 --ramp 30 --hold 60 --dynamic 0.25 --dynamic-body <body>`; it stops itself if prod slows.

## Add capacity

| Sign | Do |
| --- | --- |
| App pods average over 600m, or `[busy] on` in any pod | `kubectl --context roscoe-k8s -n slatebox scale deploy/slatebox-prod --replicas=12` (14 at most: the node also runs Mongo, the relay and other apps). New pods take new visitors; open slates stay where they are. The ship keeps the live count. |
| Mongo over 3 cores | find the query: `db.currentOp({secs_running:{$gte:1}})`; an index is the fix, not more pods |
| Memory of a pod over 1.3 GiB | it restarts at 1.5 GiB; add pods, then look for the leak after the window |
| `[busy] on` across all pods with low CPU | the event loop is blocked by one slow thing: check logs for the same method, do not scale |
| Cloudflare 5xx from the tunnel | `kubectl -n cloudflare get pods`; restart a failed `cloudflared` pod |

After the window: scale back to 8.

## Proposed, not applied (owner or release coordinator, in roscoe-k8s)

1. **Requests match use**: pods use 650-810 MiB against a 384 MiB request, and 50m CPU. Set
   `requests: { cpu: 300m, memory: 768Mi }` for `slatebox-prod` (8 pods: 2.4 cores, 6 GiB of 20 cores,
   115 GiB), so the scheduler and an autoscaler see real numbers.
2. **Autoscaler** (needs 1; metrics-server is there, `kubectl top` works). The apply script must leave
   `spec.replicas` alone while an HPA owns it.
   ```yaml
   apiVersion: autoscaling/v2
   kind: HorizontalPodAutoscaler
   metadata: { name: slatebox-prod, namespace: slatebox }
   spec:
     scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: slatebox-prod }
     minReplicas: 8
     maxReplicas: 14
     metrics:
       - type: Resource
         resource: { name: cpu, target: { type: AverageValue, averageValue: 500m } }
     behavior:
       scaleUp: { stabilizationWindowSeconds: 30, policies: [{ type: Pods, value: 2, periodSeconds: 60 }] }
       scaleDown: { stabilizationWindowSeconds: 900 }
   ```
3. **Prod probes on /readyz and /livez** as test has (prod still checks only the TCP port, so a pod
   whose event loop is stuck keeps getting visitors).
4. **Sticky cookie only where it is needed**: Traefik sets `sticky` on every response that arrives
   without it, and Cloudflare never caches a response with Set-Cookie, so link previews, crawlers and
   any cookieless request pull the 1.85 MB bundle from the server (BYPASS). Only SockJS fallbacks
   (`/sockjs/`) need stickiness: give `/sockjs` its own Ingress path on the sticky Service and the
   rest a Service without it.
5. **Cloudflare Rocket Loader off for app.slatebox.com and test**: it rewrites the app's script tag
   and starts the app later; the app does not need it.
