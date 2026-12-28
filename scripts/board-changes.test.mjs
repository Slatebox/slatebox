// Who moved what on a board, and when (server/board-changes). A customer's go-live plan, shared: a guest moves a task, a
// teammate moves another, an agent renames one; the next morning the team reads it in Versions, under Changes, and an agent
// through versions.list. Through the real save core, with the rows in memory.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createRequire } from "node:module";
import { boardItems, changesOfSave, MOST_ITEMS } from "../web/app/server/board-changes/between.mjs";
import { createBoardChangeKeeper, createBoardChanges, savedBy } from "../web/app/server/board-changes/core.mjs";
import { KEPT_DAYS, MOST_SAVES } from "../web/app/server/board-changes/limits.mjs";
import { byDay, changeSentence, singleChanges, TOGETHER_MS } from "../web/app/imports/api/common/board-change-words.mjs";
import { createSlateSaveCore } from "../web/app/server/slate-save-core.mjs";
import { createSlateVersions } from "../web/app/server/slate-versions/core.mjs";

const appRequire = createRequire(new URL("../web/app/package.json", import.meta.url));
const { goLiveSample } = appRequire("slateboxjs/workshops/rules");

const plan = () => goLiveSample("2027-01-04");
const cardOf = (board, id) => board.cards.find((card) => card.id === id);
const said = (before, after, who = "Dana") => boardItems(before, after).map((item) => changeSentence(who, item));
const changed = (change) => { const board = plan(); change(board); return board; };

// ---- what a save changed, in words ---------------------------------------------------------------

test("a task moved in time says the day it stood on and the day it stands on", () => {
  const before = plan();
  const after = changed((board) => { cardOf(board, "signoff").lag = (cardOf(board, "signoff").lag ?? 0) + 3; });
  const [line, ...rest] = said(before, after);
  assert.match(line, /^Dana moved “Sign-off” from Jan \d+ to (Jan|Feb) \d+$/);
  assert.deepEqual(rest, [], "one move, one line");
});

test("tasks that only came along are counted, never told as moved by hand", () => {
  const after = changed((board) => { cardOf(board, "configure").lag = 3; });
  const items = boardItems(plan(), after);
  assert.equal(items.length, 1);
  assert.equal(items[0].card, "configure");
  assert.ok(items[0].along >= 1);
  assert.match(changeSentence("Dana", items[0]), /; \d+ tasks? that waits? on it moved along$/);
});

test("a column, a name, a length, a new and a removed card, a rule, a column's name and go-live itself", () => {
  const lanes = plan().lanes;
  assert.deepEqual(said(plan(), changed((b) => { cardOf(b, "configure").label = "Set up"; })), ["Dana renamed “Configure” to “Set up”"]);
  assert.deepEqual(said(plan(), changed((b) => { b.lanes[0].label = "Our side"; })), [`Dana renamed the column “${lanes[0].label}” to “Our side”`]);
  assert.match(said(plan(), changed((b) => { cardOf(b, "signoff").duration = 2; }))[0], /^Dana changed how long “Sign-off” takes, from 1 day to 2 days$/);
  assert.match(said(plan(), changed((b) => { b.launch.day += 5; }))[0], /^Dana moved go-live from Jan 29 to Feb 3$/);
  assert.match(said(plan(), changed((b) => { b.behaviour.rules.pop(); }))[0], /^Dana took away a rule: /);
  const moved = changed((b) => { const card = cardOf(b, "kickoff"); card.laneId = b.lanes.find((lane) => lane.id !== card.laneId).id; });
  assert.match(said(plan(), moved)[0], new RegExp(`^Dana moved “Kickoff” from ${lanes.find((l) => l.id === "us").label} to `));
  const added = changed((b) => { b.cards.push({ ...cardOf(b, "signoff"), id: "legal", label: "Legal check", dependsOn: [] }); });
  assert.match(said(plan(), added)[0], /^Dana added “Legal check” to /);
  assert.match(said(added, plan())[0], /^Dana took “Legal check” off the board/);
});

