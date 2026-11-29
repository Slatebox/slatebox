// Photo suggestions leave no files behind (2026-11-28): a photo an agent suggests from the phone app
// drop (slates.addPhoto with a personal token) is stored before anyone keeps it. Before this fix, a
// discarded, withdrawn or expired one left its file in the store for ever: nothing queued it, and the
// suggestion's expiry (a database TTL) deletes the action without a word.
//   - The file is queued as the suggestion is made, due a day after it expires, and again on Discard:
//     it is removed only once nothing names it, never sooner than the grace period.
//   - Kept, it is a note's picture: the slate names it, so it stays, as any note image does.
//   - Deleting a slate releases the photos suggested on it with the slate's own files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cleanPhoto } from "../web/app/server/common/photo-clean.mjs";
import { uploadKey } from "../web/app/server/common/upload-keys.mjs";
import { createHourlyLimit } from "../web/app/server/media/media-lookup.mjs";
import { createSuggestionStore, SUGGESTION_LIMITS } from "../web/app/server/agents/suggestions.mjs";
import {
  createUploadRemoval,
  EXPIRY_SLACK_MS,
  GRACE_MS,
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
  assert.match(glue, /AgentSuggestions\.rawCollection\(\)\.find\(\{ slateId: \{ \$in: ids \} \}/);
  for (const file of ["server/methods/users.js", "server/methods/organizations.js", "server/methods/team-member-slates.js", "server/methods/slates.js"]) {
    const text = app(file);
    const release = text.indexOf("await releaseUploadsOfSlates(");
    assert.ok(release > 0 && release < text.indexOf("await removeSuggestionsOfSlates("), `${file}: released while the suggestions are still there`);
  }
});

