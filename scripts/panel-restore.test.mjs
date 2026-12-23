// Restore in the Versions panel (ui/components/slate/SlateSnapshots.jsx): the version is one step of this person's own, so
// everyone who has the slate open sees it, it is saved, and it can be undone.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { versionOnto } from "../web/app/imports/api/client/slate-load-slices.mjs";
import { replaceInOwnStep } from "../web/app/imports/api/client/replaceSlate.mjs";
import { protectedOptions } from "../web/app/imports/api/common/protected-options.mjs";
import { protectedOptions as neverSaved } from "../web/app/server/methods/native-slate-save.mjs";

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

test("a version never says who sees the slate or who may copy it: each page keeps its own of every setting a save leaves alone", () => {
  assert.equal(protectedOptions, neverSaved, "one list");
  const then = Object.fromEntries([...protectedOptions].map((name) => [name, "then"]));
  const open = { options: { id: "s1", isPrivate: true }, shareId: "demo" };
  const drawn = versionOnto(open, JSON.stringify({ options: { ...then, name: "Then", containerStyle: { backgroundColor: "#fff" } }, nodes: [] }));
  assert.deepEqual(drawn.options, { id: "s1", name: "Then", containerStyle: { backgroundColor: "#fff" } });
  assert.deepEqual(versionOnto(open, JSON.stringify({ nodes: [] })).options, { id: "s1" });
});

test("both lists of versions restore that way, one at a time, and say when a version can't be restored", () => {
  const read = (path) => readFileSync(new URL("../web/app/imports/ui/" + path, import.meta.url), "utf8");
  const panel = read("components/slate/SlateSnapshots.jsx");
  assert.match(panel, /if \(restoring\.current\) return false[\s\S]*await mayEdit\(\)[\s\S]*if \(!may\) throw[\s\S]*replaceInOwnStep\(slate\.v2, versionOnto\(slate, json\), 'restored'\)[\s\S]*finally/);
  assert.match(panel, /onRestore=\{restore\}/);
  assert.match(panel, /restoreRecent\(ssnap\.snapshot\)/);
  // the version's security properties are written only once it is drawn
  // a failed one leaves the list where it is, to try again
  assert.match(read("components/slate/SignedOffVersions.jsx"), /catch \(error\) \{\s*setFailed\(error\.reason \|\| error\.message\)\s*\} finally/);
  assert.match(read("components/slate/SignedOffVersions.jsx"), /if \(!await onRestore\(restorableSlate\(json\)\)\) return[\s\S]*attestations\.restoreSecurity/);
  // without returnServerResultPromise Meteor's applyAsync answers nothing at all
  assert.match(read("pages/Canvas.jsx"), /mayEdit=\{async \(\) => \(await Meteor\.applyAsync\([^{]*\{ shareId: id \}\)\],\s*\{ noRetry: true, returnServerResultPromise: true \}\)\)\?\.accessLevel ===/);
  assert.match(read("pages/Canvas.jsx"), /pkg\.data\?\.action === 'restored'/, "the others are told");
});
