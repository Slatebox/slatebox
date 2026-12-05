// What a server fetches from the Slatebox library (server/library/cloud-source.mjs): nothing at all with sync off (the
// snapshot its image carries answers); only the one origin, GET, with no identifying header (the core fetch); the last
// list answered while Cloud can't be reached, for 7 days at most, then the snapshot; a package from Cloud, else the
// snapshot's. The operator's SLATEBOX_LIBRARY_SYNC wins over every other switch.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { CLOUD_SOURCE_LIMITS, createCloudSource, librarySyncState, listQuery, snapshotList } from "../web/app/server/library/cloud-source.mjs";

const INDEX = { builtAt: "2026-12-05T00:00:00.000Z", items: [
  { id: "builtin-course-security-awareness", kind: "course", title: "Security awareness basics", summary: "Phishing and more", version: 3 },
  { id: "retro", kind: "component", title: "Retro", summary: "Went well, change, try", version: 1 },
] };
const PKG = { format: "slatebox-library-package", version: 1, item: { kind: "component" } };

function world({ sync = { on: true, locked: false, by: "default" }, answers = [] } = {}) {
  let t = Date.parse("2026-12-05T12:00:00Z");
  const calls = [];
  const kept = new Map();
  const source = createCloudSource({
    fetchJson: async (url, options) => {
      calls.push({ url, options });
      const next = answers.shift();
      if (next instanceof Error) throw next;
      if (next === undefined) throw new Error("offline");
      return next;
    },
    store: { get: async (key) => kept.get(key) || null, put: async (key, doc) => { kept.set(key, doc); } },
    snapshot: { index: async () => INDEX, package: async (itemId) => (itemId === "retro" ? PKG : null) },
    sync: async () => sync,
    now: () => t,
  });
  return { source, calls, kept, add: (ms) => { t += ms; } };
}

test("sync off: nothing is fetched, ever; the snapshot answers the list and the package", async () => {
  const w = world({ sync: { on: false, locked: true, by: "env" } });
  const list = await w.source.list({ kind: "course" });
  assert.equal(list.source, "snapshot");
  assert.equal(list.reason, "sync_off");
  assert.deepEqual(list.items.map((entry) => entry.id), ["builtin-course-security-awareness"]);
  assert.deepEqual((await w.source.package("retro")).pkg, PKG);
  await assert.rejects(w.source.package("not-carried"), { status: 503, code: "library_unreachable" });
  assert.equal(w.calls.length, 0, "the fetch was never called");
});

test("sync on: the one origin, GET, only kind, q and cursor; the list is kept and answered for 7 days while Cloud is down, then the snapshot", async () => {
  const w = world({ answers: [{ items: [{ id: "cloud1", kind: "slate", title: "From Cloud", version: 2 }, { id: "../bad", title: "x" }], next: "50" }] });
  const live = await w.source.list({ kind: "slate", q: "plan", cursor: "0", installId: "abc", email: "a@b.c" });
  assert.equal(live.source, "cloud");
  assert.deepEqual(live.items.map((entry) => entry.id), ["cloud1"], "an entry with an odd id is dropped");
  assert.equal(live.next, "50");
  const url = new URL(w.calls[0].url);
  assert.equal(url.origin, "https://app.slatebox.com");
  assert.equal(url.pathname, "/api/v1/library/catalog");
  assert.deepEqual([...url.searchParams.keys()].sort(), ["cursor", "kind", "q"], "nothing that says who asks");
  assert.equal(w.calls[0].options.maxBytes, CLOUD_SOURCE_LIMITS.listBytes);
  // Cloud goes away: the kept list answers
  w.add(6 * 24 * 3600 * 1000);
  const cached = await w.source.list({ kind: "slate", q: "plan", cursor: "0" });
  assert.equal(cached.source, "cache");
  assert.deepEqual(cached.items.map((entry) => entry.id), ["cloud1"]);
  // past 7 days: the snapshot
  w.add(2 * 24 * 3600 * 1000);
  const old = await w.source.list({ kind: "slate", q: "plan", cursor: "0" });
  assert.equal(old.source, "snapshot");
  assert.equal(old.reason, "unreachable");
});

