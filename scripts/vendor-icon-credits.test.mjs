// The icon credit legend (follow-up to the vendor icon packs): a vendor icon placed by hand (the
// style bar's picker, or apply_shape) brings the slate's credit legend note, as Living architecture's
// legend does: made once a slate, brought up to date when a new set appears, never duplicated, and
// left deleted once a person deletes it; the slate's settings panel lists the credits all the same.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { CREDIT_NOTE_ID, cleanRecord, creditLegend, creditLines, creditOperations, vendorPacksOn } from "../web/app/imports/api/common/vendor-icons/legend.mjs";
import { createShapeService } from "../web/app/server/shapes/shape-service.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";

const appRequire = createRequire(new URL("../web/app/package.json", import.meta.url));
const { applyPlanToJSON } = appRequire("slateboxjs/operations");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const note = (id, extra = {}) => ({ options: { id, xPos: 100, yPos: 100, width: 200, height: 100, text: id, ...extra }, relationships: { associations: [] } });
const iconNote = (id, src) => note(id, { image: src, photo: { url: src, width: 100, height: 100 } });
const S3 = "/sbimages/icons/aws-icons/simple-storage-service.png";
const POD = "/sbimages/icons/kubernetes-icons/pod.svg";

test("the sets a slate shows, and one credit line each with its license address and trademark notice", () => {
  assert.deepEqual(vendorPacksOn([note("a"), iconNote("b", POD), iconNote("c", S3), note("d", { image: "https://example.com/x.png" })]), ["kubernetes-icons", "aws-icons"]);
  const [k8s, aws] = creditLines(["aws-icons", "kubernetes-icons"]);
  assert.match(aws, /AWS Architecture Icon, © Amazon Web Services.*License: https:\/\/creativecommons\.org\/licenses\/by-nd\/2\.0\/\. Amazon Web Services, AWS and the names of AWS services are trademarks of Amazon\.com, Inc\. or its affiliates\.$/);
  assert.match(k8s, /License: https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/\. Kubernetes is a registered trademark of The Linux Foundation\.$/);
});

test("made once, brought up to date for a new set, never duplicated, left deleted", () => {
  const nodes = [note("a"), iconNote("b", S3)];
  // First icon: the legend is made beside the notes.
  const first = creditLegend({ nodes, record: null, add: ["aws-icons"] });
  assert.equal(first.kind, "add");
  // under the notes, at their left edge (arrival-friction-2: beside the top it lay under the minimap)
  assert.equal(first.box.x, 100, "at the notes' left edge");
  assert.ok(first.box.y >= 200 + 40, "under the notes");
  assert.deepEqual(first.record, { created: true, deleted: false, sets: ["aws-icons"] });
  let slate = applyPlanToJSON({ options: { id: "s" }, nodes }, { message: "x", operations: creditOperations(first) }, { requireMatches: true }).slate;
  const legend = () => slate.nodes.filter((n) => n.options.id === CREDIT_NOTE_ID);
  assert.equal(legend().length, 1);
  assert.match(legend()[0].options.text, /^Icon credits\n.*CC BY-ND 2\.0/);
  // The same set again: nothing to do, and never a second note.
  const again = creditLegend({ nodes: slate.nodes, record: first.record, add: ["aws-icons"] });
  assert.equal(again.kind, "none");
  assert.deepEqual(creditOperations(again), []);
  // A new set: the same note, its words brought up to date.
  const more = creditLegend({ nodes: slate.nodes, record: first.record, add: ["kubernetes-icons"] });
  assert.equal(more.kind, "update");
  assert.deepEqual(more.record.sets, ["kubernetes-icons", "aws-icons"]);
  slate = applyPlanToJSON(slate, { message: "x", operations: creditOperations(more) }, { requireMatches: true }).slate;
  assert.equal(legend().length, 1);
  assert.match(legend()[0].options.text, /Kubernetes Icons Set[\s\S]*AWS Architecture Icon/);
  // It is a locked credit: a person unlocks it, then deletes it, and it stays deleted, whatever comes next.
  assert.equal(legend()[0].options.isLocked, true);
  slate = applyPlanToJSON(slate, { message: "x", operations: [{ kind: "update_nodes", target: { ids: [CREDIT_NOTE_ID] }, changes: { locked: false } }, { kind: "delete_nodes", target: { ids: [CREDIT_NOTE_ID] } }] }, { requireMatches: true }).slate;
  const gone = creditLegend({ nodes: slate.nodes, record: more.record, add: ["azure-icons"] });
  assert.equal(gone.kind, "none");
  assert.equal(gone.record.deleted, true);
  assert.equal(creditLegend({ nodes: slate.nodes, record: gone.record, add: ["gcp-icons"] }).kind, "none");
  // A copied slate (the note, no record): kept, not made twice.
  assert.equal(creditLegend({ nodes: [...nodes, note(CREDIT_NOTE_ID, { text: first.text })], record: null, add: ["aws-icons"] }).kind, "none");
  // No vendor icon at all: no legend.
  assert.equal(creditLegend({ nodes: [note("a")], record: null }).kind, "none");
  assert.deepEqual(cleanRecord({ created: 1, sets: ["aws-icons", "evil"] }), { created: true, deleted: false, sets: ["aws-icons"] });
});

