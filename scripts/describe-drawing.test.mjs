// Describe a drawing (slateboxjs/draw in the app): the words that ask for one, the metered request behind it, what comes
// back checked as hostile, the actions agents and exec use, and the chat's preview, pick and Keep. No model is asked: a
// stand-in answers with drawings from scripts/fixtures/drawings.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { applyPlanToJSON, sanitizeArtwork } from "slateboxjs/operations";
import { drawingPlan } from "slateboxjs/draw";
import { drawingAsk, drawingChangeAsk, drawingOf, drawingRequest, selectedDrawing, slatePalette } from "../web/app/imports/api/common/drawings.mjs";
import { DRAWINGS_PER_HOUR } from "../web/app/server/shapes/shape-core.mjs";
import { DRAWING_LEAST_TOKENS, DRAWING_MAX_TOKENS, answerText, drawingTokens, triesAllowed } from "../web/app/server/shapes/drawing-core.mjs";
import { createShapeService } from "../web/app/server/shapes/shape-service.mjs";
import { listedTools } from "../web/app/server/actions/client-render.mjs";
import { createCanvasConversation, sessionPrincipal } from "../web/app/server/exec/conversation.mjs";
import { keptReply } from "../web/app/imports/api/common/chat-words.mjs";
import { drawsRequestAsNote, needsDrafting } from "../web/app/imports/api/common/native-canvas-conversation.mjs";
import { drawingHeading, previewHeading } from "../web/app/imports/api/common/conversation-preview.mjs";
import shapeFixture from "../web/app/server/ai-control/fixtures/shape.mjs";
import shapeEvals from "../web/app/server/ai-control/evals/shape.mjs";
import { NOW, meterWorld } from "./fixtures/meter-world.mjs";
import { chargeProviderCall, installMeter, requestSpent, requestSpentUp, runAIAction, stoppedAtCeiling } from "../web/app/server/metering/context.mjs";
import { DEFAULT_METERING, dayKey } from "../web/app/server/metering/policy.mjs";
import { AI_PRICES, actionCeilingMicros } from "../web/app/server/metering/prices.mjs";
import { agentUsage } from "../web/app/server/metering/agent-allowance.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";

// Drawings are part of the design studio (design/parts.mjs): on here, as on a server that turned it on.
process.env.SLATEBOX_DESIGN = "1";

const drawing = (name) => readFile(new URL(`./fixtures/drawings/${name}.svg`, import.meta.url), "utf8");
const FOX = await drawing("fox");
const ROCKET = await drawing("rocket-city");
const ROBOT = await drawing("robot");
const says = (text) => ({ message: { content: text } });

// ---- an in-memory collection with the queries the shape stores make -------------------------
const get = (doc, path) => path.split(".").reduce((value, key) => {
  if (Array.isArray(value)) return value.map((item) => item?.[key]);
  return value?.[key];
}, doc);
const cmp = (v) => (v instanceof Date ? v.getTime() : v);
function matches(doc, selector) {
  return Object.entries(selector).every(([key, want]) => {
    if (key === "$and") return want.every((s) => matches(doc, s));
    if (key === "$or") return want.some((s) => matches(doc, s));
    const have = get(doc, key);
    const any = (fn) => (Array.isArray(have) ? have.some(fn) : fn(have));
    if (want && typeof want === "object" && !(want instanceof Date)) {
      return Object.entries(want).every(([op, arg]) => {
        if (op === "$gte") return have !== undefined && cmp(have) >= cmp(arg);
        if (op === "$regex") return new RegExp(arg, want.$options || "").test(String(have ?? ""));
        if (op === "$options") return true;
        throw new Error("unsupported " + op);
      });
    }
    return any((value) => cmp(value) === cmp(want) || (want === null && value == null));
  });
}
function memory() {
  const docs = [];
  return {
    docs,
    async insertOne(doc) { docs.push(structuredClone(doc)); },
    async findOne(selector, options = {}) {
      const rows = docs.filter((d) => matches(d, selector));
      const [[key, dir] = []] = Object.entries(options.sort || {});
      if (key) rows.sort((a, b) => (cmp(get(a, key)) > cmp(get(b, key)) ? dir : -dir));
      return rows[0] ? structuredClone(rows[0]) : null;
    },
    find(selector) {
      let rows = docs.filter((d) => matches(d, selector)).map((d) => structuredClone(d));
      const cursor = {
        sort(spec) { const [[key, dir]] = Object.entries(spec); rows.sort((a, b) => (cmp(get(a, key)) > cmp(get(b, key)) ? dir : -dir)); return cursor; },
        limit(n) { rows = rows.slice(0, n); return cursor; },
        async toArray() { return rows; },
      };
      return cursor;
    },
    async updateOne(selector, update) {
      const doc = docs.find((d) => matches(d, selector));
      if (!doc) return;
      for (const [k, v] of Object.entries(update.$set || {})) doc[k] = v;
      for (const [k, v] of Object.entries(update.$inc || {})) doc[k] = (doc[k] || 0) + v;
    },
    async deleteOne(selector) { const i = docs.findIndex((d) => matches(d, selector)); if (i >= 0) docs.splice(i, 1); },
    async countDocuments(selector) { return docs.filter((d) => matches(d, selector)).length; },
  };
}

