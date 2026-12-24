// The technical shape packs (gap build W2.5): cloud, Kubernetes, UML, ERD, BPMN and sequence.
//   - every pack outline is a shape a note can store (slateboxjs/shapes prepareShape), ids are unique;
//   - search finds shapes by name and by AWS, Azure or Google Cloud service name, from word starts;
//   - the cloud pack is Living architecture's own roles: the same outlines and the same icons;
//   - the licence file lists every source, and the sets waiting on a sign-off;
//   - the shape service resolves pack:<pack>/<key> and pack names, puts rows at the top left, and
//     its icon search answers from the packs first (with no Noun Project key too);
//   - agents reach the packs through list_shapes (pack), apply_shape and search_icons;
//   - a note drawn from a pack goes back to Mermaid as the shape it stands for;
//   - the style bar offers the packs, with search, and no dead control.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { PACK_IDS, SHAPE_PACKS, listPacks, packMermaidShape, packShape, packShapesNamed, searchPackShapes } from "../web/app/imports/api/common/shape-packs.mjs";
import { OUTLINES, ROLE_LOOKS, SERVICE_ROLES, roleIcon, roleShape } from "../web/app/imports/api/common/architecture/roles.mjs";
import { ROLE_ICONS } from "../web/app/imports/api/common/architecture/role-icons.mjs";
import { createShapeService, packOut, shapePlan } from "../web/app/server/shapes/shape-service.mjs";
import { slateToMermaid } from "../web/app/imports/api/common/mermaid/index.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";

const appRequire = createRequire(new URL("../web/app/package.json", import.meta.url));
const { prepareShape } = appRequire("slateboxjs/shapes");
const ada = { userId: "ada", teamId: "team1" };
const all = SHAPE_PACKS.flatMap((p) => p.shapes);

function memory() {
  const docs = [];
  const matches = (doc, sel) => Object.entries(sel).every(([k, v]) => {
    if (k === "$and") return v.every((s) => matches(doc, s));
    if (k === "$or") return v.some((s) => matches(doc, s));
    if (v && typeof v === "object" && "$regex" in v) return new RegExp(v.$regex, v.$options).test(doc[k] ?? "");
    return (doc[k] ?? null) === v; // null finds a field that is missing too, as in MongoDB
  });
  return {
    docs,
    async insertOne(doc) { docs.push(structuredClone(doc)); },
    async findOne(sel) { const d = docs.find((x) => matches(x, sel)); return d ? structuredClone(d) : null; },
    find(sel) {
      let rows = docs.filter((x) => matches(x, sel));
      const cursor = { sort: () => cursor, limit: (n) => { rows = rows.slice(0, n); return cursor; }, toArray: async () => structuredClone(rows) };
      return cursor;
    },
    async updateOne(sel, update) { const d = docs.find((x) => matches(x, sel)); if (d) Object.assign(d, update.$set || {}); },
    async countDocuments(sel) { return docs.filter((x) => matches(x, sel)).length; },
  };
}
const service = (extra = {}) => createShapeService({ shapes: memory(), newId: () => "lib1", request: async () => ({}), run: (fn) => fn(), ...extra });

test("the six packs: every outline is one a note can store, with a unique id", () => {
  assert.deepEqual(PACK_IDS, ["cloud", "kubernetes", "uml", "erd", "bpmn", "sequence"]);
  assert.equal(new Set(all.map((s) => s.id)).size, all.length, "ids are unique");
  for (const s of all) {
    assert.match(s.id, /^pack:[a-z]+\/[a-z-]+$/);
    assert.equal(packShape(s.id), s);
    const prepared = prepareShape({ name: s.name, d: s.d, fillRule: s.fillRule });
    assert.ok(prepared.ok, `${s.id}: ${prepared.message}`);
    assert.ok(prepared.shape.aspect > 0);
    assert.ok(["shape", "icon"].includes(s.kind));
  }
  for (const p of listPacks()) assert.ok(p.count >= 7, `${p.id} has a real palette`);
  // The parts the plan names are there.
  for (const id of ["pack:uml/class", "pack:uml/actor", "pack:erd/entity", "pack:erd/table", "pack:bpmn/exclusive", "pack:bpmn/start", "pack:sequence/lifeline", "pack:sequence/activation", "pack:kubernetes/pod", "pack:kubernetes/service", "pack:cloud/function", "pack:cloud/database"])
    assert.ok(packShape(id), id);
  assert.equal(packShape("pack:uml/nope"), null);
  assert.equal(packShape(42), null);
});

