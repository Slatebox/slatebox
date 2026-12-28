// Restore in the Versions panel (ui/components/slate/SlateSnapshots.jsx): the version is one step of this person's own, so
// everyone who has the slate open sees it, it is saved, and it can be undone.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { versionOnto } from "../web/app/imports/api/client/slate-load-slices.mjs";
import { replaceInOwnStep, restoredSays, restoredSince } from "../web/app/imports/api/client/replaceSlate.mjs";
import { protectedOptions } from "../web/app/imports/api/common/protected-options.mjs";
import { MAKERS_WORDS } from "../web/app/imports/api/common/makers-words.mjs";
import { canonicalSlate, slateFromCanonical } from "../web/app/server/attestations/canonical.mjs";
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
  // and those this person took away before the page was drawn (offline), less what the slate has again
  await replaceInOwnStep(engine, { options: { id: "s1" }, nodes: [note("a", "Then")] }, "offline-changes", ["a", "c", "x"]);
  assert.deepEqual(did.at(-1), ["onSlateReplaced", "offline-changes", ["c", "x"]]);
});

test("whoever sends the room a whole slate says what it takes away", () => {
  const read = (path) => readFileSync(new URL("../web/app/imports/" + path, import.meta.url), "utf8");
  for (const path of ["ui/components/PresentSlate.jsx", "ui/components/slate/SlateStyle.jsx", "ui/components/slate/SlateSnapshots.jsx", "api/client/offlineCanvas.js"]) {
    assert.match(read(path), /replaceInOwnStep\(/, path);
    assert.doesNotMatch(read(path), /broadcast\?\.\('onSlateReplaced'/, path);
  }
  assert.equal(read("api/client/offlineCanvas.js").match(/'offline-changes', takenAway\(key\)\)/g).length, 2);
  // and what a saved run took away here
  assert.match(read("ui/pages/Canvas.jsx"), /<SlateOperationListener [^\n]*onRun=\{\(added, removed, reworded\) => \{ storedNotes\.current\?\.ran\(added, removed\); tookAway\(id, removed, slate\.current\); keptWords\(reworded, slate\.current\) \}\}/);
  // what counts as stored is what the server handed over, before what waited here is laid on it
  assert.match(read("ui/pages/Canvas.jsx"), /storedNotes\.current = isNew \? null : handedOver\(slateBase\)\n[^\n]*\n\s*const waiting = drawWaiting\(/);
  assert.match(read("api/client/offlineCanvas.js"), /export const tookAway = \(key, ids, slate\) => \{\n  ids\.forEach\(id => placeOf\(key\)\.took\.add\(id\)\)/);
  // also from the room, where this page put it back
  assert.match(read("api/client/offlineCanvas.js"), /putBackOf\(live\?\.collabMap\?\.entries\?\.\(\) \?\? \[\], ids, live\?\.getClientID\?\.\(\)\)\.forEach\(id => live\.writeToRoom\(\{ type: 'onNodeDeleted', data: \{ id \} \}, `gone:\$\{id\}`\)\)/);
});

test("a version never says who sees the slate or who may copy it: each page keeps its own of every setting a save leaves alone", () => {
  assert.equal(protectedOptions, neverSaved, "one list");
  const then = Object.fromEntries([...protectedOptions].map((name) => [name, "then"]));
  const open = { options: { id: "s1", isPrivate: true }, shareId: "demo" };
  const drawn = versionOnto(open, JSON.stringify({ options: { ...then, name: "Then", containerStyle: { backgroundColor: "#fff" } }, nodes: [] }));
  assert.deepEqual(drawn.options, { id: "s1", name: "Then", containerStyle: { backgroundColor: "#fff" } });
  assert.deepEqual(versionOnto(open, JSON.stringify({ nodes: [] })).options, { id: "s1" });
});

test("what the room is sent of a version has none of the maker's words, signed off lately or long ago", async () => {
  const words = Object.fromEntries(MAKERS_WORDS.map((name) => [name, { said: `the ${name}` }]));
  const slate = { _id: "s1", shareId: "demo", options: { id: "s1", name: "Then", ...words }, nodes: [note("a", "Then")] };
  const open = { options: { id: "s1", creationBrief: "now" }, shareId: "demo" };
  for (const makersWords of [true, false]) {
    const signed = canonicalSlate(slate, { makersWords }).text;
    assert.equal(signed.includes("the creationBrief"), makersWords);
    const sent = [];
    const engine = { nodes: { allNodes: [] }, ownStep: (draw) => draw(), invoker: { onSlateReplaced() {} }, broadcast: (type, data) => sent.push(data.snapshot) };
    await replaceInOwnStep(engine, versionOnto(open, JSON.stringify(slateFromCanonical(JSON.parse(signed)))), "restored");
    const { options } = JSON.parse(sent[0]);
    assert.deepEqual([sent.length, options.name, MAKERS_WORDS.filter((name) => name in options)], [1, "Then", []]);
  }
});

test("both lists of versions restore that way, one at a time, and say when a version can't be restored", () => {
  const read = (path) => readFileSync(new URL("../web/app/imports/ui/" + path, import.meta.url), "utf8");
  const panel = read("components/slate/SlateSnapshots.jsx");
  assert.match(panel, /if \(restoring\.current\) return false[\s\S]*await mayEdit\(\)[\s\S]*if \(!may\) throw[\s\S]*replaceInOwnStep\(slate\.v2, doc\(\), 'restored', \[\], more\)[\s\S]*finally/);
  // its save says what could not be kept: marked only once the version is drawn, so a restore that fails marks nothing
  assert.match(panel, /await replaceInOwnStep\(.*\)\n\s*slate\.restored = true/);
  assert.equal(panel.split('slate.restored = true').length, 2);
  assert.match(panel, /onRestore=\{\(json\) => restore\(\(\) => signedDocOf\(json\)\)\}/);
  assert.match(panel, /const signedDocOf = \(json\) => \{\n\s*const doc = versionOnto\(slate, json\)\n\s*return \{ \.\.\.doc, nodes: withQuestionsOf\(exportForSave\(slate\)\.nodes, doc\.nodes\) \}/);
  assert.match(panel, /restoreRecent\(ssnap\)/);
  // the version's security properties are written only once it is drawn
  // a failed one leaves the list where it is, to try again
  assert.match(read("components/slate/SignedOffVersions.jsx"), /catch \(error\) \{\s*setFailed\(error\.reason \|\| error\.message\)\s*\} finally/);
  assert.match(read("components/slate/SignedOffVersions.jsx"), /if \(!await onRestore\(restorableSlate\(json\)\)\) return[\s\S]*attestations\.restoreSecurity/);
  // without returnServerResultPromise Meteor's applyAsync answers nothing at all
  assert.match(read("pages/Canvas.jsx"), /mayEdit=\{async \(\) => \(await Meteor\.applyAsync\([^{]*\{ shareId: id \}\)\],\s*\{ noRetry: true, returnServerResultPromise: true \}\)\)\?\.accessLevel ===/);
});

test("who reads that an earlier version was restored: whoever had the slate open then, nobody who opens it later", () => {
  const at = 1_000_000;
  const restore = { type: "onSlateReplaced", data: { action: "restored" }, timestamp: at };
  const told = (askedAt, pkg = restore) => restoredSince(pkg, askedAt);
  assert.equal(told(at - 60_000), true, "a page open when it happened");
  // Someone offline then, with changes of their own waiting, didn't have the message on their page before this rule either
  // (seen in a browser). Where the room does hand them the restore on coming back, its time is after their asking.
  assert.equal(told(0), true, "a page drawn from the copy on this device, which may be older than the restore");
  assert.equal(told(at + 1), false, "a page opened after it, however long the room keeps the change");
  assert.equal(told(at - 60_000, { ...restore, data: { action: "undo" } }), false, "somebody's undo");
  assert.equal(told(at - 60_000, { type: "onNodeAdded", data: {}, timestamp: at }), false);
  assert.equal(told(at, { ...restore, timestamp: undefined }), true, "a change without a time is told rather than left out");
  assert.equal(restoredSays(restore), "An earlier version of this slate was restored.");
  const canvas = readFileSync(new URL("../web/app/imports/ui/pages/Canvas.jsx", import.meta.url), "utf8");
  assert.match(canvas, /restoredSince\(pkg, askedAt\.current\)\) \{\s*setGlobalMessage\(\{[^\n]*text: restoredSays\(pkg\) \}\)/);
  assert.match(canvas, /if \(!asEmbed && restoredSince\(pkg, askedAt\.current\)\) \{\s*setGlobalMessage\(/);
  // asked for before the server answers, so a restore made while it answers is told too
  assert.match(canvas, /askedAt\.current = Date\.now\(\)\s*let getSlate = await startWait\('open'/);
  assert.match(canvas, /askedAt\.current = 0\s*await loadSlate\(kept\.slateBase, false, false, true\)/);
});

test("notes that were removed are put back: a teammate reads just that, not that the slate is an earlier version now", async () => {
  const sent = [];
  const engine = { nodes: { allNodes: [] }, ownStep: (draw) => draw(), invoker: { onSlateReplaced() {} }, broadcast: (type, data) => sent.push({ type, data, timestamp: 2 }) };
  await replaceInOwnStep(engine, { nodes: [note("a", "Back")] }, "restored", [], { notesBack: true });
  await replaceInOwnStep(engine, { nodes: [note("a", "Then")] }, "restored", [], {});
  assert.deepEqual(sent.map((pkg) => [restoredSince(pkg, 1), restoredSays(pkg)]), [[true, "Notes that were removed are back on this slate."], [true, "An earlier version of this slate was restored."]]);
  const panel = readFileSync(new URL("../web/app/imports/ui/components/slate/SlateSnapshots.jsx", import.meta.url), "utf8");
  assert.match(panel, /await restore\(\(\) => docOf\(version\), emptiedOne \? \{ notesBack: true \} : \{\}\)/);
  // counted as the list arrives, not at every drawing of the panel; one with nothing left in it can't be pressed
  assert.equal(panel.split("countOf(").length - 1, 2, "for the list, and once more at the press");
  assert.match(panel, /setCounts\(countsOf\(allSnaps, cardsOn\(getSnaps\.cards \?\? \[\]\)\)\)/);
  assert.match(panel, /aria-disabled=\{nothingIn\(ssnap\) \|\| undefined\}/);
});
