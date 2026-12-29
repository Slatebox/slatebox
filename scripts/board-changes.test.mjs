// Who moved what on a board, and when (server/board-changes). A customer's go-live plan, shared: a guest moves a task, a
// teammate moves another, an agent renames one; the next morning the team reads it in Versions, under Changes, and an agent
// through versions.list. Through the real save core, with the rows in memory.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createRequire } from "node:module";
import { boardItems, changesOfSave, MOST_ITEMS, tellsAnswers } from "../web/app/server/board-changes/between.mjs";
import { cardLives, createBoardChangeKeeper, createBoardChanges, noteSince, savedBy } from "../web/app/server/board-changes/core.mjs";
import { KEPT_DAYS, MOST_SAVES } from "../web/app/server/board-changes/limits.mjs";
import { byDay, changeSentence, keptSince, singleChanges, TOGETHER_MS } from "../web/app/imports/api/common/board-change-words.mjs";
import { createSlateSaveCore } from "../web/app/server/slate-save-core.mjs";
import { createMemoryDb } from "./fakes/mongo-memory.mjs";
import { createSlateVersions } from "../web/app/server/slate-versions/core.mjs";

import { matchFacilitationIntent } from "../web/app/imports/api/common/chat-intents/facilitation-match.mjs";
import { startIntent } from "../web/app/imports/api/common/chat-intents/facilitation-run.mjs";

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
  // another order of the keys is no change
  const turned = (value) => (Array.isArray(value) ? value.map(turned) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, turned(v)])) : value);
  assert.equal(changesOfSave(slate, { "creative.model": turned(slate.creative.model) }), null);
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

const memory = () => { const db = createMemoryDb(); return db.boardChanges; };
const stored = (rows) => rows.find({ slateId: "s1" }).toArray();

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
  const rows = memory();
  await rows.insertOne({ _id: "since", since: new Date("2026-12-28T10:00:00Z") });
  const people = structuredClone(PEOPLE);
  let slate = { _id: "s1", shareId: "golive", userId: "ada", orgId: "team", revision: 4, nodes: [], options: { name: "Go-live" }, creative: { revision: 1, model: { version: 1, kind: "workshop", workshop: plan() } } };
  const keep = createBoardChangeKeeper({ rows, onError: (error) => { throw error; } });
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
  const save = async (actor, change, source = "workshop", made = undefined) => {
    clock += 120_000;
    const model = structuredClone(slate.creative.model);
    change(model.workshop);
    await core.save({ slateId: "s1", actor, source, build: () => ({ set: { "creative.model": model }, ...(made && { made }) }) });
    await Promise.all(kept);
  };
  const changes = createBoardChanges({
    rows, now: () => clock,
    findUsers: async (ids) => ids.map((id) => people[id]).filter(Boolean),
    guestName: () => "Teal Otter (guest)",
  });
  const versions = createSlateVersions({
    snapshots: { find: async () => [], count: async () => 0, findOne: async () => null },
    projectRoleOf: async () => null, projectCan: () => false, saveCore: core, boardChanges: changes,
  });
  return { rows, people, save, changes, versions, slate: () => slate, later: (ms) => { clock += ms; } };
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
  const text = JSON.stringify(await stored(w.rows));
  for (const word of ["Dana", "visitor", "Otter", "secret", "t1"]) assert.ok(!text.includes(word), word);
  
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
  const { changes } = await w.changes.list(w.slate(), person("ada"));
  assert.deepEqual(changes.map((one) => one.here), [false, false]);
  assert.deepEqual(changes.map((one) => one.text), ["Dana Reyes took a card off the board (it was in Customer)", "Dana Reyes renamed a card that was deleted"], "its words are told no more");
  // versions.get and versions.restore stay as they were on a board
  await assert.rejects(w.versions.restore(person("ada"), w.slate(), { versionId: "x" }), { status: 409, code: "workshop_slate" });
});

