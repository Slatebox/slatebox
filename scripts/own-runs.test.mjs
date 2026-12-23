// Which saved runs a page draws as its person's own step (imports/api/client/ownRuns.mjs).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { expectOwnRuns, isOwnRun } from "../web/app/imports/api/client/ownRuns.mjs";

const listener = await readFile(new URL("../web/app/imports/ui/components/AgentPresenceListener.jsx", import.meta.url), "utf8");
// The page's own reading of a Keep's answer, as the listener has it.
const read = new Function(`return ${/expectOwnRuns\(slate, asked, (\(out\) => \(.+?: null\))\)/.exec(listener)[1]}`)();
const owns = async (slate, ...revisions) => { const out = []; for (const revision of revisions) if (await isOwnRun(slate, { revision })) out.push(revision); return out; };

test("every part of a large Keep is its person's own, and a teammate's save between two parts is not", async () => {
  const slate = {};
  let answer;
  expectOwnRuns(slate, new Promise((resolve) => { answer = resolve; }), read);
  const waiting = owns(slate, 8, 9, 10, 11, 12); // runs reach the page before the answer does
  answer({ kept: [{}], revision: 12, revisions: [8, 10, 12] });
  assert.deepEqual(await waiting, [8, 10, 12]);
});

test("an older server names the last save only, as before; nothing kept is nobody's", async () => {
  const slate = {}, other = {};
  await expectOwnRuns(slate, Promise.resolve({ kept: [{}], revision: 12 }), read);
  assert.deepEqual(await owns(slate, 10, 12), [12]);
  await expectOwnRuns(other, Promise.resolve({ kept: [], revision: 12, revisions: [] }), read);
  assert.deepEqual(await owns(other, 12), []);
});

test("a Keep that failed after some of its saves: those are its person's own", async () => {
  const slate = {}, plain = {};
  const failed = Object.assign(new Error("The slate changed."), { error: "slate_changed", details: { status: 409, details: { revisions: [8] } } });
  await assert.rejects(expectOwnRuns(slate, Promise.reject(failed), read));
  assert.deepEqual(await owns(slate, 8, 9), [8]);
  await assert.rejects(expectOwnRuns(plain, Promise.reject(new Error("offline")), read));
  assert.deepEqual(await owns(plain, 8), []);
});
