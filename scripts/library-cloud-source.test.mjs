// What a server fetches from the Slatebox library (server/library/cloud-source.mjs): nothing at all with sync off (the
// snapshot its image carries answers); only the one origin, GET, with no identifying header (the core fetch); the last
// list answered while Cloud can't be reached, for 7 days at most, then the snapshot; a package from Cloud, else the
// snapshot's. The operator's SLATEBOX_LIBRARY_SYNC wins over every other switch.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { matchesSearch, searchPattern, searchPhrases } from "../web/app/imports/api/common/library-search-words.mjs";
import { CLOUD_SIGN_IN_WORDS, CLOUD_SOURCE_LIMITS, createCloudSource, librarySyncState, listQuery, operatorToken, snapshotList } from "../web/app/server/library/cloud-source.mjs";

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

// Library search synonyms (posture 2026-12-11): the words people type for an item by its other name find it on a
// self-hosted server's snapshot too, whose index holds only titles and summaries.
test("snapshot search: kanban, postmortem, org chart and okr find the Team board, Incident review, Reorg sandbox and OKR items", () => {
  const shipped = JSON.parse(readFileSync(new URL("../self-host/rootfs/opt/slatebox/library-snapshot/index.json", import.meta.url), "utf8"));
  const ids = (q) => snapshotList(shipped, { q }).items.map((entry) => entry.id);
  for (const [q, id] of [["kanban", "builtin-team-board"], ["Kanban board", "builtin-team-board"], ["postmortem", "builtin-incident-review"],
    ["post-mortem", "builtin-incident-review"], ["org chart", "builtin-reorg-sandbox"], ["orgchart", "builtin-reorg-sandbox"],
    ["okr", "builtin-goals-owners"], ["OKRs", "builtin-slatepack-okr-health-check"]]) {
    assert.ok(ids(q).includes(id), `"${q}" finds ${id}: ${ids(q).join(", ")}`);
  }
  // a word that is no alias searches titles and summaries as before
  assert.deepEqual(ids("phish"), shipped.items.filter((entry) => `${entry.title} ${entry.summary}`.toLowerCase().includes("phish")).map((entry) => entry.id).slice(0, 50));
  assert.equal(ids("zzzz-nothing").length, 0);
});

