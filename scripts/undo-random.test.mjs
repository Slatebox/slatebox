// Any slate the engine can store, any sync of its diagram: undo gives back the same notes and lines, byte for byte, redo
// makes the sync again, and undo gives them back once more. Then the same with people at work between the steps: what they
// deleted stays deleted, what they changed stays changed. Each case is made from its seed alone; a failure names it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { readableNote } from "../web/app/imports/api/common/readable-slate.mjs";
import { applyPlanToJSON, redo, sync, text, undo, world } from "./import-undo-world.mjs";

const { toStoredSlate } = createRequire(new URL("../web/app/package.json", import.meta.url))("slateboxjs/operations");
const CASES = Number(process.env.UNDO_RANDOM_CASES) || 150;
const FIRST = Number(process.env.UNDO_RANDOM_FIRST) || 1;

function random(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const chance = (p) => next() < p;
  const int = (low, high) => low + Math.floor(next() * (high - low + 1));
  const one = (list) => list[int(0, list.length - 1)];
  return { next, chance, int, one };
}

const WORDS = ["Plan", "Ship it", "Why?", "Two\nlines", "é – ü", "a \"quoted\" word", "100%", "", "# list", "x".repeat(300)];
const FILLS = ["#ffffff", "#AbC", "transparent", "rgba(1,2,3,.5)", "90-#fff-#000", "rebeccapurple", "", null];

/** A note's options: every key a person's canvas stores, most within an agent's limits and some past them. */
function options(r, id) {
  const all = {
    id,
    text: r.one(WORDS),
    xPos: r.chance(0.1) ? r.one([1e7, -3e6, 0.1 + 0.2]) : r.int(-3000, 3000) + r.one([0, 0.5, 0.123456789]),
    yPos: r.int(-3000, 3000),
    width: r.one([180, 180, 240.25, 900, 6000, 12, 1]),
    height: r.one([100, 100, 60, 6, 3, 7000, 0.5]),
  };
  const maybe = {
    shape: () => r.one(["rectangle", "ellipse", "diamond", "custom", "my-own-shape"]),
    vectorPath: () => r.one(["rectangle", "M0,0 L10,0 L10,10 Z", "M0,0 garbage", ""]),
    backgroundColor: () => r.one(FILLS),
    foregroundColor: () => r.one(FILLS),
    fontColor: () => r.one(FILLS),
    borderColor: () => r.one(FILLS),
    fontSize: () => r.one([14, 700, 0.5, 22.75, "18"]),
    fontFamily: () => r.one(["Inter", "My Font", "", "Roboto, sans-serif"]),
    borderWidth: () => r.one([0, 1, 99, 140, 2.5]),
    opacity: () => r.one([1, 0, 0.33, 4]),
    textOpacity: () => r.one([1, 0, 0.5]),
    rotate: () => r.one([{ rotationAngle: 33 }, { rotationAngle: 540, x: 1 }, {}]),
    filters: () => r.one([{ vect: null, text: "glitter" }, { vect: "dropShadow" }]),
    textBounds: () => ({ width: r.int(1, 90), height: 12.5 }),
    image: () => r.one(["", "https://example.com/a.png", "data:image/png;base64,AAAA"]),
    link: () => ({ show: r.chance(0.5), type: "external", data: "https://example.com" }),
    comments: () => [{ id: "c1", text: "a remark", when: 1 }],
    groupId: () => r.one(["g1", "g2", null]),
    isLocked: () => r.chance(0.6),
    allowDrag: () => r.chance(0.5),
    parentId: () => null,
    somethingNew: () => ({ deep: [1, { two: null }], b: "é" }),
  };
  const keys = Object.keys(maybe).filter((key) => r.chance(key === "isLocked" ? 0.2 : 0.35));
  // (what is stored has its keys in any order)
  for (const key of keys.sort(() => r.next() - 0.5)) all[key] = maybe[key]();
  return all;
}