test("nothing changed says nothing; a card's look and its place in the pile are not told", () => {
  assert.deepEqual(boardItems(plan(), plan()), []);
  assert.deepEqual(boardItems(plan(), changed((b) => { b.cards.reverse(); })), []);
});

test("a further board of the slate is told too, and a save beside the boards is not looked at", () => {
  const record = (workshop) => ({ revision: 1, model: { version: 1, kind: "workshop", workshop } });
  const slate = { _id: "s1", creative: record(plan()), boards: { b2: record(plan()) } };
  const next = changed((b) => { cardOf(b, "configure").label = "Set up"; });
  const { items } = changesOfSave(slate, { "boards.b2.model": record(next).model });
  assert.deepEqual(items.map(({ did, board, card }) => [did, board, card]), [["renamed", "b2", "configure"]]);
  assert.equal(changesOfSave(slate, { nodes: [], "options.name": "x" }), null);
  assert.equal(changesOfSave(slate, { "creative.model": slate.creative.model }), null);
  // read, never written: the slate it was given stands as it was
  assert.equal(cardOf(slate.boards.b2.model.workshop, "configure").label, "Configure");
});

test("every kind of board tells its changes in whole sentences", () => {
  const { catalogSamples } = appRequire("slateboxjs/workshops/samples");
  let told = 0;
  for (const [name, make] of Object.entries(catalogSamples)) {
    const before = typeof make === "function" ? make("2027-01-04") : make;
    const after = structuredClone(before);
    if (after.cards[0]) after.cards[0].label = "Changed";
    if (after.cards[1]) {
      after.cards[1].laneId = after.lanes.at(-1).id;
      if (Number.isFinite(after.cards[1].at)) after.cards[1].at += 1;
    }
    if (after.cards.length > 2) after.cards.pop();
    after.lanes[0].label = "First";
    if (after.behaviour?.rules?.[0]) after.behaviour.rules[0].on = !after.behaviour.rules[0].on;
    for (const line of said(before, after)) { told += 1; assert.doesNotMatch(line, /undefined|null|NaN|\[object|  |“”/, `${name}: ${line}`); }
  }
  assert.ok(told > 30, String(told));
});

test("on an axis, in a matrix and on a page the move says where, never only that something changed", () => {
  const { catalogSamples: samples } = appRequire("slateboxjs/workshops/samples");
  const at = (name, before, after) => { const make = samples[name]; const a = typeof make === "function" ? make("2027-01-04") : structuredClone(make); before(a); const b = structuredClone(a); after(b); return said(a, b); };
  assert.deepEqual(at("impact-effort", () => {}, (b) => { cardOf(b, "sso").fields.effort = 6; }), ["Dana moved “SSO” from Effort 4, Impact 9 to Effort 6, Impact 9"]);
  assert.deepEqual(at("timeline", () => {}, (b) => { Object.assign(cardOf(b, "watson"), { laneId: "line", at: 2011 }); }), ["Dana moved “Watson wins Jeopardy!” from To place to Timeline, at 2011"]);
  assert.deepEqual(at("timeline", (b) => { Object.assign(cardOf(b, "watson"), { laneId: "line", at: 2010 }); }, (b) => { cardOf(b, "watson").at = 2011; }), ["Dana moved “Watson wins Jeopardy!” from 2010 to 2011"]);
  assert.deepEqual(at("bingo", () => {}, (b) => { cardOf(b, "tile-3").cell.row = 1; }), ["Dana moved “Animal bingo” from row 1, column 1 to row 2, column 1"]);
  assert.deepEqual(at("reorg", () => {}, (b) => { cardOf(b, "priya").parentId = "maya"; }), ["Dana moved “Priya Rao, VP Eng” under “Maya Chen, VP Product”"]);
});

test("a save that changes very much keeps a bounded number and says how many more", () => {
  const many = changed((b) => { for (let n = 0; n < MOST_ITEMS + 7; n += 1) b.cards.push({ id: `x${n}`, label: `Task ${n}`, laneId: "us", duration: 1 }); });
  const record = (workshop) => ({ model: { version: 1, kind: "workshop", workshop } });
  const out = changesOfSave({ creative: record(plan()) }, { "creative.model": record(many).model });
  assert.equal(out.items.length, MOST_ITEMS);
  assert.equal(out.more, 7);
});

// ---- a minute's trying is one move ---------------------------------------------------------------

test("the same person's moves of one card within a minute are one, and none when it ended where it began", () => {
  const ada = { kind: "person", userId: "ada" };
  const move = (id, at, was, now, by = ada) => ({ id, at, by, items: [{ did: "moved", card: "signoff", label: "Sign-off", was, now }] });
  const one = singleChanges([move("s:1", 0, "Jan 20", "Jan 22"), move("s:2", 20_000, "Jan 22", "Jan 25")]);
  assert.deepEqual(one.map(({ item }) => [item.was, item.now]), [["Jan 20", "Jan 25"]]);
  assert.deepEqual(singleChanges([move("s:1", 0, "Jan 20", "Jan 22"), move("s:2", 20_000, "Jan 22", "Jan 20")]), []);
  assert.equal(singleChanges([move("s:1", 0, "Jan 20", "Jan 22"), move("s:2", TOGETHER_MS + 1, "Jan 22", "Jan 25")]).length, 2);
  // somebody else's move in between is theirs, and keeps the two apart
  const between = singleChanges([move("s:1", 0, "Jan 20", "Jan 22"), move("s:2", 10_000, "Jan 22", "Jan 23", { kind: "guest", userId: "g" }), move("s:3", 20_000, "Jan 23", "Jan 25")]);
  assert.deepEqual(between.map(({ by, item }) => [by.userId, item.was, item.now]), [["ada", "Jan 23", "Jan 25"], ["g", "Jan 22", "Jan 23"], ["ada", "Jan 20", "Jan 22"]]);
});

// ---- kept with the save, read by the team --------------------------------------------------------

function memory() {
  const rows = new Map();
  const matches = (row, query) => row.slateId === query.slateId && (!query.at?.$gt || row.at > query.at.$gt) && (!query.at?.$lte || row.at <= query.at.$lte);
  return {
    rows,
    collection: {
      async replaceOne({ _id }, row) { rows.set(_id, { _id, ...structuredClone(row) }); },
      find(query, { skip = 0, limit = Infinity } = {}) {
        const found = [...rows.values()].filter((row) => matches(row, query)).sort((a, b) => b.at - a.at || b.revision - a.revision).slice(skip, skip + limit);
        return { toArray: async () => structuredClone(found) };
      },
      async deleteMany(query) { for (const [id, row] of rows) if (matches(row, query)) rows.delete(id); },
    },
  };
}

const PEOPLE = {
  ada: { _id: "ada", orgId: "team", profile: { firstName: "Ada", lastName: "Byron" } },
  dana: { _id: "dana", orgId: "team", profile: { firstName: "Dana", lastName: "Reyes" } },
  // no name given: never the address
  noname: { _id: "noname", orgId: "team", emails: [{ address: "private.person@example.com" }], profile: {} },
  guest: { _id: "guest", isAnonymous: true },
  outsider: { _id: "outsider", orgId: "elsewhere", profile: { firstName: "Olly", lastName: "Out" } },
  student: { _id: "student", orgId: "team", classroom: { student: true }, profile: { firstName: "Sam", lastName: "Lee" } },
};

async function world({ now = () => Date.parse("2027-01-05T09:00:00Z") } = {}) {
  let clock = now();
  const store = memory();
  const people = structuredClone(PEOPLE);
  let slate = { _id: "s1", shareId: "golive", userId: "ada", orgId: "team", revision: 4, nodes: [], options: { name: "Go-live" }, creative: { revision: 1, model: { version: 1, kind: "workshop", workshop: plan() } } };
  const keep = createBoardChangeKeeper({ rows: store.collection, now: () => clock, onError: (error) => { throw error; } });
  const kept = [];
  const core = createSlateSaveCore({
    slates: {
      findOne: async () => structuredClone(slate),
      async updateOne(_filter, update) {
        const next = structuredClone(slate);
        for (const [path, value] of Object.entries(update.$set ?? {})) {
          const keys = path.split(".");
          let at = next;
          for (const key of keys.slice(0, -1)) at = at[key] ??= {};
          at[keys.at(-1)] = structuredClone(value);
        }
        for (const [path, by] of Object.entries(update.$inc ?? {})) {
          const keys = path.split(".");
          let at = next;
          for (const key of keys.slice(0, -1)) at = at[key] ??= {};
          at[keys.at(-1)] = (at[keys.at(-1)] ?? 0) + by;
        }
        slate = next;
        return { matchedCount: 1 };
      },
    },
    events: { insertOne: async () => {} },
    now: () => new Date(clock),
    onWrite: (change) => { kept.push(keep(change)); },
  });
  const save = async (actor, change, source = "workshop") => {
    clock += 120_000;
    const model = structuredClone(slate.creative.model);
    change(model.workshop);
    await core.save({ slateId: "s1", actor, source, build: () => ({ set: { "creative.model": model } }) });
    await Promise.all(kept);
  };
  const changes = createBoardChanges({
    rows: store.collection, now: () => clock,
    findUsers: async (ids) => ids.map((id) => people[id]).filter(Boolean),
    guestName: () => "Teal Otter (guest)",
  });
  const versions = createSlateVersions({
    snapshots: { find: async () => [], count: async () => 0, findOne: async () => null },
    projectRoleOf: async () => null, projectCan: () => false, saveCore: core, boardChanges: changes,
  });
  return { store, people, save, changes, versions, slate: () => slate, later: (ms) => { clock += ms; } };
}

const person = (userId) => ({ kind: "person", userId });
const texts = (out) => out.changes.map((one) => one.text);

test("the next morning: a guest, a teammate and an agent, each under the name they have here, newest first", async () => {
  const w = await world();
  await w.save({ kind: "guest", userId: "guest", visitor: "v" }, (b) => { cardOf(b, "signoff").lag = 3; });
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set up"; });
  await w.save({ kind: "agent", userId: "dana", tokenId: "t1", tokenName: "Claude Code" }, (b) => { cardOf(b, "train").label = "Train the team"; });
  const out = await w.versions.list(person("ada"), w.slate());
  assert.equal(out.shareId, "golive");
  assert.deepEqual(out.versions, []);
  assert.equal(out.changeCount, 3);
  const [agent, dana, guest] = texts(out);
  assert.equal(agent, "Claude (Dana Reyes’s agent) renamed “Train admins” to “Train the team”");
  assert.equal(dana, "Dana Reyes renamed “Configure” to “Set up”");
  assert.match(guest, /^Teal Otter \(guest\) moved “Sign-off” from Jan \d+ to (Jan|Feb) \d+$/);
  assert.deepEqual(out.changes.map((one) => [one.by, one.cardId, one.noteId, one.here]), [
    ["agent", "train", "card-train", true], ["person", "configure", "card-configure", true], ["guest", "signoff", "card-signoff", true]]);
  // a person reads their own as You, their agent as their agent's; an agent reads names
  assert.match(texts(await w.versions.list(person("dana"), w.slate()))[0], /^Claude \(your agent\) renamed/);
  assert.match(texts(await w.versions.list(person("dana"), w.slate()))[1], /^You renamed/);
  assert.match(texts(await w.versions.list({ kind: "agent", userId: "dana" }, w.slate()))[1], /^Dana Reyes renamed/);
});

test("the rows hold no name, no address and nothing else of a guest", async () => {
  const w = await world();
  await w.save({ kind: "guest", userId: "guest", visitor: "visitor-7" }, (b) => { cardOf(b, "signoff").lag = 3; });
  await w.save({ kind: "agent", userId: "dana", tokenId: "t1", tokenName: "Dana's secret project bot" }, (b) => { cardOf(b, "train").label = "Train the team"; });
  const text = JSON.stringify([...w.store.rows.values()]);
  for (const word of ["Dana", "visitor", "Otter", "secret", "t1"]) assert.ok(!text.includes(word), word);
  assert.deepEqual(savedBy({ kind: "agent", userId: "u", tokenId: "chat:1", tokenName: "x" }), { kind: "agent", userId: "u", agent: "Slatebox" });
});

test("who reads it: the slate's team; never a guest, somebody outside, a student or nobody", async () => {
  const w = await world();
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set up"; });
  for (const reader of [person("outsider"), person("student"), { kind: "guest", userId: "guest" }, person("guest"), person("gone"), { kind: "agent", userId: "outsider" }, null]) {
    assert.equal(await w.changes.list(w.slate(), reader), null, JSON.stringify(reader));
    await assert.rejects(w.versions.list(reader, w.slate()), (error) => [403, 409].includes(error.status));
  }
  // a student who owns their own board reads no classmate's moves either, nor does an account that is a student in this team only
  w.people.learner = { _id: "learner", orgId: "home", teams: [{ orgId: "team", owner: false, role: "student" }], profile: { firstName: "Lea" } };
  for (const id of ["student", "learner"]) assert.equal(await w.changes.list({ ...w.slate(), userId: id }, person(id)), null, id);
});

test("an account that is gone leaves no name; one without a name never shows its address", async () => {
  const w = await world();
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set up"; });
  await w.save(person("noname"), (b) => { cardOf(b, "kickoff").label = "First call"; });
  assert.match(texts(await w.changes.list(w.slate(), person("ada")))[0], /^Teammate renamed/);
  delete w.people.dana;
  const out = JSON.stringify(await w.changes.list(w.slate(), person("ada")));
  assert.match(out, /"A former teammate renamed/);
  for (const word of ["Dana", "dana", "private.person"]) assert.ok(!out.includes(word), word);
  // an agent of theirs, and a guest whose account is gone
  await w.save({ kind: "agent", userId: "dana", tokenId: "t1", tokenName: "Claude Code" }, (b) => { cardOf(b, "train").label = "Train the team"; });
  await w.save({ kind: "agent", userId: "dana", tokenId: "t2", tokenName: "my own script" }, (b) => { cardOf(b, "train").label = "Train them"; });
  await w.save({ kind: "guest", userId: "guest" }, (b) => { cardOf(b, "train").label = "Training"; });
  delete w.people.guest;
  const [guest, script, claude] = (await w.changes.list(w.slate(), person("ada"))).changes.map((one) => one.who);
  assert.deepEqual([guest, script, claude], ["A guest", "A former teammate’s agent", "Claude (a former teammate’s agent)"]);
});

test("whoever leaves the team loses it at once: a member, the one who made the slate, one who was turned off", async () => {
  const w = await world();
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set up"; });
  for (const id of ["ada", "dana"]) assert.equal((await w.changes.list(w.slate(), person(id))).count, 1, id);
  w.people.dana.orgId = "elsewhere";
  assert.equal(await w.changes.list(w.slate(), person("dana")), null);
  await assert.rejects(w.versions.list({ kind: "agent", userId: "dana" }, w.slate()), { status: 403 });
  w.people.dana.orgId = "team";
  w.people.dana.isDisabled = true;
  assert.equal(await w.changes.list(w.slate(), person("dana")), null);
  delete w.people.ada.orgId; // Ada made the slate
  assert.equal(await w.changes.list(w.slate(), person("ada")), null);
  await assert.rejects(w.versions.list(person("ada"), w.slate()), { status: 409, code: "workshop_slate" });
  // a slate of somebody without a team stays theirs to read
  assert.equal((await w.changes.list({ ...w.slate(), orgId: null }, person("ada"))).count, 1);
});

test("a card taken off since is told and leads nowhere; a board without a change answers an empty list", async () => {
  const w = await world();
  assert.deepEqual((await w.versions.list(person("ada"), w.slate())).changes, []);
  await w.save(person("dana"), (b) => { cardOf(b, "signoff").label = "Signature"; });
  await w.save(person("dana"), (b) => { b.cards = b.cards.filter((card) => card.id !== "signoff"); });
  assert.deepEqual((await w.changes.list(w.slate(), person("ada"))).changes.map((one) => one.here), [false, false]);
  // versions.get and versions.restore stay as they were on a board
  await assert.rejects(w.versions.restore(person("ada"), w.slate(), { versionId: "x" }), { status: 409, code: "workshop_slate" });
});

test("no growth without end: so many days, so many saves, and gone with the slate", async () => {
  const w = await world();
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set up"; });
  w.later((KEPT_DAYS + 1) * 86_400_000);
  assert.equal((await w.changes.list(w.slate(), person("ada"))).count, 0);
  const store = memory();
  const keep = createBoardChangeKeeper({ rows: store.collection, onError: (error) => { throw error; } });
  const model = (workshop) => ({ version: 1, kind: "workshop", workshop });
  const [a, b] = [plan(), changed((board) => { cardOf(board, "configure").label = "Set up"; })];
  for (let n = 1; n <= MOST_SAVES + 60; n += 1)
    await keep({ kind: "saved", slate: { _id: "s1", creative: { model: model(n % 2 ? a : b) } }, set: { "creative.model": model(n % 2 ? b : a) }, actor: person("dana"), source: "workshop", revision: n, at: new Date(n * 1000) });
  assert.ok(store.rows.size <= MOST_SAVES + 20, String(store.rows.size));
  assert.ok(store.rows.has(`s1:${MOST_SAVES + 60}`) && !store.rows.has("s1:1"), "the oldest go");
  const { default: indexes } = await import("../web/app/server/indexes/sweeps.mjs");
  assert.ok(indexes.some(([name, , options]) => name === "boardChanges" && options?.expireAfterSeconds === KEPT_DAYS * 86400));
  assert.match(readFileSync(new URL("../web/app/server/trash/core.mjs", import.meta.url), "utf8"), /collection: 'boardChanges', selector: \{ slateId: row\._id \}/);
});

test("a save never waits for it, and one that can't be kept fails no save", async () => {
  const errors = [];
  const keep = createBoardChangeKeeper({ rows: { replaceOne: async () => { throw new Error("away"); } }, onError: (error) => errors.push(error.message) });
  const model = (workshop) => ({ version: 1, kind: "workshop", workshop });
  assert.equal(await keep({ kind: "saved", slate: { _id: "s", creative: { model: model(plan()) } }, set: { "creative.model": model(changed((b) => { b.title = "New"; })) }, actor: person("dana"), revision: 2 }), false);
  assert.deepEqual(errors, ["away"]);
  const wiring = readFileSync(new URL("../web/app/server/slate-save.js", import.meta.url), "utf8");
  assert.match(wiring, /return change\.session \? noted : undefined/);
});

test("Ask Slatebox answers who moved what in the same sentences", async () => {
  const { matchFacilitationIntent } = await import("../web/app/imports/api/common/chat-intents/facilitation-match.mjs");
  const { startIntent } = await import("../web/app/imports/api/common/chat-intents/facilitation-run.mjs");
  const ask = (answer) => startIntent(matchFacilitationIntent("who moved what"), { shareId: "golive", now: () => new Date(2027, 0, 6, 9, 0), slate: { name: "Go-live", nodes: [] }, call: async () => answer });
  const one = { at: new Date(2027, 0, 5, 15, 4).toISOString(), text: "Dana moved “Sign-off” from Jan 20 to Jan 25" };
  assert.match((await ask({ versions: [], count: 0, changes: [one], changeCount: 1 })).reply, /\n- Dana moved “Sign-off” from Jan 20 to Jan 25, yesterday at 3:04 PM$/);
  assert.match((await ask({ versions: [], count: 0 })).reply, /^There are no board changes to show/);
});

test("the days are the reader's: Today, Yesterday, then the date", () => {
  const now = new Date(2027, 0, 6, 9, 0);
  const at = (...parts) => new Date(...parts).toISOString();
  const days = byDay([{ at: at(2027, 0, 6, 8, 0) }, { at: at(2027, 0, 5, 23, 0) }, { at: at(2027, 0, 5, 1, 0) }, { at: at(2027, 0, 3, 1, 0) }], now);
  assert.deepEqual(days.map(({ day, changes }) => [day, changes.length]), [["Today", 1], ["Yesterday", 2], ["Jan 3", 1]]);
});
