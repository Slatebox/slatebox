// Photo suggestions leave no files behind (2026-11-28): a photo an agent suggests from the phone app
// drop (slates.addPhoto with a personal token) is stored before anyone keeps it. Before this fix, a
// discarded, withdrawn or expired one left its file in the store for ever: nothing queued it, and the
// suggestion's expiry (a database TTL) deletes the action without a word.
//   - The file is queued as the suggestion is made, due a day after it expires, and again on Discard:
//     it is removed only once nothing names it, never sooner than the grace period.
//   - Kept, it is a note's picture: the slate names it, so it stays, as any note image does.
//   - Deleting a slate releases the photos suggested on it with the slate's own files.
//   - The orphan sweep finds what was left before the fix: a dry run by default (counts only, never
//     a key), and apply only queues what no document names, so the queue checks it again first.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cleanPhoto } from "../web/app/server/common/photo-clean.mjs";
import { dateFolder, uploadKey } from "../web/app/server/common/upload-keys.mjs";
import { createHourlyLimit } from "../web/app/server/media/media-lookup.mjs";
import { createSuggestionStore, SUGGESTION_LIMITS } from "../web/app/server/agents/suggestions.mjs";
import {
  createOrphanSweep,
  createUploadRemoval,
  EXPIRY_SLACK_MS,
  GRACE_MS,
  ORPHAN_MIN_AGE_MS,
  photoFileKey,
  referencedKeys,
} from "../web/app/server/common/upload-removal.mjs";
import { makeExecWorld, memoryCollection } from "./exec-test-world.mjs";
import { createRequire } from "node:module";

const appRequire = createRequire(new URL("../web/app/package.json", import.meta.url));
const sharp = appRequire("sharp");
const FILES = "https://files.slatebox.test";
const DAY = 24 * 60 * 60 * 1000;
const KEEP_MS = SUGGESTION_LIMITS.keepDays * DAY;
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const jpeg = () => sharp({ create: { width: 40, height: 30, channels: 3, background: "#36c" } }).jpeg().toBuffer();
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");

// The upload-removal queue as the Mongo one keeps it: a file queued again keeps the later wait.
function memoryQueue() {
  const rows = new Map();
  return {
    rows,
    async put(item) {
      const row = rows.get(item._id);
      rows.set(item._id, item.kind === "file" && row ? { ...item, dueAt: Math.max(row.dueAt, item.dueAt) } : { ...item });
    },
    async claim({ at, limit, leaseMs }) {
      const due = [...rows.values()].filter((row) => row.dueAt <= at).sort((a, b) => a.dueAt - b.dueAt).slice(0, limit);
      for (const row of due) row.dueAt = at + leaseMs;
      return due.map((row) => ({ ...row }));
    },
    async done(item) { if (rows.get(item._id)?.dueAt === item.dueAt) rows.delete(item._id); },
    async later(item, change) { const row = rows.get(item._id); if (row?.dueAt === item.dueAt) Object.assign(row, change); },
    async waiting(keys) { return new Set(keys.filter((key) => rows.has(`file:${key}`))); },
    async suggested(keys) { return new Set([...rows.values()].filter((row) => row.suggestedOn && keys.includes(row.key)).map((row) => row.key)); },
    async sooner(slateIds, dueAt) { for (const row of rows.values()) if (slateIds.includes(row.suggestedOn)) row.dueAt = Math.min(row.dueAt, dueAt); },
  };
}