test("no growth without end: so many days, so many saves, and gone with the slate", async () => {
  const w = await world();
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set up"; });
  w.later((KEPT_DAYS + 1) * 86_400_000);
  assert.equal((await w.changes.list(w.slate(), person("ada"))).count, 0);
  const rows = memory();
  const keep = createBoardChangeKeeper({ rows, onError: (error) => { throw error; } });
  const model = (workshop) => ({ version: 1, kind: "workshop", workshop });
  const [a, b] = [plan(), changed((board) => { cardOf(board, "configure").label = "Set up"; })];
  for (let n = 1; n <= MOST_SAVES + 60; n += 1) // (a revision here and there touches no board)
    await keep({ kind: "saved", slate: { _id: "s1", creative: { model: model(n % 2 ? a : b) } }, set: { "creative.model": model(n % 2 ? b : a) }, actor: person("dana"), source: "workshop", revision: n, at: new Date(n * 1000) });
  const left = await stored(rows);
  assert.equal(left.length, MOST_SAVES, "the limit holds, on odd revisions too");
  const [oldest] = left.map((row) => new Date(row.at).getTime()).sort((a, b) => a - b);
  const list = await createBoardChanges({ rows, findUsers: async (ids) => ids.map((id) => PEOPLE[id]).filter(Boolean), now: () => oldest + 1000 })
    .list({ _id: "s1", userId: "ada", orgId: "team", creative: { model: { version: 1, kind: "workshop", workshop: plan() } } }, person("ada"), { canEdit: true });
  assert.equal(Date.parse(list.since), oldest, "what is said to be kept is what is");
  assert.ok(left.some((row) => row._id === `s1:${MOST_SAVES + 60}`) && !left.some((row) => row._id === "s1:1"), "the oldest go");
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

// ---- each thing the reader broke by hand without a red test (2026-12-28) ------------------------------------------

test("who made it: what no person did is told as what it is, and keeps no account", async () => {
  const cases = {
    "cards:linear": ["linear", "From Linear: moved “Kickoff” from Us to Customer"],
    "recipe:r1": ["recipe", "A recipe moved “Kickoff” from Us to Customer"],
    "connector:slack:dana": ["slack", "From Slack: moved “Kickoff” from Us to Customer"],
    "connector:google:dana": ["google", "From Google Drive: moved “Kickoff” from Us to Customer"],
    "session:c1": ["slatebox", "Slatebox’s agent moved “Kickoff” from Us to Customer"],
    "chat:c1": ["slatebox", "Slatebox’s agent moved “Kickoff” from Us to Customer"],
    "agent:slatebox:t1": ["slatebox", "Slatebox’s agent moved “Kickoff” from Us to Customer"],
    "agent:live:s1": ["slatebox", "Slatebox’s agent moved “Kickoff” from Us to Customer"],
  };
  for (const [tokenId, [source, sentence]] of Object.entries(cases)) {
    const w = await world();
    await w.save({ kind: "agent", userId: "dana", tokenId, tokenName: "Claude" }, (b) => { cardOf(b, "kickoff").laneId = "customer"; });
    assert.deepEqual((await stored(w.rows))[0].by, { kind: "agent", source }, tokenId);
    for (const who of ["ada", "dana"]) assert.deepEqual(texts(await w.changes.list(w.slate(), person(who))), [sentence], `${tokenId} read by ${who}`);
  }
  assert.deepEqual(savedBy({ kind: "agent", builtin: "recipe", userId: "u", tokenId: "x" }), { kind: "agent", source: "recipe" });
  assert.deepEqual(savedBy({ kind: "agent", builtin: "slatebox", userId: "u" }), { kind: "agent", source: "slatebox" });
});

test("a quiz, an estimate and a check step: whoever may not edit is told of no such board, also one that was a quiz then", async () => {
  const quiz = (lane) => ({ version: 1, title: "Guess", lanes: ["tray", "yes"].map((id) => ({ id, label: id })), cards: [{ id: "chip", label: "chip", laneId: lane }],
    quiz: { mode: "practice", tray: "tray", questions: [{ qid: "q", prompt: "Well?", lanes: ["yes"], cards: ["chip"] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: "a", kind: "answer", on: true, severity: "warn", questions: [{ qid: "q", type: "match", keyRef: "k" }] }] } });
  const plain = (lane) => { const { quiz: _quiz, behaviour: _rules, ...board } = quiz(lane); return board; };
  const guess = (lane) => ({ version: 1, kind: "axis", title: "How many?", axis: { scale: "linear", min: 0, max: 100, unit: "number", tick: 10, mode: "estimate" }, lanes: [{ id: "line", label: "Line" }, { id: "side", label: "Side" }], cards: [{ id: "chip", label: "My guess", laneId: lane, ...(lane === "line" && { at: 48 }) }] });
  for (const board of [quiz("tray"), guess("side")]) assert.equal(tellsAnswers(board), true);
  for (const board of [plain("tray"), plan()]) assert.equal(tellsAnswers(board), false);
  const record = (workshop) => ({ revision: 1, model: { version: 1, kind: "workshop", workshop } });
  const rows = memory(), keep = createBoardChangeKeeper({ rows });
  const slate = { _id: "s1", shareId: "x", userId: "ada", orgId: "team", creative: record(plan()), boards: { b2: record(quiz("tray")), b3: record(guess("side")) } };
  const at = new Date(), renamed = record(changed((b) => { cardOf(b, "configure").label = "Set up"; }));
  await keep({ kind: "saved", slate, set: { "boards.b2.model": record(quiz("yes")).model, "boards.b3.model": record(guess("line")).model, "creative.model": renamed.model }, actor: person("ada"), revision: 1, at });
  slate.creative = renamed; // (read as it was saved)
  const changes = (course = false) => createBoardChanges({ rows, findUsers: async (ids) => ids.map((id) => PEOPLE[id]).filter(Boolean), onCourse: async () => course });
  const read = async (who, given, on = slate, course) => (await changes(course).list(on, person(who), given))?.changes.map((one) => one.text.replace(/ \(on .*/, "")) ?? null;
  assert.deepEqual(await read("dana", {}), ["Ada Byron renamed “Configure” to “Set up”"]);
  assert.equal((await read("dana", { canEdit: true })).length, 3);
  assert.equal((await read("ada", { canEdit: true })).length, 3);
  // no quiz any more, or no board at all: it was one when the chip was moved
  assert.equal((await read("dana", {}, { ...slate, boards: { b2: record(plain("yes")) } })).length, 1);
  assert.equal(await read("dana", {}, { ...slate, creative: record(quiz("yes")), boards: {} }), null, "nothing but a quiz: no history, and no word of it");
  assert.equal(await read("dana", {}, slate, true), null, "a check step");
  // a quiz now, and none when its cards were moved
  await keep({ kind: "saved", slate: { ...slate, boards: { b4: record(plain("tray")) } }, set: { "boards.b4.model": record(plain("yes")).model }, actor: person("ada"), revision: 2, at });
  const since = { ...slate, boards: { b4: record(quiz("yes")) } };
  assert.ok(!JSON.stringify(await read("dana", {}, since)).includes("chip"));
  assert.ok(JSON.stringify(await read("ada", { canEdit: true }, since)).includes("chip"));
  assert.equal((await read("dana", { canEdit: true }, slate, true)).length, 4);
});

test("a student on the slate reads none of it, and what cannot be told is a no", async () => {
  const w = await world();
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set up"; });
  const asked = [];
  const changes = createBoardChanges({ rows: w.rows, findUsers: async () => [PEOPLE.ada], mayReadOthers: async (...given) => { asked.push(given); return false; } });
  assert.equal(await changes.list(w.slate(), person("ada")), null);
  assert.deepEqual([asked[0][0], asked[0][1]._id], ["ada", "s1"]);
});

test("the words of a deleted card are told nowhere: not of itself, not where another card or a rule names it", async () => {
  const w = await world();
  await w.save(person("dana"), (b) => { b.cards.push({ id: "secret", label: "Fire the vendor", laneId: "us", duration: 1 }); });
  await w.save(person("dana"), (b) => { cardOf(b, "signoff").dependsOn = [...(cardOf(b, "signoff").dependsOn ?? []), "secret"]; });
  assert.match(texts(await w.changes.list(w.slate(), person("ada")))[0], /made “Sign-off” wait on “Fire the vendor”/);
  await w.save(person("dana"), (b) => { b.cards = b.cards.filter((card) => card.id !== "secret"); cardOf(b, "signoff").dependsOn = cardOf(b, "signoff").dependsOn.filter((id) => id !== "secret"); });
  const out = JSON.stringify(await w.changes.list(w.slate(), person("ada")));
  assert.ok(!out.includes("vendor"), out);
  assert.match(out, /wait on a card that was deleted/);
  assert.match(out, /added a card that was deleted to Us/);
  // put back, it is a card of the board again
  await w.save(person("dana"), (b) => { b.cards.push({ id: "secret", label: "Fire the vendor", laneId: "us", duration: 1 }); });
  assert.match(texts(await w.changes.list(w.slate(), person("ada")))[0], /added “Fire the vendor”/);
  // in a rule's sentence
  await w.rows.insertOne({ _id: "s1:99", slateId: "s1", revision: 99, at: new Date("2027-01-05T10:00:00Z"), by: person("dana"), items: [{ did: "rule-added", to: "Old name stays in Us" }, { did: "removed", card: "gone", label: "Old name", from: "Us" }] });
  w.later(3_600_000);
  assert.ok(!JSON.stringify(await w.changes.list(w.slate(), person("ada"))).includes("Old name"));
  // where another card was put under it, and a board that is no more
  await w.rows.insertOne({ _id: "s1:98", slateId: "s1", revision: 98, at: new Date("2027-01-05T09:00:00Z"), by: person("dana"),
    items: [{ did: "moved", card: "configure", label: "Configure", under: { card: "lost", label: "Night shift" }, over: null }, { did: "board-added", label: "Layoffs", board: "b9" }, { did: "board-removed", label: "Layoffs", board: "b9" }] });
  const said = texts(await w.changes.list(w.slate(), person("ada")));
  assert.ok(!/Night shift|Layoffs/.test(said.join()), said.join());
  for (const words of ["Dana Reyes moved “Configure” under a card that was deleted", "Dana Reyes added a board that was deleted", "Dana Reyes took a board off the slate"]) assert.ok(said.includes(words), `${words}: ${said.join(" | ")}`);
});

test("a guest who made the slate, and an account that was turned off, read none of it on a slate of their own", async () => {
  const slate = { _id: "s1", userId: "me", creative: { model: { version: 1, kind: "workshop", workshop: plan() } } };
  const read = (more) => createBoardChanges({ rows: memory(), findUsers: async () => [{ _id: "me", ...more }] }).list(slate, person("me"), { canEdit: true });
  assert.deepEqual((await read({})).changes, []);
  assert.equal(await read({ isAnonymous: true }), null);
  assert.equal(await read({ isDisabled: true }), null);
});

test("since when: it is said, never that nobody changed the board", async () => {
  const rows = memory();
  for (const start of [1000, 2000]) await noteSince(rows, start);
  assert.deepEqual(await rows.find({}).toArray(), [{ _id: "since", since: new Date(1000) }], "the first start counts, and no limit in days takes the row (it has no at)");
  const w = await world();
  assert.equal((await w.versions.list(person("ada"), w.slate())).changesSince, "2026-12-28T10:00:00.000Z");
  assert.equal(keptSince("2026-12-28T10:00:00.000Z"), "Kept since December 28.");
  w.later(40 * 86_400_000);
  const since = (await w.changes.list(w.slate(), person("ada"))).since;
  assert.ok(Date.parse(since) > Date.parse("2027-01-10"), "past the 30 days, those");
  const none = await startIntent(matchFacilitationIntent("who moved what"), { shareId: "g", slate: {}, call: async () => ({ versions: [], count: 0, changes: [], changeCount: 0, changesSince: "2026-12-28T10:00:00.000Z" }) });
  assert.equal(none.reply, "No changes to show yet. Kept since December 28.");
  const refused = await startIntent(matchFacilitationIntent("who moved what"), { shareId: "g", slate: {}, call: async () => { throw Object.assign(new Error("no"), { error: "workshop_slate" }); } });
  assert.equal(refused.reply, "There are no board changes to show on this slate.");
});

test("a row in a transaction is written with it, and the limit is kept after it", async () => {
  const calls = [], later = [];
  const rows = memory();
  const watched = new Proxy(rows, { get: (target, key) => (key === "replaceOne" ? (query, doc, options) => { calls.push(options); return target.replaceOne(query, doc, options); } : target[key].bind?.(target) ?? target[key]) });
  const keep = createBoardChangeKeeper({ rows: watched, later: (fn, ms) => later.push([fn, ms]) });
  const model = (workshop) => ({ version: 1, kind: "workshop", workshop });
  const [a, b] = [plan(), changed((board) => { cardOf(board, "configure").label = "Set up"; })];
  const session = { id: "tx" };
  for (let n = 1; n <= MOST_SAVES + 5; n += 1) await keep({ kind: "saved", slate: { _id: "s1", creative: { model: model(n % 2 ? a : b) } }, set: { "creative.model": model(n % 2 ? b : a) }, actor: person("dana"), revision: n, at: new Date(n * 1000), session });
  assert.ok(calls.every((options) => options.session === session && options.upsert === true));
  assert.equal((await stored(rows)).length, MOST_SAVES + 5);
  await later.at(-1)[0]();
  assert.equal((await stored(rows)).length, MOST_SAVES);
  assert.ok(later[0][1] >= 1000);
});

test("imports, moves of a slate and migrations are nobody's change of a card", async () => {
  const w = await world();
  for (const source of ["import", "move", "migration"]) await w.save(person("dana"), (b) => { cardOf(b, "configure").label += "x"; }, source);
  assert.deepEqual(await stored(w.rows), []);
});

test("a change made without a connection stands at the time it was made, says so, and when it was saved", async () => {
  const w = await world();
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set up"; }, "workshop", { waited: 3_600_000 });
  const [one] = (await w.changes.list(w.slate(), person("ada"))).changes;
  assert.equal(Date.parse(one.arrived) - Date.parse(one.at), 3_600_000);
  assert.match(one.text, /; made without a connection$/);
  // a wait that can't be true: the time is when it was saved, and that is said
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Setup"; }, "workshop", { waited: -5 });
  const [late] = (await w.changes.list(w.slate(), person("ada"))).changes;
  assert.equal(late.arrived, late.at);
  assert.match(late.text, /; made without a connection$/);
  await w.save(person("dana"), (b) => { cardOf(b, "train").label = "Train them"; });
  assert.equal((await w.changes.list(w.slate(), person("ada"))).changes[0].arrived, undefined);
});

test("the board is named on a slate of several, its card's note is in its own scope, and boards themselves are told", async () => {
  const record = (workshop) => ({ revision: 1, model: { version: 1, kind: "workshop", workshop } });
  const rows = memory(), keep = createBoardChangeKeeper({ rows });
  const slate = { _id: "s1", userId: "ada", orgId: "team", creative: record(plan()), boards: { b2: record({ ...plan(), title: "Second plan" }) } };
  const next = { ...changed((b) => { cardOf(b, "configure").label = "Set up"; }), title: "Second plan" };
  await keep({ kind: "saved", slate, set: { "boards.b2.model": record(next).model }, actor: person("dana"), revision: 1, at: new Date() });
  const changes = createBoardChanges({ rows, findUsers: async (ids) => ids.map((id) => PEOPLE[id]) });
  const [one] = (await changes.list({ ...slate, boards: { b2: record(next) } }, person("ada"), { canEdit: true })).changes;
  assert.equal(one.text, "Dana Reyes renamed “Configure” to “Set up” (on “Second plan”)");
  assert.deepEqual([one.boardId, one.noteId, one.here], ["b2", "b2:card-configure", true]);
  assert.deepEqual(changesOfSave(slate, { "boards.b3": record({ ...plan(), title: "Third" }) }).items, [{ did: "board-added", label: "Third", board: "b3" }]);
  assert.deepEqual(changesOfSave(slate, { boards: {} }).items, [{ did: "board-removed", label: "Second plan", board: "b2" }]);
});

test("what did not go into the kept number is said, and a page holds at most 50", async () => {
  const rows = memory(), keep = createBoardChangeKeeper({ rows });
  const model = (workshop) => ({ version: 1, kind: "workshop", workshop });
  const slate = { _id: "s1", userId: "ada", orgId: "team", creative: { model: model(plan()) } };
  const many = changed((b) => { for (let n = 0; n < MOST_ITEMS + 7; n += 1) b.cards.push({ id: `x${n}`, label: `Task ${n}`, laneId: "us", duration: 1 }); });
  for (const n of [1, 2]) await keep({ kind: "saved", slate, set: { "creative.model": model(many) }, actor: person("dana"), revision: n, at: new Date() });
  const changes = createBoardChanges({ rows, findUsers: async (ids) => ids.map((id) => PEOPLE[id]) });
  const out = await changes.list({ ...slate, creative: { model: model(many) } }, person("ada"), { limit: 500 });
  assert.equal(out.changes.length, 50);
  assert.equal(out.changes.filter((one) => one.text === "Dana Reyes made 7 more changes at the same time").length, 2, "each save says its own");
  assert.equal(out.count, 2 * (MOST_ITEMS + 1));
});

test("a board with an empty place in its list of cards has a history like any other", async () => {
  const rows = memory(), keep = createBoardChangeKeeper({ rows, onError: (error) => { throw error; } });
  const model = (workshop) => ({ version: 1, kind: "workshop", workshop });
  const [before, now] = [plan(), changed((b) => { cardOf(b, "configure").label = "Set up"; })];
  before.cards.push(null); now.cards.push(null);
  assert.equal(await keep({ kind: "saved", slate: { _id: "s1", creative: { model: model(before) } }, set: { "creative.model": model(now) }, actor: person("dana"), revision: 1, at: new Date() }), true);
  const changes = createBoardChanges({ rows, findUsers: async (ids) => ids.map((id) => PEOPLE[id]) });
  assert.deepEqual(texts(await changes.list({ _id: "s1", userId: "ada", orgId: "team", creative: { model: model(now) } }, person("ada"), { canEdit: true })), ["Dana Reyes renamed “Configure” to “Set up”"]);
});

test("long names, limits, shares, amounts and what waits on what", () => {
  const { catalogSamples: samples } = appRequire("slateboxjs/workshops/samples");
  const at = (name, after) => { const make = samples[name]; const a = typeof make === "function" ? make("2027-01-04") : structuredClone(make); const b = structuredClone(a); after(b); return said(a, b); };
  const long = "Ask the customer for the list of everybody who signs in with a school account before Monday";
  assert.match(said(plan(), changed((b) => { cardOf(b, "configure").label = long; }))[0], /^Dana renamed “Configure” to “Ask .{40,56}…”$/);
  // a change past the letters shown
  const both = [changed((b) => { cardOf(b, "configure").label = long; }), changed((b) => { cardOf(b, "configure").label = `${long} noon`; })];
  assert.match(said(...both)[0], /^Dana changed the words of “Ask /);
  assert.deepEqual(at("pipeline", (b) => { b.cards[0].amount += 500; }).length, 1);
  assert.match(at("pipeline", (b) => { b.cards[0].amount = 1200; })[0], /^Dana changed the amount of “.+” from \$[\d,]+ to \$1,200$/);
  assert.deepEqual(at("pipeline", (b) => { b.lanes[0].capacity = 3; }), ["Dana set the limit of “Lead” to 3"]);
  assert.match(at("budget", (b) => { b.lanes[0].allocation = 1000; })[0], /^Dana changed what “Product” gets from \$[\d,]+ to \$1,000$/);
  const waits = changed((b) => { cardOf(b, "configure").dependsOn = ["signoff"]; }), free = changed((b) => { cardOf(b, "configure").dependsOn = []; });
  assert.match(said(free, waits)[0], /^Dana made “Configure” wait on “Sign-off”/);
  assert.match(said(waits, free)[0], /^Dana took away that “Configure” waits on “Sign-off”/);
});

test("joined within a minute: a name tried twice, under one card and then another, and a card put back in between", () => {
  const ada = { kind: "person", userId: "ada" };
  const step = (id, at, item) => ({ id, at, by: ada, items: [item] });
  const name = (from, label) => ({ did: "renamed", card: "c", from, label });
  assert.deepEqual(singleChanges([step("1", 0, name("A", "B")), step("2", 9, name("B", "C"))]).map(({ item }) => [item.from, item.label]), [["A", "C"]]);
  assert.deepEqual(singleChanges([step("1", 0, name("A", "B")), step("2", 9, name("B", "A"))]), []);
  const [m, n] = [{ card: "m", label: "M" }, { card: "n", label: "N" }];
  const under = (over, to) => ({ did: "moved", card: "c", label: "C", over, under: to });
  const [one] = singleChanges([step("1", 0, under(n, m)), step("2", 9, under(m, null))]);
  assert.equal(changeSentence("Ada", one.item), "Ada moved “C” to the top");
  assert.deepEqual(singleChanges([step("1", 0, under(n, m)), step("2", 9, under(m, n))]), [], "back where it was");
  const move = (was, now) => ({ did: "moved", card: "c", label: "C", from: was, to: now });
  assert.equal(singleChanges([step("1", 0, move("A", "B")), step("2", 5, { did: "removed", card: "c", label: "C" }), step("3", 9, { did: "added", card: "c", label: "C" }), step("4", 12, move("B", "C"))]).length, 4);
});

test("the window asks anew when the reader's team changes, and a press shows the card on the canvas", () => {
  const read = (file) => readFileSync(new URL(`../web/app/imports/ui/${file}`, import.meta.url), "utf8");
  const page = read("components/slate/SlateSnapshots.jsx");
  assert.match(page, /const team = useTracker\(\(\) => Meteor\.user\(\)\?\.orgId \?\? null, \[\]\)/);
  assert.match(page, /\}, \[open, board, slate\?\.shareId, team\]\)/);
  assert.match(page, /onShow=\{\(noteId\) => \{ closeSlateSnapshots\(\); onShowCard\(noteId\) \}\}/);
  assert.match(read("pages/Canvas.jsx"), /onShowCard=\{\(noteId\) => focusNote\(slate\.current\?\.v2, noteId,/);
  // a change that had to wait for a connection says how long
  assert.match(read("components/workshop/useWorkshopOnCanvas.js"), /'creativeSlates\.play', shareId, changes, \.\.\.\(how \? \[main \? null : boardId, how\] : onBoard\)/);
});

// A card added by an agent or by chat gets the lowest number that is free: the number of a card that was taken off.
test("a number used again: the old card's changes stay the old card's, without its words, and lead to no other card", async () => {
  const w = await world();
  const add = (id, label) => (b) => { b.cards.push({ id, label, laneId: b.lanes[0].id, lag: 0, duration: 1 }); };
  const off = (id) => (b) => { b.cards = b.cards.filter((card) => card.id !== id); };
  await w.save(person("dana"), add("card-1", "Fix refunds"));
  await w.save(person("dana"), (b) => { cardOf(b, "card-1").label = "Fix all refunds"; });
  const taken = structuredClone(cardOf(w.slate().creative.model.workshop, "card-1"));
  await w.save(person("dana"), off("card-1"));
  // Undo brings the same card back: its changes are its own again
  await w.save(person("dana"), (b) => { b.cards.push(taken); });
  const back = await w.changes.list(w.slate(), person("ada"), { canEdit: true });
  assert.ok(back.changes.every((one) => one.here && one.noteId === "card-card-1"), JSON.stringify(back.changes));
  assert.match(back.changes.at(-1).text, /“Fix refunds”/);
  // taken off, and another card gets its number
  await w.save(person("dana"), off("card-1"));
  await w.save(person("ada"), add("card-1", "Order the cake"));
  for (const reader of [person("dana"), { kind: "agent", userId: "ada" }]) {
    const { changes: [cake, ...older] } = await w.changes.list(w.slate(), reader, { canEdit: true });
    assert.match(cake.text, /added “Order the cake”/);
    assert.deepEqual([cake.here, cake.cardId, cake.noteId], [true, "card-1", "card-card-1"]);
    assert.equal(older.length, 5);
    for (const one of older) {
      assert.doesNotMatch(one.text, /refunds|cake/);
      assert.deepEqual([one.here, one.cardId, one.noteId], [false, undefined, undefined], one.text);
    }
  }
});

test("a number used again, where another change names the card, and a board's own number", () => {
  const waits = { did: "waits", card: "b", label: "Paint", on: [{ card: "a", label: "Old" }] };
  const { saves, now } = cardLives([
    { items: [waits, { did: "moved", card: "b", label: "Paint", under: { card: "a", label: "Old" }, over: null }] },
    { items: [{ did: "removed", card: "a", label: "Old" }] },
    { items: [{ did: "added", card: "a", label: "New" }, { did: "board-added", board: "b2", label: "First" }, { did: "added", board: "b2", card: "a", label: "Its own" }] },
    { items: [{ did: "board-removed", board: "b2", label: "First" }] },
    { items: [{ did: "board-added", board: "b2", label: "Second" }] },
  ]);
  const [[wait, moved], , [fresh, , own]] = saves.map((save) => save.items);
  assert.notEqual(wait.on[0].life, now("main", "a"));
  assert.equal(moved.under.life, wait.on[0].life);
  assert.notEqual(moved.under.life, now("main", "a"));
  assert.equal(moved.over, null);
  assert.equal(wait.life, now("main", "b"));
  assert.equal(fresh.life, now("main", "a"));
  // a board put in the place of another: what was on the first is not on it
  assert.notEqual(own.life, now("b2", "a"));
});

const add = (id, label) => (b) => { b.cards.push({ id, label, laneId: b.lanes[0].id, lag: 0, duration: 1 }); };
const off = (id) => (b) => { b.cards = b.cards.filter((card) => card.id !== id); };
/** Every change there is, page after page. */
async function everyChange(w) {
  const all = [];
  for (let skip = 0, count = 1; skip < count; skip += 50) { const out = await w.changes.list(w.slate(), person("ada"), { canEdit: true, skip, limit: 50 }); count = out.count; all.push(...out.changes); }
  return all;
}

test("a board of more cards than one save is told with, cleared at once and filled again: no deleted card's words, also once the new card is used", async () => {
  for (const many of [30, MOST_ITEMS + 20]) {
    const w = await world();
    await w.save(person("dana"), (b) => { b.cards = []; });
    for (let i = 1; i <= many; i += 1) await w.save(person("dana"), add(`card-${i}`, i === many ? "Anna is leaving" : `Task ${i}`));
    await w.save(person("dana"), (b) => { cardOf(b, `card-${many}`).label = "Anna is leaving in May"; });
    assert.equal((await everyChange(w)).filter((one) => /Anna/.test(one.text) && one.here).length, 2, "while it is there");
    await w.save(person("dana"), (b) => { b.cards = []; });
    await w.save({ kind: "agent", userId: "ada", tokenName: "Claude" }, (b) => { for (let i = 1; i <= many; i += 1) add(`card-${i}`, `Order the cake ${i}`)(b); });
    const check = async (used) => {
      const all = await everyChange(w);
      assert.ok(!all.some((one) => /Anna|“Task/.test(one.text)), `${many}: ${all.filter((one) => /Anna|“Task/.test(one.text)).map((one) => one.text)}`);
      assert.deepEqual(all.filter((one) => one.noteId === `card-card-${many}`).map((one) => one.here), used);
    };
    await check(many <= MOST_ITEMS ? [true] : []);
    await w.save(person("dana"), (b) => { cardOf(b, `card-${many}`).laneId = b.lanes[1].id; });
    await check(many <= MOST_ITEMS ? [true, true] : [true]);
    await w.save(person("dana"), (b) => { cardOf(b, `card-${many}`).label = "Order two cakes"; });
    await check(many <= MOST_ITEMS ? [true, true, true] : [true, true]);
  }
});

test("the first board deleted and one of the same title put there: the old cards' words stay deleted, also once the new card is used", async () => {
  for (const title of ["Retro", "Next retro"]) {
    const rows = memory(), keep = createBoardChangeKeeper({ rows, onError: (error) => { throw error; } });
    const model = (cards, named) => ({ version: 1, kind: "workshop", workshop: { ...plan(), title: named, cards: cards.map(([id, label, laneId = "us"]) => ({ id, label, laneId, duration: 1 })) } });
    let slate = { _id: "s1", orgId: "team", userId: "ada", creative: { model: model([], "Retro") } }, revision = 1;
    const step = async (creative) => {
      revision += 1;
      await keep({ kind: "saved", slate, set: { creative }, actor: person("dana"), source: "x", revision, at: new Date(Date.parse("2027-01-05T09:00:00Z") + revision * 100_000) });
      slate = { ...slate, creative };
    };
    const changes = createBoardChanges({ rows, findUsers: async (ids) => ids.map((id) => PEOPLE[id]), now: () => Date.parse("2027-01-05T19:00:00Z") });
    const all = async () => (await changes.list(slate, person("ada"), { canEdit: true })).changes;
    await step({ model: model([["card-1", "Anna is leaving"]], "Retro") });
    assert.match((await all())[0].text, /Anna is leaving/);
    await step(null);
    await step({ model: model([["card-1", "Order the cake"]], title) });
    assert.ok(!(await all()).some((one) => /Anna/.test(one.text) || one.here), title);
    await step({ model: model([["card-1", "Order the cake", "customer"]], title) });
    const [moved, ...older] = await all();
    assert.match(moved.text, /moved “Order the cake”/);
    assert.equal(moved.here, true);
    assert.ok(!older.some((one) => /Anna/.test(one.text) || one.here || one.noteId), title);
  }
});

test("Undo: a card back with the words it had last has its changes again, also after another had its number; with other words they stay a deleted card's", async () => {
  const w = await world();
  const told = async () => (await everyChange(w)).reverse().map((one) => [/“Anna”/.test(one.text), /cake/.test(one.text), one.here]);
  await w.save(person("dana"), add("card-1", "Anna")); await w.save(person("dana"), off("card-1"));
  await w.save(person("ada"), add("card-1", "Order the cake")); await w.save(person("ada"), off("card-1"));
  await w.save(person("dana"), add("card-1", "Anna"));
  assert.deepEqual(await told(), [[true, false, true], [true, false, true], [false, false, false], [false, false, false], [true, false, true]]);
  await w.save(person("dana"), (b) => { cardOf(b, "card-1").label = "Anna in May"; }); await w.save(person("dana"), off("card-1"));
  await w.save(person("dana"), add("card-1", "Anna"));
  const all = await everyChange(w);
  assert.deepEqual(all.map((one) => one.here), [true, ...Array(7).fill(false)]);
  assert.ok(!all.some((one) => /May|cake/.test(one.text)));
});

test("a change made without a connection stands earlier than it was saved: a card's last words are those of its last save", async () => {
  const w = await world();
  // (the same person on two pages: ten minutes apart, so never one change)
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set it up"; });
  await w.save(person("dana"), (b) => { cardOf(b, "configure").label = "Set up"; }, "workshop", { waited: 600_000 });
  const all = await everyChange(w);
  assert.deepEqual(all.map((one) => [one.here, one.text.match(/“[^”]*”/g).at(-1)]), [[true, "“Set it up”"], [true, "“Set up”"]]);
});

test("two cards of one number are never joined into one change, and a card named by another keeps its own life", () => {
  const by = person("dana"), card = "a";
  const { saves, now } = cardLives([
    { at: 0, by, items: [{ did: "moved", card, label: "Anna", from: "To do", to: "Doing" }] },
    { at: 1000, by, items: [{ did: "moved", card, label: "Cake", from: "To do", to: "Done" }] },
    // renamed in the save that puts another card under it, and lets one go that waited on it
    { at: 90_000, by, items: [{ did: "moved", card: "b", label: "Paint", under: { card, label: "Two cakes" }, over: null }, { did: "waits", card: "c", label: "Call", off: [{ card, label: "Cake" }] }, { did: "renamed", card, label: "Two cakes", from: "Cake" }] },
  ]);
  const single = singleChanges(saves).filter((one) => one.item.card === card && one.item.did === "moved");
  assert.deepEqual(single.map((one) => [one.item.label, one.item.from, one.item.to]), [["Cake", "To do", "Done"], ["Anna", "To do", "Doing"]]);
  const [under, waits, renamed] = saves[2].items, today = now("main", card, "Two cakes");
  assert.deepEqual([under.under.life, waits.off[0].life, renamed.life, saves[1].items[0].life], Array(4).fill(today));
  assert.notEqual(saves[0].items[0].life, today);
  assert.notEqual(now("main", card, "Something else"), today, "the words today are none it had");
});

test("no words prove nothing: a new blank card on the number of one that was wiped and taken off reads none of its words", async () => {
  const wipe = (id) => (b) => { cardOf(b, id).label = ""; };
  const told = async (w) => (await everyChange(w)).filter((one) => /Anna/.test(one.text)).length;
  const w = await world();
  await w.save(person("dana"), add("card-1", "Anna leaves"));
  await w.save(person("dana"), wipe("card-1"));
  assert.deepEqual([await told(w), (await everyChange(w)).every((one) => one.here)], [2, true], "wiped and still there: its own changes");
  await w.save(person("dana"), off("card-1"));
  await w.save({ kind: "agent", userId: "ada", tokenName: "Claude" }, add("card-1", ""));
  assert.deepEqual([await told(w), (await everyChange(w)).map((one) => one.here)], [0, [true, false, false, false]]);
  // and once the new one is used, and its words are wiped too
  await w.save(person("dana"), (b) => { cardOf(b, "card-1").label = "Order the cake"; });
  await w.save(person("dana"), wipe("card-1"));
  assert.deepEqual([await told(w), (await everyChange(w)).map((one) => one.here)], [0, [true, true, true, false, false, false]]);

  // cleared and filled again past what one save tells: neither the going nor the coming of the last card is told
  const many = MOST_ITEMS + 20, big = await world();
  await big.save(person("dana"), (b) => { b.cards = []; });
  await big.save(person("dana"), add(`card-${many}`, "Anna leaves"));
  await big.save(person("dana"), wipe(`card-${many}`));
  await big.save(person("dana"), (b) => { const last = b.cards; b.cards = []; for (let i = 1; i < many; i += 1) add(`card-${i}`, `Task ${i}`)(b); b.cards.push(...last); });
  assert.equal(await told(big), 0, "in doubt from here on");
  await big.save(person("dana"), (b) => { cardOf(b, `card-${many}`).laneId = b.lanes[1].id; });
  assert.equal((await everyChange(big))[0].here, true, "what is told of it now is its own");
});

test("Undo of a removed card that never had words brings its changes back; the first board's blank cards go with it", async () => {
  const w = await world();
  await w.save(person("dana"), add("card-1", ""));
  await w.save(person("dana"), (b) => { cardOf(b, "card-1").laneId = b.lanes[1].id; });
  const taken = structuredClone(cardOf(w.slate().creative.model.workshop, "card-1"));
  await w.save(person("dana"), off("card-1"));
  await w.save(person("dana"), (b) => { b.cards.push(taken); });
  assert.deepEqual((await everyChange(w)).map((one) => [one.here, one.noteId]), Array(4).fill([true, "card-card-1"]));

  const { saves, now } = cardLives([
    { items: [{ did: "added", card: "a", label: "Anna leaves" }] },
    { items: [{ did: "renamed", card: "a", label: "a card", from: "Anna leaves" }] },
    { items: [{ did: "board-removed", label: "Retro" }] },
    { items: [{ did: "board-added", label: "Retro" }] },
  ]);
  assert.notEqual(saves[0].items[0].life, now("main", "a", "a card"));

  const one = (did, label, more = {}) => ({ items: [{ did, card: "a", label, ...more }] });
  const wiped = [one("added", "Anna leaves"), one("renamed", "a card", { from: "Anna leaves" })];
  const lives = (...then) => { const out = cardLives([...wiped, ...then]); return [out.saves.map((save) => save.items[0].life === out.now("main", "a", "a card"))]; };
  assert.deepEqual(lives(one("added", "a card")), [[false, false, true]], "its going was never kept");
  assert.deepEqual(lives({ ...one("moved", "a card"), more: 3 }), [[true, true, true]], "named by the save itself: it is there");
  assert.deepEqual(lives(one("removed", "a card"), one("added", "a card"), one("removed", "a card"), one("added", "a card")), [[false, false, false, true, true, true]], "the new blank one, taken off and put back");
});