test("apply_shape: the legend comes in the same save, is updated for a new set, and stays deleted", async (t) => {
  const world = makeExecWorld();
  t.after(() => world.close());
  const empty = { find: () => { const c = { sort: () => c, limit: () => c, toArray: async () => [] }; return c; }, findOne: async () => null, countDocuments: async () => 0 };
  world.deps.shapes = createShapeService({ shapes: empty, newId: () => "x", request: async () => ({}), run: (fn) => fn() });
  world.deps.loadUser = async (id) => ({ _id: id, orgId: null });
  world.deps.photoAllowed = () => false;
  const records = new Map();
  world.deps.iconCredits = { get: async (id) => records.get(id) ?? null, set: async (id, r) => { records.set(id, r); } };
  const principal = await world.principalFor(["slates:read", "slates:write"]);
  const legends = () => world.slate("demo").nodes.filter((n) => n.options.id === CREDIT_NOTE_ID);

  await world.registry.run(principal, "shapes.apply", { shareId: "demo", ids: ["welcome"], shape: "pack:aws-icons/simple-storage-service" });
  assert.equal(legends().length, 1);
  assert.match(legends()[0].options.text, /AWS Architecture Icon/);
  const revision = world.slate("demo").revision;
  await world.registry.run(principal, "shapes.apply", { shareId: "demo", ids: ["welcome"], shape: "pack:aws-icons/lambda" });
  assert.equal(legends().length, 1, "the same set: no second legend");
  assert.equal(world.slate("demo").revision, revision + 1, "one save each");
  await world.registry.run(principal, "shapes.apply", { shareId: "demo", ids: ["welcome"], shape: "pack:gcp-icons/cloud-run" });
  assert.equal(legends().length, 1);
  assert.match(legends()[0].options.text, /Google Cloud product icon/);
  assert.match(legends()[0].options.text, /AWS Architecture Icon/);
  // It is a locked credit (arrival-small-fixes.test.mjs): a person unlocks and deletes the legend, and the next icon
  // does not bring it back.
  assert.equal(legends()[0].options.isLocked, true);
  await world.registry.run(principal, "slates.applyOperations", { shareId: "demo", expectedRevision: world.slate("demo").revision, plan: { message: "delete", operations: [{ kind: "update_nodes", target: { ids: [CREDIT_NOTE_ID] }, changes: { locked: false } }, { kind: "delete_nodes", target: { ids: [CREDIT_NOTE_ID] } }] } });
  assert.equal(legends().length, 0);
  await world.registry.run(principal, "shapes.apply", { shareId: "demo", ids: ["welcome"], shape: "pack:azure-icons/storage-accounts" });
  assert.equal(legends().length, 0, "left deleted");
  assert.equal([...records.values()][0].deleted, true);
});

test("the picker and the settings panel: one helper, the server's record, the credits listed", () => {
  const bar = read("web/app/imports/ui/components/stylebar/NoteBar.jsx");
  assert.match(bar, /noteIconCredit\(slate, e\.pack\)/);
  const helper = read("web/app/imports/ui/components/stylebar/iconCredits.js");
  assert.match(helper, /Meteor\.callAsync\('iconCredits\.get'/);
  assert.match(helper, /Meteor\.callAsync\('iconCredits\.set'/);
  assert.match(helper, /creditLegend\(\{ nodes, record, add: \[pack\] \}\)/);
  assert.match(helper, /type: 'onNodeAdded'/);
  assert.match(helper, /type: 'onNodeTextChanged'/);
  const server = read("web/app/server/vendor-icon-credits.js");
  assert.match(server, /'iconCredits\.get'/);
  assert.match(server, /canEdit/, "only a person who may edit the slate");
  assert.match(read("web/app/server/actions/mount.js"), /iconCredits: iconCreditStore/);
  const panel = read("web/app/imports/ui/components/slate/SlateSettings.jsx");
  assert.match(panel, /<IconCredits slate=\{slate\} \/>/);
  const credits = read("web/app/imports/ui/components/slate/IconCredits.jsx");
  assert.match(credits, /creditLines\(packs\)/);
  assert.doesNotMatch(credits + helper, /defaultProps|\sref="/);
});
