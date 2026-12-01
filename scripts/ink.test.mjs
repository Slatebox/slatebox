// Freehand ink (gap build W3.3): a pen or highlighter stroke is a note whose outline is the stroke.
// People draw with the canvas's Pen (engine startInkTool); agents get the same through the one write:
//   - edit_slate / slates.applyOperations: add_nodes ink {points, tool?, color?, size?} draws a stroke,
//     tidy_ink {target, ids?} turns pen strokes that look like a box, oval, triangle, diamond or
//     straight line into that shape (handwriting and highlighter strokes stay as they are);
//   - get_slate / slates.get: every note reads ink (tool, color, size and points where it is drawn now),
//     null for any other note.
// The MCP typed tools are generated from the same contract, so edit_slate's schema carries both.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { makeExecWorld } from "./exec-test-world.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { buildClientManifest, renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { EDIT_PLAN_DESCRIPTION } from "../web/app/server/mcp/directory.mjs";
import { INK_COLORS, INK_SIZES, INK_TOOL_NAMES, inkDefaults, inkToolLabel, tidyInkMessage } from "../web/app/imports/ui/components/ink/ink-choices.mjs";

const status = (promise) => promise.then((r) => r.status, (e) => e.status);
const box = (x, y, w, h, per = 12) => {
  const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const points = [];
  corners.forEach((c, i) => {
    const n = corners[(i + 1) % 4];
    for (let k = 0; k < per; k += 1) points.push([c[0] + ((n[0] - c[0]) * k) / per + (k % 3) - 1, c[1] + ((n[1] - c[1]) * k) / per]);
  });
  points.push([x + 3, y + 2]);
  return points;
};
const scribble = Array.from({ length: 60 }, (_, k) => [600 + k * 4, 400 + Math.sin(k / 2) * 25]);

test("an agent draws strokes with edit_slate and reads them back with get_slate", async (t) => {
  const w = makeExecWorld();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const plan = { message: "Sketched it.", operations: [
    { kind: "add_nodes", count: 1, ids: ["box"], ink: { points: box(100, 100, 220, 140), color: "#2050c0" } },
    { kind: "add_nodes", count: 1, ids: ["word"], ink: { points: scribble } },
    { kind: "add_nodes", count: 1, ids: ["mark"], ink: { points: [[100, 400], [400, 400]], tool: "highlighter", color: "#ffd400" } },
  ] };
  const saved = await w.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: w.slate("demo").revision ?? 0, plan });
  // This world keeps no suggestions store, so an agent's edit is saved (with one, it is a suggestion first, as any edit).
  assert.ok([200, 201].includes(saved.status), String(saved.status));
  const read = await w.registry.run(agent, "slates.get", { shareId: "demo", ids: "box,word,mark" });
  const notes = Object.fromEntries((read.body?.nodes ?? read.nodes ?? []).map((n) => [n.id, n]));
  assert.deepEqual(Object.keys(notes).sort(), ["box", "mark", "word"]);
  assert.equal(notes.box.ink.tool, "pen");
  assert.equal(notes.box.ink.color, "#2050c0");
  assert.equal(notes.box.shape, "custom");
  assert.equal(notes.box.ink.points.length > 20, true);
  assert.deepEqual(notes.mark.ink.points.map(([x, y]) => [Math.round(x), Math.round(y)]), [[100, 400], [400, 400]]);
  assert.equal(notes.mark.ink.tool, "highlighter");
  const plain = await w.registry.run(agent, "slates.get", { shareId: "demo", ids: "welcome" });
  assert.equal((plain.body?.nodes ?? plain.nodes)[0].ink, null);

  // tidy_ink: the box becomes a rectangle note; the scribble and the highlighter stay.
  const tidy = await w.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: w.slate("demo").revision ?? 0,
    plan: { message: "Tidied the ink.", operations: [{ kind: "tidy_ink", target: { all: true }, ids: ["box2"] }] } });
  assert.equal(tidy.status, saved.status);
  const after = await w.registry.run(agent, "slates.get", { shareId: "demo" });
  const byId = Object.fromEntries((after.body?.nodes ?? after.nodes).map((n) => [n.id, n]));
  assert.equal(byId.box, undefined);
  assert.equal(byId.box2.shape, "rectangle");
  assert.equal(byId.box2.borderColor, "#2050c0");
  assert.equal(byId.box2.ink, null);
  assert.ok(byId.word.ink);
  assert.ok(byId.mark.ink);
});