// The phone app drop over memory, a clock the test moves, the suggestion store, and the upload
// removal queue wired to it as the app wires them (suggestions-meteor.js release: releaseUploads).
function world({ releaseFails = false } = {}) {
  const w = makeExecWorld();
  const clock = { t: new Date(2026, 10, 20, 12).getTime() };
  const stored = new Set();
  let n = 0;
  w.deps.photos = {
    clean: (bytes) => cleanPhoto(bytes),
    async store({ userId, bytes, ext, dryRun = false }) {
      // a person's id is 17 letters and digits; the test world's are shorter
      const key = uploadKey(userId.padEnd(17, "0"), `R${String(++n).padStart(16, "0")}`, ext, new Date(clock.t));
      if (!dryRun && bytes.length) stored.add(key);
      return { key, url: `${FILES}/${key}` };
    },
    async remove(key) { stored.delete(key); },
    limit: createHourlyLimit({ perHour: 60, now: () => clock.t }),
  };
  w.deps.photoAllowed = (url) => typeof url === "string" && url.startsWith(`${FILES}/`);
  const suggestions = memoryCollection();
  const queue = memoryQueue();
  const logs = [];
  const removal = createUploadRemoval({
    queue,
    files: { listUploadsOf: async () => [], remove: async (key) => { stored.delete(key); } },
    // every collection that may name a file: the slates and the suggestions
    isUsed: (keys) => referencedKeys([...w.slates, ...suggestions.docs.values()], keys),
    now: () => clock.t,
    log: (message, details) => logs.push({ message, details }),
  });
  const released = [];
  let s = 0;
  w.deps.suggestions = createSuggestionStore({
    collection: suggestions,
    controls: memoryCollection(),
    identify: w.presence.identify,
    applyPlan: async () => { throw new Error("keep passes its own save"); },
    findName: async () => "Ada",
    newId: () => `s${++s}`,
    now: () => new Date(clock.t),
    release: async (keys, options) => {
      released.push({ keys, options });
      if (releaseFails) throw new Error("queue down");
      return removal.released(keys, options);
    },
  });
  w.deps.agentOptions = { editDirectly: () => false };
  w.deps.resolveSlateForUser = async (shareId, userId) => {
    const slate = w.slate(shareId);
    if (!slate) return null;
    const own = slate.userId === userId;
    return { slate, canRead: own, canEdit: own };
  };
  // What the database's TTL index does: an action past its expiresAt is deleted, with nothing said.
  const expire = () => {
    for (const [id, doc] of suggestions.docs) if (new Date(doc.expiresAt).getTime() <= clock.t) suggestions.docs.delete(id);
  };
  return Object.assign(w, { clock, stored, suggestions, queue, removal, released, logs, expire });
}

const person = { kind: "person", userId: "owner", tokenId: null, tokenName: null, scopes: ["slates:read", "slates:write"] };
const keyOf = (url) => url.slice(FILES.length + 1);

async function suggestPhoto(w) {
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const out = await w.registry.run(agent, "slates.addPhoto", { shareId: "demo", photo: b64(await jpeg()), center: { x: 0, y: 0 } });
  assert.equal(out.body.outcome, "suggested");
  assert.ok(w.stored.has(keyOf(out.body.url)), "the photo is stored as it is suggested");
  return { agent, key: keyOf(out.body.url), actionId: out.body.suggestion.actionId, nodeId: out.body.nodeId };
}

// Moves the clock to a time, with the TTL index's deletions and the hourly sweep on the way.
async function at(w, t) {
  w.clock.t = t;
  w.expire();
  await w.removal.sweep();
}

test("a discarded photo's file is removed once its suggestion has expired, not before the grace period", async (t) => {
  const w = world();
  t.after(() => w.close());
  const start = w.clock.t;
  const { key, actionId } = await suggestPhoto(w);
  const out = await w.registry.run(person, "suggestions.decide", { shareId: "demo", decision: "discard", actionId });
  assert.equal(out.body.discarded.length, 1);
  assert.deepEqual(w.released.at(-1).keys, [key], "Discard queues the photo");
  assert.equal(w.released.at(-1).options.notBefore, start + KEEP_MS + EXPIRY_SLACK_MS);
  await at(w, start + GRACE_MS - 1);
  assert.ok(w.stored.has(key), "kept through the grace period");
  await at(w, start + KEEP_MS + EXPIRY_SLACK_MS - 1);
  assert.ok(w.stored.has(key), "kept until a day after the suggestion expires");
  await at(w, start + KEEP_MS + EXPIRY_SLACK_MS);
  assert.equal(w.stored.has(key), false, "removed: nothing names it any more");
  assert.equal(w.queue.rows.size, 0);
  // the log says how many, never which
  assert.ok(w.logs.every(({ details }) => !JSON.stringify(details).includes(key)));
});

