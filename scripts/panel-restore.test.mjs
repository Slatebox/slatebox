// Restore in the Versions panel (ui/components/slate/SlateSnapshots.jsx): the version is one step of this person's own, so
// everyone who has the slate open sees it, it is saved, and it can be undone.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { versionOnto } from "../web/app/imports/api/client/slate-load-slices.mjs";
import { replaceInOwnStep } from "../web/app/imports/api/client/replaceSlate.mjs";

const note = (id, text) => ({ options: { id, text } });

test("a version keeps the open slate's own names, and never brings an old marker along", () => {
  const open = { options: { id: "s1" }, shareId: "demo" };
  const json = JSON.stringify({ options: { id: "elsewhere", name: "Then", collabBaseline: { id: "s1", t: 1 } }, shareId: "other", nodes: [note("a", "Then")] });
  assert.deepEqual(versionOnto(open, json), { options: { id: "s1", name: "Then" }, shareId: "demo", nodes: [note("a", "Then")] });
});

test("the whole slate is drawn as one own step, and the room is told, with the notes it takes away", async () => {
  const did = [];
  const engine = {
    nodes: { allNodes: [note("a", "Now"), note("c", "New")] },
    ownStep: async (draw) => { did.push("step"); await draw(); },
    invoker: { onSlateReplaced: async (pkg) => { did.push(["drawn", JSON.parse(pkg.data.snapshot).nodes.length]); } },
    broadcast: (type, data) => { did.push([type, data.action, data.removed]); },
  };
  await replaceInOwnStep(engine, { options: { id: "s1" }, nodes: [note("a", "Then")] }, "restored");
  assert.deepEqual(did, ["step", ["drawn", 1], ["onSlateReplaced", "restored", ["c"]]]);
});

test("both lists of versions restore that way", () => {
  const panel = readFileSync(new URL("../web/app/imports/ui/components/slate/SlateSnapshots.jsx", import.meta.url), "utf8");
  assert.match(panel, /replaceInOwnStep\(slate\.v2, versionOnto\(slate, json\), 'restored'\)/);
  assert.match(panel, /onRestore=\{restore\}/);
  assert.match(panel, /restore\(ssnap\.snapshot\)/);
});
