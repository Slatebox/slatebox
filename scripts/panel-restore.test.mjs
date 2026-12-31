// Restore in the Versions panel (ui/components/slate/SlateSnapshots.jsx) is the server's to do (restore-by-person.test.mjs). And a
// whole slate a page does draw itself (a style, changes made offline) is one step of its person's own, told to the room.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { replaceInOwnStep, restoredSince } from "../web/app/imports/api/client/replaceSlate.mjs";
import { protectedOptions } from "../web/app/imports/api/common/protected-options.mjs";
import { protectedOptions as neverSaved } from "../web/app/server/methods/native-slate-save.mjs";

const note = (id, text) => ({ options: { id, text } });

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
  for (const path of ["ui/components/PresentSlate.jsx", "ui/components/slate/SlateStyle.jsx", "api/client/offlineCanvas.js"]) {
    assert.match(read(path), /replaceInOwnStep\(/, path);
    assert.doesNotMatch(read(path), /broadcast\?\.\('onSlateReplaced'/, path);
  }
  assert.equal(read("api/client/offlineCanvas.js").match(/'offline-changes', takenAway\(key\)\)/g).length, 2);
  // and what a saved run took away here
  assert.match(read("ui/pages/Canvas.jsx"), /<SlateOperationListener [^\n]*onRun=\{\(added, removed, reworded, placed\) => \{ storedNotes\.current\?\.ran\(added, removed\); tookAway\(id, removed, slate\.current\); keptWords\(reworded, slate\.current\); placedAgain\(id, placed, slate\.current\) \}\}/);
  // what counts as stored is what the server handed over, before what waited here is laid on it
  assert.match(read("ui/pages/Canvas.jsx"), /storedNotes\.current = isNew \? null : handedOver\(slateBase\)\n[^\n]*\n\s*const waiting = drawWaiting\(/);
  assert.match(read("api/client/offlineCanvas.js"), /export const tookAway = \(key, ids, slate\) => \{\n  ids\.forEach\(id => placeOf\(key\)\.took\.add\(id\)\)/);
  // also from the room, where this page put it back
  assert.match(read("api/client/offlineCanvas.js"), /putBackOf\(live\?\.collabMap\?\.entries\?\.\(\) \?\? \[\], ids, live\?\.getClientID\?\.\(\)\)\.forEach\(id => live\.writeToRoom\(\{ type: 'onNodeDeleted', data: \{ id \} \}, `gone:\$\{id\}`\)\)/);
});

test("both lists of versions ask the server, one at a time, and say when a version can't be restored", () => {
  assert.equal(protectedOptions, neverSaved, "one list");
  const read = (path) => readFileSync(new URL("../web/app/imports/ui/" + path, import.meta.url), "utf8");
  const panel = read("components/slate/SlateSnapshots.jsx");
  assert.match(panel, /door\.current\(async \(\) => \{\s*const json = await read\(\)[\s\S]*await putBack\(slate, \{/); // (restoreDoor: restore-by-person.test.mjs)
  // asked once; without returnServerResultPromise Meteor's applyAsync answers nothing at all
  assert.match(panel, /applyAsync\('versions\.putBack', \[[^\n]*\], \{ noRetry: true, returnServerResultPromise: true \}\)/);
  // the page draws no version of its own accord: what the room is sent of one would go past the server
  assert.doesNotMatch(panel, /replaceInOwnStep|broadcast/);
  assert.match(panel, /onRestore=\{restore\}/);
  // by the project's link they came with, as the slate's other calls
  assert.match(panel, /applyAsync\('versions\.putBack', \[input, projectKey \? \{ projectKey \} : \{\}\]/);
  assert.match(panel, /getSnapshots,[\s\S]{0,200}\.\.\.\(projectKey && \{ projectKey \}\)/);
  // someone who may only edit sees the list once there is something in it for them
  assert.match(panel, /const recent = board \? manage && \(emptied \|\| totalSnaps > 0\) : manage \|\| totalSnaps > 0 \|\| words\.length > 0\n/);
  // nobody restores by a slip: a press in the list opens the version large, and only the button there restores it
  assert.equal(panel.match(/restoreRecent\(/g).length, 1);
  assert.match(panel, /onRestore=\{nothingIn\(look\) \? null : \(\) => \{ restoreRecent\(look\) \}\}/);
  assert.match(panel, /onClick=\{\(\) => toLook\(ssnap\)\}/);
  assert.match(panel, /onClick=\{\(event\) => \{ if \(!isSlip\(\{ detail: event\.detail, ms: [^\n]*\)\) onRestore\(\) \}\}[^\n]*>Restore this version</);
  const signed = read("components/slate/SignedOffVersions.jsx");
  // a failed one leaves the list where it is, to try again; its security properties are the server's part
  assert.match(signed, /await onRestore\(\{ attestationId: id \}, async \(\) => restorableSlate\(\(await Meteor\.callAsync\('attestations\.content'[\s\S]*catch \(error\) \{\s*setFailed\(error\.reason \|\| error\.message\)\s*\} finally/);
  assert.doesNotMatch(signed, /callAsync\('attestations\.restoreSecurity'/);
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
  const canvas = readFileSync(new URL("../web/app/imports/ui/pages/Canvas.jsx", import.meta.url), "utf8");
  assert.match(canvas, /if \(!asEmbed && restoredSince\(pkg, askedAt\.current\)\) \{\s*setGlobalMessage\(/);
  // asked for before the server answers, so a restore made while it answers is told too
  assert.match(canvas, /askedAt\.current = Date\.now\(\)\s*let getSlate = await startWait\('open'/);
  assert.match(canvas, /askedAt\.current = 0\s*await loadSlate\(kept\.slateBase, false, false, true\)/);
});