test("a photo nobody keeps or discards goes when its suggestion expires", async (t) => {
  const w = world();
  t.after(() => w.close());
  const start = w.clock.t;
  const { key } = await suggestPhoto(w);
  assert.deepEqual(w.released.map((r) => r.keys), [[key]], "queued as it is suggested");
  assert.equal(w.released[0].options.suggestedOn, w.slate("demo")._id, "for that slate, whose end is the end of this wait");
  // the suggestion still waits: its file is never removed while it does
  await at(w, start + KEEP_MS - 1);
  assert.ok(w.stored.has(key));
  assert.equal(w.suggestions.docs.size, 1);
  await at(w, start + KEEP_MS + EXPIRY_SLACK_MS);
  assert.equal(w.suggestions.docs.size, 0, "expired");
  assert.equal(w.stored.has(key), false, "and its photo with it");
});

test("a kept photo is a note's picture: it stays after its suggestion expires, as any note image does", async (t) => {
  const w = world();
  t.after(() => w.close());
  const start = w.clock.t;
  const { key, actionId, nodeId } = await suggestPhoto(w);
  const kept = await w.registry.run(person, "suggestions.decide", { shareId: "demo", decision: "keep", actionId });
  assert.equal(kept.body.kept.length, 1);
  assert.ok(w.slate("demo").nodes.some((node) => node.options.id === nodeId && node.options.image === `${FILES}/${key}`));
  await at(w, start + KEEP_MS + EXPIRY_SLACK_MS + GRACE_MS);
  assert.ok(w.stored.has(key), "the slate names it");
  assert.equal(w.queue.rows.size, 0, "checked once and off the queue: deleting the note releases it again");
});

test("an agent that takes back its own waiting photo leaves no file", async (t) => {
  const w = world();
  t.after(() => w.close());
  const start = w.clock.t;
  const { agent, key, nodeId } = await suggestPhoto(w);
  const back = await w.registry.run(agent, "slates.applyOperations", {
    shareId: "demo", expectedRevision: w.slate("demo").revision ?? 0, plan: { message: "Never mind", operations: [{ kind: "delete_nodes", target: { ids: [nodeId] } }] },
  });
  assert.ok(back.status < 300);
  const [action] = [...w.suggestions.docs.values()];
  assert.equal(action.items[0].state, "discarded");
  await at(w, start + KEEP_MS + EXPIRY_SLACK_MS);
  assert.equal(w.stored.has(key), false);
});

test("a discarded photo another slate still shows is kept", async (t) => {
  const w = world();
  t.after(() => w.close());
  const start = w.clock.t;
  const { key, actionId } = await suggestPhoto(w);
  await w.registry.run(person, "suggestions.decide", { shareId: "demo", decision: "discard", actionId });
  // a copy of the slate made meanwhile shows the same picture
  w.slates.push({ _id: "copy", shareId: "copy", userId: "owner", nodes: [{ options: { id: "c", image: `${FILES}/${key}` } }] });
  await at(w, start + KEEP_MS + EXPIRY_SLACK_MS);
  assert.ok(w.stored.has(key));
});

test("a queue that is down never fails the suggestion or the discard", async (t) => {
  const w = world({ releaseFails: true });
  t.after(() => w.close());
  const { actionId } = await suggestPhoto(w);
  const out = await w.registry.run(person, "suggestions.decide", { shareId: "demo", decision: "discard", actionId });
  assert.equal(out.body.discarded.length, 1);
  assert.equal(w.released.length, 2, "both asked");
});