test("search words: one alias table widens the query on every path (library.list, Cloud's catalog, the snapshot)", () => {
  assert.deepEqual(searchPhrases("  Kanban "), ["kanban", "team board"]);
  assert.deepEqual(searchPhrases("retro"), ["retro"]);
  assert.deepEqual(searchPhrases(""), []);
  const pattern = searchPattern("org chart");
  assert.equal(pattern.$options, "i");
  assert.ok(new RegExp(pattern.$regex, "i").test("Reorg & hiring sandbox"));
  assert.ok(new RegExp(searchPattern("a.b").$regex, "i").test("a.b") && !new RegExp(searchPattern("a.b").$regex, "i").test("axb"), "typed words are escaped");
  assert.equal(matchesSearch("okr", ["Goals & owners", "Objectives, key results and the teams that own them"]), true);
  assert.equal(matchesSearch(undefined, ["anything"]), true);
  for (const file of ["core.mjs", "package-import.mjs"]) {
    const source = readFileSync(new URL(`../web/app/server/library/${file}`, import.meta.url), "utf8");
    assert.match(source, /const pattern = searchPattern\(q\)\n\s+selector\.\$and\.push\(\{ \$or: \[\{ title: pattern \}, \{ summary: pattern \}, \{ synonyms: pattern \}, \{ description: pattern \}\] \}\)/, `${file}: the alias pattern over titles, summaries, synonyms and descriptions`);
  }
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

// ---- r2: a course people made on Cloud needs this server's Slatebox Cloud account; the list cache is bounded ----

const refused = (status) => Object.assign(new Error(`The address answered ${status}.`), { status });

function accountWorld({ answers = [], credential = async () => null } = {}) {
  const calls = [];
  const puts = [];
  const source = createCloudSource({
    fetchJson: async (url, options) => {
      calls.push({ url, options });
      const next = answers.shift();
      if (next instanceof Error) throw next;
      if (next === undefined) throw new Error("offline");
      return next;
    },
    store: { get: async () => null, put: async (key) => { puts.push(key); } },
    snapshot: { index: async () => INDEX, package: async () => null },
    sync: async () => ({ on: true, locked: false, by: "default" }),
    credential,
  });
  return { source, calls, puts };
}

test("a course people made on Cloud: without this server's Slatebox Cloud account, 'Sign in to Slatebox Cloud to copy this course.'; never the snapshot", async () => {
  const w = accountWorld({ answers: [refused(403)] });
  await assert.rejects(w.source.package("usercourse1"), (error) => error.status === 403 && error.code === "cloud_sign_in" && error.message === CLOUD_SIGN_IN_WORDS);
  assert.equal(CLOUD_SIGN_IN_WORDS, "Sign in to Slatebox Cloud to copy this course.");
  assert.equal(w.calls.length, 1, "asked once, with no account");
  assert.equal(w.calls[0].options.bearer, undefined);
});

test("with this server's Slatebox Cloud account: asked again as that account, only after Cloud asked for it; a built-in never carries it", async () => {
  const PKG_USER = { format: "slatebox-library-package", version: 1, item: { kind: "course" } };
  const w = accountWorld({ answers: [refused(403), PKG_USER, PKG], credential: async () => "sbx_abcd1234_secret" });
  const got = await w.source.package("usercourse1");
  assert.deepEqual(got, { pkg: PKG_USER, source: "cloud" });
  assert.deepEqual(w.calls.map((call) => call.options.bearer), [undefined, "sbx_abcd1234_secret"]);
  assert.equal(new URL(w.calls[1].url).pathname, "/api/v1/library/package/usercourse1");
  await w.source.package("retro");
  assert.equal(w.calls[2].options.bearer, undefined, "a package anyone may fetch goes without the account");
});

test("the account refused, or past its day's allowance at Cloud: said plainly, and Cloud is not marked unreachable", async () => {
  const bad = accountWorld({ answers: [refused(401), refused(401)], credential: async () => "sbx_abcd1234_old" });
  await assert.rejects(bad.source.package("usercourse1"), (error) => error.code === "cloud_sign_in" && /did not accept this server’s sign-in/.test(error.message));
  const spent = accountWorld({ answers: [refused(403), refused(429), { items: [] }], credential: async () => "sbx_abcd1234_ok" });
  await assert.rejects(spent.source.package("usercourse1"), { status: 429, code: "library_limit" });
  assert.equal((await spent.source.list({ kind: "course" })).source, "cloud", "still reached at once afterwards");
});

test("the list cache is bounded: a search is kept in memory only (least recently used first out); the database keeps plain browse pages alone", async () => {
  const answers = [];
  for (let i = 0; i < CLOUD_SOURCE_LIMITS.memoryLists + 30; i++) answers.push({ items: [{ id: `s${i}`, kind: "slate", title: `S${i}`, version: 1 }] });
  answers.push({ items: [] }, { items: [] }, { items: [] }, { items: [] });
  const w = accountWorld({ answers });
  for (let i = 0; i < CLOUD_SOURCE_LIMITS.memoryLists + 30; i++) await w.source.list({ q: `search ${i}` });
  assert.equal(w.puts.length, 0, "no database row for any search");
  await w.source.list({ kind: "slate" });
  await w.source.list({ kind: "slate", cursor: "50" });
  await w.source.list({ kind: "slate", cursor: "51" });
  await w.source.list({ kind: "zz" });
  assert.deepEqual(w.puts, ["list:slate||", "list:slate||50"], "only a known kind, at a page boundary, is kept in the database");
  // Cloud goes away: the newest search is answered from memory, the oldest was dropped
  const newest = await w.source.list({ q: `search ${CLOUD_SOURCE_LIMITS.memoryLists + 29}` });
  assert.equal(newest.source, "cache");
  assert.deepEqual(newest.items.map((entry) => entry.id), [`s${CLOUD_SOURCE_LIMITS.memoryLists + 29}`]);
  const oldest = await w.source.list({ q: "search 0" });
  assert.equal(oldest.source, "snapshot", "the least recently used search left the memory");
});

test("the operator's token is used only when it is one: anything else is never sent, and never said", async () => {
  const good = "sbx_abcd1234_ok";
  assert.deepEqual(operatorToken({ SLATEBOX_LIBRARY_TOKEN: ` ${good}\n` }), { token: good });
  for (const env of [undefined, {}, { SLATEBOX_LIBRARY_TOKEN: "  " }]) assert.deepEqual(operatorToken(env), { token: null });
  for (const wrong of ["sbx_abcd1234\nsecond-line", "sbx_abcd1234 ok", "not-a-token", "sbx_short", "sbx_abcd1234\u00e9"]) {
    const said = operatorToken({ SLATEBOX_LIBRARY_TOKEN: wrong });
    assert.equal(said.token, null, JSON.stringify(wrong));
    assert.match(said.problem, /^SLATEBOX_LIBRARY_TOKEN is not a Slatebox Cloud API token and is not used\.$/);
  }
  // the server asks nothing else for it
  const server = readFileSync(new URL("../web/app/server/library/package-meteor.js", import.meta.url), "utf8");
  assert.doesNotMatch(server, /process\.env\.SLATEBOX_LIBRARY_TOKEN/);
  assert.match(server, /const \{ token \} = operatorToken\(process\.env\)\n {2}if \(token\) return token\n/);
});