test("a stroke's points are checked like any write: a bad stroke is refused and nothing is saved", async (t) => {
  const w = makeExecWorld();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const before = JSON.stringify(w.slate("demo").nodes);
  const edit = (ink, extra = {}) => w.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: w.slate("demo").revision ?? 0,
    plan: { message: "x", operations: [{ kind: "add_nodes", count: 1, ink, ...extra }] } });
  await assert.rejects(edit({ points: [] }), (e) => e.code === "invalid_operation_plan" && /ink points/.test(e.message));
  await assert.rejects(edit({ points: [[0, 0]], color: "red" }), (e) => /ink color/.test(e.message));
  await assert.rejects(edit({ points: [[0, 0]] }, { text: "x" }), (e) => /ink stroke, so it takes no text/.test(e.message));
  // Reading a slate takes no write scope, and drawing needs one.
  const reader = await w.principalFor(["slates:read"]);
  assert.equal(await status(w.registry.run(reader, "slates.applyOperations", { shareId: "demo", expectedRevision: 0,
    plan: { message: "x", operations: [{ kind: "add_nodes", count: 1, ink: { points: [[0, 0]] } }] } })), 403);
  assert.equal(JSON.stringify(w.slate("demo").nodes), before);
});

test("MCP parity: edit_slate's plan (its full type in describe) takes ink and tidy_ink, and says it draws ink", () => {
  const manifest = buildClientManifest(createAppRegistry());
  const tools = renderExecTool(manifest);
  const edit = tools.typed.find((tool) => tool.name === "edit_slate");
  assert.match(edit.description, /draw or tidy freehand ink/);
  // The typed tool points to describe for the plan; describe gives the client's CanvasPlan type.
  assert.match(edit.inputSchema.properties.plan.description, /describe/);
  assert.match(manifest.types.CanvasPlan, /ink\?: \{/);
  assert.match(manifest.types.CanvasPlan, /"tidy_ink"/);
  assert.match(manifest.types.CanvasPlan, /one freehand stroke/);
  // The directory profile (no describe) says it in the plan's own words.
  assert.match(EDIT_PLAN_DESCRIPTION, /ink \{points/);
  assert.match(EDIT_PLAN_DESCRIPTION, /tidy_ink/);
  const contract = JSON.parse(readFileSync(new URL("../web/app/server/actions/generated/contract.json", import.meta.url), "utf8"));
  assert.match(JSON.stringify(contract), /one freehand stroke/);
});

test("the Pen's choices: tools, colors and sizes, and what Tidy ink says", () => {
  assert.ok(INK_COLORS.length >= 5);
  for (const color of INK_COLORS) assert.match(color.value, /^#[0-9a-f]{6}$/);
  assert.deepEqual(INK_SIZES.pen.map((s) => s.value), [2, 4, 8]);
  assert.deepEqual(INK_SIZES.highlighter.map((s) => s.value), [12, 18, 28]);
  assert.equal(inkToolLabel("pen"), "Pen");
  assert.equal(inkToolLabel("highlighter"), "Highlighter");
  assert.equal(inkToolLabel("eraser"), "Eraser");
  assert.deepEqual(INK_TOOL_NAMES, ["pen", "highlighter", "eraser"]);
  // Each tool starts at its medium size, the highlighter in yellow; the eraser has no color or size.
  assert.deepEqual(inkDefaults("pen"), { tool: "pen", color: "#1f2937", size: 4 });
  assert.deepEqual(inkDefaults("highlighter"), { tool: "highlighter", color: "#facc15", size: 18 });
  assert.deepEqual(inkDefaults("eraser"), { tool: "eraser" });
  for (const color of INK_COLORS) assert.ok(INK_COLORS.filter((c) => c.value === color.value).length === 1);
  assert.equal(tidyInkMessage(0), "Nothing to tidy: no stroke looks like a box, oval, triangle, diamond or straight line.");
  assert.equal(tidyInkMessage(1), "Tidied 1 stroke into a shape.");
  assert.equal(tidyInkMessage(3), "Tidied 3 strokes into shapes.");
});