function line(r, id, parentId, childId) {
  const all = { id, parentId, childId };
  const maybe = {
    label: () => r.one(["", "yes", "backup path", "y".repeat(900), "a|b"]),
    lineColor: () => r.one(FILLS),
    lineWidth: () => r.one([1, 3, 6, 80, 0.2]),
    lineOpacity: () => r.one([1, 0, 0.5]),
    lineDash: () => r.one(["dashed", "dotted", "solid", "odd"]),
    lineCurve: () => r.one([0, 40, -999.5]),
    showChildArrow: () => r.chance(0.6),
    showParentArrow: () => r.chance(0.4),
    labelFontSize: () => r.one([12, 300]),
    labelPosition: () => r.one([0.5, 0.123, 7]),
    pinned: () => ({ parent: { x: 0.1, y: 1 }, child: null }),
    aFutureKey: () => [1, 2, { three: 3 }],
  };
  for (const key of Object.keys(maybe).filter(() => r.chance(0.3))) all[key] = maybe[key]();
  return all;
}

function slateNodes(r) {
  const count = r.int(1, 12);
  const names = Array.from({ length: count }, (_, k) => r.one([`n${k}`, `note-${k}`, `A_${k}`]));
  const nodes = names.map((id) => ({ options: options(r, id), relationships: { associations: [] } }));
  for (let k = r.int(0, count * 2); k > 0; k -= 1) {
    const from = r.int(0, count - 1), to = r.int(0, count - 1);
    const beside = r.chance(0.3) ? 2 : 1;
    for (let copy = 0; copy < beside; copy += 1) nodes[from].relationships.associations.push(line(r, `l${k}-${copy}`, names[from], names[to]));
  }
  if (r.chance(0.2)) nodes[0].relationships.associations.push({ id: "free", parentId: names[0], childId: null, childPoint: { x: 9, y: 4 } });
  // as the engine stores it and a save writes it (a fill of null is white: undo-exact.test.mjs has one stored before that),
  // read from the database
  return JSON.parse(JSON.stringify(toStoredSlate({ options: {}, nodes }).nodes.map(readableNote)));
}

/** The diagram with some of its lines dropped or reworded, and new ones added. */
function edited(r, mermaid) {
  const drop = r.one([0.1, 0.4, 0.8]);
  const kept = mermaid.split("\n").filter((row, k) => k < 2 || row.startsWith("%%") || /^\s*(subgraph|end)\b/.test(row) || !r.chance(drop));
  const out = kept.map((row) => (/\["?Plan"?\]/.test(row) && r.chance(0.5) ? row.replace("Plan", "Planned") : row.includes("|") && r.chance(0.3) ? row.replace("yes", "no") : row));
  for (let k = r.int(0, 3); k > 0; k -= 1) out.push(r.one([`  new${k}["New ${k}"]`, `  new${k} -->|then| other${k}`, `  n0 --> new${k}`]));
  return out.join("\n");
}

const same = (nodes, was, what) => {
  if (JSON.stringify(nodes) === was) return;
  assert.deepEqual(nodes, JSON.parse(was), what);
  assert.fail(`${what}: the same values, their keys in another order`);
};

