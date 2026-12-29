// When the canvas's own save of a version is kept (server/slate-versions/keep.mjs): the rule it always had, at any size,
// without holding the server while two large versions are compared.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { finish } from "../web/app/imports/api/common/steps.mjs";
import * as keeping from "../web/app/server/slate-versions/keep.mjs";
import * as back from "../web/app/imports/api/common/notes-back.mjs";
import { seeded } from "./seeded.mjs";

const { SAME, keepVersion, likeness } = keeping;

const { compareTwoStrings } = createRequire(new URL("../web/app/package.json", import.meta.url))("string-similarity");
const slate = (count, change = {}) => JSON.stringify({ options: { id: "s", name: "Plan" }, nodes: Array.from({ length: count }, (_, i) => ({ options: { id: `n${i}`, text: change[i] ?? `Note ${i} says – déjà vu, 日本 ${i * 7}`, xPos: i * 13, yPos: i * 29 } })) });

function versions() {
  const kept = [];
  return { kept, keep: (text) => keepVersion("s1", text, { last: async () => kept.at(-1), insert: async () => { await null; kept.push(text); } }) };
}

/** The most work, in ms of the process's own time, done while nothing else was answered (however busy the machine is). */
async function longestStretch(work) {
  let longest = 0;
  let before = process.cpuUsage();
  let on = true;
  const look = () => { const { user, system } = process.cpuUsage(before); longest = Math.max(longest, (user + system) / 1000); before = process.cpuUsage(); if (on) setImmediate(look); };
  setImmediate(look);
  try {
    await work();
    await new Promise((done) => { setImmediate(done); });
  } finally {
    on = false;
  }
  return longest;
}

test("two texts are as alike as they always were", () => {
  const texts = ["", " \n", "ab", "abab", "a b\u00a0a\tb", "aaaa", "日本 日本 日", "\u01ff\u0200\u01ff\u0200", slate(3), slate(3, { 1: "Something else" }), slate(40), slate(40, { 7: "x" }), slate(41)];
  for (const one of texts) for (const other of texts) assert.equal(finish(likeness(one, other)), compareTwoStrings(one, other), `${one.slice(0, 30)} | ${other.slice(0, 30)}`);
});

test("a version is kept when the slate changed enough, and an unchanged one is not kept twice, at any size", async () => {
  for (const count of [20, 2000, 60_000]) {
    const { kept, keep } = versions();
    const text = slate(count);
    await keep(text);
    await keep(text);
    await keep(`${text.slice(0, -1)} }`); // (the same slate, a blank more)
    assert.equal(kept.length, 1, `${count} notes, unchanged`);
    await keep(slate(count, Object.fromEntries(Array.from({ length: Math.ceil(count / 10) }, (_, i) => [i, "This one was written again"]))));
    assert.equal(kept.length, 2, `${count} notes, a tenth of them written again`);
  }
});

test("the same version sent twice at once is kept once", async () => {
  const { kept, keep } = versions();
  await Promise.all([keep(slate(500)), keep(slate(500))]);
  assert.equal(kept.length, 1);
});

test("two large versions are compared in short turns, whatever letters they hold", seeded(1, async (random) => {
  // (letters of every kind)
  const letters = (count) => { const parts = []; for (let i = 0; i < count; i += 1) { parts.push(String.fromCharCode(0x3000 + Math.floor(random() * 0xa000))); } return parts.join(""); };
  for (const [one, other] of [[slate(90_000), slate(90_000, { 5: "x" })], [letters(3_000_000), letters(3_000_000)]]) {
    const longest = await longestStretch(() => keepVersion("s2", one, { last: async () => other, insert: async () => {} }));
    assert.ok(longest < 100, `held for ${Math.round(longest)} ms of work`);
    // and one step, the least a turn can be, reads no more than 2 ** 18 letters
    assert.ok([...likeness(one, other)].length >= (one.length + other.length) / 2 ** 18, "in small steps");
  }
}));

test("almost the same is the same version", () => assert.equal(SAME, 0.998));

test("a version without a note is not kept of a slate that has notes", () => {
  const stored = (...ids) => ({ nodes: ids.map((id) => ({ options: { id } })) });
  const { emptyOver } = keeping;
  assert.equal(emptyOver(slate(0), stored("a", "b")), true);
  assert.equal(emptyOver('{"options":{}, "nodes": [ ]}', stored("a")), true);
  // the slate is empty itself (its person took the notes away and that was saved): kept, as ever
  assert.equal(emptyOver(slate(0), stored()), false);
  assert.equal(emptyOver(slate(0), {}), false);
  // answers people sent from their phones are in no version (erased.mjs): a slate that holds only those has no notes of its own
  assert.equal(emptyOver(slate(0), stored("rr1234567-a")), false);
  assert.equal(emptyOver(slate(1), stored("a", "b")), false);
});

test("which version has no note in it goes by its own notes, never by words that look like it", () => {
  assert.equal(back.holdsNoNotes(slate(0)), true);
  assert.equal(back.holdsNoNotes(slate(2)), false);
  assert.equal(back.holdsNoNotes(slate(1, { 0: '"nodes":[]' })), false);
  assert.equal(back.holdsNoNotes(JSON.stringify({ options: { made: { nodes: [] } }, nodes: [{ options: { id: "a" } }] })), false);
  for (const text of ["", "null", "not a slate", '{"nodes":[]', undefined, "{}"]) assert.equal(back.holdsNoNotes(text), false, String(text));
});

test("nothing of a slate that closed is handed over, the server asks too, and the panel offers no version without a note", () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");
  // (the slate that was drawn when these events were made: not after leaving, nor once it is drawn again)
  assert.match(read("imports/ui/pages/Canvas.jsx"), /onTakeSnapshot: async \(opts\) => \{\n(?:\s*\/\/.*\n)*\s*if \(settledWriter\.current !== settled \|\| takenDown\(slate\.current\)\) return\n/);
  assert.match(read("server/methods/slates.js"), /if \(emptyOver\(snapshot, slate\)\) return false\n\s*await keepVersion\(/);
  const panel = read("imports/ui/components/slate/SlateSnapshots.jsx");
  assert.match(panel, /holdsNoNotes\(snapshot\)\)\.map\(\(\{ _id \}\) => \[_id, 0\]\)/);
  assert.match(panel, /if \(version\.kept !== 'emptied' && nothingIn\(version\)\) return/);
});
