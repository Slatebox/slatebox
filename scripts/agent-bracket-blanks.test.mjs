// Bracketed blanks in a drawing the agent drafted (c19 PROD walk 2026-12-06, v2.13.6: "Make a product roadmap for next
// year with four quarters" came back as 25 notes like "Owners: Product [Name] • Engineering [Name]", "[Metric 1]",
// "[Theme: describe the focus]"). The words around a blank say something, so the placeholder guard passed them. Now such
// a draft is sent back once with what to write instead, and when the next one still leaves blanks, each is said in
// plain words in what the preview shows and Keep saves. The prompt says it too (exec.chat.system). Each test failed
// before this guard.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bracketBlanks, bracketDrawing, bracketWhy, unbracketText } from "../web/app/imports/api/common/draft-placeholders.mjs";
import { promptText } from "../web/app/server/ai-control/prompts/index.mjs";
import { renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { createCanvasConversation, sessionPrincipal } from "../web/app/server/exec/conversation.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";

const ASK = "Make a product roadmap for next year with four quarters";
const BRACKET = /\[[^\]\n]*\p{L}{2,}[^\]\n]*\](?!\()/u;

test("a blank in square brackets is found; checkboxes, footnotes, links, elisions and the person's own words are not blanks", () => {
  assert.deepEqual(bracketBlanks("Owners: Product [Name] • Engineering [Name] | Success metrics: [Metric 1]"), ["[Name]", "[Name]", "[Metric 1]"]);
  assert.deepEqual(bracketBlanks("Year goal: [One sentence — what will be true by the end of Q4?]"), ["[One sentence — what will be true by the end of Q4?]"]);
  assert.deepEqual(bracketBlanks("<p>Q3 theme</p><p>[Theme: describe the focus]</p>"), ["[Theme: describe the focus]"]);
  assert.deepEqual(bracketBlanks("- [ ] ship it [1] [x] see [docs](https://example.com) […] [...] [sic] [0, 1] [2-4]"), []);
  assert.deepEqual(bracketBlanks("Call it [Project Falcon]", "name the project [Project Falcon]"), [], "the person's own bracketed words are theirs");
});

test("a drawing with blanks is judged, and the agent is told to write real content instead", () => {
  const notes = (...texts) => texts.map((text) => ({ options: { text } }));
  assert.equal(bracketDrawing(notes("Q1: discovery", "Q2: beta", "Q3: launch", "Q4: scale")), null);
  const verdict = bracketDrawing(notes("Product roadmap", "Owners: Product [Name] • Design [Name]", "Q1\n• [Milestone 1]\n• [Milestone 2]", "Q2: beta"));
  assert.deepEqual(verdict, { notes: 2, blanks: 4, examples: ["[Name]", "[Milestone 1]", "[Milestone 2]"] });
  assert.match(bracketWhy(verdict), /2 of its notes leave bracketed blanks .*"\[Name\]".*never a blank in square brackets/);
});

test("each blank is rewritten in plain words: a question kept, a slot said to be open, an example used, other words unbracketed", () => {
  assert.equal(unbracketText("Year goal: [One sentence — what will be true by the end of Q4?]"), "Year goal: What will be true by the end of Q4?");
  assert.equal(unbracketText("Owners: Product [Name] • Engineering [Name]"), "Owners: Product Name to be decided • Engineering Name to be decided");
  assert.equal(unbracketText("Success metrics: [Metric 1] • [Metric 2]"), "Success metrics: Metric to be decided • Metric to be decided");
  assert.equal(unbracketText("Q3 THEME\n[Theme: describe the focus]"), "Q3 THEME\nTheme to be decided");
  assert.equal(unbracketText("• [Feature or launch 1]\n• [Mitigation / owner]"), "• Feature or launch to be decided\n• Mitigation / owner to be decided");
  assert.equal(unbracketText("[Your team name here]"), "Team name to be decided");
  assert.equal(unbracketText("Target: [e.g. 20% more sign-ups]"), "Target: 20% more sign-ups");
  assert.equal(unbracketText("→ [Foundation / platform milestone]"), "→ Foundation / platform milestone");
  assert.equal(unbracketText("- [ ] review [1]"), "- [ ] review [1]", "not blanks: unchanged");
});

test("the canvas conversation's instructions say never to leave bracketed blanks", () => {
  const system = promptText("exec.chat.system", { rules: "", shareId: "demo", hasDeclarations: false, declarations: "", infographics: false });
  assert.match(system, /never leave a blank in square brackets/i);
});

// The conversation, on the real runner -------------------------------------------------------
const fast = { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000, killGraceMs: 2000 };
const REQ = "B".repeat(17);
const draw = (texts) => `return await slatebox.slates.applyOperations({shareId:"demo", expectedRevision:0, plan:{message:"Drew it", operations:[${
  texts.map((text) => `{kind:"add_nodes", count:1, shape:"rectangle", text:${JSON.stringify(text)}}`).join(",")}]}})`;
function setUp(t, answers) {
  const world = makeExecWorld({ limits: fast });
  t.after(() => world.close());
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec);
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool });
  const seen = { prompts: [], rejected: [] };
  let asked = 0;
  const model = async ({ prompts }) => {
    seen.prompts.push(prompts.at(-1).content);
    const code = answers[asked++];
    if (!code) return { abort: true };
    return { toolCall: { name: "exec", arguments: { intent: "Draw", code } }, rejected: (code, final) => { seen.rejected.push({ code, final }); } };
  };
  const ask = () => conversation.preview({ principal: sessionPrincipal("owner", "conn-1"), shareId: "demo", board: structuredClone(world.slate("demo")), message: ASK, id: REQ, useAI: true, model });
  return { seen, ask, asked: () => asked };
}
const BLANKS = ["Product roadmap: next year", "Owners: Product [Name] • Engineering [Name]", "Q1\n• [Milestone 1]\n• [Milestone 2]",
  "Q2 theme\n[Theme: describe the focus]", "Q3: public launch", "Q4: scale to three regions"];
