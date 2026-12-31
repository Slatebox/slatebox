// Removing a person's uploaded files (store prep, 2026-11-27): an account's uploads when the
// account is removed, and a photo note's file when the note is deleted, only once nothing uses it.
//   - A deleted note's file waits out the grace period (undo, the 3-day snapshots) and is removed only
//     when no stored document names it: a copy, a duplicate note, a snapshot or an undo keeps it.
//   - A removed account's uploads are listed day by day in the bucket (u_<userId>_ in the name) and
//     removed at once, except one another slate still shows, which is checked again later.
//   - A failure is logged without a key, URL or credential and retried with a backoff; it never
//     blocks the account removal or the save.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  accountFileKeyFor,
  accountPrefixes,
  bucketUploadsOf,
  createUploadRemoval,
  dayFoldersBetween,
  failureOf,
  GONE_MS, GRACE_MS,
  monthFoldersBetween,
  LEASE_MS,
  pagedKeys,
  referencedKeys,
  releasedUploadKeys,
  retryDelay,
  MAX_RETRY_MS,
  RETRY_MS,
  SLATE_FILES_BATCH,
  SLATE_FILES_PROJECTION,
  uploadKeysIn,
  uploadKeysOfSlates,
} from "../web/app/server/common/upload-removal.mjs";
import { dateFolder, uploadKey, uploadKeyFor } from "../web/app/server/common/upload-keys.mjs";
import { removeSuggestionsOn } from "../web/app/server/agents/suggestions.mjs";
import { memoryCollection } from "./exec-test-world.mjs";
import { cdnDistributionOf, cdnPathOf, createCdnInvalidator, PATHS_PER_INVALIDATION, UPLOAD_CACHE_CONTROL } from "../web/app/server/common/cdn-invalidation.mjs";
import { createSlateSaveCore } from "../web/app/server/slate-save-core.mjs";
import { memoryMongo } from "./memory-mongo.mjs";
import { createRosterService } from "../web/app/server/roster/service.mjs";
import { createStudentRemoval } from "../web/app/server/roster/student-removal.mjs";
import { byName as rosterByName, memoryCollection as rosterCollection } from "./fixtures/roster/memory-store.mjs";

const ALICE = "A1111111111111111";
const BOB = "B2222222222222222";
const id = (n) => `R${String(n).padStart(16, "0")}`;
const key = (user, n, day = new Date(2026, 10, 20, 12)) => uploadKey(user, id(n), "jpg", day);
const FILES = "https://files.slatebox.test";
const url = (k) => `${FILES}/${k}`;
const photoNote = (noteId, k) => ({ options: { id: noteId, image: url(k), imageFit: "cover", photo: { url: url(k), width: 40, height: 30 } } });
const textNote = (noteId, text) => ({ options: { id: noteId, text } });

// ---- fakes ------------------------------------------------------------------------------------

// The queue over plain memory, with the same claim rule as the Mongo one: an item due now is
// moved LEASE_MS ahead as it is claimed, so another run does not take it.
function memoryQueue() {
  const rows = new Map();
  return {
    rows,
    // a file queued again keeps the later wait, as the Mongo put's $max does
    async put(item) {
      const row = rows.get(item._id);
      rows.set(item._id, item.kind === "file" && row ? { ...item, dueAt: Math.max(row.dueAt, item.dueAt) } : { ...item });
    },
    async claim({ at, limit, leaseMs }) {
      const due = [...rows.values()].filter((row) => row.dueAt <= at).sort((a, b) => a.dueAt - b.dueAt).slice(0, limit);
      for (const row of due) row.dueAt = at + leaseMs;
      return due.map((row) => ({ ...row }));
    },
    // only the row as it was claimed: one released again meanwhile keeps its new wait
    async done(item) { if (rows.get(item._id)?.dueAt === item.dueAt) rows.delete(item._id); },
    async later(item, change) { const row = rows.get(item._id); if (row?.dueAt === item.dueAt) Object.assign(row, change); },
    async waiting(keys) { return new Set(keys.filter((key) => rows.has(`file:${key}`))); },
    async suggested(keys) { return new Set([...rows.values()].filter((row) => row.suggestedOn && keys.includes(row.key)).map((row) => row.key)); },
    async sooner(slateIds, dueAt) { for (const row of rows.values()) if (slateIds.includes(row.suggestedOn)) row.dueAt = Math.min(row.dueAt, dueAt); },
  };
}

// A mock S3 bucket: ListObjectsV2 pages of two keys, DeleteObject, and a switch to make it fail.
function mockBucket(keys = []) {
  const objects = new Set(keys);
  const calls = { list: [], remove: [] };
  let failing = null;
  const send = async (command) => {
    if (failing) throw failing;
    if (command.type === "ListObjectsV2") {
      calls.list.push(command.Prefix);
      const all = [...objects].filter((k) => k.startsWith(command.Prefix)).sort();
      const start = Number(command.ContinuationToken || 0);
      const page = all.slice(start, start + 2);
      const more = start + 2 < all.length;
      return { Contents: page.map((Key) => ({ Key })), IsTruncated: more, ...(more && { NextContinuationToken: String(start + 2) }) };
    }
    if (command.type === "DeleteObject") {
      calls.remove.push(command.Key);
      objects.delete(command.Key);
      return {};
    }
    throw new Error("unexpected command");
  };
  const listPrefix = (prefix) => pagedKeys((ContinuationToken) => send({ type: "ListObjectsV2", Prefix: prefix, ContinuationToken }));
  return {
    objects,
    calls,
    fail(error) { failing = error; },
    heal() { failing = null; },
    files: {
      listUploadsOf: (userId, since) => bucketUploadsOf({ userId, since: since ?? Date.UTC(2026, 10, 1), until: clockNow(), listPrefix, dateFolder }),
      remove: (k) => send({ type: "DeleteObject", Key: k }),
    },
  };
}

let clockNow = () => Date.now();

// The database the reference check reads: named collections of documents.
function world({ docs = {}, bucketKeys = [], start = new Date(2026, 10, 27, 12).getTime(), cdn = null } = {}) {
  const clock = { t: start };
  clockNow = () => clock.t;
  const db = { slates: [], slateSnapshots: [], libraryItems: [], agentSuggestions: [], organizationSettings: [], ...docs };
  const queue = memoryQueue();
  const bucket = mockBucket(bucketKeys);
  const logs = [];
  let usedFails = null;
  const removal = createUploadRemoval({
    queue,
    files: bucket.files,
    isUsed: async (keys) => {
      if (usedFails) throw usedFails;
      return referencedKeys(Object.values(db).flat(), keys);
    },
    cdn,
    now: () => clock.t,
    log: (message, details) => logs.push({ message, details }),
  });
  return { clock, db, queue, bucket, logs, removal, failReferences(error) { usedFails = error; } };
}

// ---- reading keys ----------------------------------------------------------------------------------