test("a direct edit that removes a photo note holds its file until the action (and its undo) is gone", async (t) => {
  const w = world();
  t.after(() => w.close());
  const start = w.clock.t;
  const key = uploadKey("owner".padEnd(17, "0"), `R${"9".padStart(16, "0")}`, "jpg", new Date(start));
  w.stored.add(key);
  const photo = { options: { id: "p1", text: "", image: `${FILES}/${key}`, xPos: 0, yPos: 0, width: 200, height: 150 }, relationships: { associations: [] } };
  const slate = w.slate("demo");
  const before = { ...slate, nodes: [...(slate.nodes || []), photo] };
  const after = { ...slate, nodes: [...(slate.nodes || [])] };
  // the save goes first and releases the note's file, as the save path does (slate-save.js onReleased)
  await w.removal.released([key]);
  // the action is filed a moment later, and its undo names the photo till it expires
  w.clock.t += 1000;
  const identity = { agentId: "agent-1", label: "Agent", initial: "A", colorIndex: 0 };
  const action = await w.deps.suggestions.applied({ kind: "agent", userId: "owner" }, slate, { before, after, message: "Tidied", revision: 2, identity });
  assert.ok(action && action.items.some((item) => item.state === "applied" && item.kind === "remove"));
  assert.ok(JSON.stringify(action.items).includes(key), "the undo names the photo");
  assert.deepEqual(w.released.at(-1).keys, [key], "the action holds the removed photo");
  assert.equal(w.released.at(-1).options.notBefore, start + 1000 + KEEP_MS + EXPIRY_SLACK_MS);
  // the save's check would have come while the action still named the photo, and dropped it for good
  await at(w, start + GRACE_MS);
  assert.ok(w.stored.has(key));
  assert.equal(w.suggestions.docs.size, 1, "the action is still there");
  assert.equal(w.queue.rows.size, 1, "still queued");
  await at(w, start + 1000 + KEEP_MS + EXPIRY_SLACK_MS);
  assert.equal(w.suggestions.docs.size, 0);
  assert.equal(w.stored.has(key), false, "removed once nothing names it");
});

test("a release with a later notBefore waits for it; the grace period is never shortened", async () => {
  const queue = memoryQueue();
  const now = 1_000_000;
  const removal = createUploadRemoval({ queue, files: { listUploadsOf: async () => [], remove: async () => {} }, isUsed: async () => new Set(), now: () => now });
  await removal.released(["a"], { notBefore: now + 1 });
  assert.equal(queue.rows.get("file:a").dueAt, now + GRACE_MS);
  await removal.released(["b"], { notBefore: now + GRACE_MS * 2 });
  assert.equal(queue.rows.get("file:b").dueAt, now + GRACE_MS * 2);
  // released again with a shorter wait (a save, minutes after the suggestion): the later one stays
  await removal.released(["b"]);
  assert.equal(queue.rows.get("file:b").dueAt, now + GRACE_MS * 2);
});

test("the app's queue keeps the later wait for a file, and the suggestion store is given the release", () => {
  const glue = app("server/upload-removal.js");
  assert.match(glue, /\$max: \{ dueAt \}/);
  assert.match(glue, /export function releaseUploads\(keys, options\)/);
  assert.match(app("server/agents/suggestions-meteor.js"), /release: releaseUploads,/);
});

