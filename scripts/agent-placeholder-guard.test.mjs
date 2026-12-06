// A drawing the agent drafted with notes that say nothing (launch check 2026-12-05: on the ?ref=hn launch slate, 1 of 3
// "Architecture diagram of our SaaS ..." asks came back as five notes that all said "placeholder"). Such a draft is
// sent back once with what to write instead; a second one is the usual failure, not a preview, and both are counted
// on the call's own record (rejected(code, final)). Each test here failed before the guard.
import assert from "node:assert/strict";
import { test } from "node:test";
import { placeholderDrawing, placeholderText, placeholderWhy } from "../web/app/imports/api/common/draft-placeholders.mjs";
import { chatUnavailableWords } from "../web/app/imports/api/common/chat-words.mjs";
import { renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { createCanvasConversation, sessionPrincipal } from "../web/app/server/exec/conversation.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";

const nodes = (...texts) => texts.map((text) => ({ options: { text } }));
const ASK = "Architecture diagram of our SaaS: web app, API, database, queue, workers";

test("placeholder notes are read as saying nothing", () => {
  for (const text of ["placeholder", "Placeholder", "TBD", "Node 1", "Text", "Lorem ipsum dolor sit amet", "Goal 1", "Goal 2", "Step B",
    "Phase two", "Your text here", "New note", "", "<p>&nbsp;</p>", "Item 3", "N/A", "Service A", "Untitled", "Node"])
    assert.equal(placeholderText(text), true, JSON.stringify(text));
  for (const text of ["Web app", "API", "Postgres", "Job queue", "Workers", "Step 1: sign up", "Q1", "Goal: ship the beta", "Phase 1 discovery",
    "Redis cache", "A", "7", "Other", "Sprint 2"])
    assert.equal(placeholderText(text), false, JSON.stringify(text));
  // words the person asked for are theirs
  assert.equal(placeholderText("TBD", "add a note saying tbd"), false);
});

test("a drawing is judged on most of its new notes, and a real one passes", () => {
  // the launch check's drawing: a title and five placeholders
  const verdict = placeholderDrawing(nodes("SaaS Architecture", "placeholder", "placeholder", "placeholder", "placeholder", "placeholder"), { message: ASK });
  assert.deepEqual(verdict, { notes: 6, junk: 5, examples: ["placeholder"] });
  assert.match(placeholderWhy(verdict), /5 of its 6 notes are placeholders .*"placeholder".*Write the real names, specific to the request/);
  assert.ok(placeholderDrawing(nodes("Goals", "Goal 1", "Goal 2", "Goal 3")));
  assert.ok(placeholderDrawing(nodes("Node 1", "Node 2", "Text", "Lorem ipsum")));
  // one text on most notes
  assert.ok(placeholderDrawing(nodes("Service", "Service", "Service", "Service", "API")));
  // real drawings, and drawings that are only mostly real
  assert.equal(placeholderDrawing(nodes("Web app", "API", "Postgres", "Job queue", "Workers"), { message: ASK }), null);
  assert.equal(placeholderDrawing(nodes("Load balancer", "Worker", "Worker", "Worker", "API", "Postgres"), { message: ASK }), null);
  assert.equal(placeholderDrawing(nodes("Web app", "API", "TBD", "Postgres")), null);
  // a drawing with no words at all, and a title over five empty boxes (TEST sample 2026-12-05, 2 of 10 asks)
  assert.deepEqual(placeholderDrawing(nodes("", "", "<p></p>")), { notes: 3, junk: 3, examples: ["(empty)"] });
  assert.deepEqual(placeholderDrawing(nodes("SaaS Architecture", "", "", "", "", ""), { message: ASK }), { notes: 6, junk: 5, examples: ["(empty)"] });
  // fewer than three notes are not judged; pictures, videos, ink and icons grouped on a note have no words to judge
  assert.equal(placeholderDrawing(nodes("TBD", "placeholder")), null);
  const icon = (groupId) => ({ options: { text: "", groupId } });
  assert.equal(placeholderDrawing([...nodes("Web app", "API", "Postgres"), icon("a"), icon("b"), icon("c"), { options: { text: "", image: "x.png", photo: {} } }]), null);
  // the architecture runs that passed on TEST: real names, their icons and a few empty notes beside them
  assert.equal(placeholderDrawing(nodes("SaaS Architecture", "Web App Client", "API", "Database", "Queue", "Workers", "", "", "", ""), { message: ASK }), null);
  // printable pieces numbered 1 to 9 under a title, a few left blank (the freeform-pieces fixture's drawing)
  assert.equal(placeholderDrawing(nodes("Printable kit", "Print at 100%", "The kit", ...Array.from({ length: 9 }, (_, i) => String(i + 1)), "", "", "")), null);
  assert.equal(placeholderDrawing(null), null);
});

// canvas effort A/B 2026-12-05 (h1-mm3, "Mind map for planning a team offsite"): a title over two texts stacked nine times
// each passed, because only the most repeated text was counted (9 of 19 is under two thirds). Failed before the fix.
test("every text repeated three times or more counts, not only the most repeated one", () => {
  const offsite = nodes("Team Offsite Planning", ...Array(9).fill("Goals & Outcomes"), ...Array(9).fill("What success looks like"));
  const verdict = placeholderDrawing(offsite, { message: "Mind map for planning a team offsite" });
  assert.equal(verdict?.notes, 19);
  assert.equal(verdict?.junk, 18);
  assert.deepEqual(verdict?.examples, ["Goals & Outcomes", "What success looks like"]);
  // three texts stacked three times each under a title
  assert.ok(placeholderDrawing(nodes("Plan", "A b", "A b", "A b", "C d", "C d", "C d", "E f", "E f", "E f")));
  // a real drawing with a few repeats still passes: yes/no branches of a flowchart, three workers
  assert.equal(placeholderDrawing(nodes("Signup", "Enter email", "Valid?", "Yes", "No", "Verify email", "Verified?", "Yes", "No",
    "Reset password?", "Yes", "No", "Send reset link", "Set new password", "Done")), null);
  assert.equal(placeholderDrawing(nodes("Load balancer", "Worker", "Worker", "Worker", "API", "Postgres", "Queue")), null);
});

// review of fix/hn-slate-routing (2026-12-05): a comparison grid's cells are one-word values that repeat ("Yes", "No"). With
// every repeated text counted, "AWS vs GCP vs Azure" as a feature grid (3 heads, 6 rows, 18 cells) read as 18 of 27 junk.
test("a comparison grid of yes/no cells is not junk, while repeated phrases still are", () => {
  const cells = ["Yes", "No", "Yes", "Yes", "No", "Yes", "No", "Yes", "Yes", "Yes", "No", "No", "Yes", "Yes", "No", "Yes", "No", "Yes"];
  const grid = nodes("AWS", "GCP", "Azure", "Free tier", "Managed Postgres", "Serverless GPUs", "EU regions", "Startup credits", "Spot pricing", ...cells);
  assert.equal(placeholderDrawing(grid, { message: "AWS vs GCP vs Azure for a small startup" }), null);
  // the most repeated text still counts whatever its length: a title over one word stacked
  assert.ok(placeholderDrawing(nodes("Plan", "Goal", "Goal", "Goal", "Goal", "Goal")));
});

test("the failure the person reads says what happened and what to try", () => {
  const words = chatUnavailableWords({ reason: "placeholder" });
  assert.match(words, /only placeholder notes/);
  assert.match(words, /nothing was added/);
});

// The conversation, on the real runner -------------------------------------------------------
const fast = { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000, killGraceMs: 2000 };
const REQ = "A".repeat(17);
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
const PLACEHOLDERS = ["SaaS Architecture", "placeholder", "placeholder", "placeholder", "placeholder", "placeholder"];
const REAL = ["SaaS Architecture", "Web app", "API", "Postgres", "Job queue", "Workers"];

test("a placeholder drawing is drafted again once, with the real names asked for, and the real one is previewed", async (t) => {
  const s = setUp(t, [draw(PLACEHOLDERS), draw(REAL)]);
  const preview = await s.ask();
  assert.equal(s.asked(), 2);
  assert.match(s.seen.prompts[1], /5 of its 6 notes are placeholders/);
  assert.match(s.seen.prompts[1], /Write the real names, specific to the request/);
  assert.deepEqual(preview.labels, REAL);
  assert.deepEqual(preview.canvas.nodes.map((node) => node.options.text), REAL);
  assert.deepEqual(s.seen.rejected, [{ code: "placeholderDraft", final: false }]);
});

test("a second placeholder drawing is the usual failure, never a preview, and both are counted", async (t) => {
  const s = setUp(t, [draw(PLACEHOLDERS), draw(["Goals", "Goal 1", "Goal 2", "Goal 3"]), draw(REAL)]);
  await assert.rejects(s.ask(), (error) => error.reason === "placeholder" && !error.said);
  assert.equal(s.asked(), 2, "no third draft");
  assert.deepEqual(s.seen.rejected, [{ code: "placeholderDraft", final: false }, { code: "placeholderDraft", final: true }]);
});

test("a real drawing is previewed at once and nothing is counted", async (t) => {
  const s = setUp(t, [draw(REAL)]);
  const preview = await s.ask();
  assert.equal(s.asked(), 1);
  assert.deepEqual(preview.labels, REAL);
  assert.deepEqual(s.seen.rejected, []);
});