test("an upload key is read wherever a document names it, however its URL is written", () => {
  const k = key(ALICE, 1);
  assert.deepEqual([...uploadKeysIn({ nodes: [photoNote("n", k)] })], [k]);
  assert.deepEqual([...uploadKeysIn(`/files/${k}`)], [k]);
  assert.deepEqual([...uploadKeysIn({ img: `${FILES}/${k.replace(/\//g, "%2F")}` })], [k]);
  assert.deepEqual([...uploadKeysIn({ img: `${FILES}/${k.replace(/\//g, "%2f")}` })], [k]);
  // a snapshot keeps the slate as a JSON string, written again inside the row
  assert.deepEqual([...uploadKeysIn({ snapshot: JSON.stringify({ nodes: [photoNote("n", k)] }) })], [k]);
  assert.deepEqual([...uploadKeysIn({ snapshot: JSON.stringify({ u: url(k).replace(/\//g, "\\/") }) })], [k]);
  // a server-drawn image, a slate preview, someone's text: not an upload
  assert.equal(uploadKeysIn({ img: `${FILES}/2026/11/27/preview_123.png`, text: "u_ is not a key" }).size, 0);
  assert.equal(uploadKeysIn(null).size, 0);
  assert.deepEqual([...uploadKeysIn(`a_${"\\".repeat(50000)} ${url(k).replace(/\//g, "\\\\/")}`)], [k]);
});

test("a save releases a key only when the slate stops naming it everywhere the save writes", () => {
  const k1 = key(ALICE, 1);
  const k2 = key(ALICE, 2);
  const current = { nodes: [photoNote("a", k1), photoNote("b", k2), textNote("c", "x")] };
  // the photo note a is deleted
  assert.deepEqual(releasedUploadKeys(current, { nodes: [photoNote("b", k2), textNote("c", "x")] }), [k1]);
  // a duplicate note shows the same photo: nothing is released
  assert.deepEqual(releasedUploadKeys(current, { nodes: [photoNote("b", k2), photoNote("a2", k1)] }), []);
  // the picture moved to another path in the same save
  assert.deepEqual(releasedUploadKeys(current, { nodes: [photoNote("b", k2)], "options.background": url(k1) }), []);
  // a save of a setting never releases a note's picture
  assert.deepEqual(releasedUploadKeys(current, { "options.name": "Renamed", lastSaved: 5 }), []);
  // a picture replaced in its note releases the old one
  assert.deepEqual(releasedUploadKeys({ "options": { background: url(k1) } }, { "options.background": url(k2) }), [k1]);
  assert.deepEqual(releasedUploadKeys(null, { nodes: [] }), []);
});

test("the save core tells onReleased what a deleted photo note used, after the save, and a failure there never fails the save", async () => {
  const k1 = key(ALICE, 1);
  const released = [];
  const errors = [];
  const slates = memoryMongo();
  const events = memoryMongo();
  let fail = false;
  const core = createSlateSaveCore({
    slates, events,
    onEventError: (error) => errors.push(error.message),
    onReleased: async (keys, at) => {
      if (fail) throw new Error("queue down");
      released.push({ keys, slateId: at.slateId, stored: (await slates.findOne({ _id: "s1" })).revision });
    },
  });
  const person = { kind: "person", userId: ALICE };
  await core.create({ row: { _id: "s1", userId: ALICE, nodes: [photoNote("a", k1), textNote("b", "x")], options: {} }, actor: person, source: "create" });
  // adding a note releases nothing
  await core.save({ slateId: "s1", actor: person, source: "autosave", build: (s) => ({ set: { nodes: [...s.nodes, textNote("c", "y")] } }) });
  assert.deepEqual(released, []);
  // deleting the photo note releases its file, once the save is written (revision 3 stored)
  await core.save({ slateId: "s1", actor: person, source: "autosave", build: (s) => ({ set: { nodes: s.nodes.filter((n) => n.options.id !== "a") } }) });
  assert.deepEqual(released, [{ keys: [k1], slateId: "s1", stored: 3 }]);
  // undo puts it back; deleting it again with the queue down still saves
  await core.save({ slateId: "s1", actor: person, source: "autosave", build: (s) => ({ set: { nodes: [...s.nodes, photoNote("a", k1)] } }) });
  fail = true;
  const saved = await core.save({ slateId: "s1", actor: person, source: "autosave", build: (s) => ({ set: { nodes: s.nodes.filter((n) => n.options.id !== "a") } }) });
  assert.equal(saved.saved, true);
  assert.equal((await slates.findOne({ _id: "s1" })).nodes.some((n) => n.options.id === "a"), false);
  assert.deepEqual(errors, ["queue down"]);
});

// ---- the slates a removal reads (speed P2-6) -----------------------------------------------------

// A raw collection's find(): records what it was asked, applies an exclusion projection, yields one row at a time.
function findRecorder(rows) {
  const asked = [];
  const drop = (doc, projection = {}) => {
    const out = structuredClone(doc);
    for (const [path, keep] of Object.entries(projection)) {
      if (keep !== 0) continue;
      const parts = path.split(".");
      const parent = parts.slice(0, -1).reduce((v, p) => (v == null ? undefined : v[p]), out);
      if (parent && typeof parent === "object") delete parent[parts.at(-1)];
    }
    return out;
  };
  return {
    asked,
    find(selector, options = {}) {
      asked.push({ selector, options });
      const ids = selector._id?.$in, slateIds = selector.slateId?.$in, userId = selector.userId;
      const hits = rows.filter((r) => (!ids || ids.includes(r._id)) && (!slateIds || slateIds.includes(r.slateId)) && (!userId || r.userId === userId));
      return (async function* () { for (const r of hits) yield drop(r, options.projection); })();
    },
  };
}

test("a slate removal reads slates without recentTouches and searchText, a batch at a time, and still finds every file", async () => {
  const [a, b, c, d] = [key(ALICE, 61), key(ALICE, 62), key(ALICE, 63), key(ALICE, 64)];
  const slates = findRecorder([
    { _id: "s1", userId: ALICE, nodes: [photoNote("n", a)], options: { searchText: "x".repeat(1000), name: "Trip" }, recentTouches: [{ revision: 2, notes: ["n"] }] },
    { _id: "s2", userId: ALICE, nodes: [], options: {}, deck: JSON.stringify({ img: url(b).replace(/\//g, "\\/") }) },
    { _id: "s3", userId: BOB, nodes: [photoNote("m", d)], options: {} },
  ]);
  const suggestions = findRecorder([{ _id: "g1", slateId: "s2", items: [{ photo: { url: url(c) } }] }, { _id: "g2", slateId: "s3", items: [{ photo: { url: url(d) } }] }]);
  const { keys, slateIds } = await uploadKeysOfSlates({ slates, suggestions }, { userId: ALICE });
  assert.deepEqual(slateIds, ["s1", "s2"]);
  assert.deepEqual(keys.sort(), [a, b, c].sort());
  assert.deepEqual(slates.asked, [{ selector: { userId: ALICE }, options: { projection: { recentTouches: 0, emptySaves: 0, "options.searchText": 0 }, batchSize: SLATE_FILES_BATCH } }]);
  assert.deepEqual(suggestions.asked[0].options, { projection: { items: 1 }, batchSize: SLATE_FILES_BATCH });
  assert.ok(SLATE_FILES_BATCH > 0 && SLATE_FILES_BATCH <= 100);
  // an exclusion projection only: a file named anywhere else in a slate is still read
  assert.ok(Object.values(SLATE_FILES_PROJECTION).every((v) => v === 0));
  // no slate matched: the suggestions are not read
  const none = findRecorder([]);
  const unasked = findRecorder([]);
  assert.deepEqual(await uploadKeysOfSlates({ slates: none, suggestions: unasked }, { userId: "nobody" }), { keys: [], slateIds: [] });
  assert.deepEqual(unasked.asked, []);
});

test("the two fields a removal skips never name a file the rest of the slate does not", async () => {
  // recentTouches and options.searchText are written by the save core only: a photo note's save leaves
  // no upload key in either, so leaving them out of the read loses nothing.
  const k1 = key(ALICE, 71);
  const slates = memoryMongo();
  const core = createSlateSaveCore({ slates, events: memoryMongo(), onEventError: () => {}, onReleased: async () => {} });
  const person = { kind: "person", userId: ALICE };
  await core.create({ row: { _id: "s9", userId: ALICE, nodes: [], options: {} }, actor: person, source: "create" });
  await core.save({ slateId: "s9", actor: person, source: "autosave", build: () => ({ set: { nodes: [{ ...photoNote("a", k1), options: { ...photoNote("a", k1).options, text: `see ${url(k1)}` } }] } }) });
  const row = await slates.findOne({ _id: "s9" });
  assert.ok(row.recentTouches.length > 0 && typeof row.options.searchText === "string");
  assert.equal(uploadKeysIn(row.recentTouches).size, 0);
  for (const k of uploadKeysIn(row.options.searchText)) assert.ok(uploadKeysIn(row.nodes).has(k), "a key in searchText is in nodes too");
});

test("releaseUploadsOfSlates reads through uploadKeysOfSlates (the projected, batched read)", () => {
  const glue = app("server/upload-removal.js");
  const body = glue.slice(glue.indexOf("export async function releaseUploadsOfSlates"), glue.indexOf("export async function removeUploadsOfAccount"));
  assert.match(body, /await uploadKeysOfSlates\(\{ slates: Slates\.rawCollection\(\), suggestions: AgentSuggestions\.rawCollection\(\) \}, selector\)/);
  assert.doesNotMatch(body, /\.find\(selector\)/);
});

// ---- a deleted note's file ---------------------------------------------------------------------

test("a released file waits out the grace period, then is removed when nothing names it", async () => {
  const k = key(ALICE, 1);
  const w = world({ bucketKeys: [k] });
  await w.removal.released([k]);
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k), "not removed inside the grace period");
  w.clock.t += GRACE_MS - 1;
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k));
  w.clock.t += 1;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.has(k), false);
  assert.equal(w.queue.rows.size, 0);
  assert.ok(GRACE_MS > 3 * 24 * 60 * 60 * 1000, "past the 3-day snapshots");
});

test("a copy, a duplicated slate, a snapshot, a library item, a suggestion or a team logo that still names the file keeps it", async () => {
  const places = {
    slates: [{ _id: "copy", userId: BOB, nodes: [photoNote("a", "K")] }],
    slateSnapshots: [{ slateId: "s1", snapshot: JSON.stringify({ nodes: [photoNote("a", "K")] }) }],
    libraryItems: [{ _id: "lib", model: { nodes: [photoNote("a", "K")] } }],
    agentSuggestions: [{ _id: "sug", items: [{ kind: "add", node: photoNote("a", "K") }] }],
    organizationSettings: [{ _id: "logo", value: { url: "/files/K" } }],
  };
  for (const [collection, rows] of Object.entries(places)) {
    const k = key(ALICE, 7);
    const docs = { [collection]: JSON.parse(JSON.stringify(rows).replaceAll("K", k)) };
    const w = world({ docs, bucketKeys: [k] });
    await w.removal.released([k]);
    w.clock.t += GRACE_MS;
    await w.removal.sweep();
    assert.ok(w.bucket.objects.has(k), `${collection} keeps the file`);
    assert.equal(w.bucket.calls.remove.length, 0);
    // kept and off the queue: a later save that releases it queues it again
    assert.equal(w.queue.rows.size, 0);
  }
});

test("a slate deleted for good: its picture goes three days later, not at once and not a week later, when nothing names it", async () => {
  const k = key(ALICE, 1);
  const w = world({ bucketKeys: [k] });
  await w.removal.gone([k, k]);
  assert.equal(w.queue.rows.size, 1);
  w.clock.t += GONE_MS - 1;
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k), "a copy or an agent's note may still be on its way into the database");
  w.clock.t += 1;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.has(k), false);
  assert.equal(w.queue.rows.size, 0);
  assert.ok(GONE_MS >= 3 * 24 * 60 * 60 * 1000 && GONE_MS < GRACE_MS, "as long as a slate's versions are kept");
});

test("a slate deleted for good: what a copy, a version, a template, a presentation, a shared link or a slate in the trash shows stays, then and a week later", async () => {
  const shows = (more) => [{ ...more, nodes: [photoNote("a", "K")] }];
  const places = {
    slates: shows({ _id: "copy" }),
    slateSnapshots: [{ slateId: "s2", snapshot: JSON.stringify({ nodes: [photoNote("a", "K")] }) }],
    slateTrash: [{ _id: "binned", slate: { nodes: [photoNote("a", "K")] } }],
    slatePresentations: [{ _id: "deck", isPublished: true, presentationData: { slides: [{ image: "https://files.slatebox.com/K" }] } }],
    libraryItems: shows({ _id: "template" }),
    libraryVersions: shows({ _id: "template:1" }),
    sharedLinkVersions: shows({ _id: "link:1" }),
    agentSuggestions: [{ _id: "sug", items: [{ kind: "add", node: photoNote("a", "K") }] }],
  };
  for (const [collection, rows] of Object.entries(places)) {
    const k = key(ALICE, 7);
    const w = world({ docs: { [collection]: JSON.parse(JSON.stringify(rows).replaceAll("K", k)) }, bucketKeys: [k] });
    await w.removal.gone([k]);
    for (const wait of [GONE_MS, GRACE_MS]) {
      w.clock.t += wait;
      await w.removal.sweep();
      assert.ok(w.bucket.objects.has(k), `${collection} keeps the file`);
    }
    assert.equal(w.bucket.calls.remove.length, 0);
    assert.equal(w.queue.rows.size, 0);
  }
});

test("a slate deleted for good: a picture another slate's version alone still shows is looked at again after a week, and goes then", async () => {
  const k = key(ALICE, 3);
  const w = world({ docs: { slateSnapshots: [{ slateId: "s2", snapshot: JSON.stringify({ nodes: [photoNote("a", k)] }) }] }, bucketKeys: [k] });
  await w.removal.gone([k]);
  w.clock.t += GONE_MS;
  await w.removal.sweep();
  w.db.slateSnapshots.length = 0; // (three days old)
  w.clock.t += GRACE_MS - 1;
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k));
  w.clock.t += 1;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.has(k), false);
});

test("a slate deleted for good never shortens the wait its picture has for another reason: an undo on another slate, a photo an agent suggests", async () => {
  for (const goneFirst of [true, false]) {
    const k = key(ALICE, 4);
    const w = world({ bucketKeys: [k] });
    if (goneFirst) await w.removal.gone([k]);
    // another slate had the note too, and someone took it off: it can be undone for a week
    await w.removal.released([k]);
    if (!goneFirst) await w.removal.gone([k]);
    w.clock.t += GONE_MS;
    await w.removal.sweep();
    assert.ok(w.bucket.objects.has(k), "its own wait goes on");
    w.db.slates.push({ _id: "s2", nodes: [photoNote("a", k)] }); // undone
    w.clock.t += GRACE_MS;
    await w.removal.sweep();
    assert.ok(w.bucket.objects.has(k));
  }
  const k = key(ALICE, 5);
  const w = world({ bucketKeys: [k] });
  await w.removal.released([k], { notBefore: w.clock.t + 3 * GRACE_MS });
  await w.removal.gone([k]);
  w.clock.t += 2 * GRACE_MS;
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k), "the suggestion has not expired");
});

test("a photo suggested on a slate that is deleted for good goes with its other pictures: the earlier of the two dates, never a later one", async () => {
  const DAY = 24 * 60 * 60 * 1000;
  for (const [age, goes] of [[0, 3], [2, 3], [7, 1]]) {
    const k = key(ALICE, 4);
    const w = world({ bucketKeys: [k] });
    // suggested `age` days before the slate goes: due a day after the suggestion's seven
    await w.removal.released([k], { notBefore: w.clock.t + 8 * DAY, suggestedOn: "s1" });
    w.clock.t += age * DAY;
    await w.removal.gone([k], ["s1"]);
    w.clock.t += goes * DAY - 1;
    await w.removal.sweep();
    assert.ok(w.bucket.objects.has(k), `${age} days old: not before`);
    w.clock.t += 1;
    await w.removal.sweep();
    assert.equal(w.bucket.objects.has(k), false, `${age} days old: goes ${goes} days later`);
    w.clock.t += 9 * DAY;
    await w.removal.sweep();
    assert.equal(w.queue.rows.size, 0);
  }
});

test("a photo suggested on a slate deleted for good stays while anything else names it or waits for it", async () => {
  const DAY = 24 * 60 * 60 * 1000;
  const k = key(ALICE, 4);
  const suggested = async (docs) => {
    const w = world({ bucketKeys: [k], docs });
    await w.removal.released([k], { notBefore: w.clock.t + 8 * DAY, suggestedOn: "s1" });
    return w;
  };
  // a note on another slate
  const shown = await suggested({ slates: [{ _id: "s2", nodes: [photoNote("a", k)] }] });
  await shown.removal.gone([k], ["s1"]);
  shown.clock.t += 30 * DAY;
  await shown.removal.sweep();
  assert.ok(shown.bucket.objects.has(k));
  // taken off another slate a moment ago: it can be undone for a week
  const undo = await suggested();
  await undo.removal.released([k]);
  await undo.removal.gone([k], ["s1"]);
  undo.clock.t += GRACE_MS - 1;
  await undo.removal.sweep();
  assert.ok(undo.bucket.objects.has(k), "its own wait goes on");
  undo.clock.t += 1;
  await undo.removal.sweep();
  assert.equal(undo.bucket.objects.has(k), false);
  // suggested on another slate too
  const twice = await suggested();
  await twice.removal.released([k], { notBefore: twice.clock.t + 8 * DAY, suggestedOn: "s2" });
  await twice.removal.gone([k], ["s1"]);
  assert.equal(twice.queue.rows.get(`suggested:s2:${k}`).dueAt, twice.clock.t + 8 * DAY, "that slate's wait is its own");
  // the note a person kept, taken off its slate later: the suggestion's date never cuts the week in which it can be undone
  const kept = await suggested();
  kept.clock.t += 7.5 * DAY;
  await kept.removal.released([k]);
  kept.clock.t += DAY;
  await kept.removal.sweep();
  assert.ok(kept.bucket.objects.has(k), "still to be undone");
  kept.clock.t += GRACE_MS;
  await kept.removal.sweep();
  assert.equal(kept.bucket.objects.has(k), false);
});

test("a slate deleted for good: when the queue or the check does not answer, nothing goes", async () => {
  const k = key(ALICE, 6);
  const w = world({ bucketKeys: [k] });
  await w.removal.gone([k]);
  w.clock.t += GONE_MS;
  const { waiting } = w.queue;
  w.queue.waiting = async () => { throw new Error("no answer"); };
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k));
  assert.equal(w.queue.rows.size, 1, "it is tried again");
  w.queue.waiting = waiting;
  w.failReferences(new Error("no answer"));
  w.clock.t += 24 * 60 * 60 * 1000;
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k));
  w.failReferences(null);
  w.clock.t += 24 * 60 * 60 * 1000;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.has(k), false);
});

