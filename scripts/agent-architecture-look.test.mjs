// An architecture the agent draws: notes naming cloud services get their role's shape and the
// vendor's icon, the other parts their role's shape and icon, never plain rectangles
// (web/app/imports/api/common/architecture-look.mjs). Pure: no engine, no server.
import assert from "node:assert/strict";
import { test } from "node:test";
import { architecturePlan, cloudServiceOf, dressPlan, iconIdFor, iconOperations, providerNamed, roleOfLabel } from "../web/app/imports/api/common/architecture-look.mjs";
import { roleIcon, roleShape } from "../web/app/imports/api/common/architecture/roles.mjs";
import { CREDIT_NOTE_ID } from "../web/app/imports/api/common/vendor-icons/legend.mjs";
import { DEFAULT_FONT, intersects, textArea, textBox } from "../web/app/imports/api/common/architecture/geometry.mjs";

const AWS_REQUEST = "Draw an AWS architecture with API Gateway, Lambda, DynamoDB and S3";
const note = (id, text, extra = {}) => ({ kind: "add_nodes", count: 1, ids: [id], text, shape: "rectangle", ...extra });
const planOf = (...texts) => ({ message: "Drew it.", operations: texts.map((t, i) => note(`n${i}`, t, { x: i * 300, y: 0 })) });
// What the engine's applier answers for a plan's new notes: each where it says, at its size.
const placesOf = (plan) => plan.operations.filter((op) => op.kind === "add_nodes").map((op) => ({ options: { id: op.ids[0], xPos: op.x ?? 0, yPos: op.y ?? 0, width: op.width ?? 180, height: op.height ?? 110, text: op.text ?? "" } }));

test("a cloud service named in a note's words is that service: whole words, the longer name, the drawing's provider for a generic one", () => {
  assert.equal(cloudServiceOf("Lambda").service.name, "AWS Lambda");
  assert.equal(cloudServiceOf("DynamoDB").service.role, "database");
  assert.equal(cloudServiceOf("S3").service.role, "objectstore");
  assert.equal(cloudServiceOf("Amazon API Gateway").service.icon, "aws-icons/api-gateway");
  assert.equal(cloudServiceOf("Orders table (Cosmos DB)").service.provider, "azure");
  assert.equal(cloudServiceOf("Pub/Sub").service.provider, "gcp");
  assert.equal(cloudServiceOf("Azure Load Balancer").service.name, "Load Balancer", "the longer, branded name wins");
  assert.equal(cloudServiceOf("Load balancer", "aws").service.name, "Elastic Load Balancing");
  assert.equal(cloudServiceOf("PostgreSQL", "aws"), null, "a generic name never picks another vendor's product");
  assert.equal(cloudServiceOf("PostgreSQL", "azure").service.name, "Azure Database for PostgreSQL");
  assert.equal(cloudServiceOf("Review"), null);
  assert.equal(cloudServiceOf("lambdas3"), null, "whole words only");
  assert.equal(providerNamed(AWS_REQUEST), "aws");
  assert.equal(providerNamed("move it from AWS to Azure"), null, "two providers name none");
});

test("parts with no vendor are read by their role; plain steps are not", () => {
  assert.equal(roleOfLabel("Users"), "actor");
  assert.equal(roleOfLabel("Redis"), "cache");
  assert.equal(roleOfLabel("Orders API"), "service");
  assert.equal(roleOfLabel("Email worker"), "worker");
  assert.equal(roleOfLabel("Postgres"), "database");
  assert.equal(roleOfLabel("Review"), null);
  assert.equal(roleOfLabel("Ship it"), null);
});

test("an AWS architecture's notes take their role shapes, colors and the AWS icons, never plain rectangles", () => {
  const plan = planOf("Users", "API Gateway", "Lambda", "DynamoDB", "S3");
  const { plan: dressed, dressed: notes, provider } = dressPlan(plan, { request: AWS_REQUEST });
  assert.equal(provider, "aws");
  assert.deepEqual(notes.map((n) => [n.id, n.role, n.vendor]), [
    ["n0", "actor", null],
    ["n1", "gateway", "pack:aws-icons/api-gateway"],
    ["n2", "function", "pack:aws-icons/lambda"],
    ["n3", "database", "pack:aws-icons/dynamo-db"],
    ["n4", "objectstore", "pack:aws-icons/simple-storage-service"],
  ]);
  const ops = dressed.operations;
  assert.deepEqual(ops.map((op) => op.shape), ["actor", "gateway", "function", "database", "objectstore"].map(roleShape));
  for (const op of ops) {
    assert.notEqual(op.shape, "rectangle");
    assert.equal(op.style.borderWidth, 2);
    assert.equal(op.style.textYAlign, "middle", "words centred, under the icon's own band (textOffset once the icon is placed)");
    assert.equal(op.style.groupId, op.ids[0], "grouped with its icon");
    assert.ok(op.width > 0 && op.height > 0, "a note with no size takes its role's");
  }
  assert.equal(ops[3].style.borderColor, "#16a34a", "a database's colors");
  assert.equal(plan.operations[0].shape, "rectangle", "the plan given is not changed");
});