test("search: by name, by a vendor's service name, from word starts, and within one pack", () => {
  const first = (q, opts) => searchPackShapes(q, opts)[0]?.id;
  assert.equal(first("lambda"), "pack:cloud/function");
  assert.equal(first("Azure Functions"), "pack:cloud/function");
  assert.equal(first("cosmos db"), "pack:cloud/database");
  assert.equal(first("s3"), "pack:cloud/objectstore");
  assert.equal(first("pub/sub"), "pack:cloud/stream");
  assert.equal(first("lifeline"), "pack:sequence/lifeline");
  assert.equal(first("pod"), "pack:kubernetes/pod");
  // "entity" is not found inside "identity platform" (the sign-in role's words).
  assert.ok(!searchPackShapes("entity").some((s) => s.id === "pack:cloud/auth"));
  assert.equal(first("entity"), "pack:erd/entity");
  // A shape comes before its icon.
  assert.deepEqual(searchPackShapes("dynamodb").map((s) => s.kind), ["shape", "icon"]);
  // Within one pack, and every shape of a pack with no words.
  assert.deepEqual(searchPackShapes("actor", { pack: "sequence" }).map((s) => s.id), ["pack:sequence/actor"]);
  assert.equal(searchPackShapes("", { pack: "bpmn" }).length, SHAPE_PACKS.find((p) => p.id === "bpmn").shapes.length);
  assert.deepEqual(searchPackShapes("zzzz"), []);
  assert.deepEqual(packShapesNamed("lifeline").map((s) => s.id), ["pack:sequence/lifeline"]);
});

test("the cloud pack is Living architecture's roles: the same outlines and the same icons", () => {
  const cloud = SHAPE_PACKS.find((p) => p.id === "cloud").shapes;
  for (const role of SERVICE_ROLES) {
    const shape = cloud.find((s) => s.key === role);
    assert.ok(shape, role);
    assert.equal(shape.name, ROLE_LOOKS[role].label);
    const own = roleShape(role);
    if (typeof own === "object") assert.equal(shape.d, own.d, `${role}: the recipe's outline`);
    const icon = roleIcon(role);
    const packIcon = cloud.find((s) => s.key === `${role}-icon`);
    assert.equal(packIcon.d, icon.d, `${role}: the recipe's icon`);
    assert.equal(packIcon.kind, "icon");
    assert.deepEqual(packIcon.credit, icon.credit);
  }
  assert.equal(cloud.find((s) => s.key === "database").d, OUTLINES.cylinder);
});