test("the app: slates deleted for good let their pictures go in three days; a save, a suggestion and a taken-off picture keep the week", () => {
  const glue = app("server/upload-removal.js");
  const body = (name) => glue.slice(glue.indexOf(`export async function ${name}(`)).split("\n}\n")[0];
  assert.match(body("releaseUploadsOfTrash"), /await uploadRemoval\.gone\(await uploadKeysOfTrash\(trash, rows\)\)/);
  assert.match(body("releaseUploadsOfSlates"), /await uploadRemoval\.gone\(keys\)/);
  assert.match(body("releaseUploadsOfDocs"), /await releaseUploads\(/);
  assert.match(glue, /return uploadRemoval\.released\(keys, options\)/);
  assert.match(glue, /\n  waiting: queuedFiles,\n/);
});

test("undo inside the grace period keeps the file; releasing it again starts the grace period again", async () => {
  const k = key(ALICE, 2);
  const w = world({ bucketKeys: [k] });
  await w.removal.released([k]);
  w.clock.t += GRACE_MS / 2;
  // undo: the note is back on the slate
  w.db.slates.push({ _id: "s1", nodes: [photoNote("a", k)] });
  w.clock.t += GRACE_MS / 2;
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k));
  // deleted again later: queued again, removed a full grace period after that
  w.db.slates.length = 0;
  await w.removal.released([k]);
  w.clock.t += GRACE_MS / 2;
  await w.removal.released([k]);
  w.clock.t += GRACE_MS / 2;
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k), "the second release started the wait again");
  w.clock.t += GRACE_MS / 2;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.has(k), false);
});

test("a failed delete is logged without the key, URL or credentials and retried with a backoff", async () => {
  const k = key(ALICE, 3);
  const w = world({ bucketKeys: [k] });
  await w.removal.released([k]);
  w.clock.t += GRACE_MS;
  const error = Object.assign(new Error(`Access Denied for ${k} in bucket slatebox-images key AKIAIOSFODNN7EXAMPLE`), { name: "AccessDenied", $metadata: { httpStatusCode: 403 } });
  w.bucket.fail(error);
  await w.removal.sweep();
  assert.ok(w.bucket.objects.has(k));
  const row = w.queue.rows.get(`file:${k}`);
  assert.equal(row.attempts, 1);
  assert.equal(row.dueAt, w.clock.t + RETRY_MS);
  assert.deepEqual(row.failure, { name: "AccessDenied", status: 403 });
  const said = JSON.stringify(w.logs);
  assert.doesNotMatch(said, /u_A1111111111111111|AKIA|slatebox-images|Access Denied|files\.slatebox/);
  assert.match(said, /retried/);
  // retried after the backoff, and removed once the store answers again
  w.bucket.heal();
  w.clock.t += RETRY_MS;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.has(k), false);
  assert.equal(w.queue.rows.size, 0);
});

test("a failed reference check removes nothing and retries every item", async () => {
  const k1 = key(ALICE, 4);
  const k2 = key(ALICE, 5);
  const w = world({ bucketKeys: [k1, k2] });
  await w.removal.released([k1, k2]);
  w.clock.t += GRACE_MS;
  w.failReferences(Object.assign(new Error("connection reset"), { name: "MongoNetworkError" }));
  await w.removal.sweep();
  assert.equal(w.bucket.calls.remove.length, 0);
  assert.deepEqual([...w.queue.rows.values()].map((row) => row.attempts), [1, 1]);
});

test("the backoff doubles up to a day; a claimed item is not taken by a second run before its lease ends", async () => {
  assert.equal(retryDelay(1), RETRY_MS);
  assert.equal(retryDelay(2), RETRY_MS * 2);
  assert.equal(retryDelay(40), MAX_RETRY_MS);
  const queue = memoryQueue();
  await queue.put({ _id: "file:x", kind: "file", key: "x", dueAt: 0, attempts: 0 });
  assert.equal((await queue.claim({ at: 10, limit: 5, leaseMs: LEASE_MS })).length, 1);
  assert.equal((await queue.claim({ at: 11, limit: 5, leaseMs: LEASE_MS })).length, 0);
  assert.equal((await queue.claim({ at: 10 + LEASE_MS, limit: 5, leaseMs: LEASE_MS })).length, 1);
  assert.deepEqual(failureOf({ name: "X", code: "ECONNRESET", message: "secret" }), { name: "X", code: "ECONNRESET" });
});

// ---- a removed account's uploads ---------------------------------------------------------------

test("a removed account's uploads are listed day by day (u_<id>_ in the name) and removed at once", async () => {
  const created = new Date(2026, 10, 18, 9).getTime();
  const mine = [key(ALICE, 1, new Date(2026, 10, 18, 10)), key(ALICE, 2, new Date(2026, 10, 20)), key(ALICE, 3, new Date(2026, 10, 20)), key(ALICE, 4, new Date(2026, 10, 20)), uploadKey(ALICE, id(5), "png", new Date(2026, 10, 27, 11))];
  const theirs = [key(BOB, 9, new Date(2026, 10, 20))];
  const other = ["2026/11/20/preview_1.png", `2026/11/20/u_${ALICE}_short.jpg`];
  const w = world({ bucketKeys: [...mine, ...theirs, ...other] });
  await w.removal.accountRemoved({ userId: ALICE, createdAt: new Date(created) });
  await w.removal.sweep();
  assert.deepEqual(w.bucket.calls.remove.sort(), [...mine].sort());
  assert.deepEqual([...w.bucket.objects].sort(), [...theirs, ...other].sort());
  // one prefix per day folder, from the day before the account was made to the day after today
  assert.equal(w.bucket.calls.list.filter((p) => p === `2026/11/20/u_${ALICE}_`).length, 2, "two pages of two keys");
  assert.ok(w.bucket.calls.list.includes(`2026/11/17/u_${ALICE}_`));
  assert.ok(w.bucket.calls.list.includes(`2026/11/28/u_${ALICE}_`));
  // and the agent's pictures by day, a presentation's copied pictures by UTC month: nothing else
  assert.ok(w.bucket.calls.list.includes(`2026/11/20/ai_${ALICE}_`));
  assert.ok(w.bucket.calls.list.includes(`2026/11/presentation_${ALICE}_`));
  assert.ok(w.bucket.calls.list.every((p) => new RegExp(`^(\\d{4}/\\d{2}/\\d{2}/(u|ai)|\\d{4}/\\d{2}/presentation)_${ALICE}_$`).test(p)), "only this person's names");
  assert.equal(w.queue.rows.size, 0);
  assert.deepEqual(w.logs.at(-1), { message: "account uploads removed", details: { removed: 5, kept: 0 } });
});

test("an account's upload another slate still shows is kept, checked again after the grace period", async () => {
  const shown = key(ALICE, 1);
  const alone = key(ALICE, 2);
  const w = world({ bucketKeys: [shown, alone], docs: { slates: [{ _id: "bobs-copy", userId: BOB, nodes: [photoNote("a", shown)] }] } });
  await w.removal.accountRemoved({ userId: ALICE, createdAt: new Date(2026, 10, 19) });
  await w.removal.sweep();
  assert.deepEqual([...w.bucket.objects], [shown]);
  assert.ok(w.queue.rows.has(`file:${shown}`));
  // Bob deletes his copy; at the recheck nothing names it
  w.db.slates.length = 0;
  w.clock.t += GRACE_MS;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.size, 0);
});

test("queuing an account removal never touches the file store, and a store that is down is retried", async () => {
  const k = key(ALICE, 1);
  const w = world({ bucketKeys: [k] });
  w.bucket.fail(Object.assign(new Error("socket hang up"), { name: "TimeoutError" }));
  // the removal itself only queues: it answers even with the store down
  await w.removal.accountRemoved({ userId: ALICE, createdAt: new Date(2026, 10, 19) });
  assert.equal(w.bucket.calls.list.length, 0);
  await w.removal.sweep();
  const row = w.queue.rows.get(`account:${ALICE}`);
  assert.equal(row.attempts, 1);
  assert.deepEqual(row.failure, { name: "TimeoutError" });
  w.bucket.heal();
  w.clock.t += RETRY_MS;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.size, 0);
  assert.equal(w.queue.rows.size, 0);
  // nothing for a missing id
  await w.removal.accountRemoved({ userId: "" });
  assert.equal(w.queue.rows.size, 0);
});

test("day folders cover the day before and after, once each", () => {
  const folders = dayFoldersBetween(new Date(2026, 10, 30, 23, 59), new Date(2026, 11, 2, 0, 1), dateFolder);
  assert.deepEqual(folders, ["2026/11/29", "2026/11/30", "2026/12/01", "2026/12/02", "2026/12/03"]);
});

// ---- the agent's pictures and a presentation's copied pictures --------------------------------

const aiKey = (user, n, day = new Date(2026, 10, 20, 12)) => `${dateFolder(day)}/ai_${user}_${id(n)}.png`;
const deckKey = (user, n, year = 2026, month = 11) => `${year}/${String(month).padStart(2, "0")}/presentation_${user}_${id(n)}.jpg`;