test("a request that names no provider still reads two named services as an architecture; a generic name follows them", () => {
  const { dressed } = dressPlan(planOf("Front Door", "App Service", "Cosmos DB", "Web app"), { request: "draw how our product is hosted" });
  assert.deepEqual(dressed.map((d) => d.vendor), ["pack:azure-icons/front-door-and-cdn-profiles", "pack:azure-icons/app-services", "pack:azure-icons/azure-cosmos-db", "pack:azure-icons/app-services"]);
  const one = dressPlan(planOf("Lambda", "Review"), { request: AWS_REQUEST });
  assert.deepEqual(one.dressed.map((d) => d.id), ["n0"], "one service in an architecture request");
  const roles = dressPlan(planOf("Users", "Orders API", "Postgres", "Redis"), { request: "draw our system architecture" });
  assert.deepEqual(roles.dressed.map((d) => [d.role, d.vendor]), [["actor", null], ["service", null], ["database", null], ["cache", null]]);
});

test("a drawing that is not an architecture comes back as it was", () => {
  for (const [plan, request] of [
    [planOf("Intake", "Review", "Ship it"), "draw our hiring flow"],
    [planOf("Web app", "Review"), "draw our launch steps"],
    [planOf("Lambda", "Review"), "a flow for greek letters"],
    [planOf("Users", "Review"), "draw our system architecture"],
  ]) {
    const out = dressPlan(plan, { request });
    assert.equal(out.plan, plan);
    assert.deepEqual(out.dressed, []);
  }
});

test("a note the model gave a shape of its own, a photo or several notes at once is left as written", () => {
  const plan = { operations: [note("a", "Lambda", { shape: "diamond" }), note("b", "S3"), note("c", "DynamoDB"), { kind: "add_nodes", count: 2, ids: ["d", "e"], text: "SQS", shape: "rectangle" }] };
  const { plan: dressed, dressed: notes } = dressPlan(plan, { request: AWS_REQUEST });
  assert.deepEqual(notes.map((n) => n.id), ["b", "c"]);
  assert.equal(dressed.operations[0].shape, "diamond");
  assert.equal(dressed.operations[3].shape, "rectangle");
});

test("each dressed note gets its icon on top, clear of its words: a vendor icon as its picture, a role icon as its outline", () => {
  const { plan, dressed } = dressPlan(planOf("Users", "Lambda"), { request: AWS_REQUEST });
  const places = new Map(placesOf(plan).map((n) => [n.options.id, { x: n.options.xPos, y: n.options.yPos, width: n.options.width, height: n.options.height, text: n.options.text }]));
  const { operations, packs } = iconOperations(dressed, places);
  assert.deepEqual(packs, ["aws-icons"]);
  assert.deepEqual(operations.map((op) => op.ids[0]), [iconIdFor("n0"), iconIdFor("n1")]);
  const [users, lambda] = operations;
  assert.equal(users.photo, undefined);
  assert.equal(users.shape.name, "group", "the Noun Project outline");
  assert.equal(users.style.groupId, "n0");
  assert.deepEqual(lambda.photo, { url: "/sbimages/icons/aws-icons/lambda.png", width: 100, height: 100, alt: "Lambda" });
  assert.equal(lambda.shape, undefined, "a photo note takes no shape");
  assert.equal(lambda.text, undefined, "nor text");
  assert.equal(lambda.style.groupId, "n1");
  const box = places.get("n1");
  assert.ok(lambda.x >= box.x && lambda.x + lambda.width <= box.x + box.width, "inside its note");
  assert.ok(lambda.y >= box.y && lambda.y + lambda.height <= box.y + box.height - 24, "above its words");
  assert.deepEqual(iconOperations(dressed, places, { room: 1 }).operations.length, 1, "no more than the plan has room for");
});