test(`any slate, any sync: undo gives back the same notes and lines, byte for byte (${CASES} cases from seed ${FIRST})`, async (t) => {
  let made = 0, lost = 0;
  for (let seed = FIRST; seed < FIRST + CASES; seed += 1) {
    const r = random(seed * 7919);
    const w = world(t);
    const agent = await w.principalFor(["slates:read", "slates:write"]);
    w.slate("demo").nodes = slateNodes(r);
    const was = JSON.stringify(w.slate("demo").nodes);
    let synced;
    try {
      const base = await text(w, agent);
      synced = await sync(w, agent, base, edited(r, base));
    } catch (error) {
      // a slate with nothing a diagram says, or an edit that is no diagram: refused whole
      assert.ok(error.status >= 400 && error.status < 500, `seed ${seed}: ${error.stack}`);
      same(w.slate("demo").nodes, was, `seed ${seed}: a refused sync changes nothing`);
      continue;
    }
    if (JSON.stringify(w.slate("demo").nodes) === was) continue;
    made += 1;
    lost += synced.body.deleted.length;
    const after = structuredClone(w.slate("demo").nodes);
    const runs = w.runRows.docs().length;
    const back = await undo(w, agent);
    assert.deepEqual(back.body.left, [], `seed ${seed}`);
    same(w.slate("demo").nodes, was, `seed ${seed}: undo`);
    // every receipt is a plan an open canvas takes, one after the other, in the engine's own limits
    let drawn = { options: {}, nodes: after };
    for (const run of w.runRows.docs().slice(runs)) {
      assert.ok(run.plan.operations.length <= 50);
      if (run.plan.operations.length) assert.doesNotThrow(() => { drawn = applyPlanToJSON(drawn, run.plan, { replay: true }).slate; }, `seed ${seed}`);
    }
    assert.deepEqual(drawn.nodes.map((node) => node.options.id).sort(), w.slate("demo").nodes.map((node) => node.options.id).sort(), `seed ${seed}: drawn`);
    assert.deepEqual((await redo(w, agent)).body.left, [], `seed ${seed}`);
    same(w.slate("demo").nodes, JSON.stringify(after), `seed ${seed}: redo`);
    assert.deepEqual((await undo(w, agent)).body.left, [], `seed ${seed}`);
    same(w.slate("demo").nodes, was, `seed ${seed}: undo again`);
  }
  assert.ok(made > CASES / 2 && lost > CASES / 2, `the cases say something: ${made} syncs, ${lost} notes removed`);
});

// What people do to the slate between an agent's steps: they delete a note (its lines go with it) or a line, move a
// note, give one new words, and put a note back that they had deleted. Each value they set is one nobody else sets.
function people(w, r) {
  const nodes = () => w.slate("demo").nodes;
  const linesOf = (node) => node.relationships.associations;
  const theirs = { gone: new Set(), values: new Map(), kept: new Map(), log: [] };
  const drop = (keep) => {
    for (const node of nodes()) node.relationships.associations = linesOf(node).filter((line) => keep(line) || !theirs.gone.add(line.id));
  };
  let n = 0;
  const acts = {
    "delete a note": () => {
      const { options: { id } } = r.one(nodes());
      theirs.kept.set(id, structuredClone(nodes().find((node) => node.options.id === id)));
      for (const line of linesOf(nodes().find((node) => node.options.id === id))) theirs.gone.add(line.id);
      w.slate("demo").nodes = nodes().filter((node) => node.options.id !== id);
      drop((line) => line.childId !== id && line.parentId !== id);
      theirs.gone.add(id);
      theirs.values.delete(id);
      return id;
    },
    "delete a line": () => {
      const all = nodes().flatMap(linesOf);
      if (!all.length) return null;
      const { id } = r.one(all);
      drop((line) => line.id !== id);
      return id;
    },
    "move a note": () => {
      const { options } = r.one(nodes());
      Object.assign(options, { xPos: 40000 + (n += 1), yPos: 50000 + n });
      theirs.values.set(options.id, { ...theirs.values.get(options.id), xPos: options.xPos, yPos: options.yPos });
      return options.id;
    },
    "rewrite a note": () => {
      const { options } = r.one(nodes());
      options.text = `theirs ${(n += 1)}`;
      theirs.values.set(options.id, { ...theirs.values.get(options.id), text: options.text });
      return options.id;
    },
    "put a note back": () => {
      const id = [...theirs.kept.keys()].find((key) => theirs.gone.has(key));
      if (!id) return null;
      nodes().push({ ...structuredClone(theirs.kept.get(id)), relationships: { associations: [] } });
      theirs.gone.delete(id);
      return id;
    },
  };
  theirs.act = () => {
    const what = r.one(["delete a note", "delete a note", "delete a line", "move a note", "rewrite a note", "put a note back"]);
    if (what !== "put a note back" && !nodes().length) return;
    const id = acts[what]();
    if (!id) return;
    w.slate("demo").revision = (w.slate("demo").revision ?? 0) + 1;
    theirs.log.push(`${what}: ${id}`);
  };
  return theirs;
}