test("licences: every icon is a public-domain Noun Project icon with its credit, and THIRD_PARTY.md says so", async () => {
  const iconDs = new Set(Object.values(ROLE_ICONS).map((i) => i.d));
  for (const s of all.filter((x) => x.kind === "icon")) {
    assert.ok(iconDs.has(s.d), `${s.id} comes from role-icons.mjs`);
    assert.match(s.credit.text, / from Noun Project$/);
    assert.match(s.credit.url, /^https:\/\/thenounproject\.com\//);
  }
  // Outlines are never icons in disguise: an outline with a credit would be someone else's work.
  for (const s of all.filter((x) => x.kind === "shape")) assert.equal(s.credit, undefined, s.id);
  const notice = await readFile(new URL("../THIRD_PARTY.md", import.meta.url), "utf8");
  assert.match(notice, /shape-packs\.mjs/);
  assert.match(notice, /Public domain \(CC0\)/);
  // The vendor sets: Azure and Kubernetes carried (vendor-icons.test.mjs), AWS and Google Cloud not.
  for (const held of ["AWS Architecture Icons", "Azure Architecture Icons", "Google Cloud product icons", "Kubernetes Icons Set"]) assert.match(notice, new RegExp(held));
  const source = await readFile(new URL("../web/app/imports/api/common/shape-packs.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /https?:\/\/(?!thenounproject)/, "no outline fetched from anywhere");
});

test("the service: pack ids and pack names resolve to a stored outline; the library's own name comes first", async () => {
  const shapes = service();
  const cls = await shapes.resolve(ada, "pack:uml/class");
  assert.equal(cls.pack, "pack:uml/class");
  assert.equal(cls.libraryId, null);
  assert.equal(cls.rows, true);
  assert.equal(cls.custom.name, "Class");
  assert.equal(cls.custom.ref, undefined, "a pack shape is not a library entry");
  assert.equal(cls.custom.aspect, 1.25);
  const byName = await shapes.resolve(ada, "lifeline");
  assert.equal(byName.pack, "pack:sequence/lifeline");
  await assert.rejects(shapes.resolve(ada, "pack:uml/dragon"), { code: "not_found" });
  assert.deepEqual(await shapes.resolve(ada, "ellipse"), { builtin: "ellipse" }, "built-ins first");
  // A shape of the same name in the person's library wins over the pack's.
  const saved = await shapes.library.save(ada, { name: "Lifeline", d: "M0 0H40V100H0Z" });
  assert.equal((await shapes.resolve(ada, "Lifeline")).libraryId, saved.id);

  const plan = shapePlan(cls, ["a"], { nodes: [{ options: { id: "a", width: 200 } }] });
  assert.deepEqual(plan.operations[0].changes, { shape: { name: "Class", d: cls.custom.d, fillRule: "nonzero" }, height: 160, textXAlign: "left", textYAlign: "top" });
  const pod = shapePlan(await shapes.resolve(ada, "pack:kubernetes/pod"), ["a"], { nodes: [] });
  assert.equal(pod.operations[0].changes.textXAlign, undefined, "only shapes with rows move the words");

  const listed = shapes.packs({ pack: "erd" });
  assert.equal(listed.shapes.length, SHAPE_PACKS.find((p) => p.id === "erd").shapes.length);
  assert.deepEqual(Object.keys(listed.shapes[0]).sort(), ["aspect", "d", "fillRule", "id", "kind", "name", "pack", "rows", "textBox"]);
  assert.throws(() => shapes.packs({ pack: "visio" }), { code: "invalid_request" });
  // The vendor icons (vendor-icons.test.mjs) answer too: AWS Lambda's own icon first, then the outlines.
  const lambda = shapes.packs({ q: "lambda" }).shapes;
  assert.equal(lambda[0].id, "pack:aws-icons/lambda");
  assert.deepEqual(lambda.filter((s) => s.kind !== "picture").map((s) => s.id), ["pack:cloud/function", "pack:cloud/function-icon"]);
});

test("icon search covers the packs: first, with no key needed; nothing found and no key still says not set up", async () => {
  const bare = service();
  // (rabbitmq: no vendor icon, so only the outline packs answer)
  const found = await bare.icons.search(ada, { q: "rabbitmq" });
  assert.deepEqual(found.icons.map((i) => i.id), ["pack:cloud/queue", "pack:cloud/queue-icon"]);
  assert.equal(found.icons[1].credit.text, ROLE_ICONS.inbox.credit.text);
  await assert.rejects(bare.icons.search(ada, { q: "songbird" }), { code: "icons_not_set_up", status: 503 });
  await assert.rejects(bare.icons.search(null, { q: "kinesis" }), { code: "sign_in" });
  // With a key: the packs' matches, then The Noun Project's, within the limit; page 2 is Noun only.
  const calls = [];
  const noun = { configured: true, search: async (who, input) => { calls.push(input); return { icons: [{ iconId: "9", name: "stream", d: "M0 0H10V10H0Z" }], hasMore: true, cached: false, credit: { text: "Icons from Noun Project", url: "https://thenounproject.com" } }; } };
  const keyed = service({ icons: noun });
  const both = await keyed.icons.search(ada, { q: "rabbitmq", limit: 3 });
  assert.deepEqual(both.icons.map((i) => i.id ?? i.iconId), ["pack:cloud/queue", "pack:cloud/queue-icon", "9"]);
  assert.equal(both.hasMore, true);
  const later = await keyed.icons.search(ada, { q: "rabbitmq", page: 2 });
  assert.deepEqual(later.icons.map((i) => i.iconId), ["9"]);
  assert.equal(calls.length, 2);
});

test("agents: list_shapes with a pack, search_icons, and apply_shape with a pack shape in one save", async (t) => {
  const world = makeExecWorld();
  t.after(() => world.close());
  world.deps.shapes = service();
  world.deps.loadUser = async (id) => ({ _id: id, orgId: null });
  const principal = await world.principalFor(["slates:read", "slates:write"]);

  const list = await world.registry.run(principal, "shapes.list", { pack: "sequence" });
  const listed = (list.body ?? list).shapes;
  assert.ok(listed.some((s) => s.id === "pack:sequence/lifeline" && s.pack === "sequence" && s.d));
  const everything = await world.registry.run(principal, "shapes.list", { pack: "all", q: "gateway" });
  assert.ok((everything.body ?? everything).shapes.length >= 3);
  await assert.rejects(world.registry.run(principal, "shapes.list", { pack: "visio" }), (e) => e.status === 400);

  const icons = await world.registry.run(principal, "shapes.searchIcons", { q: "cloud run" });
  const runs = (icons.body ?? icons).icons.map((i) => i.id);
  assert.equal(runs[0], "pack:gcp-icons/cloud-run", "Google's own Cloud Run icon first");
  assert.ok(runs.includes("pack:cloud/service"), "then the neutral outline");

  const before = world.slate("demo").revision ?? 0;
  const applied = await world.registry.run(principal, "shapes.apply", { shareId: "demo", ids: ["welcome"], shape: "pack:erd/table" });
  const body = applied.body ?? applied;
  assert.equal(body.ok, true);
  assert.deepEqual(body.shape, { name: "Table", id: null, pack: "pack:erd/table" });
  assert.equal(body.revision, before + 1);
  const note = world.slate("demo").nodes.find((n) => n.options.id === "welcome").options;
  assert.equal(note.shape, "custom");
  assert.equal(note.shapeRef.name, "Table");
  assert.equal(note.textXAlign, "left");
  assert.equal(note.textYAlign, "top");
  assert.equal(note.height, note.width, "a table is square");

  const action = world.registry.get("shapes.list");
  assert.equal(action.readOnly, true);
  assert.equal(world.registry.get("shapes.apply").idempotency, "optional");
});

test("Mermaid: a note drawn from a pack goes back as the shape it stands for", () => {
  assert.equal(packMermaidShape("Decision"), "diamond");
  assert.equal(packMermaidShape("Data store"), "cylinder");
  assert.equal(packMermaidShape("Start event"), "circle");
  assert.equal(packMermaidShape("Service"), null, "a box in one pack, a badge in another");
  assert.equal(packMermaidShape("database"), null, "Living architecture's icon notes keep their icon's name");
  const shape = (name) => {
    const entry = packShapesNamed(name)[0];
    return { shape: "custom", shapeRef: { name: entry.name }, vectorPath: packOut(entry).d };
  };
  const slate = {
    nodes: [
      { options: { id: "a", text: "Order placed", xPos: 0, yPos: 0, width: 80, height: 80, ...shape("Start event") } },
      { options: { id: "b", text: "In stock?", xPos: 200, yPos: 0, width: 100, height: 100, ...shape("Exclusive gateway") } },
      { options: { id: "c", text: "Orders", xPos: 400, yPos: 0, width: 100, height: 100, ...shape("Data store") } },
    ],
    associations: [],
  };
  const text = slateToMermaid(slate, { format: "flowchart" }).mermaid;
  assert.match(text, /\(\("Order placed"\)\)|\(\(Order placed\)\)/);
  assert.match(text, /\{"In stock\?"\}|\{In stock\?\}/);
  assert.match(text, /\[\("Orders"\)\]|\[\(Orders\)\]/);
});

test("the style bar offers the packs, searchable, each tile putting its outline on the notes", async () => {
  const source = await readFile(new URL("../web/app/imports/ui/components/stylebar/NoteBar.jsx", import.meta.url), "utf8");
  assert.match(source, /function PackShapes\(\{ onPack, onPicture \}\)/);
  assert.match(source, /searchPackShapes\(words/);
  assert.match(source, /aria-label="Find a technical shape"/);
  assert.match(source, /onPack=\{packShape\}/g);
  assert.equal(source.match(/onPack=\{packShape\}/g).length, 2, "the panel and the phone sheet");
  assert.match(source, /customShapePackage\(\{ name, d, fillRule, aspect, textBox \}, o\)/, "no library id: a pack shape is kept by its name");
  assert.match(source, /alignPackage\(\{ x: 'left', y: 'top' \}\)/);
  // The custom shape pane's search answers pack shapes first: they go on the notes without a
  // library entry, and their tiles have ids of their own.
  const pane = await readFile(new URL("../web/app/imports/ui/components/shapes/ShapeMaker.jsx", import.meta.url), "utf8");
  assert.match(pane, /if \(shape\.pack\) \{\n\s+await onApply\(\{ name: shape\.name, d: shape\.d, fillRule: shape\.fillRule, aspect: shape\.aspect, textBox: shape\.textBox \}\)/);
  assert.match(pane, /key=\{icon\.iconId \?\? icon\.id\}/);
});
