// When the canvas's own save of a version is kept (server/slate-versions/keep.mjs): the rule it always had, at any size,
// without holding the server while two large versions are compared.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { finish } from "../web/app/imports/api/common/steps.mjs";
import { SAME, keepVersion, likeness } from "../web/app/server/slate-versions/keep.mjs";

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

test("two large versions are compared in short turns, whatever letters they hold", async () => {
  // (letters of every kind)
  let seed = 1;
  const letters = (count) => { const parts = []; for (let i = 0; i < count; i += 1) { seed = (Math.imul(seed, 48271) >>> 0) % 0x7fffffff; parts.push(String.fromCharCode(0x3000 + (seed % 0xa000))); } return parts.join(""); };
  for (const [one, other] of [[slate(90_000), slate(90_000, { 5: "x" })], [letters(3_000_000), letters(3_000_000)]]) {
    const longest = await longestStretch(() => keepVersion("s2", one, { last: async () => other, insert: async () => {} }));
    assert.ok(longest < 100, `held for ${Math.round(longest)} ms of work`);
    // and one step, the least a turn can be, reads no more than 2 ** 18 letters
    assert.ok([...likeness(one, other)].length >= (one.length + other.length) / 2 ** 18, "in small steps");
  }
});

test("almost the same is the same version", () => assert.equal(SAME, 0.998));