test("architecturePlan adds the icons where the applier puts the notes, and the icon credit legend once", () => {
  const plan = planOf("API Gateway", "Lambda", "DynamoDB", "S3");
  const out = architecturePlan(plan, { request: AWS_REQUEST, nodes: [], apply: placesOf });
  const ids = out.plan.operations.map((op) => op.ids?.[0]);
  assert.deepEqual(ids, ["n0", "n1", "n2", "n3", "n0-icon", "n1-icon", "n2-icon", "n3-icon", CREDIT_NOTE_ID]);
  const legend = out.plan.operations.at(-1);
  assert.match(legend.text, /AWS/);
  assert.match(legend.text, /creativecommons\.org/);
  // under the drawing at its left edge, clear of the minimap's corner (arrival-small-fixes.test.mjs), small and locked
  const drawn = placesOf({ operations: out.plan.operations.slice(0, -1) }).map((n) => n.options);
  assert.equal(legend.x, Math.min(...drawn.map((o) => o.xPos)), "at the drawing's left edge");
  assert.ok(legend.y >= Math.max(...drawn.map((o) => o.yPos + o.height)) + 40, "under the drawing");
  assert.equal(legend.style.locked, true);
  assert.deepEqual(out.record.sets, ["aws-icons"]);
  // A person deleted the legend: it is not made again.
  const deleted = architecturePlan(plan, { request: AWS_REQUEST, apply: placesOf, record: { created: true, deleted: true, sets: ["aws-icons"] } });
  assert.ok(!deleted.plan.operations.some((op) => op.ids?.[0] === CREDIT_NOTE_ID));
  // The applier refuses the plan: dressed, no icons, to be refused as written.
  const refused = architecturePlan(plan, { request: AWS_REQUEST, apply: () => { throw new Error("no"); } });
  assert.equal(refused.plan.operations.length, 4);
  // Not an architecture: the very plan given.
  const flow = planOf("Intake", "Review");
  assert.equal(architecturePlan(flow, { request: "our flow", apply: placesOf }).plan, flow);
  // Within the engine's 50 operations a plan.
  const big = planOf(...Array.from({ length: 30 }, (_, i) => (i % 2 ? `Lambda ${i}` : `S3 ${i}`)));
  assert.ok(architecturePlan(big, { request: AWS_REQUEST, apply: placesOf }).plan.operations.length <= 50);
});

// c19 walk (PROD v2.13.6, 2026-12-06): "Draw the architecture of a mobile app with a backend: ..." drew the padlock
// on "Auth service" and the gateway arrow on "API gateway": the words sat at the bottom of the shape's text box and
// the icon was placed as if they sat at the note's bottom. Now each icon has a band of its own above its centred
// words, in the shape's own text box, and the note is made big enough for both.
test("a plan read again (given room, or a note added to it) keeps every part as it was dressed, and its credit legend is still recorded", () => {
  const apply = (plan) => placesOf(plan).map((node, i) => ({ options: { ...node.options, ...(plan.operations.filter((op) => op.kind === "add_nodes")[i].photo && { image: plan.operations.filter((op) => op.kind === "add_nodes")[i].photo.url }) } }));
  const plan = planOf("API Gateway", "EC2", "Orders service", "Mail worker", "S3"), once = architecturePlan(plan, { request: AWS_REQUEST, apply });
  assert.ok(once.plan.operations.slice(0, 5).every((op) => op.style.textOffset.y > 0), "every part's words stand below its icon");
  const more = note("more", "Bring chairs", { shape: "stickynote", x: 0, y: 900 }), again = architecturePlan({ ...once.plan, operations: [...once.plan.operations, more] }, { request: AWS_REQUEST, apply });
  assert.deepEqual(again.plan.operations, [...once.plan.operations, more]);
  assert.deepEqual(again.record, once.record);
  assert.equal(again.record.created, true);
});