test("deleting a slate releases the photos suggested on it, before the suggestions go", () => {
  const glue = app("server/upload-removal.js");
  // the slates' suggestions are read with them (uploadKeysOfSlates; behaviour in upload-removal.test.mjs)
  assert.match(glue, /uploadKeysOfSlates\(\{ slates: Slates\.rawCollection\(\), suggestions: AgentSuggestions\.rawCollection\(\) \}, selector\)/);
  assert.match(readFileSync(new URL("../web/app/server/common/upload-removal.mjs", import.meta.url), "utf8"), /suggestions\.find\(\{ slateId: \{ \$in: ids \} \}/);
  for (const file of ["server/methods/users.js", "server/methods/organizations.js", "server/methods/team-member-slates.js"]) {
    const text = app(file);
    const release = text.indexOf("await releaseUploadsOfSlates(");
    assert.ok(release > 0 && release < text.indexOf("await removeSuggestionsOfSlates("), `${file}: released while the suggestions are still there`);
  }
  // Restated (sharing safety): Delete puts a slate in the trash for 30 days; what it shows is released
  // when it is deleted for good (server/trash/meteor.js onPurge), before its suggestions go.
  const trash = app("server/trash/meteor.js");
  const release = trash.indexOf("await releaseUploadsOfTrash(rows, SlateTrash.rawCollection())");
  assert.ok(release > 0 && release < trash.indexOf("await removeSuggestionsOfSlateIds(rows.map((row) => row._id))"), "server/trash/meteor.js: released while the suggestions are still there");
});

// ---- the orphan sweep ------------------------------------------------------------------------

const ALICE = "A1111111111111111";
const BOB = "B2222222222222222";
const id = (n) => `R${String(n).padStart(16, "0")}`;

function sweepWorld({ now, files, docs = [] }) {
  const queue = memoryQueue();
  const stored = new Set(files);
  const logs = [];
  const listed = [];
  const removal = createUploadRemoval({ queue, files: { listUploadsOf: async () => [], remove: async (k) => { stored.delete(k); } }, isUsed: (keys) => referencedKeys(docs, keys), now: () => now.t });
  const sweep = createOrphanSweep({
    listFolder: async (folder) => { listed.push(folder); return [...stored].filter((k) => k.startsWith(`${folder}/u_`)); },
    isUsed: (keys) => referencedKeys(docs, keys),
    release: (keys) => removal.released(keys),
    queued: async (keys) => new Set(keys.filter((k) => queue.rows.has(`file:${k}`))),
    dateFolder,
    now: () => now.t,
    log: (message, details) => logs.push({ message, details }),
  });
  return { queue, stored, logs, listed, removal, sweep };
}

test("the orphan sweep is a dry run by default: it counts, queues nothing and names no file", async () => {
  const now = { t: new Date(2026, 10, 28, 12).getTime() };
  const old = new Date(2026, 9, 1, 12);
  const orphan = uploadKey(ALICE, id(1), "jpg", old);
  const onSlate = uploadKey(ALICE, id(2), "png", old);
  const w = sweepWorld({ now, files: [orphan, onSlate], docs: [{ _id: "s", nodes: [{ options: { image: `${FILES}/${onSlate}` } }] }] });
  const report = await w.sweep.run({ since: new Date(2026, 8, 1).getTime() });
  assert.deepEqual({ ...report, folders: report.folders > 0 }, { mode: "dry-run", folders: true, photos: 2, referenced: 1, orphans: 1, waiting: 0, queued: 0 });
  assert.equal(w.queue.rows.size, 0);
  assert.deepEqual(w.logs.map((l) => l.message), ["orphan photo sweep"]);
  assert.ok(!JSON.stringify(w.logs).includes(orphan) && !JSON.stringify(report).includes(orphan));
});

test("apply queues only old photos nothing names; the queue checks them again before removing", async () => {
  const now = { t: new Date(2026, 10, 28, 12).getTime() };
  const old = new Date(2026, 9, 1, 12);
  const orphan = uploadKey(ALICE, id(1), "jpg", old);
  const orphanPng = uploadKey(BOB, id(2), "png", old);
  const onSlate = uploadKey(ALICE, id(3), "jpg", old);
  const inSuggestion = uploadKey(ALICE, id(4), "jpg", old);
  const young = uploadKey(ALICE, id(5), "jpg", new Date(now.t - ORPHAN_MIN_AGE_MS + DAY));
  const notAPhoto = uploadKey(ALICE, id(6), "pdf", old);
  const docs = [
    { _id: "s", nodes: [{ options: { image: `/files/${onSlate}` } }] },
    { _id: "a", items: [{ kind: "add", state: "pending", node: { options: { photo: { url: `${FILES}/${inSuggestion}` } } } }] },
  ];
  const w = sweepWorld({ now, files: [orphan, orphanPng, onSlate, inSuggestion, young, notAPhoto], docs });
  const report = await w.sweep.run({ apply: true, since: new Date(2026, 8, 1).getTime() });
  assert.equal(report.mode, "apply");
  assert.deepEqual([report.photos, report.referenced, report.orphans, report.queued], [4, 2, 2, 2]);
  assert.deepEqual([...w.queue.rows.values()].map((row) => row.key).sort(), [orphan, orphanPng].sort());
  assert.ok(!w.listed.includes(dateFolder(new Date(now.t))), "today's folder is never read");
  // nothing is removed at once
  await w.removal.sweep();
  assert.equal(w.stored.size, 6);
  // one is used again meanwhile: the queue keeps it
  docs.push({ _id: "copy", nodes: [{ options: { image: `${FILES}/${orphanPng}` } }] });
  now.t += GRACE_MS;
  await w.removal.sweep();
  assert.deepEqual([...w.stored].sort(), [orphanPng, onSlate, inSuggestion, young, notAPhoto].sort());
});

test("apply queues at most limit orphans a run; the report counts them all", async () => {
  const now = { t: new Date(2026, 10, 28, 12).getTime() };
  const files = [1, 2, 3].map((n) => uploadKey(ALICE, id(n), "jpg", new Date(2026, 9, n, 12)));
  const w = sweepWorld({ now, files });
  const report = await w.sweep.run({ apply: true, since: new Date(2026, 8, 1).getTime(), limit: 2 });
  assert.deepEqual([report.orphans, report.queued], [3, 2]);
  assert.equal(w.queue.rows.size, 2);
});

test("a run after one that hit the limit queues the next orphans, not the same ones again", async () => {
  const now = { t: new Date(2026, 10, 28, 12).getTime() };
  const files = [1, 2, 3, 4, 5].map((n) => uploadKey(ALICE, id(n), "jpg", new Date(2026, 9, n, 12)));
  const w = sweepWorld({ now, files });
  const first = await w.sweep.run({ apply: true, since: new Date(2026, 8, 1).getTime(), limit: 2 });
  assert.deepEqual([first.orphans, first.waiting, first.queued], [5, 0, 2]);
  const second = await w.sweep.run({ apply: true, since: new Date(2026, 8, 1).getTime(), limit: 2 });
  assert.deepEqual([second.orphans, second.waiting, second.queued], [5, 2, 2]);
  assert.equal(w.queue.rows.size, 4, "two more are waiting, not the first two again");
  const third = await w.sweep.run({ apply: true, since: new Date(2026, 8, 1).getTime(), limit: 2 });
  assert.deepEqual([third.waiting, third.queued], [4, 1]);
  assert.deepEqual([...w.queue.rows.values()].map((row) => row.key).sort(), [...files].sort());
  // a dry run says how many already wait
  const dry = await w.sweep.run({ since: new Date(2026, 8, 1).getTime() });
  assert.deepEqual([dry.orphans, dry.waiting, dry.queued], [5, 5, 0]);
});

test("the app's sweep reads the removal queue for what already waits", () => {
  const glue = app("server/upload-removal.js");
  assert.match(glue, /queued: async \(keys\) => new Set\(\[\.\.\.await queuedFiles\(keys\), \.\.\.await suggestedFiles\(keys\)\]\),/);
  assert.match(glue, /queueRows\(\)\.find\(\{ _id: \{ \$in: ids \} \}/);
});

test("only a person's JPEG and PNG uploads are photos the sweep reads", () => {
  assert.ok(photoFileKey(uploadKey(ALICE, id(1), "jpg")));
  assert.ok(photoFileKey(uploadKey(ALICE, id(1), "png")));
  for (const k of [uploadKey(ALICE, id(1), "pdf"), uploadKey(ALICE, id(1), "gif"), `2026/11/01/ai_${ALICE}_${id(1)}.png`, `2026/11/presentation_${ALICE}_${id(1)}.png`, "2026/11/01/share_x.png", null])
    assert.equal(photoFileKey(k), null, String(k));
});

test("the sweep is an administrator's, a dry run unless apply is true, one run at a time", () => {
  const glue = app("server/upload-removal.js");
  assert.match(glue, /\[CONSTANTS\.methods\.admin\.orphanPhotos\]\(\{ apply = false, since = FIRST_UPLOAD_DAY \} = \{\}\)/);
  assert.match(glue, /isInstanceAdmin\(this\.userId\)\) !== true\) throw new Meteor\.Error\('denied'/);
  assert.match(glue, /typeof apply !== 'boolean'/);
  assert.match(glue, /if \(sweepingOrphans\) throw new Meteor\.Error\('busy'/);
  assert.match(app("imports/api/common/constants.js"), /orphanPhotos: 'admin\.orphanPhotos'/);
  assert.match(app("server/common/fileStore.js"), /export async function listUploadFolder\(folder\)/);
});