const REAL = ["Product roadmap: next year", "Owners: Product Maya • Engineering Sam", "Q1\n• Customer interviews\n• Pricing test",
  "Q2 theme\nOnboarding that sticks", "Q3: public launch", "Q4: scale to three regions"];

test("a drawing with bracketed blanks is drafted again once, and the real one is previewed", async (t) => {
  const s = setUp(t, [draw(BLANKS), draw(REAL)]);
  const preview = await s.ask();
  assert.equal(s.asked(), 2);
  assert.match(s.seen.prompts[1], /leave bracketed blanks for the person to fill in/);
  assert.deepEqual(preview.canvas.nodes.map((node) => node.options.text), REAL);
  assert.deepEqual(s.seen.rejected, [{ code: "placeholderDraft", final: false }]);
});

test("a second draft with blanks is previewed with them said in plain words, and Keep saves the same words", async (t) => {
  const s = setUp(t, [draw(BLANKS), draw(BLANKS), draw(REAL)]);
  const preview = await s.ask();
  assert.equal(s.asked(), 2, "no third draft");
  const shown = preview.canvas.nodes.map((node) => node.options.text);
  assert.equal(shown.length, BLANKS.length);
  for (const text of shown) assert.doesNotMatch(text, BRACKET, text);
  assert.ok(shown.includes("Owners: Product Name to be decided • Engineering Name to be decided"));
  assert.ok(shown.includes("Q2 theme\nTheme to be decided"));
  // what Keep saves: the same plan, its words unbracketed
  const kept = preview.writes.flatMap((write) => write.input.plan.operations.map((op) => op.text)).filter(Boolean);
  for (const text of kept) assert.doesNotMatch(text, BRACKET, text);
  assert.deepEqual(s.seen.rejected, [{ code: "placeholderDraft", final: false }, { code: "placeholderDraft", final: true }]);
});

// A smart component the agent drafts (componentDraftCheck): its cards and lanes the same -----------------------------
const roadmapDraft = (cardLabels) => ({
  version: 1, title: "Product roadmap: next year",
  lanes: [{ id: "q1", label: "Q1" }, { id: "q2", label: "Q2" }, { id: "q3", label: "Q3" }, { id: "q4", label: "Q4" }],
  cards: cardLabels.map((label, index) => ({ id: `c${index}`, label, laneId: ["q1", "q2", "q3", "q4"][index % 4] })),
  rules: [{ kind: "one-step" }],
});
const BOARD_BLANKS = ["Owner: [Name]", "[Milestone 1]", "[Feature or launch 2]", "Customer interviews", "Pricing test", "[Theme: describe the focus]"];
const BOARD_REAL = ["Customer interviews", "Pricing test", "Onboarding revamp", "Public launch", "Partner program", "Three new regions"];

test("a drafted board with bracketed blanks is asked again, and the board built from a last draft with blanks says them in plain words", async () => {
  const { componentDraftCheck, componentTool, parseComponentDraft } = await import("../web/app/server/methods/workshop-component-draft.mjs");
  const tool = componentTool();
  const asked = componentDraftCheck({ name: tool.name, arguments: roadmapDraft(BOARD_BLANKS) }, { tool, message: ASK });
  assert.ok(asked, "a board with bracketed blanks is asked again");
  assert.equal(asked.code, "weakComponentDraft");
  assert.match(asked.retryPrompt, /“Owner: \[Name\]”|“\[Name\]”/);
  assert.match(asked.retryPrompt, /never a bracketed blank/);
  assert.equal(componentDraftCheck({ name: tool.name, arguments: roadmapDraft(BOARD_REAL) }, { tool, message: ASK }), null);
  // the last resort: whatever a draft still leaves, the board made of it shows plain words
  const workshop = parseComponentDraft(roadmapDraft(BOARD_BLANKS));
  const labels = workshop.cards.map((card) => card.label);
  for (const label of labels) assert.doesNotMatch(label, BRACKET, label);
  assert.ok(labels.includes("Owner: Name to be decided"), labels.join(" | "));
});