test("a package from Cloud while sync is on, else the snapshot's; one taken down at the source says so", async () => {
  const w = world({ answers: [{ format: "slatebox-library-package", from: "cloud" }, new Error("offline"), Object.assign(new Error("gone"), { status: 410 })] });
  assert.equal((await w.source.package("retro", { version: 2 })).source, "cloud");
  assert.match(w.calls[0].url, /^https:\/\/app\.slatebox\.com\/api\/v1\/library\/package\/retro\?version=2$/);
  assert.equal((await w.source.package("retro")).source, "snapshot", "Cloud down: the copy the image carries");
  w.add(CLOUD_SOURCE_LIMITS.retryAfterMs + 1);
  await assert.rejects(w.source.package("taken-down"), { status: 410, code: "withdrawn" });
  await assert.rejects(w.source.package("../etc/passwd"), { status: 400 });
});

test("the switch: the operator's environment wins, then settings, then Admin › Library, then on", () => {
  assert.deepEqual(librarySyncState({ env: { SLATEBOX_LIBRARY_SYNC: "off" }, stored: { on: true } }), { on: false, locked: true, by: "env" });
  assert.deepEqual(librarySyncState({ env: { SLATEBOX_LIBRARY_SYNC: "on" }, settings: { library: { sync: false } } }), { on: true, locked: true, by: "env" });
  assert.deepEqual(librarySyncState({ settings: { library: { sync: false } }, stored: { on: true } }), { on: false, locked: true, by: "settings" });
  assert.deepEqual(librarySyncState({ stored: { on: false } }), { on: false, locked: false, by: "admin" });
  assert.deepEqual(librarySyncState({}), { on: true, locked: false, by: "default" });
  assert.deepEqual(listQuery({ kind: "course", q: "x".repeat(200), cursor: "abc", other: 1 }), { kind: "course", q: "x".repeat(100) });
  assert.deepEqual(snapshotList(INDEX, { q: "phish" }).items.map((entry) => entry.id), ["builtin-course-security-awareness"]);
});

test("the Meteor side reaches only Slatebox's own origin through the guarded fetch, sends only a User-Agent, and the enterprise pull obeys the switch", () => {
  const meteor = readFileSync(new URL("../web/app/server/library/package-meteor.js", import.meta.url), "utf8");
  assert.match(meteor, /safeFetch\(url, \{ allowHosts: \[new URL\(origin\(\)\)\.hostname\], userAgent: 'Slatebox'/);
  assert.match(meteor, /credentials: 'omit'/);
  assert.doesNotMatch(meteor, /setInterval|Meteor\.setInterval|setTimeout\(/, "no timer: fetched only when someone asks");
  assert.doesNotMatch(meteor, /installId|x-slatebox-install/i, "nothing that names the install");
  const enterprise = readFileSync(new URL("../enterprise/server/cloud-library.mjs", import.meta.url), "utf8");
  assert.match(enterprise, /librarySyncState\(\{ env, settings \}\)\.on/);
});

test("Cloud not answering is remembered for a minute: an install with no way out answers at once, then tries again", async () => {
  const w = world({ answers: [new Error("timed out"), { items: [{ id: "cloud1", kind: "slate", title: "From Cloud", version: 2 }] }] });
  assert.equal((await w.source.list({ kind: "course" })).source, "snapshot");
  assert.equal(w.calls.length, 1);
  // within the minute: no fetch at all, for the list or a copy
  assert.equal((await w.source.list({ kind: "course" })).source, "snapshot");
  assert.equal((await w.source.package("retro")).source, "snapshot");
  assert.equal(w.calls.length, 1, "no second wait on a server that can't reach Cloud");
  // a minute later it asks again
  w.add(CLOUD_SOURCE_LIMITS.retryAfterMs + 1);
  const back = await w.source.list({ kind: "slate" });
  assert.equal(back.source, "cloud");
  assert.equal(w.calls.length, 2);
});