test("the agent's pictures and a presentation's copied pictures are read, released and kept like uploads", async () => {
  const a = aiKey(ALICE, 1);
  const p = deckKey(ALICE, 2);
  assert.deepEqual([...uploadKeysIn({ nodes: [photoNote("n", a)], deck: JSON.stringify({ img: url(p).replace(/\//g, "\\/") }) })].sort(), [a, p].sort());
  assert.deepEqual(releasedUploadKeys({ nodes: [photoNote("n", a)] }, { nodes: [] }), [a]);
  assert.equal(accountFileKeyFor(a, ALICE), a);
  assert.equal(accountFileKeyFor(p, ALICE), p);
  assert.equal(accountFileKeyFor(a, BOB), null);
  assert.equal(accountFileKeyFor(`2026/11/20/ai_${ALICE}_short.png`, ALICE), null);
  assert.equal(accountFileKeyFor(`2026/11/20/presentation_${ALICE}_${id(3)}.jpg`, ALICE), null, "a presentation's picture is in a month folder");
  // a presentation that still shows it keeps it
  const w = world({ bucketKeys: [a, p], docs: { slatePresentations: [{ _id: "deck", presentationData: JSON.stringify({ nodes: [photoNote("x", a), photoNote("y", p)] }) }] } });
  await w.removal.released([a, p]);
  w.clock.t += GRACE_MS;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.size, 2);
  w.db.slatePresentations.length = 0;
  await w.removal.released([a, p]);
  w.clock.t += GRACE_MS;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.size, 0);
});

test("a removed account's agent pictures and presentation pictures go with it; anyone else's stay", async () => {
  const mine = [aiKey(ALICE, 1, new Date(2026, 10, 19, 8)), aiKey(ALICE, 2), deckKey(ALICE, 3), deckKey(ALICE, 4, 2026, 10)];
  const theirs = [aiKey(BOB, 5), deckKey(BOB, 6)];
  const shown = aiKey(ALICE, 7);
  const w = world({ bucketKeys: [...mine, ...theirs, shown], docs: { slates: [{ _id: "bobs", userId: BOB, nodes: [photoNote("a", shown)] }] } });
  // made on the last day of October (UTC): October's month folder is listed too
  await w.removal.accountRemoved({ userId: ALICE, createdAt: new Date(Date.UTC(2026, 9, 31, 12)) });
  await w.removal.sweep();
  assert.deepEqual(w.bucket.calls.remove.sort(), [...mine].sort());
  assert.deepEqual([...w.bucket.objects].sort(), [...theirs, shown].sort());
  assert.ok(w.queue.rows.has(`file:${shown}`), "the one Bob's slate shows is checked again later");
});

test("month folders are UTC months, from the day before to the day after, once each", () => {
  assert.deepEqual(monthFoldersBetween(Date.UTC(2026, 10, 1, 1), Date.UTC(2026, 11, 31, 1)), ["2026/10", "2026/11", "2026/12", "2027/01"]);
  assert.deepEqual(monthFoldersBetween(Date.UTC(2026, 10, 15), Date.UTC(2026, 10, 16)), ["2026/11"]);
  const prefixes = accountPrefixes({ userId: ALICE, since: new Date(2026, 10, 20, 12), until: new Date(2026, 10, 20, 12), dateFolder });
  assert.deepEqual(prefixes.filter((p) => p.includes("presentation_")), [`2026/11/presentation_${ALICE}_`]);
  assert.equal(prefixes.filter((p) => p.includes("/u_")).length, 3);
  assert.equal(prefixes.filter((p) => p.includes("/ai_")).length, 3);
});

test("a file released again while a run holds it keeps its new wait", async () => {
  const k = key(ALICE, 8);
  const w = world({ bucketKeys: [k], docs: { slates: [{ _id: "s1", nodes: [photoNote("a", k)] }] } });
  await w.removal.released([k]);
  w.clock.t += GRACE_MS;
  // during the run's reference check, the slate stops showing it and the save releases it again
  const claimed = await w.queue.claim({ at: w.clock.t, limit: 5, leaseMs: LEASE_MS });
  await w.removal.released([k]);
  await w.queue.done(claimed[0]);
  assert.equal(w.queue.rows.get(`file:${k}`)?.dueAt, w.clock.t + GRACE_MS, "the new release is not dropped");
  await w.queue.later(claimed[0], { dueAt: 0, attempts: 1 });
  assert.equal(w.queue.rows.get(`file:${k}`).dueAt, w.clock.t + GRACE_MS, "nor moved by the old run's retry");
});

// ---- the wiring ---------------------------------------------------------------------------------

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");

test("every path that removes a saved account removes its uploads after the account, and its snapshots", () => {
  const paths = {
    "server/methods/users.js": ["Meteor.users.removeAsync({ _id: user._id })", "await removeUploadsOfAccount(user)", "await SlateSnapshots.removeAsync(owner)"],
    "server/methods/team-member-slates.js": ["Meteor.users.removeAsync({ ...goes, $or: [{ orgId }, { 'teams.orgId': orgId }] })", "await removeUploadsOfAccount(removed)", "await SlateSnapshots.removeAsync({ userId: memberId })"],
  };
  for (const [file, [removal, uploads, snapshots]] of Object.entries(paths)) {
    const text = app(file);
    assert.match(text, /import \{ releaseUploadsOfSlates, removeUploadsOfAccount \} from '\.\.\/upload-removal'/, file);
    assert.ok(text.indexOf(uploads) > text.indexOf(removal) && text.indexOf(removal) > 0, `${file}: uploads go after the account`);
    assert.ok(text.includes(snapshots), `${file}: snapshots`);
    assert.ok(text.indexOf("await releaseUploadsOfSlates(") < text.indexOf("await deleteSlatesForGood("), `${file}: slates read before they go`);
  }
  // deleting a team removes no account (2026-12-24): the owner's slates in it are read for their files before they go
  const team = app("server/methods/organizations.js");
  assert.doesNotMatch(team, /Meteor\.users\.removeAsync\(|removeUploadsOfAccount\(/);
  assert.ok(team.indexOf("await releaseUploadsOfSlates({ _id: { $in: ids } })") > 0 && team.indexOf("await releaseUploadsOfSlates({ _id: { $in: ids } })") < team.indexOf("await deleteSlatesForGood({ _id: { $in: ids } })"));
  // a removal from a team deletes this one account, and only one it may (teams/unused-account.mjs); an account that is still
  // there after that keeps its uploads
  const member = app("server/methods/team-member-slates.js");
  const steps = ["const goes = why === 'student' ? { _id: memberId } : stillUnused(memberId, orgId)\n", "const deleted = await Meteor.users.removeAsync({ ...goes, ", "if (!deleted && why !== 'student' && await Meteor.users.findOneAsync(memberId, { fields: { _id: 1 } })) {\n        await outOfTeam(", "await removeUploadsOfAccount(removed)"].map((step) => member.indexOf(step));
  assert.ok(steps[0] > 0 && steps.every((at, i) => i === 0 || at > steps[i - 1]), String(steps));
  assert.equal(member.split("Meteor.users.removeAsync(").length, 2, "the one delete");
  // queuing never throws and never waits on the store
  const glue = app("server/upload-removal.js");
  assert.match(glue, /export async function removeUploadsOfAccount\(user\) \{\n  try \{/);
  // it only queues: no sweep of its own on the pod that removed the account (speed P1-2: that bypassed the singleton,
  // and two pods each removing an account read the database twice at once)
  const removeFn = glue.slice(glue.indexOf("export async function removeUploadsOfAccount(user)"), glue.indexOf("\n}\n", glue.indexOf("export async function removeUploadsOfAccount(user)")));
  assert.doesNotMatch(removeFn, /sweepSoon|Meteor\.defer|\.sweep\(/);
  assert.equal((glue.match(/sweepSoon/g) || []).length, 2, "sweepSoon is declared and handed to the singleton, nothing else");
  // the hourly sweep, on one server at a time (singleton)
  assert.match(glue, /singleton\('uploads\.removal', 60 \* 60 \* 1000, sweepSoon, \{ firstAfterMs: 2 \* 60 \* 1000 \}\)/);
  // the queue and the stored files are not read as references; everything else is
  const keys = readFileSync(new URL("../web/app/server/common/file-keys.mjs", import.meta.url), "utf8");
  assert.match(keys, /'uploadRemovals'/);
  assert.match(keys, /'files\.files', 'files\.chunks'/);
});

test("every account removal removes the account's tokens, presentations, AI keys and passkeys", () => {
  const rows = app("server/methods/account-rows.js");
  for (const line of [
    "await JoinedSlates.removeAsync(userId)", "await SlateApiTokens.removeAsync(owner)", "await SlateOperationRuns.removeAsync(owner)",
    "await removePresentations(owner)", "await SlatePresentationConversations.removeAsync(owner)",
    "await ProviderKeys.removeAsync({ ownerType: 'user', ownerId: userId })", "await AIChoices.removeAsync({ _id: 'user:' + userId })",
    "await removePasskeysOf(userId)",
  ]) assert.ok(rows.includes(line), line);
  for (const [file, call, removal] of [
    ["server/methods/team-member-slates.js", "await removeAccountRows(memberId, { chatStays: true })", "Meteor.users.removeAsync({ ...goes, $or: [{ orgId }, { 'teams.orgId': orgId }] })"],
  ]) {
    const text = app(file);
    assert.match(text, /import \{ removeAccountRows \} from '\.\/account-rows'/, file);
    assert.ok(text.indexOf(call) > 0 && text.indexOf(call) < text.indexOf(removal), `${file}: before the account goes`);
  }
  // deleting a team removes the owner's slates in that team only, and no account or its rows (2026-12-24)
  const org = app("server/methods/organizations.js");
  assert.ok(org.includes("await releaseUploadsOfSlates({ _id: { $in: ids } })"));
  // (each recorded as deleted for good first: server/deleted-slates)
  assert.ok(org.includes("await deleteSlatesForGood({ _id: { $in: ids } })"));
  assert.doesNotMatch(org, /removeAccountRows\(/);
  // users.delete keeps its own list: every presentation, not only a workshop's
  const users = app("server/methods/users.js");
  assert.ok(users.includes("await removePresentations(owner)"));
  assert.ok(users.includes("await SlatePresentationConversations.removeAsync(owner)"));
});

test("both save cores release deleted notes' files, and a deleted slate releases its pictures", () => {
  const save = app("server/slate-save.js");
  assert.equal(save.match(/onReleased: \(keys\) => releaseUploads\(keys\)/g)?.length, 2);
  // Restated (sharing safety): a deleted slate waits in the trash (its pictures stay: the sweep reads
  // slateTrash too), and releases them when it is deleted for good, before its trash row goes.
  const slates = app("server/methods/slates.js");
  const del = slates.slice(slates.indexOf("export async function deleteOwnedSlate"), slates.indexOf("method[CONSTANTS.methods.slates.remove]"));
  assert.match(del, /await trash\.put\(slate,/);
  assert.doesNotMatch(del, /Slates\.removeAsync/);
  const trash = app("server/trash/meteor.js");
  assert.ok(trash.indexOf("await releaseUploadsOfTrash(rows, SlateTrash.rawCollection())") > 0);
  const core = app("server/trash/core.mjs");
  // Restated (2026-12-24): a group of rows at a time (removeGroup)
  const purgeRow = core.slice(core.indexOf("async function removeGroup"));
  // (the row is claimed first, then its trash row goes only under that claim)
  assert.ok(purgeRow.indexOf("await onPurge(rows, principal)") > 0);
  assert.ok(purgeRow.indexOf("await onPurge(rows, principal)") < purgeRow.indexOf("await trash.deleteMany({ _id, purgingBy: by })"));
  // a removed upload or team logo is released, never deleted at once: a slate that shows it keeps it
  const images = app("server/methods/images.js");
  const remove = images.slice(images.indexOf("async function removeImage"), images.indexOf("async function removeImage") + 400);
  assert.ok(remove.includes("await releaseUploads([key])") && !remove.includes("deleteStoredFile"), "images.removeImage releases");
  // the bucket's listing is the tested one
  assert.match(app("server/common/s3Utils.js"), /return pagedKeys\(\(ContinuationToken\) => sendS3\(new ListObjectsV2Command\(\{ Bucket, Prefix: prefix, ContinuationToken \}\)\)\)/);
  assert.match(app("server/common/fileStore.js"), /return bucketUploadsOf\(\{ userId, since: since \?\? FIRST_UPLOAD_DAY, until: Date\.now\(\), listPrefix: listS3Keys, dateFolder \}\)/);
  // a self-host's database files: the same three names, filtered by the same rule
  const store = app("server/common/fileStore.js");
  assert.match(store, /\(\?:u\|ai\)\|presentation\)_\$\{userId\}_/);
  assert.match(store, /\.filter\(\(key\) => accountFileKeyFor\(key, userId\)\)/);
});

// ---- the CDN in front of the bucket (2026-11-28: a deleted photo stayed public at files.slatebox.com, a
// CloudFront distribution, for as long as its cached copy lived: no Cache-Control, no invalidation) ----

// A CloudFront that records each CreateInvalidation, and a switch to make it fail.
function mockCloudFront() {
  const calls = [];
  let failing = null;
  return {
    calls,
    fail(error) { failing = error; },
    send: async (input) => {
      if (failing) throw failing;
      calls.push(structuredClone(input));
      return { Invalidation: { Id: `I${calls.length}`, Status: "InProgress" } };
    },
  };
}

test("the distribution comes from aws.cloudFrontDistributionId; a CDN path keeps cloudUrl's own path", () => {
  assert.equal(cdnDistributionOf({ aws: { cloudFrontDistributionId: " E2ABC3DEF4GHIJ " } }), "E2ABC3DEF4GHIJ");
  for (const settings of [{}, { aws: {} }, { aws: { cloudFrontDistributionId: "" } }, { aws: { cloudFrontDistributionId: "not an id" } }, { aws: { cloudFrontDistributionId: 7 } }]) {
    assert.equal(cdnDistributionOf(settings), null, JSON.stringify(settings));
  }
  const k = key(ALICE, 1);
  assert.equal(cdnPathOf(k, FILES), `/${k}`);
  assert.equal(cdnPathOf(k, `${FILES}/`), `/${k}`);
  assert.equal(cdnPathOf(k, "https://cdn.example/files/"), `/files/${k}`);
  assert.equal(UPLOAD_CACHE_CONTROL, "public, max-age=86400");
});

test("a released file the sweep removes is dropped from the CDN; one still named is not", async () => {
  const gone = key(ALICE, 1);
  const kept = key(ALICE, 2);
  const cf = mockCloudFront();
  const cdn = createCdnInvalidator({ distributionId: "E2ABC3DEF4GHIJ", cloudUrl: FILES, send: cf.send, now: () => 1795800000000 });
  const w = world({ bucketKeys: [gone, kept], docs: { slates: [{ _id: "s", nodes: [photoNote("n", kept)] }] }, cdn });
  await w.removal.released([gone, kept]);
  w.clock.t += GRACE_MS;
  await w.removal.sweep();
  assert.deepEqual([...w.bucket.objects], [kept]);
  assert.equal(cf.calls.length, 1);
  const [call] = cf.calls;
  assert.equal(call.DistributionId, "E2ABC3DEF4GHIJ");
  assert.deepEqual(call.InvalidationBatch.Paths, { Quantity: 1, Items: [`/${gone}`] });
  assert.match(call.InvalidationBatch.CallerReference, /^slatebox-removal-1795800000000-[0-9a-f]{8}-\d+$/);
  // nothing removed: nothing asked
  await w.removal.released([kept]);
  w.clock.t += GRACE_MS;
  await w.removal.sweep();
  assert.equal(cf.calls.length, 1);
});

test("a removed account's files are dropped from the CDN in batches, each with its own reference", async () => {
  const mine = Array.from({ length: 5 }, (_, n) => key(ALICE, n + 1));
  const cf = mockCloudFront();
  const cdn = createCdnInvalidator({ distributionId: "E2ABC3DEF4GHIJ", cloudUrl: FILES, send: cf.send, perRequest: 2 });
  const w = world({ bucketKeys: [...mine, key(BOB, 9)], cdn });
  await w.removal.accountRemoved({ userId: ALICE, createdAt: new Date(2026, 10, 18) });
  await w.removal.sweep();
  assert.deepEqual(cf.calls.map((c) => c.InvalidationBatch.Paths.Quantity), [2, 2, 1]);
  assert.deepEqual(cf.calls.flatMap((c) => c.InvalidationBatch.Paths.Items).sort(), mine.map((k) => `/${k}`).sort());
  assert.equal(new Set(cf.calls.map((c) => c.InvalidationBatch.CallerReference)).size, 3, "CloudFront takes each reference once");
  assert.ok(PATHS_PER_INVALIDATION <= 3000, "CloudFront's limit on file paths in progress");
});

test("a CDN that fails never fails the removal: logged without a key or path, not retried", async () => {
  const k = key(ALICE, 1);
  const cf = mockCloudFront();
  cf.fail(Object.assign(new Error(`AccessDenied for /${k}`), { name: "AccessDenied", $metadata: { httpStatusCode: 403 } }));
  const logs = [];
  const cdn = createCdnInvalidator({ distributionId: "E2ABC3DEF4GHIJ", cloudUrl: FILES, send: cf.send, log: (message, details) => logs.push({ message, details }) });
  const w = world({ bucketKeys: [k], cdn });
  await w.removal.released([k]);
  w.clock.t += GRACE_MS;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.has(k), false, "removed from the bucket");
  assert.equal(w.queue.rows.size, 0, "done, not retried");
  assert.deepEqual(logs, [{ message: "CDN invalidation failed; the cached copies expire within a day", details: { paths: 1, name: "AccessDenied", status: 403 } }]);
  assert.doesNotMatch(JSON.stringify([...logs, ...w.logs]), /R0000|u_A111/);
  // a CDN object that throws outright is caught by the queue as well
  const w2 = world({ bucketKeys: [k], cdn: { invalidate: async () => { throw new Error(k); } } });
  await w2.removal.released([k]);
  w2.clock.t += GRACE_MS;
  await w2.removal.sweep();
  assert.equal(w2.queue.rows.size, 0);
  assert.doesNotMatch(JSON.stringify(w2.logs), /R0000/);
});

test("without a distribution nothing is asked; a removal failing part way still drops what went", async () => {
  const cf = mockCloudFront();
  const none = createCdnInvalidator({ distributionId: null, cloudUrl: FILES, send: cf.send });
  assert.equal(await none.invalidate([key(ALICE, 1)]), 0);
  assert.equal(cf.calls.length, 0);
  // the account's second removal fails: the first is dropped from the CDN now, the rest retried
  const mine = [key(ALICE, 1), key(ALICE, 2)];
  const cdn = createCdnInvalidator({ distributionId: "E2ABC3DEF4GHIJ", cloudUrl: FILES, send: cf.send });
  const w = world({ bucketKeys: mine, cdn });
  const remove = w.bucket.files.remove;
  let n = 0;
  w.bucket.files.remove = async (k) => { if (++n === 2) throw Object.assign(new Error("down"), { name: "ServiceUnavailable" }); return remove(k); };
  await w.removal.accountRemoved({ userId: ALICE, createdAt: new Date(2026, 10, 18) });
  await w.removal.sweep();
  assert.equal(cf.calls.length, 1);
  assert.equal(cf.calls[0].InvalidationBatch.Paths.Quantity, 1);
  assert.equal(w.queue.rows.size, 1, "the account is retried");
});

// Review 2026-11-28: a slate's text can name any key-shaped path, and released keys come from it.
// DeleteObject answers the same for a key that was never stored, so without asking first every
// invented key a person saved and then removed was sent to CloudFront (billed per path, and counted
// against the invalidations in progress that real removals need).
test("only files the store really removed are dropped from the CDN: a key that named nothing is not", async () => {
  const real = key(ALICE, 1);
  const invented = Array.from({ length: 5 }, (_, n) => key(ALICE, n + 10));
  const cf = mockCloudFront();
  const cdn = createCdnInvalidator({ distributionId: "E2ABC3DEF4GHIJ", cloudUrl: FILES, send: cf.send });
  const w = world({ bucketKeys: [real], cdn });
  // as fileStore.deleteStoredFile answers: false when nothing was stored at the key
  const remove = w.bucket.files.remove;
  w.bucket.files.remove = async (k) => (w.bucket.objects.has(k) ? (await remove(k), true) : false);
  await w.removal.released([real, ...invented]);
  w.clock.t += GRACE_MS;
  await w.removal.sweep();
  assert.equal(w.bucket.objects.has(real), false);
  assert.deepEqual(cf.calls.map((c) => c.InvalidationBatch.Paths.Items), [[`/${real}`]]);
  assert.equal(w.queue.rows.size, 0, "the invented keys are done with, not retried");
  // nothing really removed: CloudFront is not asked at all
  await w.removal.released(invented);
  w.clock.t += GRACE_MS;
  await w.removal.sweep();
  assert.equal(cf.calls.length, 1);
});

test("the file store answers whether it removed a file: it asks the bucket first, and the database counts its rows", () => {
  const store = app("server/common/fileStore.js");
  const del = store.slice(store.indexOf("export async function deleteStoredFile"), store.indexOf("export function storedFileCdn"));
  assert.match(del, /if \(!isStoredFileKey\(key\)\) return false/);
  assert.ok(del.indexOf("if (!(await s3ObjectExists(key))) return false") >= 0 && del.indexOf("if (!(await s3ObjectExists(key))) return false") < del.indexOf("await deleteS3Object(key)"), "asked before the delete");
  assert.match(del, /return ids\.length > 0/);
  const s3 = app("server/common/s3Utils.js");
  const exists = s3.slice(s3.indexOf("export async function s3ObjectExists"), s3.indexOf("// Every key of the image bucket"));
  assert.match(exists, /new HeadObjectCommand\(\{ Bucket: Meteor\.settings\.aws\.imageBucket, Key: key \}\)/);
  // only "not there" answers false: any other failure reaches the queue, which retries
  assert.match(exists, /return false\n    throw error/);
});

test("the app wires the CDN from the settings, only with files in the bucket, and every bucket upload carries Cache-Control", () => {
  const glue = app("server/upload-removal.js");
  assert.match(glue, /const cdnConfig = storedFileCdn\(\)\nconst cdn = cdnConfig \? createCdnInvalidator\(\{ \.\.\.cdnConfig, log \}\) : null/);
  assert.match(glue, /\n  cdn,\n/);
  const store = app("server/common/fileStore.js");
  assert.match(store, /const distributionId = inBucket\(\) \? cdnDistributionOf\(Meteor\.settings\) : null/);
  assert.match(store, /\{ distributionId, cloudUrl: storedFileBase\(\), send: createCloudFrontInvalidation \}/);
  const s3 = app("server/common/s3Utils.js");
  const put = s3.slice(s3.indexOf("export async function putS3Object"), s3.indexOf("export async function deleteS3Object"));
  assert.match(put, /CacheControl: UPLOAD_CACHE_CONTROL,/);
  assert.match(s3, /new CreateInvalidationCommand\(input\)/);
  assert.equal(JSON.parse(app("settings.example.json")).aws.cloudFrontDistributionId, "");
});

// 2026-11-28, on test.slatebox.com: users.delete left the account's own personal-token suggestion
// (a photo it kept: the action stays for undo) on its deleted slate, and its photo address held the
// file in the store until the suggestion expired.
test("deleting slates removes every agent's suggestions on them, kept or waiting; other slates' stay", async () => {
  const k = key(ALICE, 1);
  const suggestions = memoryCollection();
  const controls = memoryCollection();
  const action = (id, slateId, ownerId, state) => ({ _id: id, slateId, ownerId, agentId: "token:t1", items: [{ id: "i", kind: "add", state, nodeId: "n", node: photoNote("n", k) }] });
  await suggestions.insertOne(action("kept", "aliceSlate", ALICE, "kept"));
  await suggestions.insertOne(action("waiting", "aliceSlate", BOB, "pending"));
  await suggestions.insertOne(action("elsewhere", "bobSlate", BOB, "pending"));
  await controls.insertOne({ _id: "aliceSlate", paused: true });
  await controls.insertOne({ _id: "bobSlate", paused: false });
  // before: the suggestion keeps the deleted slate's photo in the store
  const before = world({ bucketKeys: [k], docs: { agentSuggestions: [...suggestions.docs.values()].filter((d) => d.slateId === "aliceSlate") } });
  await before.removal.accountRemoved({ userId: ALICE, createdAt: new Date(2026, 10, 18) });
  await before.removal.sweep();
  assert.ok(before.bucket.objects.has(k), "held by the suggestion");

  assert.deepEqual(await removeSuggestionsOn(["aliceSlate", "aliceSlate", null], { suggestions, controls }), { removed: 2 });
  assert.deepEqual([...suggestions.docs.keys()], ["elsewhere"]);
  assert.deepEqual([...controls.docs.keys()], ["bobSlate"]);
  assert.deepEqual(await removeSuggestionsOn([], { suggestions, controls }), { removed: 0 });
  // after: nothing names the photo, so the account's removal removes it at once
  const after = world({ bucketKeys: [k], docs: { agentSuggestions: [...suggestions.docs.values()].filter((d) => d.slateId === "aliceSlate") } });
  await after.removal.accountRemoved({ userId: ALICE, createdAt: new Date(2026, 10, 18) });
  await after.removal.sweep();
  assert.equal(after.bucket.objects.has(k), false);
});

test("every path that deletes slates removes their suggestions first", () => {
  const paths = {
    "server/methods/users.js": ["await removeSuggestionsOfSlates(owner)", "await deleteSlatesForGood(owner)"],
    "server/methods/organizations.js": ["await removeSuggestionsOfSlates({ _id: { $in: ids } })", "await deleteSlatesForGood({ _id: { $in: ids } })"],
    "server/methods/team-member-slates.js": ["await removeSuggestionsOfSlates({ _id: { $in: ids } })", "await deleteSlatesForGood({ _id: { $in: ids } })"],
  };
  for (const [file, [suggestions, slates]] of Object.entries(paths)) {
    const text = app(file);
    assert.match(text, /import \{ removeSuggestionsOfSlates \} from '\.\.\/agents\/suggestions-removal'/, file);
    assert.ok(text.indexOf(suggestions) > 0 && text.indexOf(suggestions) < text.indexOf(slates), `${file}: suggestions before the slates go`);
  }
  // Restated (sharing safety): Delete puts a slate in the trash; deleting it for good (server/trash)
  // removes its suggestions, and tells enterprise code, before its trash row goes.
  const trash = app("server/trash/meteor.js");
  assert.match(trash, /import \{ removeSuggestionsOfSlateIds \} from '\.\.\/agents\/suggestions-removal'/);
  assert.ok(trash.indexOf("await removeSuggestionsOfSlateIds(rows.map((row) => row._id))") > 0);
  // only the collections, the removal hooks and the upload-removal glue: no action layer
  // (suggestions-meteor.js loads server/actions/mount); removal-hooks.mjs imports nothing, the
  // upload-removal glue loads only the collections and the file store, and enterprise code hears first
  const glue = app("server/agents/suggestions-removal.js");
  assert.deepEqual(glue.match(/^import .* from '([^']+)'$/gm).map((line) => line.replace(/.* from /, "")), ["'meteor/mongo'", "'../../imports/api/common/models'", "'./suggestions.mjs'", "'../removal-hooks.mjs'", "'../upload-removal'"]);
  assert.doesNotMatch(app("server/removal-hooks.mjs"), /^import /m);
  assert.doesNotMatch(app("server/upload-removal.js"), /from '\.\/(?:actions|agents|methods)\//);
  assert.ok(glue.indexOf("await removalHooks.slatesRemoved(ids)") > 0 && glue.indexOf("await removalHooks.slatesRemoved(ids)") < glue.indexOf("return removeSuggestionsOn("));
  assert.match(glue, /return removeSuggestionsOn\(ids, \{ suggestions: AgentSuggestions\.rawCollection\(\), controls: controls\(\), release: \(keys\) => releaseSuggestedOn\(ids, keys\) \}\)/);
});

// Review 2026-11-28: a waiting photo suggestion was never on the slate, so deleting the slate
// released nothing for it; removing the suggestion then left its file with nothing pointing at it.
test("removing the suggestions of deleted slates releases the files they name, once each; other slates' stay", async () => {
  const waiting = key(BOB, 1);
  const keptPhoto = key(ALICE, 2);
  const other = key(BOB, 3);
  const suggestions = memoryCollection();
  const controls = memoryCollection();
  const action = (id, slateId, k, state) => ({ _id: id, slateId, agentId: "token:t1", items: [{ id: "i", kind: "add", state, nodeId: "n", node: photoNote("n", k) }] });
  await suggestions.insertOne(action("w", "aliceSlate", waiting, "pending"));
  await suggestions.insertOne(action("k", "aliceSlate", keptPhoto, "kept"));
  await suggestions.insertOne(action("k2", "aliceSlate", keptPhoto, "kept"));
  await suggestions.insertOne(action("o", "bobSlate", other, "pending"));
  const released = [];
  const result = await removeSuggestionsOn(["aliceSlate"], { suggestions, controls, release: async (keys) => { released.push(keys); } });
  assert.deepEqual(result, { removed: 3 });
  assert.equal(released.length, 1);
  assert.deepEqual(released[0].sort(), [waiting, keptPhoto].sort());
  assert.deepEqual([...suggestions.docs.keys()], ["o"]);
  // released into the queue: removed after the grace period, as nothing else names it
  const w = world({ bucketKeys: [waiting, other] });
  await w.removal.released(released[0]);
  w.clock.t += GRACE_MS;
  await w.removal.sweep();
  assert.deepEqual([...w.bucket.objects], [other]);
  // nothing named: told so, with no file, so that what was suggested there before waits no longer than the slate's pictures
  const none = [];
  await removeSuggestionsOn(["bobSlate"], { suggestions: memoryCollection(), controls, release: async (keys) => { none.push(keys); } });
  assert.deepEqual(none, [[]]);
});

// ---- the indexed reference check (speed P1-2, 2026-12-14) ------------------------------------------------------------
// The check read every document of every collection with find({}), once per removed account and once for the files,
// hourly and again on the pod that removed an account. Now each document carries fileKeys (multikey indexed) and the
// check is one query per referencing collection, for the whole sweep.

// A driver-shaped collection over an array, on a prototype installFileKeysWrites can wrap. Every find is recorded.
class RecordingCollection {
  constructor(name, docs, finds) { this.collectionName = name; this.docs = docs; this.finds = finds; }
  find(filter = {}, options = {}) {
    this.finds.push({ collection: this.collectionName, filter: structuredClone(filter), options });
    const matches = (doc) => {
      if (!Object.keys(filter).length) return true;
      const unstamped = !Array.isArray(doc.fileKeys);
      if (filter.$or) {
        const asked = new Set(filter.$or.find((part) => part.fileKeys?.$in)?.fileKeys.$in || []);
        return unstamped || doc.fileKeys.some((k) => asked.has(k));
      }
      if (filter.fileKeys === null) return unstamped;
      throw new Error(`the fake reads only the check's queries: ${JSON.stringify(filter)}`);
    };
    const rows = this.docs.filter(matches).map((doc) => structuredClone(doc));
    return { async *[Symbol.asyncIterator]() { for (const row of rows) yield row; }, close: async () => {} };
  }
  async insertOne(doc) { this.docs.push(structuredClone(doc)); return { insertedId: doc._id }; }
  async updateOne(filter, update) {
    const doc = this.docs.find((d) => d._id === filter._id);
    if (!doc) return { matchedCount: 0, modifiedCount: 0 };
    // the stamp's guard: the document exactly as it was read
    if (filter.$expr && JSON.stringify(filter.$expr.$eq[1].$literal) !== JSON.stringify(doc)) return { matchedCount: 0, modifiedCount: 0 };
    if (Array.isArray(update)) throw new Error("no pipelines here");
    for (const [path, value] of Object.entries(update.$set || {})) doc[path] = structuredClone(value);
    for (const path of Object.keys(update.$unset || {})) delete doc[path];
    return { matchedCount: 1, modifiedCount: 1 };
  }
  async updateMany(filter, update) { return this.updateOne(filter, update); }
  async replaceOne(filter, replacement) { const at = this.docs.findIndex((d) => d._id === filter._id); this.docs[at] = { _id: filter._id, ...structuredClone(replacement) }; return { matchedCount: 1, modifiedCount: 1 }; }
}

async function referencesWorld(collections, { ready = true } = {}) {
  const { createFileKeyReferences, installFileKeysWrites } = await import("../web/app/server/common/file-keys.mjs");
  class Driver extends RecordingCollection {}
  const { stamp } = installFileKeysWrites(Driver.prototype);
  const finds = [];
  const colls = Object.fromEntries(Object.entries(collections).map(([name, docs]) => [name, new Driver(name, docs, finds)]));
  const made = [];
  const refs = createFileKeyReferences({
    collections: async () => Object.keys(colls),
    collection: (name) => colls[name],
    stamp,
    ready: async () => (typeof ready === "function" ? ready() : ready),
    ensureIndex: async (name) => { made.push(name); },
  });
  return { refs, colls, finds, made, stamp };
}

test("a picture in use is never cleared away", async () => {
  // the queue's own run over the real check: whichever collection is read first, and wherever the slate is by the second
  for (const [first, second] of [["slates", "slateTrash"], ["slateTrash", "slates"]]) {
    const k = key(ALICE, 1);
    const slate = { _id: "s1", nodes: [photoNote("a", k)] };
    const w = await referencesWorld({ [first]: [], libraryItems: [], [second]: [slate] });
    const { find } = w.colls[first];
    w.colls[first].find = function once(...asked) {
      const rows = find.apply(this, asked);
      if (w.colls[second].docs.length) this.docs.push(...w.colls[second].docs.splice(0));
      return rows;
    };
    const removed = [];
    const queue = memoryQueue();
    queue.rows.set(`file:${k}`, { _id: `file:${k}`, kind: "file", key: k, dueAt: 0, attempts: 0 });
    const removal = createUploadRemoval({ queue, files: { remove: async (x) => { removed.push(x); } }, isUsed: w.refs.isUsed, now: () => GRACE_MS });
    await removal.sweep();
    assert.deepEqual(removed, [], `${first} before ${second}`);
    // and once nothing names it any more, it goes
    w.colls[first].docs.length = 0;
    queue.rows.set(`file:${k}`, { _id: `file:${k}`, kind: "file", key: k, dueAt: 0, attempts: 0 });
    await removal.sweep();
    assert.deepEqual(removed, [k]);
  }
});

test("only what the first look did not find is asked a second time; when all is found there is no second look", async () => {
  const files = Array.from({ length: 200 }, (_, n) => key(ALICE, 100 + n));
  const w = await referencesWorld({ slates: files.slice(0, 150).map((k, n) => ({ _id: `s${n}`, nodes: [photoNote("a", k)] })), slateTrash: [], libraryItems: [] });
  assert.equal((await w.refs.isUsed(new Set(files))).size, 150);
  assert.deepEqual(w.finds.map((f) => [f.collection, f.filter.$or[0].fileKeys.$in.length]), [["slates", 200], ["slateTrash", 200], ["libraryItems", 200], ["slates", 50], ["slateTrash", 50], ["libraryItems", 50]]);
  assert.deepEqual(w.finds[3].filter.$or[0].fileKeys.$in, files.slice(150));
  w.finds.length = 0;
  assert.equal((await w.refs.isUsed(new Set(files.slice(0, 150)))).size, 150);
  assert.deepEqual(w.finds.map((f) => f.collection), ["slates", "slateTrash", "libraryItems"]);
});

test("the check never reads find({}): one indexed query per referencing collection, and an unstamped document is read whole once, then stamped", async () => {
  const used = key(ALICE, 1);
  const unused = key(ALICE, 2);
  const later = key(BOB, 3);
  const w = await referencesWorld({
    slates: [{ _id: "s1", nodes: [photoNote("a", used)] }, { _id: "s2", nodes: [textNote("b", "plain")] }],
    slateSnapshots: [{ _id: "snap", snapshot: JSON.stringify({ nodes: [photoNote("a", later)] }) }],
    libraryVersions: [],
  });
  const found = await w.refs.isUsed(new Set([used, unused, later]));
  assert.deepEqual([...found].sort(), [used, later].sort());
  assert.deepEqual(w.finds.map((f) => f.collection), ["slates", "slateSnapshots", "libraryVersions", "slates", "slateSnapshots", "libraryVersions"], "one query per collection and look");
  assert.ok(w.finds.every((f) => Object.keys(f.filter).length > 0), "never find({})");
  assert.deepEqual(w.finds[0].filter, { $or: [{ fileKeys: { $in: [used, unused, later] } }, { fileKeys: null }] });
  assert.deepEqual(w.finds[3].filter, { $or: [{ fileKeys: { $in: [unused] } }, { fileKeys: null }] }, "the second look asks only for what nobody named");
  assert.deepEqual(w.made, ["slates", "slateSnapshots", "libraryVersions"], "each collection gets its fileKeys index on first read");
  // every document read whole is stamped with what it names
  assert.deepEqual(w.colls.slates.docs.map((d) => d.fileKeys), [[used], []]);
  assert.deepEqual(w.colls.slateSnapshots.docs[0].fileKeys, [later]);
  // the next check reads only documents naming an asked key (the unstamped ones are gone)
  w.finds.length = 0;
  assert.deepEqual([...(await w.refs.isUsed(new Set([unused])))], []);
  assert.equal(w.finds.length, 6);
  w.finds.length = 0;
  assert.deepEqual([...(await w.refs.isUsed(new Set([used])))], [used]);
  assert.equal(w.finds.length, 3, "found: no second look");
  assert.deepEqual(w.made.length, 3, "the index is made once per collection");
});

test("a write after the stamp drops fileKeys, so a picture added later is still found (and a copied list never sticks)", async () => {
  const first = key(ALICE, 1);
  const added = key(ALICE, 2);
  const w = await referencesWorld({ slates: [{ _id: "s1", nodes: [photoNote("a", first)] }], uploadRemovals: [{ _id: `file:${added}`, key: added }] });
  await w.refs.backfill();
  assert.deepEqual(w.colls.slates.docs[0].fileKeys, [first]);
  // any write through the driver: the stamped list goes, the document is read whole next time
  await w.colls.slates.updateOne({ _id: "s1" }, { $set: { nodes: [photoNote("a", first), photoNote("b", added)] } });
  assert.equal("fileKeys" in w.colls.slates.docs[0], false);
  assert.deepEqual([...(await w.refs.isUsed(new Set([added])))], [added]);
  // a copy inserted with the original's list loses it; a replacement too
  await w.colls.slates.insertOne({ _id: "copy", nodes: [photoNote("a", added)], fileKeys: [first] });
  assert.equal("fileKeys" in w.colls.slates.docs.at(-1), false);
  await w.colls.slates.replaceOne({ _id: "copy" }, { nodes: [photoNote("a", added)], fileKeys: [] });
  assert.equal("fileKeys" in w.colls.slates.docs.at(-1), false);
  assert.deepEqual([...(await w.refs.isUsed(new Set([added])))], [added]);
  // a collection that names no file is left alone (the queue keeps its own fields)
  await w.colls.uploadRemovals.updateOne({ _id: `file:${added}` }, { $set: { dueAt: 1 } });
  assert.deepEqual(w.colls.uploadRemovals.docs[0], { _id: `file:${added}`, key: added, dueAt: 1 });
});

test("a document written between the read and the stamp stays unstamped, and is read whole next time", async () => {
  const k = key(ALICE, 1);
  const w = await referencesWorld({ slates: [{ _id: "s1", nodes: [textNote("a", "x")] }] });
  // another write lands each time the check holds the document it read
  const stamp = w.stamp;
  let writes = 0;
  const raced = { stamp: async (coll, filter, update) => { writes += 1; coll.docs[0].nodes = [photoNote("a", k), textNote("b", `write ${writes}`)]; return stamp(coll, filter, update); } };
  const { createFileKeyReferences } = await import("../web/app/server/common/file-keys.mjs");
  const refs = createFileKeyReferences({ collections: async () => ["slates"], collection: () => w.colls.slates, stamp: raced.stamp, ready: async () => true });
  await refs.isUsed(new Set([k]));
  assert.equal("fileKeys" in w.colls.slates.docs[0], false, "no stale stamp");
  assert.deepEqual([...(await w.refs.isUsed(new Set([k])))], [k]);
});

test("until the backfill is done the check answers every key used, and the sweep claims nothing", async () => {
  let done = false;
  const k = key(ALICE, 1);
  const w = await referencesWorld({ slates: [] }, { ready: () => done });
  assert.deepEqual([...(await w.refs.isUsed(new Set([k])))], [k]);
  assert.equal(w.finds.length, 0);
  const queue = memoryQueue();
  const removed = [];
  const theirs = key(ALICE, 2);
  const removal = createUploadRemoval({ queue, files: { listUploadsOf: async () => [theirs], remove: async (x) => { removed.push(x); } }, isUsed: w.refs.isUsed, ready: async () => done, now: () => 10 * GRACE_MS });
  await removal.released([k]);
  await removal.accountRemoved({ userId: ALICE, createdAt: new Date(2026, 10, 1) });
  assert.deepEqual(await removal.sweep(), { claimed: 0, waiting: true });
  assert.equal(queue.rows.size, 2, "the queue waits as it is");
  done = true;
  const later = createUploadRemoval({ queue, files: { listUploadsOf: async () => [theirs], remove: async (x) => { removed.push(x); } }, isUsed: w.refs.isUsed, ready: async () => done, now: () => 20 * GRACE_MS });
  await later.sweep();
  assert.deepEqual(removed.sort(), [k, theirs].sort());
  assert.equal(queue.rows.size, 0);
});

test("one sweep with 3 accounts and 200 files makes one isUsed call: each collection is queried once, and once more for all that nobody named", async () => {
  const people = [ALICE, BOB, "C3333333333333333"];
  const files = Array.from({ length: 200 }, (_, n) => key(ALICE, 100 + n));
  const accountFiles = Object.fromEntries(people.map((p, i) => [p, [key(p, 900 + i), key(p, 950 + i)]]));
  const shown = accountFiles[BOB][0];
  const w = await referencesWorld({
    slates: [{ _id: "copy", nodes: [photoNote("a", shown), photoNote("b", files[7])] }],
    slateSnapshots: [], libraryItems: [], libraryVersions: [], agentSuggestions: [], users: [],
  });
  let asked = 0;
  const queue = memoryQueue();
  const removed = [];
  const removal = createUploadRemoval({
    queue,
    files: { listUploadsOf: async (userId) => accountFiles[userId], remove: async (x) => { removed.push(x); } },
    isUsed: (keys) => { asked += 1; return w.refs.isUsed(keys); },
    now: () => 30 * GRACE_MS,
  });
  const clockAt = 30 * GRACE_MS - GRACE_MS - 1;
  for (const k of files) queue.rows.set(`file:${k}`, { _id: `file:${k}`, kind: "file", key: k, dueAt: clockAt, attempts: 0 });
  for (const p of people) await removal.accountRemoved({ userId: p, createdAt: new Date(2026, 10, 1) });
  await removal.sweep({ limit: 300 });
  assert.equal(asked, 1, "one reference check per sweep");
  const perCollection = {};
  for (const f of w.finds) perCollection[f.collection] = (perCollection[f.collection] || 0) + 1;
  assert.deepEqual(perCollection, { slates: 2, slateSnapshots: 2, libraryItems: 2, libraryVersions: 2, agentSuggestions: 2, users: 2 });
  assert.deepEqual(w.finds.map((f) => f.filter.$or[0].fileKeys.$in.length), [...Array(6).fill(206), ...Array(6).fill(204)], "all of them in one query, the second time without the two that were found");
  assert.ok(w.finds.every((f) => Object.keys(f.filter).length > 0), "never find({})");
  // and it decided right: the shown ones stay (the account's re-queued), every other file goes
  assert.equal(removed.includes(shown) || removed.includes(files[7]), false);
  assert.equal(removed.length, 200 - 1 + 6 - 1);
  assert.ok(queue.rows.has(`file:${shown}`), "an account's file still shown is checked again later");
});

test("the writes' rewriting: pipelines, operators, upserts and bulk writes all drop fileKeys; an unbound call passes through", async () => {
  const { updateDroppingFileKeys, bulkDroppingFileKeys, installFileKeysWrites, isReference, insertWithoutFileKeys } = await import("../web/app/server/common/file-keys.mjs");
  assert.deepEqual(updateDroppingFileKeys({ $set: { a: 1, fileKeys: ["x"] }, $setOnInsert: { fileKeys: ["y"], "fileKeys.0": "z" } }), { $set: { a: 1 }, $unset: { fileKeys: "" } });
  assert.deepEqual(updateDroppingFileKeys({ $inc: { n: 1 }, $unset: { old: "" } }), { $inc: { n: 1 }, $unset: { old: "", fileKeys: "" } });
  assert.deepEqual(updateDroppingFileKeys([{ $set: { a: 1 } }]), [{ $set: { a: 1 } }, { $unset: "fileKeys" }]);
  assert.deepEqual(updateDroppingFileKeys({ a: 1, fileKeys: ["x"] }), { a: 1 }, "a replacement document");
  const doc = { a: 1, fileKeys: ["x"] };
  assert.equal(insertWithoutFileKeys(doc), doc, "the caller's own object (the driver sets its _id)");
  assert.deepEqual(doc, { a: 1 });
  assert.deepEqual(bulkDroppingFileKeys([{ updateOne: { filter: { _id: 1 }, update: { $set: { b: 2 } } } }, { replaceOne: { filter: { _id: 2 }, replacement: { c: 3, fileKeys: [] } } }, { insertOne: { document: { d: 4, fileKeys: [] } } }, { deleteOne: { filter: { _id: 3 } } }]),
    [{ updateOne: { filter: { _id: 1 }, update: { $set: { b: 2 }, $unset: { fileKeys: "" } } } }, { replaceOne: { filter: { _id: 2 }, replacement: { c: 3 } } }, { insertOne: { document: { d: 4 } } }, { deleteOne: { filter: { _id: 3 } } }]);
  assert.equal(isReference("slates"), true);
  for (const name of ["uploadRemovals", "slateEvents", "startupLeases", "system.views", ""]) assert.equal(isReference(name), false, name);
  // the wrapper: only referencing collections, an unbound call untouched, installed once
  const seen = [];
  const proto = { updateOne(filter, update) { seen.push([this?.collectionName ?? null, update]); return update; } };
  const first = installFileKeysWrites(proto);
  const again = installFileKeysWrites(proto);
  proto.updateOne.call({ collectionName: "slates" }, {}, { $set: { a: 1 } });
  proto.updateOne.call({ collectionName: "slateEvents" }, {}, { $set: { a: 1 } });
  const unbound = proto.updateOne;
  unbound({}, { $set: { a: 1 } });
  first.stamp({ collectionName: "slates" }, {}, { $set: { fileKeys: ["k"] } });
  again.stamp({ collectionName: "slates" }, {}, { $set: { fileKeys: ["j"] } });
  assert.deepEqual(seen, [
    ["slates", { $set: { a: 1 }, $unset: { fileKeys: "" } }],
    ["slateEvents", { $set: { a: 1 } }],
    [null, { $set: { a: 1 } }],
    ["slates", { $set: { fileKeys: ["k"] } }],
    ["slates", { $set: { fileKeys: ["j"] } }],
  ]);
});

test("the backfill stamps every unstamped document and names a collection that failed; the app wires all of it", async () => {
  const k = key(ALICE, 1);
  const w = await referencesWorld({ slates: [{ _id: "s1", nodes: [photoNote("a", k)] }, { _id: "s2", fileKeys: [] }], users: [{ _id: "u", profile: {} }] });
  const report = await w.refs.backfill();
  assert.deepEqual(report, { stamped: 2, unchanged: 0, failed: [] });
  assert.deepEqual(w.finds.map((f) => f.filter), [{ fileKeys: null }, { fileKeys: null }]);
  const { createFileKeyReferences } = await import("../web/app/server/common/file-keys.mjs");
  const broken = createFileKeyReferences({ collections: async () => ["slates"], collection: () => ({ find() { throw new Error("down"); } }), stamp: async () => ({}), ready: async () => true, log: () => {} });
  assert.deepEqual(await broken.backfill(), { stamped: 0, unchanged: 0, failed: ["slates"] });
  // the Meteor side: the check by fileKeys, the sweep gated on the backfill, the writes wrapped first thing
  const glue = app("server/upload-removal.js");
  assert.doesNotMatch(glue, /find\(\{\}|everyDocument|referencedKeys/);
  // Restated: a presentation's preview picture is asked for by its address (scripts/presentation-goes.test.mjs), every other file here.
  assert.match(glue, /\n  isUsed,\n  ready: fileKeysReady,/);
  assert.match(glue, /const used = others\.size \? await fileKeyReferences\.isUsed\(others, options\) : new Set\(\)/);
  // only the long-address handler comes before them (long-address-meteor.js): it writes nothing
  assert.match(app("server/main.js"), /^import \{ Meteor \} from 'meteor\/meteor'\n((\/\/.*\n)*import '\.\/long-address-meteor'\n)?(\/\/.*\n)*import '\.\/file-keys-writes'\n/);
  assert.match(app("server/file-keys-writes.js"), /installFileKeysWrites\(MongoInternals\.NpmModules\.mongodb\.module\.Collection\.prototype\)/);
  const { FILE_KEY_COLLECTIONS } = await import("../web/app/server/indexes/sweeps.mjs");
  const { ALL_INDEXES } = await import("../web/app/server/indexes/all.mjs");
  for (const name of ["slates", "slateSnapshots", "slateTrash", "libraryVersions", "agentSuggestions", "organizations"]) {
    assert.ok(FILE_KEY_COLLECTIONS.includes(name), name);
    assert.ok(ALL_INDEXES.some(([collection, spec]) => collection === name && JSON.stringify(spec) === '{"fileKeys":1}'), `${name} fileKeys index declared`);
  }
});

// ---- the backfill's reach and pace (2026-12-14 PROD verify) ---------------------------------------------------------
// file-keys-001 read and stamped every collection not excluded, including collaboration (818k live edits) and aiContent
// (150k agent rows), in one tight loop. Those two are delivery channels: a canvas reads collaboration only after its own
// last save and aiContent only for the request it made, so a picture either names that a person keeps is saved onto
// the slate, which is read. They are left out now, and the backfill pauses between batches and logs its progress.

test("the backfill and the check touch only referencing collections: never collaboration or aiContent (a recording fake db)", async () => {
  const k = key(ALICE, 1);
  const w = await referencesWorld({
    slates: [{ _id: "s1", nodes: [photoNote("a", k)] }],
    users: [{ _id: "u", profile: {} }],
    collaboration: [{ _id: "c1", slateId: "s1", pkg: { type: "onNodeImageChanged", data: { url: url(k) } } }],
    aiContent: [{ _id: "a1", aid: "r1", node: photoNote("n", k) }],
    slateEvents: [{ _id: "e1", type: "x" }],
  });
  const stamps = [];
  const { createFileKeyReferences } = await import("../web/app/server/common/file-keys.mjs");
  const refs = createFileKeyReferences({
    collections: async () => Object.keys(w.colls),
    collection: (name) => w.colls[name],
    stamp: (coll, filter, update) => { stamps.push(coll.collectionName); return w.stamp(coll, filter, update); },
    ready: async () => true,
    ensureIndex: async (name) => { w.made.push(name); },
  });
  assert.deepEqual(await refs.backfill(), { stamped: 2, unchanged: 0, failed: [] });
  assert.deepEqual([...new Set(w.finds.map((f) => f.collection))], ["slates", "users"], "only referencing collections are read");
  assert.deepEqual(w.made, ["slates", "users"], "no fileKeys index on a delivery channel");
  assert.deepEqual(stamps, ["slates", "users"]);
  assert.equal("fileKeys" in w.colls.collaboration.docs[0], false);
  assert.equal("fileKeys" in w.colls.aiContent.docs[0], false);
  w.finds.length = 0;
  assert.deepEqual([...(await refs.isUsed(new Set([k])))], [k], "the slate keeps its picture");
  assert.deepEqual(w.finds.map((f) => f.collection), ["slates", "users"]);
  // and their writes are left as the app wrote them (no $unset of fileKeys on every live edit)
  await w.colls.collaboration.updateOne({ _id: "c1" }, { $set: { dated: 2 } });
  assert.deepEqual(Object.keys(w.colls.collaboration.docs[0]).sort(), ["_id", "dated", "pkg", "slateId"]);
  const { isReference } = await import("../web/app/server/common/file-keys.mjs");
  for (const name of ["collaboration", "aiContent"]) assert.equal(isReference(name), false, name);
  for (const name of (await import("../web/app/server/indexes/sweeps.mjs")).FILE_KEY_COLLECTIONS) assert.equal(isReference(name), true, `${name} is declared as holding pictures`);
});

test("a rerun of the backfill is a no-op once everything is stamped, and a run cut short picks up only what is left", async () => {
  const k = key(ALICE, 1);
  const w = await referencesWorld({
    // a run cut short by the rollout: one slate stamped, one not; aiContent stamped by the old, wider run
    slates: [{ _id: "s1", nodes: [photoNote("a", k)], fileKeys: [k] }, { _id: "s2", nodes: [textNote("b", "x")] }],
    aiContent: [{ _id: "a1", fileKeys: [] }, { _id: "a2" }],
  });
  const stamps = [];
  const stamp = w.stamp;
  const { createFileKeyReferences } = await import("../web/app/server/common/file-keys.mjs");
  const refs = createFileKeyReferences({ collections: async () => Object.keys(w.colls), collection: (n) => w.colls[n], stamp: (c, f, u) => { stamps.push(f._id); return stamp(c, f, u); }, ready: async () => true });
  assert.deepEqual(await refs.backfill(), { stamped: 1, unchanged: 0, failed: [] });
  assert.deepEqual(stamps, ["s2"], "only the unstamped slate");
  assert.equal("fileKeys" in w.colls.aiContent.docs[1], false, "aiContent is not picked up");
  stamps.length = 0;
  w.finds.length = 0;
  assert.deepEqual(await refs.backfill(), { stamped: 0, unchanged: 0, failed: [] }, "the rerun stamps nothing");
  assert.deepEqual(stamps, []);
  assert.deepEqual(w.finds.map((f) => [f.collection, f.filter]), [["slates", { fileKeys: null }]], "one indexed read of what is unstamped");
  // with the flag written the step is not run at all
  const { runStartupMigrations } = await import("../web/app/server/startup-migrations.mjs");
  let ran = 0;
  const out = await runStartupMigrations({ steps: [{ id: "file-keys-001", flag: "migration:file-keys-001", run: async () => { ran += 1; return { failed: [] }; } }], settings: { done: async () => true, mark: async () => {} } });
  assert.equal(ran, 0);
  assert.deepEqual(out.skipped, ["file-keys-001"]);
});

test("the backfill reads a few documents at a time and gives back what they took before the next (a first start on 1 GB)", async () => {
  const { createFileKeyReferences, BACKFILL_READ, READ_BATCH } = await import("../web/app/server/common/file-keys.mjs");
  assert.ok(BACKFILL_READ >= 1 && BACKFILL_READ <= 10 && READ_BATCH > BACKFILL_READ, "a library version can be 1 MB");
  const w = await referencesWorld({ slates: [{ _id: "s1" }, { _id: "s2" }] });
  const order = [], options = [];
  const slates = { collectionName: "slates", find: (filter, how) => { options.push(how); return w.colls.slates.find(filter, how); } };
  const refs = createFileKeyReferences({
    collections: async () => ["slates"], collection: () => slates, ready: async () => true,
    room: async () => { order.push("room"); await new Promise((resolve) => setImmediate(resolve)); order.push("given"); },
    stamp: (coll, filter, update) => { order.push(filter._id); return w.stamp(w.colls.slates, filter, update); },
  });
  assert.deepEqual(await refs.backfill(), { stamped: 2, unchanged: 0, failed: [] });
  assert.deepEqual(order, ["room", "given", "s1", "room", "given", "s2"]);
  assert.deepEqual(options, [{ batchSize: BACKFILL_READ }]);
});

test("the backfill paces itself: a pause after every batch and a progress line, through common/paced.mjs", async () => {
  const docs = Array.from({ length: 1250 }, (_, n) => ({ _id: `s${n}`, nodes: [textNote("a", "x")] }));
  const w = await referencesWorld({ slates: docs });
  const { createFileKeyReferences, BACKFILL_BATCH, BACKFILL_PAUSE_MS, BACKFILL_LOG_EVERY } = await import("../web/app/server/common/file-keys.mjs");
  const { createPace } = await import("../web/app/server/common/paced.mjs");
  assert.ok(BACKFILL_BATCH > 0 && BACKFILL_BATCH <= 1000 && BACKFILL_PAUSE_MS > 0 && BACKFILL_LOG_EVERY >= BACKFILL_BATCH);
  const pauses = [];
  const lines = [];
  const pace = createPace({ batch: 500, pauseMs: 40, logEvery: 1000, pause: async (ms) => { pauses.push(ms); }, log: (line, details) => lines.push([line, details]) });
  const refs = createFileKeyReferences({ collections: async () => ["slates"], collection: () => w.colls.slates, stamp: w.stamp, ready: async () => true, pace, log: (line, details) => lines.push([line, details]) });
  assert.deepEqual(await refs.backfill(), { stamped: 1250, unchanged: 0, failed: [] });
  assert.deepEqual(pauses, [40, 40], "after 500 and 1000 documents");
  assert.deepEqual(lines.filter(([line]) => line === "progress"), [["progress", { collection: "slates", of: "1/1", done: 1000 }]]);
  assert.ok(lines.some(([line, d]) => line === "file keys backfill collection done" && d.read === 1250), "a line when a collection is done");
  // the default pace (no pace passed) logs through the references' log with the backfill's name
  const quiet = await referencesWorld({ slates: Array.from({ length: 3 }, (_, n) => ({ _id: `q${n}` })) });
  const said = [];
  const plain = createFileKeyReferences({ collections: async () => ["slates"], collection: () => quiet.colls.slates, stamp: quiet.stamp, ready: async () => true, log: (line) => said.push(line) });
  await plain.backfill();
  assert.deepEqual(said, ["file keys backfill collection done"]);
  // the pace itself: no pause inside a batch, one at its end
  const p2 = [];
  const small = createPace({ batch: 2, pauseMs: 5, logEvery: 0, pause: async (ms) => { p2.push(ms); } });
  for (let i = 0; i < 5; i += 1) await small.tick();
  assert.deepEqual(p2, [5, 5]);
  assert.equal(small.count, 5);
});

// ---- a roster's student ---------------------------------------------------------------------------

// A school roster with one student who uploaded two pictures: one on their own slate (and its snapshot), one a
// classmate's slate shows too. The roster service, the student removal and the upload queue are the app's own.
async function rosterWorld() {
  const own = key(ALICE, 1);
  const shared = key(ALICE, 2);
  const classmates = key(BOB, 3);
  const w = world({
    bucketKeys: [own, shared, classmates],
    docs: {
      slates: [
        { _id: "alices", userId: ALICE, nodes: [photoNote("a", own), photoNote("b", shared)] },
        { _id: "bobs", userId: BOB, nodes: [photoNote("c", shared), photoNote("d", classmates)] },
      ],
      slateSnapshots: [{ _id: "snap", userId: ALICE, slateId: "alices", nodes: [photoNote("a", own)] }],
    },
  });
  const without = (name, userId) => { w.db[name] = w.db[name].filter((row) => row.userId !== userId); };
  const stores = Object.fromEntries(["users", "organizations", "permissions", "projects", "projectAccess", "slates", "connections", "identities", "classes", "runs", "messages"].map((name) => [name, rosterCollection()]));
  await stores.users.insertOne({ _id: ALICE, createdAt: new Date(2026, 10, 18), createdByRoster: true, classroom: { student: true } });
  await stores.connections.insertOne({ _id: "conn", source: "csv", scope: "district", status: "active", adminUserIds: ["admin"], ownerUserId: "admin", name: "Example District" });
  await stores.identities.insertOne({ _id: "row", connectionId: "conn", externalId: "s1", role: "student", userId: ALICE, createdByRoster: true, first: "Ada", last: "L" });
  // the chat of a classmate's slate they wrote in, their own notification, and one of the classmate's about them
  for (const row of [
    { _id: "own-line", userId: ALICE, type: "chat", slateShareId: "bobs" },
    { _id: "own-notice", userId: ALICE, type: "system" },
    { _id: "bobs-line", userId: BOB, type: "chat", slateShareId: "bobs" },
    { _id: "agents-line", userId: "ai", type: "chat", slateShareId: "bobs" },
    { _id: "bobs-notice", userId: BOB, type: "system", text: "[Cells] from Ada L: look" },
  ]) await stores.messages.insertOne(row);
  const steps = [];
  const nothing = (name) => async () => { steps.push(name); };
  const deleteAccount = createStudentRemoval({
    findUser: (userId) => stores.users.findOne({ _id: userId }),
    markTouchedBy: nothing("marked"),
    releaseUploadsOfSlates: ({ userId }) => w.removal.released(w.db.slates.filter((slate) => slate.userId === userId).flatMap((slate) => uploadKeysIn(slate))),
    removeIntegrationsOfAccount: nothing("integrations"),
    removeSuggestionsOfSlates: nothing("suggestions"),
    deleteSlatesForGood: async ({ userId }) => { steps.push("slates"); without("slates", userId); },
    removeSnapshots: async ({ userId }) => without("slateSnapshots", userId),
    personGone: nothing("projects"),
    purgeTrashOf: nothing("trash"),
    removeMessages: async (owner) => { steps.push("messages"); await stores.messages.deleteMany(owner); },
    removePersonalData: nothing("personal"),
    removeAccountRows: nothing("rows"),
    forgetGrowthOf: nothing("growth"),
    removeAttempts: nothing("attempts"),
    eraseCertificatesOf: nothing("certificates"),
    removeUser: async (userId) => { steps.push("account"); await stores.users.deleteOne({ _id: userId }); },
    removeUploadsOfAccount: async (user) => { steps.push("uploads"); await w.removal.accountRemoved({ userId: user._id, createdAt: user.createdAt }); },
  });
  const service = createRosterService({ stores: { collection: rosterByName(), ...stores }, io: { newId: () => "new", now: () => w.clock.t, audit: async () => {}, deleteAccount } });
  return { ...w, stores, service, steps, own, shared, classmates };
}

for (const [name, remove] of [
  ["deleted on the Classes page", (w) => w.service.deleteStudent({ kind: "person", userId: "admin" }, "conn", "s1")],
  ["deleted by the 30-day sweep", async (w) => {
    await w.stores.identities.updateOne({ _id: "row" }, { $set: { archivedAt: new Date(w.clock.t - 31 * 24 * 60 * 60 * 1000), gone: { at: new Date(w.clock.t - 31 * 24 * 60 * 60 * 1000), by: "person" } } });
    assert.equal((await w.service.sweep()).deletedAccounts, 1);
  }],
])
  test(`a roster's student ${name} takes their uploaded pictures with them; one a classmate's slate shows stays`, async () => {
    const w = await rosterWorld();
    await remove(w);
    assert.equal(await w.stores.users.findOne({ _id: ALICE }), null);
    assert.ok(w.queue.rows.has(`account:${ALICE}`), "their uploads wait for the hourly removal");
    assert.deepEqual(w.steps, ["marked", "integrations", "suggestions", "slates", "projects", "trash", "messages", "personal", "rows", "growth", "attempts", "certificates", "uploads", "account"]);
    const left = (await w.stores.messages.find({}).toArray()).map((row) => row._id).sort();
    assert.deepEqual(left, ["agents-line", "bobs-line", "bobs-notice"], "their own messages go; everyone else's, in the same chat too, stay");
    await w.removal.sweep();
    assert.deepEqual([...w.bucket.objects].sort(), [w.shared, w.classmates].sort());
    w.clock.t += GRACE_MS;
    w.db.slates.length = 0;
    await w.removal.sweep();
    assert.deepEqual([...w.bucket.objects], [w.classmates], "gone once no slate shows it; a classmate's own stays");
  });

test("the roster's student removal is wired to the app's own steps, and used by both deletes", () => {
  const text = app("server/roster/meteor.js");
  assert.match(text, /import \{ releaseUploadsOfSlates, uploadRemoval \} from '\.\.\/upload-removal'/);
  assert.match(text, /import \{ removeSuggestionsOfSlates \} from '\.\.\/agents\/suggestions-removal'/);
  const wired = text.slice(text.indexOf("const deleteAccount = createStudentRemoval({"), text.indexOf("/** Copy forward"));
  for (const line of ["releaseUploadsOfSlates,", "removeSuggestionsOfSlates,", "SlateSnapshots.removeAsync(owner)", "removeUploadsOfAccount: (user) => uploadRemoval.accountRemoved({ userId: user._id, createdAt: user.createdAt }),", "removeAttempts: (owner) => collection('learnAttempts').deleteMany(owner),", "removeIntegrationsOfAccount,", "removeMessages: (owner) => Messages.removeAsync(owner),", "forgetGrowthOf,", "fields: { _id: 1, createdAt: 1, classroom: 1 }"]) assert.ok(wired.includes(line), line);
  assert.equal((app("server/roster/service.mjs").match(/io\.deleteAccount\?\.\(/g) || []).length, 2);
});

test("the roster's student removal has every step an account's own delete has, or a reason not to", () => {
  const users = app("server/methods/users.js");
  const own = users.slice(users.indexOf("async function removeOwnAccount()"), users.indexOf("// The activity log's words for a team claim."));
  const rows = app("server/methods/account-rows.js");
  const steps = app("server/roster/student-removal.mjs");
  const wired = app("server/roster/meteor.js");
  const named = [...new Set([...own.matchAll(/await ([A-Za-z.]+)\(/g)].map((match) => match[1]))];
  // a step under another name here, and the ones that have no part in it (student-removal.mjs says why)
  const as = { "SlateSnapshots.removeAsync": "removeSnapshots", "Messages.removeAsync": "removeMessages", "projectsCore.personGone": "personGone", "Meteor.users.removeAsync": "removeUser", "eraseCertificatesWithAccount": "eraseCertificatesOf" };
  const notHere = ["Meteor.userAsync", "removeAccountAfterRefund", "this.setUserId", "audit.record", "releaseHeldSlates"];
  const missing = named.filter((name) => !notHere.includes(name) && !rows.includes(`await ${name}(`) && !steps.includes(`await ${as[name] || name}(`));
  assert.deepEqual(missing, []);
  assert.ok(named.length > 15, "the list was read");
  assert.match(wired, /import \{ removeIntegrationsOfAccount \} from '\.\.\/integrations\/meteor'/);
  assert.match(wired, /import \{ forgetGrowthOf \} from '\.\.\/growth\/meteor'/);
  // why no refund: the server sells a student account nothing
  assert.match(app("server/methods/wallet.js"), /classroomRefusal\(user, 'payments'\)/);
  assert.match(app("server/methods/pro.js"), /classroomRefusal\([^)]*'payments'\)/);
  // why no release of held class slates: a student account never holds them
  assert.match(steps, /Nor releaseHeldSlates: a student account never holds class slates/);
});