test(`people delete, move and rewrite between the steps: what they did stays theirs, and is listed (${CASES} cases from seed ${FIRST})`, async (t) => {
  const seen = { steps: 0, deleted: 0, listed: 0, values: 0 };
  for (let seed = FIRST; seed < FIRST + CASES; seed += 1) {
    const r = random(seed * 104729);
    const w = world(t);
    const agent = await w.principalFor(["slates:read", "slates:write"]);
    w.slate("demo").nodes = slateNodes(r);
    const were = structuredClone(w.slate("demo").nodes);
    let synced;
    try {
      const base = await text(w, agent);
      synced = await sync(w, agent, base, edited(r, base));
    } catch { continue; }
    if (JSON.stringify(w.slate("demo").nodes) === JSON.stringify(were)) continue;
    // each note and line, on the side of the sync that has it: what an undo (before) or a redo (after) would put there
    const on = (nodes) => new Set(nodes.flatMap((node) => [node.options.id, ...node.relationships.associations.map((line) => line.id)]));
    const sides = { undo: on(were), redo: on(w.slate("demo").nodes) };
    const theirs = people(w, r);
    theirs.log.push(`sync: ${synced.body.message}`);
    const step = async (direction, what) => {
      let answer;
      const had = on(w.slate("demo").nodes);
      try {
        answer = await (direction === "undo" ? undo : redo)(w, agent);
      } catch (error) {
        assert.ok(/^nothing_to_/.test(error.code), `${what}: ${error.stack}`);
        return error.code;
      }
      seen.steps += 1;
      const { left } = answer.body, nodes = w.slate("demo").nodes, now = on(nodes);
      const at = `${what} ${direction}\n  ${theirs.log.join("\n  ")}\n  left ${JSON.stringify(left)}`;
      theirs.log.push(`${direction}: ${JSON.stringify(left)}`);
      for (const id of theirs.gone) {
        seen.deleted += 1;
        assert.ok(!now.has(id), `${at}\n  ${id}, which a person deleted, is back`);
        // this step would have put it there: the answer says it did not
        if (!sides[direction].has(id) || sides[direction === "undo" ? "redo" : "undo"].has(id)) continue;
        seen.listed += 1;
        assert.ok(left.some((part) => part.id === id), `${at}\n  ${id}, which a person deleted, is not listed`);
      }
      for (const [id, values] of theirs.values) {
        const note = nodes.find((node) => node.options.id === id);
        assert.ok(note, `${at}\n  ${id}, which a person changed, is gone`);
        for (const [key, value] of Object.entries(values)) { seen.values += 1; assert.equal(note.options[key], value, `${at}\n  ${id}.${key} is no longer theirs`); }
      }
      // nothing went but what the sync had made or was making again, and no line is left without its notes
      for (const id of had) assert.ok(now.has(id) || !sides[direction].has(id), `${at}\n  ${id} went`);
      const ids = nodes.map((node) => node.options.id);
      assert.equal(new Set(ids).size, ids.length, `${at}\n  a note twice`);
      for (const node of nodes) for (const line of node.relationships.associations) assert.ok(line.childId === null || ids.includes(line.childId), `${at}\n  ${line.id} has no note at its end`);
      return null;
    };
    for (let k = 0, direction = "undo"; k < 7; k += 1, direction = direction === "undo" ? "redo" : "undo") {
      for (let acts = r.int(0, 2); acts > 0; acts -= 1) theirs.act();
      if (await step(direction, `seed ${seed}, step ${k + 1}`)) break;
    }
    w.close();
  }
  assert.ok(seen.listed > CASES / 2 && seen.values > CASES, `the cases say something: ${JSON.stringify(seen)}`);
  t.diagnostic(JSON.stringify(seen));
});