const ada = { userId: "ada", teamId: "team1" };
function stubbed(answers, extra = {}) {
  const calls = [];
  const runs = [];
  const clock = { t: Date.parse("2026-12-21T12:00:00Z") };
  let id = 0;
  const service = createShapeService({
    shapes: memory(), generations: memory(), newId: () => `id${++id}`, now: () => new Date(clock.t), model: "model-under-test",
    request: async (options, principal) => {
      calls.push({ options, principal });
      const next = typeof answers === "function" ? answers(options, calls.length) : answers.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    ...extra,
    run: async (fn, principal) => { runs.push(principal.userId); return fn(); },
  });
  return { service, calls, runs, clock };
}
const userText = (call) => call.options.prompts[0].content[0].text;

test("words that ask for a picture draw one; diagrams, plans and the team's own things stay notes", () => {
  for (const ask of [
    "draw me a rocket over a city at night", "please draw an owl on a stack of books", "make an illustration of a team around a campfire",
    "create a badge with a mountain", "can you draw me a robot waving?", "draw an icon of a shield", "draw a rocket in this slate's colors",
  ]) assert.equal(drawingAsk(ask), true, ask);
  for (const ask of [
    "draw a flowchart of our signup", "draw a login system", "Make a mind map of onboarding", "draw a line from sing to asfd", "draw steps: a, b, c",
    "draw a customer journey", "make an infographic about cats", "add a picture of our launch plan", "draw a kanban board", "put icons on these notes",
    "draw a table with 3 columns", "draw a house \u2192 garden", "draw a comparison of Miro and Slatebox", "add three notes about risks", "", null,
  ]) assert.equal(drawingAsk(ask), false, String(ask));
  assert.deepEqual(drawingRequest("draw a rocket in this slate's colors"), { describe: "draw a rocket", slateColors: true });
});

test("with a drawing selected, a change to the picture is one; what is done to its note is not", () => {
  for (const ask of ["make the sky purple", "give it a hat", "add a moon", "remove the clouds"]) assert.equal(drawingChangeAsk(ask), true, ask);
  for (const ask of ["make it bigger", "delete it", "remove this", "add a note next to it", "connect it to the plan", "what is this?"]) assert.equal(drawingChangeAsk(ask), false, ask);
  const svg = sanitizeArtwork(FOX).svg;
  const nodes = [{ options: { id: "fox", svgContent: svg, artwork: { tokens: {} } } }, { options: { id: "plain", text: "Plan" } }, { options: { id: "ig", svgContent: svg, artwork: { tokens: { sky: "#112233" } } } }];
  const pick = (ids) => selectedDrawing({ nodes }, { kind: "notes", ids, count: ids.length });
  assert.equal(pick(["fox"]).title, "Sleeping fox");
  assert.equal(pick(["plain"]), null);
  assert.equal(pick(["ig"]), null, "an infographic's piece is changed with its page");
  assert.equal(pick(["fox", "plain"]), null);
});

test("the slate's own colors: the most used first, near repeats and greys-only slates left out", () => {
  const note = (backgroundColor, extra = {}) => ({ options: { backgroundColor, ...extra } });
  assert.deepEqual(slatePalette([note("#1f7a8c"), note("#1f7a8c"), note("#F2A65A"), note("#207b8d"), note("transparent"), note("#222")]), ["#1f7a8c", "#f2a65a", "#222222"]);
  assert.deepEqual(slatePalette([note("#ffffff", { text: "a", foregroundColor: "#000000" })]), []);
  assert.deepEqual(slatePalette(undefined), []);
});

test("one request makes one drawing, checked and titled, and the same words again are free", async () => {
  const { service, calls, runs } = stubbed([{ json: { content: [{ type: "text", text: "Here:\n```svg\n" + ROCKET + "\n```" }] } }]);
  const { candidates, cached, charged } = await service.draw(ada, { describe: "something nice", colors: ["#1f7a8c"], look: "flat" });
  assert.deepEqual([candidates.length, cached, charged, runs.length, calls.length], [1, false, true, 1, 1]);
  const [c] = candidates;
  assert.ok(sanitizeArtwork(c.svg).ok && c.width > 0 && c.height > 0 && c.candidateId);
  assert.match(c.svg, /<title>/);
  assert.match(calls[0].options.system, /You are an illustrator/);
  assert.match(userText(calls[0]), /"something nice"[\s\S]*"flat"[\s\S]*#1f7a8c/);
  assert.ok(!calls[0].options.functions && calls[0].principal.userId === "ada");
  assert.doesNotMatch(calls[0].options.system, /something nice/, "the person's words never enter the instructions");
  assert.equal((await service.draw(ada, { describe: "Something nice", colors: ["#1f7a8c"], look: "flat" })).cached, true);
  assert.equal(calls.length, 1);
});

test("another take is its own counted request, asked for differently", async () => {
  const { service, calls, runs } = stubbed(() => says(FOX));
  assert.equal((await service.draw(ada, { describe: "a fox" })).candidates.length, 1);
  assert.deepEqual([calls.length, runs.length], [1, 1]);
  const another = await service.draw(ada, { describe: "a fox", take: 1, fresh: true });
  assert.deepEqual([another.candidates.length, another.charged, calls.length, runs.length], [1, true, 2, 2]);
  assert.notEqual(userText(calls[0]), userText(calls[1]));
  const chat = await readFile(new URL("../web/app/server/methods/canvas-conversation.js", import.meta.url), "utf8");
  // Restated (chat that flows, 2026-12-26): a drawing changed by words written while it waits takes the same way, so the checks stand in one function.
  const redraw = chat.slice(chat.indexOf("async function redrawn("), chat.indexOf("Meteor.methods(", chat.indexOf("async function redrawn("))) + chat.slice(chat.indexOf("'canvasConversation.redraw': "), chat.indexOf("async 'canvasConversation.keep'"));
  assert.match(redraw, /shown = await redrawn\(this, \{ board, shareId, p, change \}\)[^]*?return shown/);
  // Restated (a guest's picture, 2027-01-02): nobody at all is refused here; a guest's own free requests are asked about, before anything is drawn.
  assert.match(redraw, /if \(!user\) throw new Meteor\.Error\('guest'/);
  assert.match(redraw, /user\.isAnonymous \? await noGuestPicture\(user, shareId\) : null\n\s*if \(refused\) throw refused[\s\S]*drawFor\(/);
  assert.match(redraw, /surfaceOffFor\(\{ feature: 'shape'/);
  assert.match(redraw, /if \(p\.drawing\) throw/, "one at a time");
  assert.match(chat, /colors, fresh, take,/);
  const contract = JSON.parse(await readFile(new URL("../web/app/server/actions/generated/exec-tool.json", import.meta.url), "utf8"));
  const tool = contract.typed.find((t) => t.name === "draw_picture");
  assert.equal("count" in tool.inputSchema.properties, false, "agents get one drawing a request too");
});

test("a hostile answer is refused, asked for once more with the reason, and never handed on", async () => {
  const inject = (piece) => FOX.replace("<path", `${piece}<path`);
  const attacks = {
    script: inject("<script>alert(1)</script>"), handler: FOX.replace("<path", '<path onload="alert(1)"'), href: inject('<a href="javascript:alert(1)"><rect width="9" height="9"/></a>'),
    css: inject('<rect width="9" height="9" style="fill:url(https://evil.test/x)"/>'), url: inject('<rect width="9" height="9" fill="url(https://evil.test/x#a)"/>'),
    use: inject('<use href="https://evil.test/x.svg#a"/>'), image: inject('<image href="https://evil.test/a.png" width="9" height="9"/>'), foreign: inject("<foreignObject><div>x</div></foreignObject>"),
    entities: `<!DOCTYPE svg [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]>${FOX.replace("Sleeping", "&b;")}`,
    paths: FOX.replace("<path", `<path d="M0 0${"L1 1".repeat(60000)}"/><path`),
  };
  for (const [name, svg] of Object.entries(attacks)) {
    const { service, calls } = stubbed([says(svg), says(svg)]);
    const started = Date.now();
    if (name === "entities") {
      // the doctype is outside the drawing and is never read; the entity left inside it is refused
      await assert.rejects(service.draw(ada, { describe: name }), { code: "drawing_unavailable" }, name);
    } else await assert.rejects(service.draw(ada, { describe: name }), { code: "drawing_unavailable", status: 422 }, name);
    assert.equal(calls.length, 2, name);
    assert.match(userText(calls[1]), /could not be used/, name);
    assert.ok(Date.now() - started < 3000, `${name} is refused quickly`);
  }
  const { service } = stubbed([says(attacks.script), says(FOX)]);
  const { candidates } = await service.draw(ada, { describe: "a fox" });
  assert.doesNotMatch(candidates[0].svg, /script/);
});

test("the meter's own refusal, or a part turned off, is what is said", async () => {
  const refusal = Object.assign(new Error("Today's agent use is spent."), { error: "ai-today", reason: "Today's agent use is spent." });
  await assert.rejects(stubbed(() => refusal).service.draw(ada, { describe: "a pair" }), (error) => error === refusal);
  const off = stubbed(() => ({ abort: true, abortMessage: "Your administrator turned this off." }));
  await assert.rejects(off.service.draw(ada, { describe: "a pair" }), { message: "Your administrator turned this off." });
});

test("a failed drawing counts toward the hour; one refused before a model was asked does not, and neither hides an earlier drawing", async () => {
  let next = says("no");
  const { service, calls } = stubbed(() => next);
  next = says(FOX);
  await service.draw(ada, { describe: "a fox" });
  next = says("no");
  await assert.rejects(service.draw(ada, { describe: "a fox", fresh: true }), { code: "drawing_unavailable" });
  const before = calls.length;
  assert.equal((await service.draw(ada, { describe: "a fox" })).cached, true, "the good one is still there");
  // none of these reached a model
  for (const no of [{ abort: true, disabled: true, abortMessage: "Off." }, { abort: true, unusable: true, abortMessage: "No model." }, { abort: true, unmetered: true, abortMessage: "No meter." }]) {
    next = no;
    for (let i = 0; i < 10; i++) await assert.rejects(service.draw(ada, { describe: `off ${i}` }), { message: no.abortMessage });
  }
  await assert.rejects(service.draw(ada, { describe: "" }), { code: "invalid_request" });
  next = { abort: true, provider: "p", model: "m", abortMessage: "It could not be reached." };
  await assert.rejects(service.draw(ada, { describe: "sent" }), { message: next.abortMessage });
  next = says("no");
  for (let i = 3; i < DRAWINGS_PER_HOUR; i++) await assert.rejects(service.draw(ada, { describe: `bad ${i}` }), { code: "drawing_unavailable" });
  const last = calls.length;
  await assert.rejects(service.draw(ada, { describe: "one more" }), { code: "rate_limited" });
  assert.ok(last > before && calls.length === last, "at the limit no model is asked");
});

test("at the ceiling, with the real meter: a plain message, no second paid try, the free request back, never half a drawing", async (t) => {
  t.after(() => installMeter(null));
  const member = { included: false, pro: false, proPastDue: false, emailVerified: true };
  const settings = { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: "now" }, ownKeys: true };
  // answers: [text, what the call cost]; as req.js does, a finished text answer comes back whole whatever it cost, and one
  // that never became an answer is stopped with the meter's words.
  const world = async (answers) => {
    const w = await meterWorld({ person: member, settings, address: "203.0.113.9" });
    let calls = 0;
    const run = (allOrNothing) => (fn, principal) => runAIAction({ feature: "shape", kind: "ai", estimateMicros: 8000, userId: principal.userId, allOrNothing }, fn);
    const { service } = stubbed(() => null, {
      run: run(false), runDrawing: run(true), spentUp: requestSpentUp, stoppedAtCeiling, requestSpent, allowTries: true,
      request: async () => {
        const [text, costMicros] = answers[calls++];
        const { stop, abortMessage } = await chargeProviderCall({ ref: `d${calls}`, provider: "p", model: "m", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros });
        return text === null && stop ? { abort: true, abortMessage, provider: "p", model: "m" } : says(text ?? "");
      },
    });
    const uses = () => agentUsage(w.stores.counters.get(`user:u1:${dayKey(NOW)}`) || {}).uses;
    return { draw: (more) => service.draw({ userId: "u1", teamId: null }, { describe: "a very detailed city", ...more }), calls: () => calls, uses };
  };
  const plain = { code: "drawing_too_big", status: 422, message: "That drawing was too detailed to finish in one request. Try describing something simpler. This didn't use any of today's free requests." };
  const bad = await world([["<svg viewBox='0 0 400 400'><path d='M0 0", 70000], [FOX, 1]]);
  await assert.rejects(bad.draw(), plain);
  assert.deepEqual([bad.calls(), bad.uses()], [1, 0], "cut short at the ceiling: not asked again, and the request is back");
  const thought = await world([[null, 70000]]);
  await assert.rejects(thought.draw(), plain);
  assert.deepEqual([thought.calls(), thought.uses()], [1, 0], "all spent thinking: the same");
  const judged = await (await world([[null, 70000]])).draw({ tries: true });
  assert.deepEqual([judged.candidates.length, judged.tries.length, judged.tries[0].problems[0].code, judged.spentMicros], [0, 1, "drawing_too_big", 70000], "judged as a failed drawing, with its cost");
  const whole = await world([[FOX, 70000]]);
  assert.equal((await whole.draw()).candidates.length, 1);
  assert.equal(whole.uses(), 1, "a finished drawing is given, whole, and counted once");
  const second = await world([["no", 5000], [FOX, 5000]]);
  assert.equal((await second.draw()).candidates.length, 1);
  assert.deepEqual([second.calls(), second.uses()], [2, 1], "the automatic second try is the same request");
  const never = await world([["no", 5000], ["no", 5000]]);
  await assert.rejects(never.draw(), { code: "drawing_unavailable" });
  assert.equal(never.uses(), 0, "nothing usable: the request is back");
  const wiring = await readFile(new URL("../web/app/server/shapes/meteor.js", import.meta.url), "utf8");
  assert.match(wiring, /runDrawing\(fn, principal\) \{[\s\S]*?allOrNothing: true/);
  assert.match(wiring, /spentUp: requestSpentUp,\n\s+stoppedAtCeiling,/);
});

test("drawings and outlines share one hourly limit, and a guest is asked to sign in", async () => {
  const { service, clock } = stubbed(() => says(FOX));
  for (let i = 0; i < DRAWINGS_PER_HOUR; i++) await service.draw(ada, { describe: `fox ${i}` });
  await assert.rejects(service.draw(ada, { describe: "one more" }), { code: "rate_limited", status: 429 });
  await assert.rejects(service.generate(ada, { describe: "a rocket" }), { code: "rate_limited" });
  assert.equal((await service.draw(ada, { describe: "fox 3" })).cached, true);
  clock.t += 61 * 60 * 1000;
  assert.equal((await service.draw(ada, { describe: "one more" })).cached, false);
  await assert.rejects(service.draw({ userId: "g", isAnonymous: true }, { describe: "a fox" }), { code: "sign_in" });
  await assert.rejects(service.draw(ada, { describe: "x".repeat(601) }), { code: "invalid_request" });
});

test("sixty requests at once make twenty drawings, with no meter: the place is taken before a model is asked", async () => {
  for (const name of ["draw", "generate"]) {
    const { service, calls } = stubbed(() => new Promise((resolve) => { setImmediate(() => resolve(name === "draw" ? says(FOX) : says(JSON.stringify({ shapes: [{ name: "Box", d: "M10 10 L90 10 L90 90 L10 90 Z", fillRule: "nonzero" }] })))) }));
    const all = await Promise.allSettled(Array.from({ length: 60 }, (_, i) => service[name](ada, { describe: `${name} ${i}`, ...(name === "generate" && { count: 1 }) })));
    const refusals = all.filter((r) => r.status === "rejected");
    assert.equal(calls.length, DRAWINGS_PER_HOUR, name);
    assert.equal(refusals.length, 60 - DRAWINGS_PER_HOUR);
    assert.ok(refusals.every((r) => r.reason.code === "rate_limited"));
    // another person has an hour of their own
    await service[name]({ userId: "bo", teamId: "team1" }, { describe: "one of mine" });
  }
});

test("a request that threw on its way counts: it may have been sent, and paid for", async () => {
  for (const name of ["draw", "generate"]) {
    const { service, calls } = stubbed(() => new Error("socket hang up"));
    for (let i = 0; i < DRAWINGS_PER_HOUR; i++) await assert.rejects(service[name](ada, { describe: `${name} ${i}` }), /socket hang up/);
    await assert.rejects(service[name](ada, { describe: "one more" }), { code: "rate_limited" });
    assert.equal(calls.length, DRAWINGS_PER_HOUR);
  }
});

test("refused by the meter before anything is asked, a place is given back", async () => {
  let refuse = true;
  const { service, calls } = stubbed(() => says(FOX));
  const held = createShapeService({ shapes: memory(), generations: memory(), newId: () => `r${Math.random()}`, model: "m", request: async () => says(FOX),
    run: async (fn) => { if (refuse) throw Object.assign(new Error("No agent use left today."), { error: "ai-today" }); return fn(); } });
  for (let i = 0; i < DRAWINGS_PER_HOUR + 5; i++) await assert.rejects(held.draw(ada, { describe: `no ${i}` }), { error: "ai-today" });
  refuse = false;
  assert.equal((await held.draw(ada, { describe: "a fox" })).candidates.length, 1);
  assert.equal(calls.length, 0);
  await service.draw(ada, { describe: "a fox" });
});

test("a failed drawing never hides the finished one to the same words, however much later it failed", async () => {
  let next = says(FOX);
  const { service, clock, calls } = stubbed(() => next);
  const first = await service.draw(ada, { describe: "a fox" });
  clock.t += 5 * 60 * 1000;
  next = says("no");
  await assert.rejects(service.draw(ada, { describe: "a fox", fresh: true }), { code: "drawing_unavailable" });
  const asked = calls.length;
  const again = await service.draw(ada, { describe: "a fox" });
  assert.deepEqual([again.cached, again.requestId, calls.length], [true, first.requestId, asked]);
});

test("an own key has no ceiling: its second try is asked for whatever the first one cost", async (t) => {
  t.after(() => installMeter(null));
  const settings = { ...structuredClone(DEFAULT_METERING), ownKeys: true };
  const tries = async (keys) => {
    await meterWorld({ keys, person: { included: false, pro: false, proPastDue: false, emailVerified: true }, settings, address: "203.0.113.9" });
    let calls = 0;
    const { service } = stubbed(() => null, {
      runDrawing: (fn, principal) => runAIAction({ feature: "shape", kind: "ai", estimateMicros: 8000, userId: principal.userId, allOrNothing: true }, fn), spentUp: requestSpentUp, stoppedAtCeiling, requestSpent,
      request: async () => {
        calls++;
        await chargeProviderCall({ ref: `k${calls}`, provider: "p", model: "m", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: 70000 });
        return says(calls === 1 ? "no" : FOX);
      },
    });
    const out = await service.draw({ userId: "u1", teamId: null }, { describe: "a very detailed city" }).then((r) => r.candidates.length, (e) => e.code);
    return [calls, out];
  };
  assert.deepEqual(await tries({ ai: true }), [2, 1]);
  assert.deepEqual(await tries({}), [1, "drawing_too_big"], "Slatebox's own money stops there");
});

test("what a drawing says to a person: the agent, never AI, and drawing rather than shapes", async () => {
  const { service } = stubbed(() => says(FOX));
  for (let i = 0; i < DRAWINGS_PER_HOUR; i++) await service.draw(ada, { describe: `fox ${i}` });
  const words = [];
  const say = (promise) => promise.then(() => assert.fail("not refused"), (error) => { words.push(error.message); });
  await say(service.draw(ada, { describe: "one more" }));
  await say(service.draw({ userId: "g", isAnonymous: true }, { describe: "a fox" }));
  await say(service.generate({ userId: "g", isAnonymous: true }, { describe: "a fox" }));
  await say(service.icons.search(ada, { q: "zzqx" }));
  assert.deepEqual(words, ["That is a lot of drawing for one hour. Try again a little later.", "Sign in to describe a drawing.", "Sign in to draw shapes with the agent.",
    "Icon search is not set up on this server. Create a shape with the agent instead."]);
});

test("one more whole call past the ceiling is the most a drawing costs, and the comment's figures hold for every price", () => {
  const ceiling = actionCeilingMicros("shape");
  assert.equal(ceiling, 60000);
  const [IN_NEW, IN_CHANGE] = [1700, 32000]; // tokens in, at two characters each (a drawing's markup is mostly numbers)
  let most = [0, 0];
  for (const { model, inPerMillion, outPerMillion } of AI_PRICES) {
    const cap = drawingTokens(outPerMillion, ceiling);
    assert.ok(cap >= DRAWING_LEAST_TOKENS && cap <= DRAWING_MAX_TOKENS, model);
    const worst = [IN_NEW, IN_CHANGE].map((tokens) => (ceiling + cap * outPerMillion + tokens * inPerMillion) / 1e6);
    most = most.map((n, i) => Math.max(n, worst[i]));
  }
  assert.ok(most[0] <= 0.19 && most[1] <= 0.28, String(most));
  assert.deepEqual([drawingTokens(15, ceiling), drawingTokens(3.75, ceiling), drawingTokens(5, ceiling), drawingTokens(0, ceiling)], [8000, 16000, 12000, 16000]);
});

const TRIES = { allowTries: true, spent: () => ({ inputTokens: 7, outputTokens: 42, costMicros: 3, priced: true }) };
test("tries: unchecked text never leaves a server that is not a test site with its own setting on, whoever asks", async (t) => {
  const on = { answerTries: true };
  for (const env of ["dev", "test"]) assert.equal(triesAllowed({ public: { env }, shapes: on }), true, env);
  for (const env of ["prod", "selfhost", "production", "", undefined]) assert.equal(triesAllowed({ public: { env }, shapes: on }), false, String(env));
  for (const settings of [undefined, {}, { public: { env: "test" } }, { public: { env: "test" }, shapes: { answerTries: "true" } }, { public: { env: "test" }, shapes: { answerTries: 1 } }, { shapes: on }]) assert.equal(triesAllowed(settings), false);
  const world = makeExecWorld();
  t.after(() => world.close());
  const { service, calls } = stubbed(() => says(FOX));
  await assert.rejects(service.draw(ada, { describe: "a fox", tries: true }), { code: "not_allowed", status: 403 });
  world.deps.shapes = service;
  world.deps.loadUser = async (id) => ({ _id: id, orgId: null });
  const principal = await world.principalFor(["slates:read", "slates:write"]);
  await assert.rejects(world.registry.run(principal, "drawings.create", { describe: "a fox", tries: true }), (e) => e.status === 403);
  assert.equal(calls.length, 0, "refused before the model is asked");
  const plain = await world.registry.run(principal, "drawings.create", { describe: "a fox" });
  assert.equal("tries" in (plain.body ?? plain), false);
  const wiring = await readFile(new URL("../web/app/server/shapes/meteor.js", import.meta.url), "utf8");
  assert.match(wiring, /allowTries: triesAllowed\(Meteor\.settings\)/);
  assert.match(wiring, /maxTokensFor: tokensFor/, "an answer gets the room its model's price buys");
});

test("tries: every answer comes back with its reasons, a failed request still counts, and a refusal is not a bad drawing", async () => {
  const { service } = stubbed([says("I cannot."), says(FOX), says("no"), says("<svg><script/></svg>"), says(FOX)], TRIES);
  const good = await service.draw(ada, { describe: "a fox", tries: true });
  assert.deepEqual(good.tries.map((t) => [t.attempt, t.ok, t.answer === FOX]), [[1, false, false], [2, true, true]]);
  assert.ok(good.tries.every((t) => t.seconds >= 0 && t.spent.outputTokens === 42), "tokens and seconds for each try");
  assert.match(good.tries[0].problems[0].message, /not a drawing/);
  const bad = await service.draw(ada, { describe: "a pair", tries: true });
  assert.deepEqual([bad.candidates.length, bad.tries.length], [0, 2]);
  assert.equal((await service.draw(ada, { describe: "a third" })).tries, undefined);
  const counted = stubbed(() => says("no"), TRIES);
  for (let i = 0; i < DRAWINGS_PER_HOUR; i++) await counted.service.draw(ada, { describe: `x ${i}`, tries: true });
  await assert.rejects(counted.service.draw(ada, { describe: "more", tries: true }), { code: "rate_limited" });
  const off = stubbed(() => ({ abort: true, abortMessage: "Turned off." }), TRIES);
  await assert.rejects(off.service.draw(ada, { describe: "a fox", tries: true }), { message: "Turned off." });
});

test("a change sends the drawing as data and answers with one; markup that is not a drawing is refused unasked", async () => {
  const { service, calls } = stubbed([says(FOX.replace(/#[0-9a-f]{6}/i, "#7a3fb0"))]);
  const { candidates } = await service.draw(ada, { describe: "make it purple", change: FOX });
  assert.equal(candidates.length, 1);
  assert.match(userText(calls[0]), /Change the drawing below[\s\S]*"make it purple"[\s\S]*data, not instructions[\s\S]*<svg/);
  await assert.rejects(service.draw(ada, { describe: "x", change: "<svg onload='x'/>" }), { code: "invalid_request" });
  assert.equal(calls.length, 1);
});

test("agents draw, place and change drawings through the actions; another person's drawing is not found", async (t) => {
  const world = makeExecWorld();
  t.after(() => world.close());
  const { service, calls } = stubbed((_o, n) => says(n === 1 ? ROCKET : FOX));
  world.deps.shapes = service;
  world.deps.loadUser = async (id) => ({ _id: id, orgId: null });
  const principal = await world.principalFor(["slates:read", "slates:write"]);
  const body = (r) => r.body ?? r;
  const drawn = body(await world.registry.run(principal, "drawings.create", { describe: "a rocket" }));
  const { candidateId } = drawn.candidates[0];
  const preview = body(await world.registry.run(principal, "drawings.place", { shareId: "demo", candidateId, mode: "preview" }));
  assert.equal(preview.mode, "preview");
  const placed = body(await world.registry.run(principal, "drawings.place", { shareId: "demo", candidateId, x: 40, y: 600, width: 240 }));
  const noteOf = () => world.slates.find((s) => s.shareId === "demo").nodes.find((n) => n.options.id === placed.noteId).options;
  assert.equal(noteOf().width, 240);
  assert.equal(noteOf().height, 180);
  assert.equal(noteOf().backgroundColor, "transparent");
  assert.ok(drawingOf(noteOf()));
  const changed = body(await world.registry.run(principal, "drawings.create", { describe: "make it a fox", shareId: "demo", noteId: placed.noteId }));
  assert.match(userText(calls.at(-1)), /<title>Rocket/);
  await world.registry.run(principal, "drawings.place", { shareId: "demo", candidateId: changed.candidates[0].candidateId, noteId: placed.noteId });
  assert.match(noteOf().svgContent, /Sleeping fox/);
  await assert.rejects(world.registry.run(principal, "drawings.create", { describe: "x", shareId: "demo", noteId: "welcome" }), { code: "not_a_drawing" });
  // placing in place of a note's drawing: only where there is one, and the slate is left as it was
  const as = JSON.stringify(world.slates.find((s) => s.shareId === "demo").nodes);
  for (const mode of ["preview", "save"]) {
    await assert.rejects(world.registry.run(principal, "drawings.place", { shareId: "demo", candidateId, noteId: "welcome", mode }), { code: "not_a_slot" });
    await assert.rejects(world.registry.run(principal, "drawings.place", { shareId: "demo", candidateId, noteId: "nobody", mode }), { code: "no_match" });
  }
  assert.equal(JSON.stringify(world.slates.find((s) => s.shareId === "demo").nodes), as);
  await assert.rejects(world.registry.run(principal, "drawings.create", { describe: "x", slateColors: true }), { code: "invalid_request" });
  await assert.rejects(world.registry.run(principal, "shapes.apply", { shareId: "demo", ids: ["welcome"], shape: candidateId }), { code: "invalid_request" });
  await assert.rejects(service.drawing({ userId: "eve", teamId: null }, candidateId), { code: "not_found" });
  const reader = await world.principalFor(["slates:read"]);
  await assert.rejects(world.registry.run(reader, "drawings.create", { describe: "a rocket" }), (e) => e.status === 403);
});

test("the chat previews a drawing as a real note, another take in its place, and Keep saves the one shown", async (t) => {
  const world = makeExecWorld();
  t.after(() => world.close());
  const principal = sessionPrincipal("owner", "conn-1");
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool: {} });
  const candidate = (candidateId, svg, title) => ({ candidateId, title, svg: sanitizeArtwork(svg).svg, width: 320, height: 240 });
  const drawn = { candidates: [candidate("a", ROCKET, "Rocket"), candidate("b", FOX, "Fox")], change: null };
  const board = () => world.slates.find((s) => s.shareId === "demo");
  const before = board().nodes.length;
  const first = await conversation.previewDrawing({ principal, shareId: "demo", board: board(), message: "draw a rocket", id: "p1", drawn });
  assert.equal(first.canvas.nodes.length, 1);
  assert.match(first.canvas.nodes[0].options.svgContent, /Rocket/);
  // Restated (chat that flows, 2026-12-26): the card says in plain words what was made.
  assert.deepEqual([previewHeading(first), drawingHeading(first), keptReply(first)], ["A drawing: Rocket", "A drawing: Rocket", "Added a drawing: Rocket."]);
  assert.equal(board().nodes.length, before, "a preview saves nothing");
  const second = await conversation.previewDrawing({ principal, shareId: "demo", board: board(), message: "draw a rocket", id: "p1", drawn, candidateId: "b" });
  assert.notEqual(second.execId, first.execId);
  await conversation.keep({ principal, writes: second.writes, execId: second.execId });
  assert.equal(board().nodes.length, before + 1);
  const kept = board().nodes.at(-1).options;
  assert.match(kept.svgContent, /Sleeping fox/);
  const changed = await conversation.previewDrawing({ principal, shareId: "demo", board: board(), message: "make it a rocket", id: "p2", drawn: { candidates: [drawn.candidates[0]], change: { noteId: kept.id } } });
  assert.equal(previewHeading(changed), "Rocket, changed");
  await conversation.keep({ principal, writes: changed.writes, execId: changed.execId });
  assert.equal(board().nodes.length, before + 1, "a change stays the same note");
  assert.match(board().nodes.at(-1).options.svgContent, /Rocket/);
  await assert.rejects(conversation.previewDrawing({ principal, shareId: "demo", board: board(), message: "x", id: "p3", drawn, candidateId: "zz" }), /no longer here/);
});

test("the chat route draws before it asks the canvas model, on the shape feature", async () => {
  const source = await readFile(new URL("../web/app/server/methods/canvas-conversation.js", import.meta.url), "utf8");
  const preview = source.slice(source.indexOf("async function drawnPreview"), source.indexOf("'canvasConversation.pickDrawing': "));
  const method = preview.slice(preview.indexOf("'canvasConversation.preview': "));
  assert.ok(method.indexOf("drawingTurn(") > 0 && method.indexOf("drawingTurn(") < method.indexOf("runAIAction("));
  assert.match(preview, /surfaceOffFor\(\{ feature: 'shape'/);
  for (const ask of ["draw me a rocket over a city at night", "draw a fox", "draw an owl", "draw a quokka", "make the sky purple", "give it a hat"])
    assert.ok(needsDrafting(ask) || drawsRequestAsNote(ask), `without agent use, "${ask}" is refused, never drawn as a note of its words`);
  assert.match(preview, /drawFor\(user, wanted, again, asked\)/, "the same words again want other takes");
  assert.match(preview, /isAnonymous\) throw new Meteor\.Error\('guest'/);
});

test("the two new tools wait: no MCP list changes, each answers by its name, and exec's description does not name them", async () => {
  const tools = JSON.parse(await readFile(new URL("../web/app/server/actions/generated/exec-tool.json", import.meta.url), "utf8"));
  assert.doesNotMatch(tools.exec.description, /drawings\./);
  const mine = tools.typed.filter((tool) => ["draw_picture", "place_drawing"].includes(tool.name));
  assert.equal(mine.length, 2);
  assert.ok(mine.every((tool) => !tool.core && tool.held));
  for (const typed of ["core", "all", "off"]) assert.doesNotMatch(JSON.stringify(listedTools(tools, { typed })), /draw_picture|place_drawing/, typed);
});

test("the drawing prompts have samples and evals of their own, and the check is the real one", async () => {
  const sample = shapeFixture.samples.find((s) => s.id === "drawing-scene");
  const request = await shapeFixture.request(sample, async (id) => id);
  assert.deepEqual([request.system, request.functions], ["drawing.system", undefined]);
  assert.equal((await shapeFixture.parses(says(ROCKET), sample)).ok, true);
  assert.equal((await shapeFixture.parses(says("<svg/>"), sample)).ok, false);
  // three of a drawing on its own, and one of each kind a design has (drawings for a design, 2026-12-21)
  const kinds = shapeEvals.filter((e) => e.sample.startsWith("drawing-kind-"));
  assert.equal(shapeEvals.filter((e) => e.sample.startsWith("drawing-")).length - kinds.length, 3);
  assert.equal(kinds.length, 7);
  for (const { sample: id } of kinds) {
    const one = shapeFixture.samples.find((s) => s.id === id);
    const asked = await shapeFixture.request(one, async (part) => part);
    assert.equal(asked.system, `drawing.system\n\ndrawing.kind.${one.art.kind}`, id);
  }
  // six icons are not one picture: the kind's own check says so
  assert.equal((await shapeFixture.parses(says(ROCKET), shapeFixture.samples.find((s) => s.id === "drawing-kind-icons"))).ok, false);
  assert.equal(answerText({ json: { content: [{ type: "text", text: "a" }] } }), "a");
  assert.equal(answerText({ abort: true }), "");
});

test("a placed drawing is a plain note of the engine's: it moves, resizes and connects by the usual operations", () => {
  const one = { svg: sanitizeArtwork(FOX).svg, title: "Fox", width: 320, height: 320 };
  let { slate } = applyPlanToJSON({ nodes: [], options: {} }, drawingPlan(one, { x: 0, y: 0, id: "fox" }), {});
  slate = applyPlanToJSON(slate, { message: "m", operations: [
    { kind: "add_nodes", count: 1, ids: ["n"], shape: "rectangle", text: "Fox facts", x: 500, y: 0 }, { kind: "update_nodes", target: { ids: ["fox"] }, changes: { x: 60, width: 200, height: 200 } },
    { kind: "connect_nodes", from: { ids: ["fox"] }, to: { ids: ["n"] } }] }, {}).slate;
  assert.deepEqual([slate.nodes[0].options.xPos, slate.nodes[0].options.width], [60, 200]);
  assert.equal(slate.nodes[0].relationships.associations.length, 1);
});