test("no icon sits on its note's words: the mobile app architecture from /new, whatever size the model gave", () => {
  const MOBILE = "Draw the architecture of a mobile app with a backend: iOS and Android clients, API gateway, auth service, payments service, database and push notifications";
  const texts = [
    "iOS client\n(user client)", "Android client\n(user client)", "API gateway\n(service — single entry point for client requests)",
    "Auth service\n(service — sign-in and token verification)", "Payments service\n(service — payment processing)",
    "Database\n(data store — app data and user accounts)", "Push notifications\n(service — sends alerts to devices)",
  ];
  for (const sized of [{}, { width: 200, height: 90 }, { width: 160, height: 120 }]) {
    const plan = { message: "Drew it.", operations: texts.map((t, i) => note(`n${i}`, t, { x: (i % 4) * 400, y: Math.floor(i / 4) * 400, ...sized })) };
    const out = architecturePlan(plan, { request: MOBILE, nodes: [], apply: placesOf });
    const notes = new Map(out.plan.operations.filter((op) => /^n\d$/.test(op.ids?.[0] ?? "")).map((op) => [op.ids[0], op]));
    const icons = out.plan.operations.filter((op) => /-icon$/.test(op.ids?.[0] ?? ""));
    for (const icon of icons) {
      const op = notes.get(icon.style.groupId);
      const box = { x: op.x, y: op.y, width: op.width, height: op.height };
      const fontSize = Number(op.style.fontSize) || DEFAULT_FONT;
      const words = textBox(box, op.text, fontSize, op.style.textYAlign || "middle", op.shape, "center", op.style.textOffset?.y || 0);
      const { place } = textArea(box, op.shape);
      const spot = { x: icon.x, y: icon.y, width: icon.width, height: icon.height };
      assert.ok(!intersects(spot, words), `${JSON.stringify(sized)} ${op.text.split("\n")[0]}: icon ${JSON.stringify(spot)} on words ${JSON.stringify(words)}`);
      assert.ok(spot.y >= box.y && spot.y + spot.height <= words.y, `${op.text.split("\n")[0]}: the icon is above the words`);
      assert.ok(words.y >= place.y && words.y + words.height <= place.y + place.height + 0.01, `${op.text.split("\n")[0]}: the words fit the shape's text box`);
      assert.ok(spot.width >= 20 && spot.height >= 20, "a readable icon");
    }
    // every part it reads a role for gets its icon, its note made big enough ("Push notifications" names no role)
    assert.equal(icons.length, texts.length - 1, `every dressed part gets its icon (${icons.length})`);
    assert.equal(notes.get("n6").style?.groupId, undefined);
  }
});

// "Diagram of a web shop: browser, web server, database, payment service" (TEST, 2026-12-30): the words never say "architecture", and the browser stayed a
// plain box; a sentence naming a database was drawn as one long cylinder. The owner's rule: shapes and icons by role in every technical drawing.
const joined = (...texts) => ({ message: "Drew it.", operations: [...planOf(...texts).operations, ...texts.slice(1).map((_, i) => ({ kind: "connect_nodes", from: { ids: [`n${i}`] }, to: { ids: [`n${i + 1}`] } }))] });
test("three different technical parts joined by lines are dressed whatever the request calls the drawing, in the person's language too", () => {
  for (const [texts, roles, request] of [
    [["L2 — Browser\nWhere they shop", "Web server", "Database", "Payment service"], ["frontend", "server", "database", "external"], "Diagram of a web shop: browser, web server, database, payment service"],
    [["Router", "Home server", "Laptop backup", "File storage"], ["gateway", "server", null, "objectstore"], "Draw my home network"],
    [["Kunde", "Browser", "Webserver", "Datenbank"], ["actor", "frontend", "server", "database"], "Zeichne unseren Webshop"],
    [["Navegador", "Servidor", "Base de datos"], ["frontend", "server", "database"], "Dibuja nuestra tienda"],
  ]) {
    const { dressed } = dressPlan(joined(...texts), { request });
    assert.deepEqual(texts.map((_, i) => dressed.find((d) => d.id === `n${i}`)?.role ?? null), roles, request);
    for (const { role } of dressed) assert.ok(roleIcon(role), `${role} has an icon`);
  }
});
test("everyday drawings stay as they were, and a sentence that names a part is no part", () => {
  for (const texts of [["Phone", "Email", "Visit"], ["Customers", "Order", "Kitchen", "Table"], ["Browser", "Database", "Review"], ["Website", "Flyer", "Social posts", "Email"], ["Website", "Server", "Queue at the door", "Kitchen"]]) {
    assert.deepEqual(dressPlan(joined(...texts), { request: "draw how we work" }).dressed, [], texts.join());
  }
  assert.deepEqual(dressPlan(planOf("Browser", "Server", "Database"), { request: "words on cards" }).dressed, [], "no lines, no drawing of how it works");
  assert.equal(roleOfLabel("Shopper logs in, browser asks the database for products"), null);
  assert.equal(roleOfLabel("PostgreSQL database for orders, users and stock"), "database");
  assert.equal(roleOfLabel("The API service that reads all of the orders"), "service");
});
