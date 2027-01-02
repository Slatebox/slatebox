// exec scripts, called in memory through the MCP server and the local runner, against the
// app's action registry routes behind the exec gate (the same gatedRegistry the app mounts),
// the engine's canvas operations and the app's workshop operations.
// Restated (exec): each per-action tool call is now an exec script making the same call, with
// the same assertions on the stored slates. New, deliberately: saves that remove notes or
// connectors, or share a slate, are held as confirmation_required by the gate and saved only
// when the same script is run again with confirm; the assertions check both halves.
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createSlateboxMcpServer } from "../src/server.js";
import { createExec } from "../src/exec/index.js";
import { defaultGenerated } from "../src/generated.js";

const app = new URL("../../../web/app/", import.meta.url);
const { createAppRegistry } = await import(new URL("server/actions/index.mjs", app));
const { mountHttp } = await import(new URL("server/actions/http.mjs", app));
const { createIdempotencyStore } = await import(new URL("server/actions/idempotency.mjs", app));
const { buildClientManifest } = await import(new URL("server/actions/client-render.mjs", app));
const { createGate } = await import(new URL("server/exec/gate.mjs", app));
const { createExecStore } = await import(new URL("server/exec/audit.mjs", app));
const { gatedRegistry } = await import(new URL("server/exec/system.mjs", app));
const { memoryDriverCollection } = await import(new URL("../../scripts/action-test-stores.mjs", app));
// The exec store's in-memory collection (it supports $push), from builder A's exec test world.
const { memoryCollection } = await import(new URL("../../scripts/exec-test-world.mjs", app));
const { picturesOn } = await import(new URL("../../scripts/pictures-on.mjs", app));
const { createSlateViews } = await import(new URL("server/mcp/slate-view.mjs", app));
const { createExportFiles } = await import(new URL("server/actions/export-files.mjs", app));
// 3D (on by default since 2026-12-25): the committed worker's own threads, and how a deck's steps are kept in 3D
const { createSolidRunner } = await import(new URL("server/common/solid-worker.mjs", app));
const { saveScenes } = await import(new URL("server/methods/presentationScenes.mjs", app));
const { table } = await import(new URL("../../scripts/lib/scene-table.mjs", app));
const { WORKER } = await import(new URL("../../scripts/solid-world.mjs", app));
const { createWorkshopOperations } = await import(new URL("server/workshop-operation-api.mjs", app));
// Slatebox Classes (2026-12-03): the roster core on in-memory stores, with the sample OneRoster file
const { createRosterService } = await import(new URL("server/roster/service.mjs", app));
const { readOneRosterZip } = await import(new URL("server/roster/oneroster-csv.mjs", app));
const rosterStores = await import(new URL("../../scripts/fixtures/roster/memory-store.mjs", app));
// Drawings (2026-12-21): the real service, with a drawing on file in the model's place and rows in memory
const { createShapeService } = await import(new URL("server/shapes/shape-service.mjs", app));
const { memoryCollection: drawingRows } = await import(new URL("../../scripts/fixtures/design-art/collection.mjs", app));
const STICKER = readFileSync(new URL("../../scripts/fixtures/design-art/sticker-avocado.svg", app), "utf8");
const { sampleZip } = await import(new URL("../../scripts/fixtures/roster/oneroster-sample.mjs", app));
// Engine specifiers resolve through the app, so this file and the app's server code read one slateboxjs
// copy: the root node_modules copy can be a different build on a dev machine, and the engine keeps
// per-copy state (the rulebook a server module loads is the one gradeQuiz reads). importApp is the ESM
// entry the app's server imports; requireApp is the CommonJS one (state-free calls only).
const requireApp = createRequire(new URL("package.json", app));
async function importApp(specifier) {
  const sub = specifier === "slateboxjs" ? "." : "./" + specifier.slice("slateboxjs/".length);
  for (let dir = dirname(requireApp.resolve(specifier)); dir !== dirname(dir); dir = dirname(dir)) {
    const manifest = join(dir, "package.json");
    if (!existsSync(manifest)) continue;
    const pkg = JSON.parse(readFileSync(manifest, "utf8"));
    if (pkg.name !== "slateboxjs") continue;
    const entry = pkg.exports[sub];
    return import(pathToFileURL(join(dir, typeof entry === "string" ? entry : entry.import)).href);
  }
  throw new Error(`the app resolves no slateboxjs for ${specifier}: run npm ci in web/app`);
}
// Every engine catalogue entry is a built-in library component (server/library/builtins.mjs).
const { catalog: builtinCatalog } = await importApp("slateboxjs/catalog");
const { createSlateReader } = await import(new URL("server/slate-read.mjs", app));
const { createOembed } = await import(new URL("server/oembed/core.mjs", app));
const { createPrivateSlateOperation } = await import(new URL("server/create-slate-api.mjs", app));
const { createSlateSaveCore } = await import(new URL("server/slate-save-core.mjs", app));
const { applyPlanToJSON, describeOperations, LIMITS } = requireApp("slateboxjs/operations");
const { default: express } = await import(requireApp.resolve("express"));
const { createWorkshopMap, validateWorkshop, describeWorkshopEdits } = requireApp("slateboxjs/workshops/model");
const { createInstanceDescriber } = await import(new URL("server/instance/describe.mjs", app));
const { createAccounts } = await import(new URL("server/instance/account-summary.mjs", app));
const { resolveInstanceIdentity } = await import(new URL("server/instance/identity.mjs", app));
const { actions } = await import(new URL("server/actions/index.mjs", app));
const { RATE_LIMITS } = await import(new URL("server/actions/rate-limit.mjs", app));
const { createAISettings } = await import(new URL("server/methods/ai/ai-settings-core.mjs", app));
const { createAgentTasks } = await import(new URL("server/agents/agentTasks.mjs", app));
const { createAgentPresence } = await import(new URL("server/presence/agentPresence.mjs", app));
const { deckRecord } = await import(new URL("imports/ui/components/presentations/presentationCompose.mjs", app));
// The shared library over in-memory stores (scripts/library-test-stores.mjs), its built-ins seeded.
const { makeLibrary } = await import(new URL("../../scripts/library-test-stores.mjs", app));
// Projects: the real projects core over in-memory stores (scripts/project-test-stores.mjs), with the
// probe's owner as one more person in it.
const { projectWorld, fakeCollection } = await import(new URL("../../scripts/project-test-stores.mjs", app));
const { checkPlacement } = await import(new URL("server/projects/place.mjs", app));
const { createProjectOrganizer } = await import(new URL("server/projects/organize.mjs", app));
// Send feedback: the real feedback service over in-memory stores (scripts/feedback-test-stores.mjs), as on Slatebox Cloud.
const { makeFeedback } = await import(new URL("../../scripts/feedback-test-stores.mjs", app));
// Dot voting and the shared timer: the real store over an in-memory collection (its rules: scripts/voting.test.mjs).
const { createVoting } = await import(new URL("server/voting/core.mjs", app));
// Private ideas: the real store too (its rules: scripts/private-ideas.test.mjs).
const { createIdeas } = await import(new URL("server/ideas/core.mjs", app));
// Knowledge checks: the real key store and attempts over in-memory collections (their rules: scripts/learn-checks.test.mjs).
const { createLearnKeys } = await import(new URL("server/learn/keys.mjs", app));
const { createLearnAttempts } = await import(new URL("server/learn/attempts.mjs", app));
const { buildQuizBoard } = await import(new URL("imports/api/common/learn/quiz.mjs", app));
// Courses (Learn U3): the real progress store and course rules over the projects world (their rules: scripts/learn-courses.test.mjs).
const { createLearnProgress } = await import(new URL("server/learn/progress.mjs", app));
const { createCourses } = await import(new URL("server/learn/courses.mjs", app));
// Taking a library course in the guided player (Learn v2: enrollments, never copies; their rules: scripts/learn-course-player.test.mjs).
const { createEnrollments } = await import(new URL("server/learn/enrollments.mjs", app));
const { seedCoursePack } = await import(new URL("server/learn/course-pack.mjs", app));
// the courses a production server seeds (the walked versions while the round 2 reworks wait for their TEST walk)
const { SEEDED_LIBRARY_COURSES } = await import(new URL("imports/api/common/learn/library-courses/index.mjs", app));
// a course IS a slate: a seeded course's smart components, compiled as the server compiles them (course-compiled.mjs)
const { createCompiledFallback } = await import(new URL("server/learn/course-compiled.mjs", app));
const { libraryCollection } = await import(new URL("../../scripts/library-test-stores.mjs", app));
// The public course catalog (courses.*; its rules: scripts/learn-public-catalog.test.mjs) over the course pack's items.
const { createPublicCatalog } = await import(new URL("server/learn/public-catalog.mjs", app));
const { gradeQuiz, readPlacements } = await importApp("slateboxjs/workshops/model");
// Certificates, assignments and the learners report (Learn U4; their rules: scripts/learn-credentials.test.mjs).
const { createCertificateStore, createCertificates } = await import(new URL("server/learn/certificates.mjs", app));
const { createLearnAssignments } = await import(new URL("server/learn/assignments.mjs", app));
const { createLearnReport } = await import(new URL("server/learn/report.mjs", app));
// The course builder and group exercises (Learn U5; their rules: scripts/learn-build.test.mjs, learn-exercises.test.mjs).
const { createCourseBuilder } = await import(new URL("server/learn/builder.mjs", app));
const { createLearnSessions } = await import(new URL("server/learn/sessions.mjs", app));
const { createSlateIO } = await import(new URL("server/learn/slate-io.mjs", app));
// Join by phone (rooms.*): the real store over in-memory collections (its rules: scripts/rooms-server.test.mjs).
const { createRooms } = await import(new URL("server/rooms/core.mjs", app));
const { roomCollections, fakeCollection: roomCollection } = await import(new URL("../../scripts/rooms-test-stores.mjs", app));
const { createRoomAsks } = await import(new URL("server/rooms/asks.mjs", app));
// The sound of a presentation (presentations.getSound, setSound): the real store over in-memory collections. No music
// service is set up here, so nothing is made and nothing is paid (its rules: scripts/sound-*.test.mjs).
const { createSlateSound } = await import(new URL("server/sound/core.mjs", app));
const { createMemoryCollection: soundRows } = await import(new URL("../../scripts/fakes/mongo-memory.mjs", app));
// An agent's card for its person (signoffs.request, evidence.request): the real store over an in-memory collection.
const { createPendingCards } = await import(new URL("server/pending-cards/core.mjs", app));
// The huddle's link (huddle.link, conversational parity U4): the real core, no call open, calls configured here.
const { createHuddleLinks } = await import(new URL("server/huddle/link.mjs", app));
// smartComponents.draft (2026-11-30): the drafting is a stand-in (no model); the builder slate is the library's own.
const { createComponentDrafts } = await import(new URL("server/library/component-draft.mjs", app));
const { parseComponentDraft } = await import(new URL("server/methods/workshop-component-draft.mjs", app));
// Agent parity 2 (2026-11-30): a board changed in words (its conversation a stand-in), a slate's versions, presenting live.
const { boardEditsBetween } = await import(new URL("server/library/board-edits.mjs", app));
const { createSlateVersions } = await import(new URL("server/slate-versions/core.mjs", app));
// Team from a shared slate (team.fromSlate, 2026-12-10): the real service over the probe's slates, with no one else live on
// them (its rules: scripts/team-from-slate.test.mjs).
// turned-off accounts of a self-hosted server (accounts.turnedOff, accounts.turnOn), and the rule for who opens a slate with a token
const { createTurnOnAccount } = await import(new URL("server/teams/turn-on-account.mjs", app));
const { createApiTokenService } = await import(new URL("server/api-token-core.mjs", app));
const { problem } = await import(new URL("server/actions/errors.mjs", app));
const { createTeamFromSlate } = await import(new URL("server/teams/from-slate-core.mjs", app));
// Infographics (2026-12-03): the planning model is a stand-in (scripts/infographic-fakes.mjs: answers in turn, no
// spend) and so is the compiler; the actions, their gate and their refusals are the app's. Their full rules:
// scripts/infographic-actions.test.mjs.
const { call: toolCall, fakeCompiler, scriptedModel } = await import(new URL("../../scripts/infographic-fakes.mjs", app));
const { infographicsConfig } = await import(new URL("server/infographics/config.mjs", app));

// Who else calls, each with every scope the methods they try ask for, so that only the app's own rule refuses them. A guest has no token.
const OTHERS = {
  "admin-token": { userId: "owner", scopes: ["ai:admin:read", "ai:admin"] },
  "student-token": { userId: "maya", scopes: ["ai:admin:read", "ai:admin", "slates:read"] },
  "other-teacher-token": { userId: "rosa", scopes: ["ai:admin:read", "ai:admin", "slates:read"] },
};
const at = (doc, path) => path.split(".").reduce((value, key) => value?.[key], doc);
function put(doc, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  let target = doc;
  for (const key of keys) target = target[key] ??= {};
  target[last] = value;
}
const matches = (doc, query) => Object.entries(query).every(([path, want]) => {
  // slates.undo takes an edit no other call holds ($or of no hold and a stale one).
  if (path === "$or") return want.some((branch) => matches(doc, branch));
  const have = at(doc, path);
  if (want && typeof want === "object") {
    if ("$lt" in want) return have != null && have < want.$lt;
    if ("$ne" in want) return want.$ne === null ? have != null : have !== want.$ne;
    // slates.undo and slates.redo read the caller's receipts by these.
    if ("$exists" in want) return (have !== undefined) === want.$exists;
    if ("$gt" in want) return have > want.$gt;
  }
  return (have ?? null) === want;
});
// A Meteor findOneAsync's sort: { field: 1 | -1 }, in order.
const sorted = (rows, sort = {}) => [...rows].sort((a, b) => {
  for (const [path, dir] of Object.entries(sort)) {
    const x = at(a, path) ?? -Infinity, y = at(b, path) ?? -Infinity;
    if (x !== y) return x < y ? -dir : dir;
  }
  return 0;
});

/** Enough of a Mongo collection, raw and Meteor-shaped, for the API handlers. */
function collection(rows = []) {
  const update = (selector, { $set = {}, $inc = {}, $push = {} }) => {
    const doc = rows.find((row) => matches(row, selector));
    if (!doc) return 0;
    for (const [path, value] of Object.entries($set)) put(doc, path, structuredClone(value));
    for (const [path, value] of Object.entries($inc)) put(doc, path, (at(doc, path) ?? 0) + value);
    for (const [path, value] of Object.entries($push)) put(doc, path, [...(at(doc, path) ?? []), ...structuredClone(value.$each)]);
    return 1;
  };
  return {
    rows,
    findOne: async (query) => structuredClone(rows.find((row) => matches(row, query)) ?? null),
    insertOne: async (row) => { rows.push(structuredClone(row)); },
    updateOne: async (selector, modifier) => ({ matchedCount: update(selector, modifier) }),
    findOneAsync: async (query, options = {}) => structuredClone(sorted(rows.filter((row) => matches(row, query)), options.sort)[0] ?? null),
    // A Meteor insert gives the row an _id when it has none.
    insertAsync: async (row) => { rows.push(structuredClone({ _id: "row-" + rows.length, ...row })); },
    updateAsync: async (selector, modifier) => update(selector, modifier),
  };
}

function note(id, text, xPos) {
  return { options: { id, text, shape: "rectangle", vectorPath: "rectangle", xPos, yPos: 100, width: 200, height: 100 },
    relationships: { associations: [] } };
}

function workshopSlate(shareId, workshop) {
  return { _id: shareId + "-id", shareId, userId: "owner", orgId: null, nodes: [], options: { isPrivate: true },
    lastSaved: 1, creative: { revision: 3, model: { version: 1, kind: "workshop", workshop } } };
}

async function instance(t) {
  // the librarys courses, seeded as at startup on production, for learn.enroll and the players actions
  const coursePack = { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), secrets: libraryCollection() };
  await seedCoursePack({ ...coursePack, courses: SEEDED_LIBRARY_COURSES, newId: () => "ev" + Math.random().toString(36).slice(2, 8) });
  const canvas = { _id: "canvas-id", shareId: "canvas", userId: "owner", orgId: null, lastSaved: 1,
    options: { name: "Probe", isPrivate: true }, nodes: [note("a", "Alpha", 0), note("b", "Beta", 300), note("c", "Gamma", 600)] };
  canvas.nodes[0].relationships.associations.push({ id: "a->b", parentId: "a", childId: "b", lineColor: "#333333", lineWidth: 3 });
  const map = createWorkshopMap();
  map.lanes.push({ id: "other", label: "Other", station: { column: 1, row: 1, next: [], outcome: "Other." } });
  const slates = collection([
    canvas,
    workshopSlate("lanes", { version: 1, title: "Record one",
      lanes: [{ id: "ready", label: "Pitches" }, { id: "slot", label: "Friday", capacity: 1 }, { id: "done", label: "Archive" }],
      cards: [{ id: "horn", label: "Horn", laneId: "ready", allowedLaneIds: ["ready", "slot"] }, { id: "chorus", label: "Chorus", laneId: "slot" }] }),
    workshopSlate("map", validateWorkshop(map)),
    // A knowledge check: one question, its answer rule naming where its answer is kept (none kept yet).
    workshopSlate("quiz", buildQuizBoard({ title: "Check", questions: [{ type: "single", prompt: "Who wrote the first program?", choices: ["Babbage", "Lovelace"], answer: "Lovelace" }] }).workshop),
  ]);
  const runs = collection();
  // Wave 2 (P05a): every writer saves through the app's save core, over the same collection.
  const saveCore = createSlateSaveCore({ slates, events: collection() });
  const stores = { slates, runs, saveCore, withTransaction: (action) => action({}) };
  const invites = [];
  const transfers = [];
  const handedOff = [];
  // Wave 2 (P08): the instance description and the account, on in-memory stores.
  const settings = { public: { env: "selfhost", baseUrl: "http://127.0.0.1" }, selfHosted: { workshopAI: false } };
  const accounts = createAccounts({
    settings, origin: "http://127.0.0.1",
    findUser: async (id) => (id === "owner" ? { _id: "owner", emails: [{ address: "owner@example.test", verified: true }], profile: { firstName: "Owner" } } : null),
    findOrganization: async () => null, listClaims: async () => [], listTiers: async () => [],
    countAiUsed: async () => 0, readAiAllowance: async () => ({ free: 10, pro: 200 }), canGenerate: async () => false,
  });
  const describer = createInstanceDescriber({
    settings, origin: "http://127.0.0.1", accounts, actions, rateLimits: RATE_LIMITS, mailAvailable: () => false,
    identity: () => resolveInstanceIdentity({ collection: memoryDriverCollection(), configuredId: "probe-instance-0001" }),
    engine: { version: "probe", operations: describeOperations(), workshopEdits: describeWorkshopEdits(), limits: LIMITS },
  });
  const idempotency = createIdempotencyStore({ collection: memoryDriverCollection() });
  // AI settings (any-ai): the real settings service on an in-memory store; Test connection is stubbed.
  const aiConnections = [], aiUses = new Map();
  const ownerOf = (owner) => (doc) => doc.ownerType === owner.type && doc.ownerId === owner.id;
  const ai = createAISettings({
    store: {
      listConnections: async (owner) => aiConnections.filter(ownerOf(owner)),
      saveConnection: async (owner, doc) => {
        const at = aiConnections.findIndex((row) => ownerOf(owner)(row) && row.name === doc.name);
        aiConnections.splice(at < 0 ? aiConnections.length : at, at < 0 ? 0 : 1, { ...doc, ownerType: owner.type, ownerId: owner.id });
      },
      removeConnection: async (owner, name) => { const at = aiConnections.findIndex((row) => ownerOf(owner)(row) && row.name === name); if (at >= 0) aiConnections.splice(at, 1); },
      getUse: async (owner) => aiUses.get(`${owner.type}:${owner.id}`) || { use: {} },
      setUse: async (owner, value) => { aiUses.set(`${owner.type}:${owner.id}`, value); },
    },
    master: null, settings, hosted: false,
    loadUser: async (id) => (id === "owner" ? { _id: "owner", orgId: null } : null),
    isAdmin: async () => false, isTeamAdmin: async () => false,
    check: async (connection) => ({ ok: true, reachable: true, models: [connection.model], modelListed: true, chat: "ok", tools: "yes", message: "Connected." }),
  });
  // The probe's deck of its canvas slate: a styled presentation, as Present saves one.
  const box = (x) => ({ rotation: 0, bbox: { x, y: 0, width: 120, height: 60 } });
  const deckLayout = { nodes: [{ nodeId: "a", description: "Plan", metrics: box(0), childrenNodes: [
    { nodeId: "b", description: "Beta", metrics: box(300), childrenNodes: [] },
    { nodeId: "c", description: "Gamma", metrics: box(600), childrenNodes: [] }] }] };
  const deckRow = { _id: "deck1", userId: "owner", version: 1, name: "Probe deck", presentationData: JSON.stringify(deckLayout), ...deckRecord({ layout: deckLayout, name: "Probe" }) };
  const restyles = [];
  // Accounts of this self-hosted server: a student and a teacher of another school beside the probe's owner, its administrator,
  // and three that are turned off. The rules and what else turning on does: scripts/turn-on-account.test.mjs.
  const off = { isDisabled: true, disabledAt: new Date(0) };
  const people = new Map([
    { _id: "owner" }, { _id: "maya", orgId: "hill", classroom: { student: true } }, { _id: "rosa", orgId: "lake" },
    { _id: "nia", ...off }, { _id: "ola", orgId: "crew", ...off }, { _id: "tom", ...off, classroom: { student: true } },
  ].map((user) => [user._id, { ...user, emails: [{ address: `${user._id}@example.test`, verified: true }] }]));
  const accountLog = [];
  const turnOnAccount = createTurnOnAccount({
    isAdmin: async (id) => id === "owner", selfHosted: () => true,
    refuse: (code, words) => problem({ forbidden: 403, not_found: 404, invalid_request: 400 }[code] ?? 409, code, words),
    store: {
      user: async (id) => people.get(id) ?? null,
      userByEmail: async (email) => [...people.values()].find((user) => user.emails[0].address === email) ?? null,
      turnedOff: async (limit) => [...people.values()].filter((user) => user.isDisabled).slice(0, limit),
      directoryTeams: async () => [], handedOver: async () => new Set(), teamNames: async (ids) => Object.fromEntries(ids.map((id) => [id, "Printers Guild"])),
      turnOn: async (id, modifier) => { for (const key of Object.keys(modifier.$unset)) delete people.get(id)[key]; return true; },
      intoTeam: async (_orgId, write) => write(), rejoining: async () => {}, membersChanged: async () => {}, record: async (entry) => { accountLog.push(entry); },
    },
  });
  // the app's own rule for everyone but the probe's owner, who owns every slate here
  const tokenRule = createApiTokenService({ slates, apiTokens: collection(), users: { findOneAsync: async ({ _id }) => people.get(_id) ?? null }, slateAccess: { find: () => ({ fetchAsync: async () => [] }) } });
  // The library: the probe's owner is also this server's administrator, so its token may review.
  const library = makeLibrary({ slates, saveCore, reviewers: ["owner"], users: { owner: { name: "Owner" } }, applyWorkshopOperations: createWorkshopOperations(stores) });
  await library.ready;
  const planned = [];
  // Parity (slates.list, slates.copy, slates.delete, comments.*): the app's rules have their own
  // tests (scripts/agent-parity.test.mjs). Here: the routes and the calls, on the same store.
  const comments = [];
  const deletedSlates = [];
  const protections = [];
  // Projects (drives of slates): the core's rules have their own tests (scripts/project-core.test.mjs,
  // project-actions-contract.test.mjs). Here: the routes and the calls, on the core's own stores.
  const projectsWorld = projectWorld({ users: [{ _id: "owner", profile: { firstName: "Owner" }, emails: [{ address: "owner@example.test", verified: true }] }] });
  const feedbackWorld = makeFeedback({ cloud: true });
  // Auto-organize: the agent's answer files every slate it is shown into one new folder.
  let organizeId = 0;
  const projectOrganizer = createProjectOrganizer({
    core: projectsWorld.core,
    stores: { reorgs: fakeCollection(), projects: projectsWorld.projects, slates: projectsWorld.slates },
    request: async (options) => {
      const shown = JSON.parse(options.prompts[0].content[0].text.replace(/^The project, as json: /, ""));
      return { json: { content: [{ type: "tool_use", input: { folders: [{ ref: "new:archive", name: "Archive", parent: shown.projectId }], moves: shown.slates.map((s) => ({ shareId: s.shareId, to: "new:archive", reason: "Older work" })) } }] } };
    },
    run: (fn) => fn({ route: "allowance", spentMicros: 4000 }),
    newId: () => `org${++organizeId}`,
  });
  // Walkthroughs: a stand-in store holding one saved walkthrough of the canvas (the real store's rules, the recorder and
  // the transcript: scripts/walkthroughs.test.mjs). Agents list, read and delete; only a browser records.
  const walkthroughRows = new Map([["walk1", {
    _id: "walk1", slateId: "canvas-id", shareId: "canvas", userId: "owner", by: "Owner", title: "Tour", status: "ready",
    createdAt: new Date(0), expiresAt: new Date(86400000), durationMs: 30000, parts: 1, type: "audio/webm",
    deck: { name: "Tour", viewpoints: [{ nodeIds: ["a"], narrative: "" }] }, transcript: { state: "done" }, summary: "A short tour.",
    chapters: [{ index: 0, step: 0, t0: 0, t1: 30000, title: "Start", text: "Hello there." }],
  }]]);
  const rooms = createRooms({ collections: roomCollections(), serverKey: "probe-rooms-key", origin: () => "http://127.0.0.1" });
  // infographics and Join by phone turned on here (SLATEBOX_INFOGRAPHICS, SLATEBOX_ROOMS): every client method is
  // called, infographics.* and rooms.* too
  // The join card's QR picture goes to a file store (rooms.showJoinCard); here a map of what was stored.
  const roomFiles = new Map();
  // classes.* and rosters.*: the person "owner" is a teacher; their classes and their roster file live in memory
  let rosterIds = 0;
  const rosterStore = Object.fromEntries(["users", "organizations", "permissions", "projects", "projectAccess", "slates", "connections", "identities", "classes", "runs"].map((name) => [name, rosterStores.memoryCollection()]));
  await rosterStore.users.insertOne({ _id: "owner", profile: { firstName: "Olive", lastName: "Owner" }, emails: [{ address: "owner@example.test", verified: true }] });
  const rosters = createRosterService({ stores: rosterStore, io: {
    newId: () => `r${(rosterIds += 1)}`, now: () => Date.parse("2026-12-03T12:00:00Z"), adminClaim: "admin", codeKey: "test-key", origin: () => "http://127.0.0.1",
    membershipStarting: async () => {}, endNamedAccess: async () => {},
    async createAccount({ first, last, classroom }) { const _id = `acct${(rosterIds += 1)}`; await rosterStore.users.insertOne({ _id, profile: { firstName: first, lastName: last }, ...(classroom && { classroom }) }); return _id; },
    readers: { csv: (bytes) => readOneRosterZip(bytes) },
    readPhoto: async () => ({ className: "Room 4", period: "", people: [{ first: "Maya", last: "R" }] }),
    deleteAccount: async (userId) => rosterStore.users.deleteOne({ _id: userId }),
    // copy forward (classes.copyForward): a slate copied into the new class, as the teacher's
    async copySlate({ source, owner, projectId, orgId }) { const _id = `copy${(rosterIds += 1)}`; await rosterStore.slates.insertOne({ ...source, _id, userId: owner._id, projectId, orgId }); return { slateId: _id }; },
  } });
  // a design's drawings follow the design studio's setting: on here, as it was after
  const studio = process.env.SLATEBOX_DESIGN;
  process.env.SLATEBOX_DESIGN = "1";
  t.after(picturesOn());
  t.after(() => { if (studio === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = studio; });
  let drawingIds = 0;
  const drawings = createShapeService({ shapes: drawingRows(), generations: drawingRows(), newId: () => `drawn${(drawingIds += 1)}`, model: "probe", run: (fn) => fn(), request: async () => ({ message: { content: STICKER } }) });
  // photos people add through a link (their limits and page: scripts/photo-links.test.mjs)
  const linkPhotos = [1, 2].map((n) => ({ _id: `lp${n}`, id: `lp${n}`, url: `https://files.example/2026/12/21/u_link_${n}.jpg`, width: 60, height: 40, addedAt: new Date(0) }));
  let photoLink = null;
  const photoLinks = {
    start: async () => { photoLink ??= { token: "t".repeat(32), on: true, createdAt: new Date(0), endsAt: new Date(1), added: 2, most: 300, reports: 0 }; },
    stop: async () => { photoLink.on = false; },
    forSlate: async () => ({ link: photoLink, photos: linkPhotos.map(({ _id, ...photo }) => photo) }),
    pick: async ({ ids }) => linkPhotos.filter((photo) => ids.includes(photo._id)),
    placed: async (ids) => { for (const id of ids) linkPhotos.splice(linkPhotos.findIndex((photo) => photo._id === id), 1); },
    remove: async ({ ids }) => { const before = linkPhotos.length; for (const id of ids) linkPhotos.splice(linkPhotos.findIndex((photo) => photo._id === id), 1); return before - linkPhotos.length; },
  };
  const pictureCredit = { id: "cma:1", title: "Lighthouse", source: "The Cleveland Museum of Art", license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", page: "https://clevelandart.org/art/1" };
  const slateSound = createSlateSound({
    sounds: soundRows(), tracks: soundRows(), parts: soundRows(), uses: soundRows(),
    newId: () => "track", factsOf: (_slate, user) => ({ user, owner: user, classId: null, teamHasClasses: false }),
  });
  const registry = createAppRegistry({ infographics: true, rooms: true, photoLinks: true, deps: {
    photoLinks,
    photoAllowed: (url) => /^(\/files\/|https:\/\/files\.example\/)/.test(url),
    fetchPicture: async () => ({ bytes: Buffer.from("photo") }),
    pictures: {
      search: async () => ({ items: [{ id: "cma:1", title: "Lighthouse", width: 60, height: 40, thumbnail: "", credit: pictureCredit }], more: false }),
      take: async () => ({ key: "k", url: "/files/2026/12/21/u_owner_9.jpg", width: 60, height: 40, credit: pictureCredit }),
      remove: async () => {},
    },
    rooms,
    roomAsks: createRoomAsks({ collection: roomCollection("roomAsks") }),
    huddleLinks: createHuddleLinks({ openCall: async () => null, configured: () => null, appOrigin: () => "http://127.0.0.1" }),
    pendingCards: createPendingCards({ collection: roomCollection("pendingChatCards"), appOrigin: () => "http://127.0.0.1" }),
    photos: {
      store: async ({ userId, ext }) => { const key = `2026/12/03/u_${userId}_${roomFiles.size + 1}.${ext}`; roomFiles.set(key, true); return { key, url: `/files/${key}` }; },
      remove: async (key) => { roomFiles.set(key, false); },
      clean: async (bytes) => ({ bytes, type: "image/jpeg", ext: "jpg", width: 60, height: 40 }),
      limit: { take: () => true },
    },
    walkthroughs: {
      read: async (id) => walkthroughRows.get(id) || null,
      list: async (slateId) => [...walkthroughRows.values()].filter((row) => row.slateId === slateId),
      remove: async (id) => walkthroughRows.delete(id),
    },
    voting: createVoting({ collection: memoryDriverCollection(), newId: () => "round1" }),
    ideas: createIdeas({ collection: memoryDriverCollection(), newId: () => "idea" + Math.random().toString(36).slice(2, 8) }),
    publicCatalog: createPublicCatalog({ items: coursePack.items, versions: coursePack.versions, appOrigin: () => "https://app.example", siteOrigin: () => "https://slatebox.com", cacheMs: 0 }),
    learn: (() => {
      const keys = createLearnKeys({ collection: memoryDriverCollection() });
      const attempts = createLearnAttempts({ collection: memoryDriverCollection() });
      const progress = createLearnProgress({ collection: fakeCollection() });
      const store = createCertificateStore({ collection: fakeCollection() });
      const certificates = Object.assign(createCertificates({ store, users: projectsWorld.users, attempts, origin: () => "https://app.example" }), { store });
      const assignments = createLearnAssignments({ collection: fakeCollection(), projectsCore: projectsWorld.core });
      const report = createLearnReport({ projectsCore: projectsWorld.core, progress, assignments, certificates, teamMembers: async (teamId) => projectsWorld.users.find({ orgId: teamId }).toArray() });
      const courses = createCourses({ projects: projectsWorld.projects, slates: projectsWorld.slates, access: projectsWorld.access, keys, attempts, progress, certificates, appOrigin: () => "https://app.example" });
      // the builder writes the projects world's slates through a save core of their own; the agent answers in turn
      const projectSaves = createSlateSaveCore({ slates: projectsWorld.slates, events: fakeCollection() });
      const slateIO = createSlateIO({ saveCore: projectSaves, applyPlan: applyPlanToJSON, removeSlate: async (_p, slate) => projectsWorld.slates.deleteOne({ _id: slate._id }), setParent: async () => {} });
      const answers = [
        { json: { content: [{ type: "tool_use", input: { title: "Probe AI course", modules: [{ title: "Basics", steps: [
          { ref: "intro", kind: "read", title: "What a model is", goal: "The idea.", facts: [{ text: "A model learns from examples.", source: "https://en.wikipedia.org/wiki/Machine_learning" }] },
          { ref: "drill", kind: "exercise", title: "A tabletop", format: "incident-tabletop" },
        ] }] } }] } },
        { json: { content: [{ type: "tool_use", input: { notes: [{ text: "A model learns from examples.", factIds: ["intro-f1"] }] } }] } },
        { json: { content: [{ type: "tool_use", input: { notes: [{ text: "Models learn from examples, simply put.", factIds: ["intro-f1"] }] } }] } },
      ];
      const builder = createCourseBuilder({
        suggestions: fakeCollection(), buildStore: fakeCollection(), projects: projectsWorld.projects, slates: projectsWorld.slates, projectsCore: projectsWorld.core,
        courses, keys, slateIO, request: async () => answers.shift(), run: async (fn) => fn({ route: "allowance", spentMicros: 0 }),
        newId: (() => { let n = 0; return () => `cs${++n}`; })(), appOrigin: () => "https://app.example",
      });
      const sessions = createLearnSessions({ collection: fakeCollection(), newId: () => "run1" });
      const enrollments = createEnrollments({
        enrollments: libraryCollection(), responses: libraryCollection(), items: coursePack.items, versions: coursePack.versions, secrets: coursePack.secrets,
        progress, attempts, certificates, grade: { read: readPlacements, quiz: gradeQuiz }, isReviewer: async (userId) => userId === "owner", appOrigin: () => "https://app.example",
        compiledFallback: createCompiledFallback({ courses: SEEDED_LIBRARY_COURSES }),
      });
      return { keys, attempts, progress, courses, certificates, assignments, report, builder, sessions, enrollments, moveCounts: async () => ({}) };
    })(),
    // The slate trail (trail.*): the projects world's slates as their owner or a project role opens them.
    slateTrail: (() => {
      const parents = new Map();
      return {
        lookFor: (principal) => async (shareId) => {
          const slate = await projectsWorld.slates.findOne({ shareId });
          if (!slate) return null;
          const role = slate.userId === principal.userId ? "owner" : slate.projectId ? await projectsWorld.access.roleFor({ _id: principal.userId }, slate.projectId, { token: true }) : null;
          if (!role) return { readable: false };
          return { readable: true, edit: ["owner", "manager", "editor"].includes(role), name: slate.options.name, level: null, up: parents.has(shareId) ? { shareId: parents.get(shareId) } : null };
        },
        setParent: async (shareId, parent) => (parent ? parents.set(shareId, parent) : parents.delete(shareId)),
      };
    })(),
    feedback: feedbackWorld.service,
    projects: projectsWorld.core,
    // where a new slate may go (place.mjs): projects.items.add puts a library item's copy in a project
    placeSlate: (user, projectId, options) => checkPlacement({ access: projectsWorld.access }, user, projectId, options),
    projectOrganizer,
    rosters,
    library: library.library,
    // Infographics: the model answers a fact sheet and a plan in turn (a stand-in, nothing is spent).
    infographics: (() => {
      const kept = new Map();
      const model = scriptedModel([
        toolCall("record_facts", { facts: [{ id: "f1", text: "Hybrid share", value: 52, unit: "%", display: "52%", source: "s2", quote: "52% of US workers were on a hybrid schedule" }] }),
        toolCall("plan_infographic", { title: "Remote work in 2026", keyMessage: "Most US workers now mix office and home.",
          sections: [{ id: "stats", kind: "stat", heading: "Where people work", data: { items: [{ label: "Hybrid", value: { fact: "f1" } }] } }, { id: "foot", kind: "footer", data: { sources: true } }] }),
      ]);
      return {
        config: () => infographicsConfig({}),
        ask: model.ask,
        metered: async (_principal, _which, fn) => ({ value: await fn(), cost: { route: "allowance", micros: 0 } }),
        readUrl: async () => { throw new Error("no page is read in this probe"); },
        render: null,
        plans: {
          put: async (userId, plan, key) => { const id = `plan${kept.size + 1}`; kept.set(id, { userId, plan, key }); return id; },
          get: async (userId, id) => (kept.get(id)?.userId === userId ? kept.get(id).plan : null),
          find: async (userId, key) => { const hit = [...kept.entries()].reverse().find(([, v]) => v.userId === userId && v.key === key); return hit ? { planId: hit[0], plan: hit[1].plan } : null; },
        },
        makePicture: async () => { throw new Error("no picture is made in this probe"); },
        newId: (() => { let n = 0; return () => `ig${++n}`; })(),
        themeById: (id) => ({ id }),
        // the stand-in compiler's notes, with a shape the engine's operation check takes
        ...(() => {
          const compiler = fakeCompiler();
          const shaped = (made) => ({ ...made, operations: made.operations.map((op) => (op.kind === "add_nodes" ? { ...op, shape: "rectangle" } : op)) });
          return { ...compiler, compile: (c, o) => shaped(compiler.compile(c, o)), compileVariants: (c, o) => compiler.compileVariants(c, o).map(shaped) };
        })(),
        recompileSection: () => [],
        checkContent: () => { throw new Error("infographics: checkContent is not built yet (AppA)"); },
      };
    })(),
    // Sign-offs (attestations.list and get): the core's rules have their own tests (scripts/attestations.test.mjs); here, the routes.
    attestations: {
      list: async (_p, { shareId }) => ({ shareId, current: { revision: 1, contentHash: "a".repeat(64), reviewed: true }, chain: { ok: true, checked: 1, problem: null }, attestations: [{ attestationId: "attAbcdefgh123456789", contentHash: "a".repeat(64) }] }),
      get: async (_p, { attestationId }) => ({ attestationId, contentHash: "a".repeat(64), access: "full", chainOk: true }),
    },
    componentDrafts: createComponentDrafts({
      draft: async () => parseComponentDraft({ version: 1, title: "Hiring pipeline",
        lanes: [{ id: "applied", label: "Applied" }, { id: "screen", label: "Phone screen" }, { id: "onsite", label: "Onsite", capacity: 5 }, { id: "offer", label: "Offer" }],
        cards: ["Priya Raman", "Tom Becker", "Ana Ruiz", "Lee Park", "Sam Ortiz", "Jo Kim"].map((label, i) => ({ id: `c${i}`, label, laneId: "applied" })),
        rules: [{ kind: "one-step" }] }),
      library: { canBuildDrafted: (principal) => library.library.canBuildDrafted(principal), buildDrafted: (principal, input) => library.library.buildDrafted(principal, input) },
      // smartComponents.refine: the board's conversation, stood in for (no model): it proposes a Blocked lane
      chat: async ({ input }) => {
        const workshop = (await slates.findOne({ shareId: input.shareId })).creative.model.workshop;
        return { reply: "Added a Blocked lane.", workshop: { ...workshop, lanes: [...workshop.lanes, { id: "blocked", label: "Blocked", capacity: 3 }] } };
      },
      editsBetween: boardEditsBetween,
    }),
    // versions.*: the canvas's one automatic version (its rules: scripts/slate-versions.test.mjs)
    slateVersions: createSlateVersions({
      snapshots: (() => {
        const rows = [{ _id: "ver1", slateId: "canvas-id", userId: "owner", snapshot: JSON.stringify({ options: { id: "canvas-id", name: "Probe" }, nodes: [note("a", "Alpha", 0)] }), created: new Date(1) },
          // somebody else's version of the same slate: never in the owner's list
          { _id: "ver-maya", slateId: "canvas-id", userId: "maya", snapshot: "{}", created: new Date(2) }];
        // (read as the database reads them: $or, $exists, $in, $ne, and null for a field that is not there)
        const is = (have, value) => (have ?? null) === value;
        const match = (query) => (row) => Object.entries(query).every(([key, value]) => (key === "$or" ? value.some((one) => match(one)(row)) : value && "$exists" in Object(value) ? (key in row) === value.$exists : Array.isArray(value?.$in) ? value.$in.some((one) => is(row[key], one)) : value && "$ne" in Object(value) ? !is(row[key], value.$ne) : is(row[key], value)));
        return {
          find: async (query, { skip, limit }) => rows.filter(match(query)).slice(skip, skip + limit),
          count: async (query) => rows.filter(match(query)).length,
          findOne: async (query) => rows.find(match(query)) || null,
          // (a restore keeps the slate as it was right before, and tells whoever's words it replaced)
          keep: async (row) => { rows.unshift(row); },
          drop: async (id) => { rows.splice(rows.findIndex((row) => row._id === id), 1); },
          words: async (query, limit) => rows.filter(match(query)).slice(0, limit),
          setWords: async () => true,
        };
      })(),
      projectRoleOf: async () => null, projectCan: () => false, saveCore,
    }),
    // presentations.live.*: the live session on the canvas's own row (its rules: scripts/presentations-live-agent.test.mjs)
    liveSessions: {
      resolve: async (shareId) => { const slate = await slates.findOne({ shareId }); return slate && { slateBase: slate, accessLevel: "edit", canEdit: true }; },
      boards: {
        async findOneAndUpdate(selector, update) {
          // the stored row itself (findOne answers a copy)
          const slate = slates.rows.find((row) => row.shareId === "canvas");
          for (const [key, value] of Object.entries(selector)) {
            if (key === "$expr") { if (!(slate.livePresentation?.expiresAt > Date.now())) return null; continue; }
            if (key === "livePresentation") { if (JSON.stringify(slate.livePresentation ?? null) !== JSON.stringify(value)) return null; continue; }
            if ((at(slate, key) ?? null) !== value) return null;
          }
          if (update.$unset) delete slate.livePresentation;
          for (const [key, value] of Object.entries(update.$set || {})) {
            if (key === "livePresentation") slate.livePresentation = structuredClone(value);
            else slate.livePresentation[key.split(".")[1]] = value;
          }
          for (const [key, value] of Object.entries(update.$max || {})) slate.livePresentation[key.split(".")[1]] = Math.max(slate.livePresentation[key.split(".")[1]], value);
          return { livePresentation: structuredClone(slate.livePresentation) };
        },
      },
    },
    listSlates: async ({ userId, limit }) => slates.rows.filter((row) => row.userId === userId).slice(0, limit),
    deleteSlate: async (slate) => { deletedSlates.push(slate.shareId); return { deleted: true }; },
    // Sharing safety (invites.protect, trash.*): the cores' rules have their own tests
    // (scripts/link-protection.test.mjs, scripts/slate-trash.test.mjs). Here: the routes and the calls.
    linkProtection: {
      protect: async (_p, { shareId, password, expiresAt }) => { protections.push({ shareId, password, expiresAt }); return { shareId, inviteId: null, passwordProtected: typeof password === "string", expiresAt: expiresAt ?? null }; },
    },
    trash: {
      list: async () => ({ slates: deletedSlates.map((shareId) => ({ shareId, name: "Probe copy", projectId: null, yours: true, deletedAt: new Date(0).toISOString(), purgeAt: new Date(30 * 86400000).toISOString() })), keptDays: 30 }),
      restore: async (_p, shareId) => { deletedSlates.splice(deletedSlates.indexOf(shareId), 1); return { shareId, restored: true, projectId: null }; },
      purge: async (_p, shareId) => ({ shareId, purged: true }),
      purgeAll: async () => ({ purged: deletedSlates.length, failed: 0, more: false }),
    },
    resolveSlateForUser: async (shareId, userId) => {
      const slate = await slates.findOne({ shareId });
      return slate && { slate, canRead: true, canEdit: slate.userId === userId };
    },
    publishedPresentation: async () => null,
    newId: () => "copied-id",
    generateShareId: async () => "copied",
    userName: async () => "Owner",
    comments: {
      list: async ({ slateId, nodeId }) => comments.filter((c) => c.slateId === slateId && (!nodeId || c.nodeId === nodeId)),
      add: async (row) => { comments.push({ ...row, _id: "k" + (comments.length + 1) }); return "k" + comments.length; },
      resolve: async ({ slateId, nodeId, resolved }) => comments.filter((c) => c.slateId === slateId && c.nodeId === nodeId).map((c) => (c.resolved = resolved)).length,
      get: async ({ slateId, commentId }) => comments.find((c) => c.slateId === slateId && c._id === commentId) ?? null,
      remove: async ({ commentId }) => { comments.splice(comments.findIndex((c) => c._id === commentId), 1); return 1; },
    },
    ai,
    latestPresentation: async (shareId, userId) => (shareId === "canvas" && userId === "owner" ? deckRow : null),
    savePresentation: async (id, set) => { restyles.push([id, set.style]); Object.assign(deckRow, set); },
    saveScenes: async (_id, change) => { const kept = table(deckRow); return saveScenes({ find: kept.find, update: kept.update.bind(kept) }, change); },
    solids: createSolidRunner(WORKER),
    // presentations.create: Present's planner, stood in for (the AI is not reached here).
    createPresentation: async (request) => {
      planned.push(request);
      return { row: { ...deckRow, _id: request.preview ? null : "deck2", version: request.preview ? null : 2 }, automatic: false, reason: "" };
    },
    slateSound: {
      read: (slate, userId) => slateSound.read(slate, { _id: userId }),
      set: (slate, userId, change) => slateSound.set(slate, { _id: userId }, change),
      make: (slate, userId, asked, how) => slateSound.make(slate, { _id: userId }, asked, how),
      choices: (slate, userId, may) => slateSound.choices(slate, { _id: userId }, may),
    },
    instance: describer,
    accounts,
    turnOnAccount,
    aiControlAdmin: async (userId) => userId === "owner",
    // Wave 2 (P07): the service also says what the caller may do; the probe owns every slate.
    authorizeTokenForSlate: async (token, shareId, write) => {
      if (token.userId !== "owner") return tokenRule.authorizeTokenForSlate(token, shareId, write);
      const slate = await slates.findOne({ shareId });
      return { authorized: Boolean(slate), slate,
        access: { role: "EDIT", canEdit: true, isOwner: true, linkRole: null, grantKey: null } };
    },
    readSlate: createSlateReader({ listComments: async () => [], findPresentation: async () => null,
      appOrigin: () => "http://127.0.0.1", embedOrigin: () => "http://127.0.0.1" }),
    // embeds.get (oEmbed): the open rule and the /present rule have their own tests (scripts/oembed.test.mjs); here, the
    // route. A public slate opens to nobody signed in; the probe's canvas slate has a published deck.
    oembed: createOembed({
      origin: () => "http://127.0.0.1",
      openSlate: async (key) => { const slate = await slates.findOne({ shareId: key }); return slate?.options?.isPublic ? { slate, accessLevel: "READ" } : null; },
      explainSlate: async (key) => { const slate = await slates.findOne({ shareId: key }); return slate ? { shareId: slate.shareId, visibility: slate.options?.isPublic ? "public" : slate.options?.isUnlisted ? "unlisted" : "private", linkKey: null } : null; },
      publishedPresentation: async (shareId) => (shareId === "canvas" ? { name: "Probe deck" } : null),
    }),
    saveCore,
    applyWorkshopOperations: createWorkshopOperations(stores),
    createPrivateSlate: createPrivateSlateOperation({ ...stores, users: collection([{ _id: "owner", orgId: null }]),
      generateShareId: async () => "created", appOrigin: () => "http://127.0.0.1" }),
    // The invitation core needs Mongo transactions; its own tests cover it. Here: the route and the call.
    manageInvite: async ({ shareId, key, body, inviteId, revoke }) => {
      invites.push({ shareId, key, body, inviteId, revoke });
      return { status: 200, body: revoke ? { shareId, inviteId, revoked: true }
        : { shareId, inviteId: "e".repeat(32), role: body.role, url: "http://127.0.0.1/canvas/x" } };
    },
    applySlateOperationPlanToJSON: applyPlanToJSON,
    operationRuns: runs,
    appOrigin: () => "http://127.0.0.1",
    // Agents on the canvas: the real store, in memory.
    presence: createAgentPresence({ collection: memoryCollection(), secret: "probe",
      findUser: async () => ({ _id: "owner", profile: { firstName: "Owner" } }) }),
    // Agent tasks: the real store, in memory (the Slatebox agent has its own tests,
    // scripts/agent-tasks.test.mjs). Here: an open task asked, claimed, noted and handed on.
    agentTasks: {
      store: createAgentTasks({ collection: memoryCollection(), newId: () => "task" + (handedOff.length + 1) }),
      labelOf: async (principal) => (principal.kind === "agent" ? "Owner's agent" : "Owner"),
      onAssigned: (task) => handedOff.push(task.assignee),
    },
    // Team export and import: the archive, its addresses and who may use them have their own
    // tests (scripts/team-export.test.mjs). Here: the routes and the calls.
    teamTransfer: {
      startExport: async (userId) => (transfers.push(["export", userId]), { downloadUrl: "http://127.0.0.1/team-transfer/export/" + "t".repeat(43), method: "POST", expiresAt: "2026-11-22T00:15:00.000Z", team: { name: "Probe" }, members: 1, slates: 3 }),
      startImport: async (userId) => (transfers.push(["import", userId]), { uploadUrl: "http://127.0.0.1/team-transfer/import/" + "u".repeat(43), method: "POST", expiresAt: "2026-11-22T01:00:00.000Z" }),
      listImports: async () => [{ _id: "imp1", state: "pending", orgId: "team2", teamName: "Probe", createdAt: new Date(0), expiresAt: new Date(86400000) }],
      getImport: async (_userId, importId) => ({ _id: importId, state: "pending", orgId: "team2", teamName: "Probe", report: { team: { name: "Probe" }, sections: { slates: { created: 3, skipped: 0 } } } }),
      confirmImport: async (_userId, importId, options) => (transfers.push(["confirm", importId, options.invite]), { importId, state: "confirmed", teamId: "team2", invited: { sent: 0, needsConsent: [], mailDisabled: 0, unverified: ["dana@probe.test"] } }),
      inviteImported: async (_userId, importId, email) => (transfers.push(["invite", importId, email]), { importId, email, outcome: "sent" }),
      discardImport: async (_userId, importId) => (transfers.push(["discard", importId]), { importId, state: "discarded" }),
    },
    // The team's open invitations: whose they are and who may touch them has its own tests
    // (scripts/team-invitation-methods.test.mjs). Here: the routes and the calls.
    teamInvitations: {
      list: async () => ({ invitations: [{ invitationId: "inv1", email: "dana@probe.test", firstName: "Dana" }] }),
      resend: async (_principal, id) => (transfers.push(["resend", id]), { invitationId: id, sent: true }),
      takeBack: async (_principal, id) => (transfers.push(["take back", id]), { invitationId: id, takenBack: true }),
    },
    // Video notes (server/media): a looked-up video, as the host would answer it.
    media: async (url) => ({ found: true, media: { provider: "youtube", id: "dQw4w9WgXcQ", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "A talk", author: "Probe" } }),
    // A read-only seat in a slate's live room (slates.live): the relay's own access check and room
    // token have their own tests (scripts/mobile-viewer.test.mjs). Here: the route and the call.
    relayLive: { live: async ({ shareId }) => ({ code: "ok", wsUrl: "wss://relay.probe.test", room: "room-" + shareId, token: "probe.seat", exp: 1800000900, role: "read" }) },
    // show_slate's view tokens (slates.view): the store and its route have their own tests
    // (scripts/mcp-apps.test.mjs). Here: the route and the call.
    slateViews: createSlateViews({ collection: memoryCollection() }),
    // Export (exports.slate, exports.presentation): the file is kept for its download address. The
    // pages, the picture and the route have their own tests (scripts/slate-export.test.mjs).
    exportFiles: createExportFiles({ collection: memoryDriverCollection() }),
    // Links anyone can open (links.*): the record, the pages and the rules have their own tests
    // (scripts/shared-links*.test.mjs). Here: the routes, the calls and the person's yes.
    sharedLinks: (() => {
      let row = null;
      const now = "2026-12-22T00:00:00.000Z";
      const live = () => (row?.on ? row : null);
      return {
        on: () => true, refusal: async () => null, mayShare: async () => true, linkOf: async () => live(), idFor: async () => row?._id,
        open: async () => (live() ? { state: "on", link: row } : { state: "off" }),
        notMade: async () => ({ never: [], unsure: [] }),
        ask: async (_who, slate, asked) => ({ edit: `${slate.revision}:${asked.forms}`, say: "Anyone with the link can open it." }),
        share: async (_who, slate, asked) => (row = { _id: "Lk22probeProbeProbe222", on: true, version: 1, shareId: slate.shareId, revision: slate.revision ?? 0, deckKey: null, forms: asked.forms, createdAt: now, updatedAt: now, madeBy: { kind: "agent", name: "Probe" } }),
        planOff: async (_who, linkId) => ({ linkId, say: "The link stops working." }),
        turnOff: async (_who, linkId) => { row.on = false; return { linkId, shareId: row.shareId, say: "The link is off." }; },
        mine: async () => (live() ? [{ row, slate: await slates.findOne({ shareId: row.shareId }) }] : []),
      };
    })(),
    // Who calls (the app's deps.loadUser): the shape library is per person and team.
    loadUser: async (id) => (id === "owner" ? { _id: "owner", orgId: null } : null),
    // team.fromSlate: the owner is a saved account with no team yet, and no one else is live on the probe's slates.
    teamFromSlate: createTeamFromSlate({
      stores: { cards: memoryDriverCollection() },
      io: {
        slate: async (shareId) => slates.findOne({ shareId }),
        account: async (id) => (id === "owner" ? { _id: "owner", profile: { firstName: "Probe" } } : null),
        accounts: async () => new Map(),
        staffCheck: async () => () => false,
        rows: async () => [],
        team: async () => null,
        multi: async () => true,
        funnel: () => {},
      },
    }),
    // Custom shapes: drawing (a model) and the library have their own tests
    // (scripts/ai-shapes.test.mjs). Here: the routes and the calls.
    shapes: {
      ...drawings,
      generate: async (who, input) => ({ requestId: "r1", cached: false, candidates: [{ candidateId: "c1", name: "Box", d: "M0 0H100V60H0Z", fillRule: "nonzero", aspect: 1.667, textBox: { x: 0.04, y: 0.07, w: 0.92, h: 0.86 }, describe: input.describe, who: who.userId }] }),
      library: { ...drawings.library, list: async () => ({ shapes: [{ id: "s1", name: "Box", aspect: 1.667, fillRule: "nonzero", visibility: "private", mine: true, d: "M0 0H100V60H0Z" }] }), used: async () => {} },
      icons: { search: async (who, input) => ({ icons: [{ iconId: "7", name: input.q, d: "M0 0H100V60H0Z", fillRule: "nonzero", aspect: 1.667, textBox: null, credit: { text: `${input.q} by Ann from Noun Project`, url: "https://thenounproject.com/icon/7/" }, license: null, who: who.userId }], hasMore: false, credit: { text: "Icons from Noun Project", url: "https://thenounproject.com" } }) },
      resolve: async (_who, shape) => (shape === "c1"
        ? { custom: { name: "Box", d: "M0 0H100V60H0Z", fillRule: "nonzero", aspect: 1.667, ref: { id: "s1", name: "Box" } }, libraryId: "s1" }
        : { builtin: "ellipse" }),
    },
  }, idempotency });
  const gate = createGate({
    registry,
    manifest: buildClientManifest(registry),
    readSlate: (shareId) => slates.findOne({ shareId }),
    audienceOf: () => "private",
    isReplay: async (subject, key) => (await idempotency.get(subject, key))?.state === "done",
    store: createExecStore({ runs: memoryCollection(), confirmations: memoryCollection(), locks: memoryCollection() }),
  });
  const server = express();
  mountHttp(server, gatedRegistry(registry, gate), {
    express,
    authenticate: async (req) => (req.get("authorization") === "Bearer probe-token"
      ? { kind: "agent", tokenId: "token", teamId: null, userId: "owner", scopes: ["slates:read", "slates:write", "slates:share", "slates:delete", "ai:settings", "team:export", "team:import", "team:invites", "library:review", "projects:read", "projects:write", "projects:share", "classes:read", "classes:write"] }
      : ((other) => (other ? { kind: "agent", tokenId: `t-${other.userId}`, ...other } : null))(OTHERS[String(req.get("authorization")).slice("Bearer ".length)])),
  });
  const listener = server.listen(0, "127.0.0.1");
  await new Promise((resolve) => listener.once("listening", resolve));
  t.after(() => new Promise((resolve) => listener.close(resolve)));
  const baseUrl = "http://127.0.0.1:" + listener.address().port;
  const connect = async (token) => {
    const mcp = createSlateboxMcpServer({ exec: createExec({ baseUrl, token }) });
    const client = new Client({ name: "probe", version: "1.0.0" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await mcp.connect(serverSide);
    await client.connect(clientSide);
    t.after(async () => { await client.close(); await mcp.close(); });
    // As a host does: list first, so the SDK checks every exec result against outputSchema.
    await client.listTools();
    return client;
  };
  const client = await connect("probe-token");
  const called = new Set();
  /** Run a script through the MCP exec tool; returns the exec result. from: whose client (connect). */
  const exec = async (code, extra = {}, from = client) => {
    const result = await from.callTool({ name: "exec", arguments: { intent: "Probe", code, ...extra } });
    for (const call of result.structuredContent?.calls ?? []) called.add(call.method);
    return result.structuredContent ?? { status: "refused", text: result.content[0].text };
  };
  /** A script that must complete; returns its result. */
  const ok = async (code, extra) => {
    const out = await exec(code, extra);
    assert.equal(out.status, "completed", JSON.stringify(out.error ?? out.confirmation ?? out));
    return out.result;
  };
  /** A script the gate holds: confirm it as a person would, and check it then saves once. */
  const confirmed = async (code, rules, from = client) => {
    const held = await exec(code, {}, from);
    assert.equal(held.status, "confirmation_required", JSON.stringify(held.error ?? held));
    assert.deepEqual(held.confirmation.reasons.map((r) => r.rule).sort(), [...rules].sort());
    const out = await exec(code, { confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey }, from);
    assert.equal(out.status, "completed", JSON.stringify(out.error ?? out.confirmation ?? out));
    const reused = await exec(code, { confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey }, from);
    assert.notEqual(reused.status, "completed", "a confirmation works once");
    return out.result;
  };
  const stored = async (shareId) => slates.findOne({ shareId });
  const texts = async () => (await stored("canvas")).nodes.map((n) => n.options.text);
  return { client, exec, ok, confirmed, called, stored, texts, invites, transfers, deckRow, restyles, planned, comments, deletedSlates, protections, handedOff, projectsWorld, rooms, roomFiles, rosterStore, connect, people, accountLog };
}

// Every canvas edit names the revision it was made on (required since release/agentic): the
// script reads the slate first, as an agent does.
const edit = (operations, extra = "") =>
  `const { revision } = await slatebox.slates.get({ shareId: "canvas" });
return slatebox.slates.applyOperations({ shareId: "canvas", expectedRevision: revision, userMessage: "Probe", plan: { message: "Edit", operations: ${JSON.stringify(operations)} }${extra} })`;

test("canvas edits change exactly the notes they name, and only when saved", async (t) => {
  const { ok, exec, confirmed, stored, texts } = await instance(t);

  const preview = await ok(edit([{ kind: "update_nodes", target: { ids: ["a"] }, changes: { text: "A1" } }], ', mode: "preview"'));
  assert.equal(preview.mode, "preview");
  assert.deepEqual(preview.operations[0].target, { ids: ["a"] });
  assert.deepEqual(await texts(), ["Alpha", "Beta", "Gamma"]);
  const runPreview = await exec(edit([{ kind: "update_nodes", target: { ids: ["a"] }, changes: { text: "A1" } }]), { mode: "preview" });
  assert.equal(runPreview.result.mode, "preview", "a run in preview mode previews every write");
  assert.deepEqual(await texts(), ["Alpha", "Beta", "Gamma"]);

  await ok(edit([{ kind: "update_nodes", target: { ids: ["a"] }, changes: { text: "A1" } }]));
  assert.deepEqual(await texts(), ["A1", "Beta", "Gamma"]);
  await ok(edit([{ kind: "update_nodes", target: { text: "beta" }, changes: { text: "B1" } }]));
  assert.deepEqual(await texts(), ["A1", "B1", "Gamma"]);

  const partial = await exec(edit([{ kind: "update_nodes", target: { text: "a" }, changes: { text: "x" } }]));
  assert.equal(partial.status, "failed");
  // Restated (w1): a save that matches no note is refused with 409 no_match.
  assert.deepEqual([partial.error.code, partial.error.status], ["no_match", 409]);
  // The script's read of the slate (200), then the refused save.
  assert.deepEqual(partial.calls.map((c) => [c.status, c.code]), [[200, undefined], [409, "no_match"]]);
  assert.deepEqual(await texts(), ["A1", "B1", "Gamma"]);

  const before = (await stored("canvas")).nodes.map((n) => [n.options.xPos, n.options.yPos]);
  await ok(edit([{ kind: "arrange_nodes", target: { ids: ["a", "b"] }, layout: "column" }]));
  const after = (await stored("canvas")).nodes.map((n) => [n.options.xPos, n.options.yPos]);
  assert.notDeepEqual(after.slice(0, 2), before.slice(0, 2));
  // A column: one x for both notes, one below the other.
  assert.equal(after[0][0], after[1][0]);
  assert.ok(after[1][1] > after[0][1]);
  assert.deepEqual(after[2], before[2]);

  // Deleting is held for the person (new with exec), then saved once on confirm.
  await confirmed(edit([{ kind: "delete_nodes", target: { ids: ["c"] } }]), ["removes"]);
  assert.deepEqual(await texts(), ["A1", "B1"]);
  const none = await exec(edit([{ kind: "delete_nodes" }]));
  assert.equal(none.status, "failed");
  assert.equal(none.error.code, "invalid_operation_plan");
  assert.deepEqual(await texts(), ["A1", "B1"]);
});

test("every client method succeeds against the app, and refusals keep status, code and details", async (t) => {
  const { ok, exec, confirmed, called, stored, texts, invites, transfers, deckRow, restyles, planned, comments, deletedSlates, protections, handedOff, projectsWorld, rooms, roomFiles, rosterStore, connect, people, accountLog } = await instance(t);

  const created = await ok(`return slatebox.slates.create({ brief: "Request -> Review", kind: "diagram" })`);
  assert.equal(created.shareId, "created");
  assert.ok((await stored("created")).nodes.length >= 2);
  assert.equal((await ok(`return (await slatebox.slates.get({ shareId: "canvas" })).nodeCount`)), 3);
  // Wave 2 (P08): the instance and the account reach scripts with no exec change.
  assert.equal((await ok(`return (await slatebox.instance.describe({})).view`)), "account");
  assert.equal((await ok(`return (await slatebox.account.get({})).id`)), "owner");
  const invite = await confirmed(`return slatebox.slates.issueInvite({ shareId: "canvas", role: "read" })`, ["widens_access"]);
  await confirmed(`return slatebox.slates.revokeInvite({ shareId: "canvas", inviteId: ${JSON.stringify(invite.inviteId)} })`, ["removes"]);
  // Each call reached the core once, with a derived retry key; the confirming rerun saved once.
  assert.deepEqual(invites.map((i) => i.revoke), [false, true]);
  assert.ok(invites.every((i) => /^x[0-9a-f]{40}:\d+$/.test(i.key)), JSON.stringify(invites.map((i) => i.key)));
  // Team from a shared slate (team.fromSlate, 2026-12-10): the preview names who would be invited (no one else is live on
  // the probe's slate) and the team the owner would get; the save is held for the person, then refused 409 no_one_here.
  const teamPlan = await ok(`return slatebox.team.fromSlate({ shareId: "canvas", project: true, mode: "preview" })`);
  assert.deepEqual(teamPlan, { shareId: "canvas", mode: "preview", count: 1, people: [], team: { name: "Probe's team", make: true, canInvite: true }, project: { name: "Probe", inProject: false } });
  const teamCall = `return slatebox.team.fromSlate({ shareId: "canvas" })`;
  const heldTeam = await exec(teamCall);
  assert.equal(heldTeam.status, "confirmation_required", JSON.stringify(heldTeam).slice(0, 300));
  assert.deepEqual(heldTeam.confirmation.reasons.map((r) => r.rule), ["widens_access"]);
  const nobody = await exec(teamCall, { confirm: heldTeam.confirmation.id, idempotencyKey: heldTeam.idempotencyKey });
  assert.deepEqual([nobody.status, nobody.error?.status, nobody.error?.code], ["failed", 409, "no_one_here"], JSON.stringify(nobody).slice(0, 300));

  await ok(edit([{ kind: "add_nodes", count: 1, shape: "circle", text: "Delta" }]));
  assert.deepEqual(await texts(), ["Alpha", "Beta", "Gamma", "Delta"]);
  await ok(edit([{ kind: "update_nodes", target: { ids: ["b"] }, changes: { backgroundColor: "#ff0000" } }]));
  assert.equal((await stored("canvas")).nodes[1].options.backgroundColor, "#ff0000");
  await ok(edit([{ kind: "connect_nodes", from: { ids: ["a"] }, to: { ids: ["c"] } }]));
  await ok(edit([{ kind: "update_connections", connectionIds: ["a->c"], changes: { label: "then" } }]));
  assert.equal((await stored("canvas")).nodes[0].relationships.associations.find((x) => x.id === "a->c").label, "then");
  await confirmed(edit([{ kind: "disconnect_nodes", from: { ids: ["a"] }, to: { ids: ["c"] } }]), ["removes"]);
  assert.deepEqual((await stored("canvas")).nodes[0].relationships.associations.map((x) => x.id), ["a->b"]);
  await ok(edit([{ kind: "arrange_nodes", target: { text: "Delta" }, layout: "row" }]));
  await confirmed(edit([{ kind: "delete_nodes", target: { text: "Delta" } }]), ["removes"]);
  await ok(edit([{ kind: "update_slate", changes: { name: "Renamed" } }]));
  assert.equal((await stored("canvas")).options.name, "Renamed");
  await ok(edit([{ kind: "update_nodes", target: { ids: ["a"] }, changes: { text: "Plan" } }]));
  assert.deepEqual(await texts(), ["Plan", "Beta", "Gamma"]);
  // slates.undo and slates.redo: the caller's own last edit, taken back and made again. One that removes
  // nothing (an undo of a rename) saves at once; one that removes notes (an undo of an add) is held for the
  // person, as a delete is, naming the edit it takes back.
  const undone = await ok(`return slatebox.slates.undo({ shareId: "canvas" })`);
  assert.equal(typeof undone.undone, "string");
  assert.deepEqual(undone.left, []);
  assert.deepEqual(await texts(), ["Alpha", "Beta", "Gamma"]);
  await ok(`return slatebox.slates.redo({ shareId: "canvas" })`);
  assert.deepEqual(await texts(), ["Plan", "Beta", "Gamma"]);
  await ok(edit([{ kind: "add_nodes", count: 1, shape: "circle", text: "Epsilon" }]));
  const unadded = await confirmed(`return slatebox.slates.undo({ shareId: "canvas" })`, ["removes"]);
  assert.equal(typeof unadded.undone, "string");
  assert.deepEqual(await texts(), ["Plan", "Beta", "Gamma"]);

  // A full lane: the rule's sentence, its code and status, the legal lanes and the board.
  const move = (card, lane, revision, extra = "") => `return slatebox.slates.applyOperations({ shareId: "lanes", plan: { message: "Move", operations: [{ kind: "move_workshop_card", cardId: "${card}", laneId: "${lane}", expectedRevision: ${revision} }] }${extra} })`;
  const full = await exec(move("horn", "slot", 3, ', mode: "preview"'));
  assert.equal(full.status, "failed");
  assert.deepEqual([full.error.status, full.error.code, full.error.message], [409, "move_refused", "It already holds 1 of 1 card."]);
  assert.deepEqual(full.error.details.legalLaneIds, []);
  assert.equal(full.error.details.workshop.revision, 3);
  const caught = await ok(`try { await slatebox.slates.applyOperations({ shareId: "lanes", mode: "preview", plan: { message: "Move", operations: [{ kind: "move_workshop_card", cardId: "horn", laneId: "slot", expectedRevision: 3 }] } }) }
catch (error) { if (error.code !== "move_refused") throw error; return error.details.legalLaneIds }`);
  assert.deepEqual(caught, []);
  await ok(move("chorus", "done", 3));
  assert.equal((await stored("lanes")).creative.model.workshop.cards[1].laneId, "done");
  const raced = await exec(move("chorus", "ready", 3, ', mode: "preview"'));
  assert.deepEqual([raced.error.status, raced.error.code], [409, "slate_changed"]);
  assert.equal(raced.error.details.revision, 4);

  // The library, and check_move: the drag's verdict without moving anything.
  // The plain call an agent makes: the whole library fits in exec's 40,000-character result (ok fails on a truncated string).
  const library = await ok(`return slatebox.components.list({ shareId: "lanes" })`);
  assert.ok(library.components.some((entry) => entry.id === "retro" && entry.add === "Add a retro"));
  // Many boards on a slate (boards S4a): a slate that has a board takes another beside it.
  assert.deepEqual(library.components.find((entry) => entry.id === "retro").fits, { ok: true });
  const retro = await ok(`return slatebox.components.get({ id: "retro", shareId: "lanes" })`);
  assert.equal(retro.component.add, "Add a retro");
  assert.ok(retro.component.moves.length > 0 && retro.component.loop.steps.length > 0);
  // Chorus has left Friday, so Horn may go there; Archive is not one of Horn's lanes.
  assert.deepEqual(await ok(`return slatebox.slates.checkMove({ shareId: "lanes", card: "horn", lane: "slot" })`), { revision: 4, rev: 0, ok: true, warnings: [] });
  const verdict = await ok(`return slatebox.slates.checkMove({ shareId: "lanes", card: "Horn", lane: "Archive" })`);
  assert.deepEqual([verdict.refused.sentence, verdict.refused.ruleId, verdict.refused.nearest], ["This card can't go in Archive.", null, "Friday"]);
  assert.equal((await stored("lanes")).creative.revision, 4);

  // Scenes by label, resolved in the script (the tool once did this): Other, Next step, Start.
  const order = await ok(`const { workshop } = await slatebox.slates.get({ shareId: "map" });
const id = (label) => workshop.lanes.find((lane) => lane.label === label).id;
return slatebox.slates.applyOperations({ shareId: "map", mode: "preview", plan: { message: "Order", operations: [{ kind: "set_presentation_order", laneIds: ["Other", "Next step", "Start"].map(id), expectedRevision: workshop.revision }] } })`);
  assert.equal(order.mode, "preview");
  assert.equal(order.report.presentationOrder.length, 3);
  const branch = await ok(`const { workshop } = await slatebox.slates.get({ shareId: "map" });
const start = workshop.lanes.find((lane) => lane.label === "Start");
return slatebox.slates.applyOperations({ shareId: "map", plan: { message: "Branch", operations: [{ kind: "add_map_branch", fromStationId: start.id, label: "Help", outcome: "Ask for help.", expectedRevision: workshop.revision }] } })`);
  assert.equal(branch.mode, "save");
  await ok(`const { workshop } = await slatebox.slates.get({ shareId: "map" });
const help = workshop.lanes.find((lane) => lane.label === "Help");
return slatebox.slates.applyOperations({ shareId: "map", plan: { message: "Outcome", operations: [{ kind: "update_map_outcome", stationId: help.id, outcome: "Asked.", expectedRevision: workshop.revision }] } })`);
  assert.equal((await stored("map")).creative.model.workshop.lanes.at(-1).station.outcome, "Asked.");

  // any-ai: a script reads the AI setup, wires a model on the host (held for confirmation: it changes
  // where AI requests go) and tests it, through the same service the settings page uses.
  assert.equal((await ok(`return (await slatebox.ai.get({})).effective.chat.ref`)), "builtin");
  const wired = await confirmed(`return slatebox.ai.update({ level: "me", connections: [{ name: "desk", type: "openai-compatible", baseUrl: "http://host.docker.internal:11434/v1", model: "desk-model" }], use: { default: "me:desk" } })`, ["widens_access"]);
  assert.equal(wired.effective.generation.ref, "me:desk");
  assert.equal((await ok(`return (await slatebox.ai.check({ level: "me", name: "desk" })).tools`)), "yes");
  const metadata = `return slatebox.ai.update({ level: "me", connections: [{ name: "meta", type: "openai-compatible", baseUrl: "http://169.254.169.254/v1", model: "m" }] })`;
  const heldMetadata = await exec(metadata);
  assert.equal(heldMetadata.status, "confirmation_required");
  // confirmed by a person, the server still refuses a cloud metadata address
  const refused = await exec(metadata, { confirm: heldMetadata.confirmation.id, idempotencyKey: heldMetadata.idempotencyKey });
  assert.equal(refused.status, "failed");
  assert.deepEqual([refused.error.status, refused.error.code], [400, "invalid_request"]);

  // Mermaid (new): any slate out as Mermaid text, and Mermaid in as real notes and lines.
  const exported = await ok(`return slatebox.slates.exportMermaid({ shareId: "canvas" })`);
  assert.match(exported.mermaid, /^---\ntitle: "Renamed"\n---\nflowchart LR\n/);
  assert.match(exported.mermaid, /a\["Plan"\]/);
  const imported = await ok(`return slatebox.slates.importMermaid({ shareId: "canvas", mermaid: "flowchart LR\\n  m1[\\"In\\"] --> m2[\\"Out\\"]" })`);
  assert.deepEqual([imported.mode, imported.notes, imported.lines], ["save", 2, 1]);
  assert.deepEqual(await texts(), ["Plan", "Beta", "Gamma", "In", "Out"]);
  // Diagram imports (new): a Graphviz file drawn beside what the slate holds, as real notes and lines.
  const diagram = await ok(`return slatebox.slates.importDiagram({ shareId: "canvas", fileName: "flow.dot", text: "digraph { d1 [label=\\"Ask\\"]; d2 [label=\\"Answer\\"]; d1 -> d2 }" })`);
  assert.deepEqual([diagram.mode, diagram.format, diagram.notes, diagram.lines], ["save", "dot", 2, 1]);
  assert.deepEqual(await texts(), ["Plan", "Beta", "Gamma", "In", "Out", "Ask", "Answer"]);

  // The run's plan beside its pointer: four steps, the first under way; a tick starts the next.
  const plan = await ok(`await slatebox.presence.plan({ shareId: "canvas", steps: ["Read the notes", "Draft a brief", "Map the flow", "Shorten it"] })
return slatebox.presence.step({ shareId: "canvas", index: 0, status: "done" })`);
  assert.deepEqual(plan.plan.steps.map((step) => step.status), ["done", "doing", "todo", "todo"]);
  const noPlan = await exec(`return slatebox.presence.step({ shareId: "canvas", index: 0, status: "done" })`);
  assert.deepEqual([noPlan.error.status, noPlan.error.code], [409, "no_plan"]);

  // Team export and import (new): exporting everything sends the team's content out, so it waits
  // for the person; confirming an import makes a team live and discarding one deletes it.
  const exportAddress = await confirmed(`return slatebox.team.export({})`, ["widens_access"]);
  assert.match(exportAddress.downloadUrl, /\/team-transfer\/export\//);
  assert.match((await ok(`return slatebox.teamImports.start({})`)).uploadUrl, /\/team-transfer\/import\//);
  assert.deepEqual((await ok(`return slatebox.teamImports.list({})`)).imports.map((row) => [row.importId, row.state]), [["imp1", "pending"]]);
  assert.equal((await ok(`return slatebox.teamImports.get({ importId: "imp1" })`)).report.team.name, "Probe");
  assert.equal((await confirmed(`return slatebox.teamImports.confirm({ importId: "imp1", invite: true })`, ["widens_access"])).state, "confirmed");
  assert.equal((await confirmed(`return slatebox.teamImports.invite({ importId: "imp1", email: "dana@probe.test" })`, ["widens_access"])).outcome, "sent");
  assert.equal((await confirmed(`return slatebox.teamImports.discard({ importId: "imp1" })`, ["removes"])).state, "discarded");
  assert.deepEqual(transfers, [["export", "owner"], ["import", "owner"], ["confirm", "imp1", true], ["invite", "imp1", "dana@probe.test"], ["discard", "imp1"]]);
  // Who was invited and has not answered: an email to somebody and an invitation taken back wait for the person.
  assert.deepEqual((await ok(`return slatebox.teamInvitations.list({})`)).invitations.map((row) => [row.invitationId, row.email]), [["inv1", "dana@probe.test"]]);
  assert.equal((await confirmed(`return slatebox.teamInvitations.resend({ invitationId: "inv1" })`, ["widens_access"])).sent, true);
  assert.equal((await confirmed(`return slatebox.teamInvitations.takeBack({ invitationId: "inv1" })`, ["removes"])).takenBack, true);
  assert.deepEqual(transfers.slice(5), [["resend", "inv1"], ["take back", "inv1"]]);

  // Custom shapes: draw candidates, list the library, put one on a note (saved at once: it removes nothing).
  const drawn = await ok(`return slatebox.shapes.generate({ describe: "a box" })`);
  assert.deepEqual([drawn.candidates[0].candidateId, drawn.candidates[0].who], ["c1", "owner"]);
  assert.equal((await ok(`return slatebox.shapes.list({})`)).shapes[0].name, "Box");
  const found = await ok(`return slatebox.shapes.searchIcons({ q: "songbird" })`);
  assert.deepEqual([found.icons[0].name, found.icons[0].credit.text, found.credit.text], ["songbird", "songbird by Ann from Noun Project", "Icons from Noun Project"]);
  const shaped = await ok(`return slatebox.shapes.apply({ shareId: "canvas", ids: ["b"], shape: "c1" })`);
  assert.deepEqual([shaped.mode, shaped.shape.name], ["save", "Box"]);
  const boxed = (await stored("canvas")).nodes.find((n) => n.options.id === "b").options;
  assert.deepEqual([boxed.shape, boxed.shapeRef], ["custom", { id: "s1", name: "Box" }]);
  // Drawings for a design: draw one, put it on the slate, find it again, rename it, give it other colors, take it out and back.
  {
    const { candidates: [avocado] } = await ok(`return slatebox.drawings.create({ describe: "a smiling avocado", kind: "sticker" })`);
    const put = await ok(`return slatebox.drawings.place({ shareId: "canvas", candidateId: ${JSON.stringify(avocado.candidateId)} })`);
    const [kept] = (await ok(`return slatebox.drawings.list({ q: "avocado" })`)).drawings;
    assert.equal(kept.id, put.drawingId);
    assert.equal((await ok(`return slatebox.drawings.update({ id: ${JSON.stringify(kept.id)}, title: "Avo" })`)).title, "Avo");
    const placedTokens = async () => (await stored("canvas")).nodes.find((n) => n.options.id === put.noteId).options.artwork?.tokens ?? {};
    const [worn] = Object.keys(await placedTokens());
    if (worn) {
      await ok(`return slatebox.drawings.recolor({ shareId: "canvas", colors: { ${JSON.stringify(worn)}: "#123456" } })`);
      assert.equal((await placedTokens())[worn], "#123456");
    } else assert.equal((await ok(`return slatebox.drawings.recolor({ shareId: "canvas", colors: { accent: "#123456" } })`)).changed, 0);
    assert.equal((await confirmed(`return slatebox.drawings.remove({ id: ${JSON.stringify(kept.id)} })`, ["removes"])).ok, true);
    assert.equal((await ok(`return slatebox.drawings.list({})`)).drawings.length, 0);
    assert.equal((await ok(`await slatebox.drawings.update({ id: ${JSON.stringify(kept.id)}, restore: true }); return slatebox.drawings.list({})`)).drawings.length, 1);
  }
  // Presentations: create one with Present's planner (a preview saves nothing and has no link).
  const made = await ok(`return slatebox.presentations.create({ shareId: "canvas", style: "calm", brief: "the risks" })`);
  assert.deepEqual([made.presentationId, made.version, made.link, made.automatic, made.mode], ["deck2", 2, "http://127.0.0.1/canvas/canvas?present=1", false, "save"]);
  assert.equal(made.steps[0].layout, "title");
  const tried = await ok(`return slatebox.presentations.create({ shareId: "canvas", mode: "preview" })`);
  assert.deepEqual([tried.presentationId, tried.link, tried.mode], [null, null, "preview"]);
  assert.deepEqual(planned.map(({ userId, shareId, style, brief, preview }) => [userId, shareId, style, brief, preview]),
    [["owner", "canvas", "calm", "the risks", false], ["owner", "canvas", null, "", true]]);
  // Read a slate's deck, and restyle it in one call (the same steps, no AI). A restyle wears the style on the slate
  // itself (the slate IS the presentation), read as it is now: the deck is planned from the slate as it is now too
  // (the probe's edits above added notes since its deck was first made).
  {
    const { layoutOfNodes } = await import(new URL("imports/api/common/slate-layout-core.mjs", app));
    const { layout } = layoutOfNodes((await stored("canvas")).nodes);
    Object.assign(deckRow, { presentationData: JSON.stringify(layout), ...deckRecord({ layout, name: "Probe" }) });
  }
  const deck = await ok(`return slatebox.presentations.get({ shareId: "canvas" })`);
  assert.equal(deck.style, deckRow.style.id);
  assert.equal(deck.steps[0].layout, "title");
  const restyled = await ok(`return slatebox.presentations.setStyle({ shareId: "canvas", style: "neon" })`);
  assert.equal(restyled.style, "neon");
  // The same steps (each the same notes, in the same order) in the new style's own beats: a style
  // may show a step as another layout (2244bafe: "beats that differ by style"), and wearing it on the
  // slate may add its own beat (a deep zoom into a step's note), never drop or reorder one.
  const kept = deck.steps.map((step) => step.notes);
  let at = 0;
  for (const step of restyled.steps) if (at < kept.length && step.notes === kept[at]) at += 1;
  assert.equal(at, kept.length, JSON.stringify([kept, restyled.steps.map((step) => step.notes)]));
  assert.ok(restyled.steps.length <= deck.steps.length + 1);
  assert.deepEqual([restyled.steps[0].layout, restyled.steps.at(-1).layout], [deck.steps[0].layout, deck.steps.at(-1).layout]);
  assert.deepEqual(restyles, [["deck1", { id: "neon" }]]);
  // Music and sounds: off until somebody turns them on; set, and read back as it was set. Only what is named changes.
  const quiet = await ok(`return slatebox.presentations.getSound({ shareId: "canvas" })`);
  assert.deepEqual([quiet.on, quiet.music, quiet.level, quiet.canDescribe], [false, "own", 0, false]);
  const { mode, ...sounding } = await ok(`return slatebox.presentations.setSound({ shareId: "canvas", on: true, piece: "morning-walk", level: -1, effects: { set: "tape", soft: 1 } })`);
  assert.equal(mode, "save");
  assert.deepEqual([sounding.on, sounding.piece, sounding.name, sounding.level, sounding.effects.set, sounding.effects.soft], [true, "morning-walk", "Morning walk", -1, "tape", 1]);
  assert.deepEqual(await ok(`return slatebox.presentations.getSound({ shareId: "canvas" })`), sounding);
  const softer = await ok(`await slatebox.presentations.setSound({ shareId: "canvas", level: -3 }); return slatebox.presentations.getSound({ shareId: "canvas", bank: true })`);
  assert.deepEqual([softer.on, softer.piece, softer.level, softer.effects], [true, "morning-walk", -3, sounding.effects]);
  assert.ok(softer.bank.fits.length > 0 && softer.bank.pieces.some(({ id }) => id === "morning-walk"));
  const soundRefused = async (change) => { const out = await exec(`return slatebox.presentations.setSound({ shareId: "canvas", ${change} })`); return [out.status, out.error?.status, out.error?.code]; };
  assert.deepEqual(await soundRefused(`piece: "no-such-piece"`), ["failed", 400, "no_piece"]);
  assert.deepEqual(await soundRefused(`describe: "warm and slow"`), ["failed", 403, "music_off"]);
  assert.equal((await ok(`await slatebox.presentations.setSound({ shareId: "canvas", on: false }); return slatebox.presentations.getSound({ shareId: "canvas" })`)).on, false);
  // Export (new): a slate as a PDF, PNG or SVG and its presentation as a PDF, each at a download address.
  const pdf = await ok(`return slatebox.exports.slate({ shareId: "canvas", format: "pdf", layout: "tiled", paper: "a4" })`);
  assert.equal(pdf.mimeType, "application/pdf");
  assert.match(pdf.url, /^http:\/\/127\.0\.0\.1\/exports\/[A-Za-z0-9_-]{43}\/[a-z0-9_]+_canvas\.pdf$/);
  assert.ok(pdf.pages >= 1 && pdf.size > 0);
  const png = await ok(`return slatebox.exports.slate({ shareId: "canvas", format: "png", scale: 1 })`);
  assert.deepEqual([png.mimeType, png.scale], ["image/png", 1]);
  // A link anyone can open: held for the person, then in every answer until it is turned off, which is held too.
  assert.equal((await ok(`return slatebox.links.get({ shareId: "canvas" })`)).link, null);
  const sharedLink = await confirmed(`return slatebox.links.share({ shareId: "canvas", forms: ["view", "png"] })`, ["widens_access"]);
  assert.match(sharedLink.links[0].url, /\/s\/Lk22probeProbeProbe222$/);
  assert.match(sharedLink.say, /^\[View diagram\]\(/);
  assert.deepEqual((await ok(`return slatebox.links.list({})`)).links.map((link) => [link.shareId, link.kind]), [["canvas", "link"]]);
  assert.equal((await confirmed(`return slatebox.links.turnOff({ linkId: ${JSON.stringify(sharedLink.link.linkId)} })`, ["removes"])).off, true);
  assert.deepEqual((await ok(`return slatebox.links.list({})`)).links, []);
  const deckPdf = await ok(`return slatebox.exports.presentation({ shareId: "canvas" })`);
  assert.deepEqual([deckPdf.mimeType, deckPdf.width, deckPdf.height], ["application/pdf", 960, 540]);
  assert.equal(deckPdf.pages, restyled.steps.length);
  // Speaker notes (new): written on the caller's own deck, read back with it, and on the PowerPoint file's notes pages.
  const noted = await ok(`return slatebox.presentations.notes.set({ shareId: "canvas", notes: [{ step: 0, text: "Open with the goal." }] })`);
  assert.equal(noted.steps[0].speakerNotes, "Open with the goal.");
  assert.equal((await ok(`return slatebox.presentations.get({ shareId: "canvas" })`)).steps[0].speakerNotes, "Open with the goal.");
  const deckPptx = await ok(`return slatebox.exports.presentation({ shareId: "canvas", format: "pptx" })`);
  assert.deepEqual([deckPptx.format, deckPptx.pages], ["pptx", restyled.steps.length]);
  assert.match(deckPptx.fileName, /_presentation_canvas\.pptx$/);
  // 3D (every server has it unless it is turned off): the slate checked, drawn and made a file of a CAD program, and the
  // presentation put in 3D and flat again (which steps, and why: scripts/presentation-lift-ask.test.mjs).
  const inSpace = await ok(`return slatebox.solids.check({ shareId: "canvas", mmPerUnit: 0.1 })`);
  assert.ok(inSpace.partCount > 0 && inSpace.size.x > 0, JSON.stringify(inSpace).slice(0, 300));
  assert.match(inSpace.url, /\/canvas\/canvas\?view=3d$/);
  assert.equal((await ok(`return slatebox.solids.picture({ shareId: "canvas", width: 320 })`)).mimeType, "image/png");
  const step = await ok(`return slatebox.solids.export({ shareId: "created", format: "step", mmPerUnit: 0.1 })`);
  assert.match(step.fileName, /\.step$/);
  assert.match(step.url, /^http:\/\/127\.0\.0\.1\/exports\//);
  const lifted = await ok(`return slatebox.presentations.setLift({ shareId: "canvas", want: "on", step: 1 })`);
  assert.deepEqual([lifted.presentationId, lifted.in3d, lifted.changed], ["deck1", [1], true], lifted.words);
  assert.deepEqual((await ok(`return slatebox.presentations.setLift({ shareId: "canvas", want: "off" })`)).in3d, []);
  // The quality bar's coaching (presentations.coach.keep, 2026-12-10): the probe's deck meets every check, so its
  // checklist coaches nothing, and keeping a suggestion that is not open is refused with the ids that are (none).
  // (Keeping one, each kind of change: scripts/presentation-quality.test.mjs.)
  const checklist = (await ok(`return slatebox.presentations.get({ shareId: "canvas" })`)).checklist;
  assert.deepEqual([checklist.ok, checklist.passed, checklist.total, checklist.coaching], [true, 7, 7, []]);
  const stale = await exec(`return slatebox.presentations.coach.keep({ shareId: "canvas", coachId: "spotlight:3" })`);
  assert.deepEqual([stale.status, stale.error?.status, stale.error?.code, stale.error?.details], ["failed", 409, "conflict", { reason: "stale_suggestion", open: [] }], JSON.stringify(stale).slice(0, 300));
  // Parity: list, copy and delete slates; read, add, resolve and remove comments. A removal is held.
  const listed = await ok(`return slatebox.slates.list({})`);
  assert.ok(listed.slates.some((slate) => slate.shareId === "canvas" && slate.owner === "you"));
  const copy = await ok(`return slatebox.slates.copy({ shareId: "canvas", name: "Probe copy" })`);
  // Notes of one slate, with their lines, onto another (2026-12-28).
  const brought = await ok(`return slatebox.slates.takeNotes({ shareId: "canvas", noteIds: ["b"], to: "copied" })`);
  assert.deepEqual([brought.shareId, brought.count], [copy.shareId, 1]);
  assert.equal(copy.shareId, "copied");
  assert.equal((await stored("copied")).options.name, "Probe copy");
  await confirmed(`return slatebox.slates.delete({ shareId: "copied" })`, ["removes"]);
  assert.deepEqual(deletedSlates, ["copied"]);
  // Sharing safety: the trash lists it, restores it; a password and an end date on a link (held).
  assert.deepEqual((await ok(`return slatebox.trash.list({})`)).slates.map((row) => row.shareId), ["copied"]);
  assert.deepEqual(await ok(`return slatebox.trash.restore({ shareId: "copied" })`), { shareId: "copied", restored: true, projectId: null, mode: "save" });
  assert.deepEqual(deletedSlates, []);
  // Delete for good and Empty the trash are a person's, in Slatebox (2026-12-21): refused at once, never held.
  for (const script of [`return slatebox.trash.purge({ shareId: "copied" })`, `return slatebox.trash.purgeAll({})`]) {
    const refused = await exec(script);
    assert.deepEqual([refused.status, refused.error?.status, refused.error?.code], ["failed", 403, "person_required"], JSON.stringify(refused).slice(0, 300));
    assert.match(refused.error.message, /^Only a person can /);
  }
  const guarded = await confirmed(`return slatebox.invites.protect({ shareId: "canvas", password: "open sesame", expiresAt: "2030-01-01T00:00:00.000Z" })`, ["widens_access"]);
  assert.deepEqual([guarded.passwordProtected, guarded.expiresAt], [true, "2030-01-01T00:00:00.000Z"]);
  assert.equal(protections.length, 1);
  const comment = await ok(`return slatebox.comments.add({ shareId: "canvas", noteId: "a", text: "Is this right?" })`);
  assert.deepEqual([comment.author, comment.text, comment.resolved], ["Owner", "Is this right?", false]);
  assert.equal((await ok(`return slatebox.comments.list({ shareId: "canvas" })`)).comments.length, 1);
  const seat = await ok(`return slatebox.slates.live({ shareId: "canvas" })`);
  assert.deepEqual([seat.role, seat.room, seat.wsUrl], ["read", "room-canvas", "wss://relay.probe.test"]);
  const shown = await ok(`return slatebox.slates.view({ shareId: "canvas" })`);
  // The app mints a token for slates.view, and the package's exec runner takes it out of the
  // result before the model reads it (c3a8280b; docs/mcp-apps.md "Never in an exec script's result").
  assert.equal(shown.view.token, "[view token removed]");
  assert.doesNotMatch(JSON.stringify(shown), /sbv_/);
  assert.equal(shown.view.url, "http://127.0.0.1/mcp/view");
  assert.ok(Array.isArray(shown.picture.nodes) && shown.picture.nodes.length > 0);
  assert.equal((await ok(`return slatebox.comments.resolve({ shareId: "canvas", noteId: "a" })`)).comments, 1);
  await confirmed(`return slatebox.comments.remove({ shareId: "canvas", commentId: ${JSON.stringify(comment.commentId)} })`, ["removes"]);
  assert.equal(comments.length, 0);

  // Security properties (security.*): type a note, read it back with its checks, and preview a
  // threat model drawn as a new slate (preview: nothing is saved).
  const typed = await ok(`return slatebox.security.set({ shareId: "canvas", notes: { a: { element: "datastore", data: ["personal"] } } })`);
  assert.equal(typed.security.notes.a.element, "datastore");
  const secured = await ok(`return slatebox.security.get({ shareId: "canvas" })`);
  assert.deepEqual([secured.security.notes.a.element, secured.security.notes.a.data], ["datastore", ["personal"]]);
  assert.ok(Array.isArray(secured.findings) && Array.isArray(secured.stride) && typeof secured.markdown === "string");
  const threat = await ok(`return slatebox.security.draw({ what: "threat-model", mode: "preview" })`);
  assert.deepEqual([threat.mode, threat.shareId], ["preview", null]);
  assert.ok(threat.notes > 0 && threat.typed > 0, JSON.stringify(threat));

  // Agent tasks (agent teammates): ask for any agent, find it, claim it, note it, hand it to the
  // Slatebox agent; a second claim of a held task is refused with the gate's code.
  const asked = await ok(`return slatebox.agentTasks.create({ shareId: "canvas", text: "Group the notes", assignee: "any" })`);
  assert.deepEqual([asked.task.status, asked.task.askedBy], ["submitted", "Owner's agent"]);
  const open = await ok(`return slatebox.agentTasks.list({ shareId: "canvas" })`);
  assert.deepEqual(open.tasks.map((task) => task.text), ["Group the notes"]);
  const worked = await ok(`await slatebox.agentTasks.update({ shareId: "canvas", taskId: ${JSON.stringify(asked.task.id)}, action: "claim" })
await slatebox.agentTasks.update({ shareId: "canvas", taskId: ${JSON.stringify(asked.task.id)}, action: "note", text: "Two themes" })
return slatebox.agentTasks.update({ shareId: "canvas", taskId: ${JSON.stringify(asked.task.id)}, action: "handoff", to: "slatebox" })`);
  assert.deepEqual([worked.task.status, worked.task.assignee, worked.task.log.map((e) => e.kind)], ["submitted", "slatebox", ["asked", "claimed", "note", "handoff"]]);
  assert.deepEqual(handedOff, ["slatebox"]);
  const notYours = await exec(`return slatebox.agentTasks.update({ shareId: "canvas", taskId: ${JSON.stringify(asked.task.id)}, action: "claim" })`);
  assert.deepEqual([notYours.error.status, notYours.error.code], [409, "task_assigned"]);

  // Dot voting and the shared timer (votes.*, timer.set): start a vote with a timer, put a dot on a note, read it
  // (the tallies hidden), reveal it, ask the Slatebox agent for the summary (an agent task), pause the timer, and
  // clear the vote (held: it removes the dots).
  const voted = await ok(`await slatebox.votes.start({ shareId: "canvas", budget: 2, seconds: 300 })
await slatebox.votes.cast({ shareId: "canvas", noteId: "a" })
const open = await slatebox.votes.get({ shareId: "canvas" })
const shown = await slatebox.votes.reveal({ shareId: "canvas" })
const asked = await slatebox.votes.summarize({ shareId: "canvas" })
const timer = await slatebox.timer.set({ shareId: "canvas", action: "pause" })
return { left: open.round.left, hidden: open.round.results === undefined, results: shown.round.results, asked: asked.status, timer: timer.timer.state }`);
  assert.deepEqual(voted, { left: 1, hidden: true, results: [{ noteId: "a", dots: 1, text: "Plan" }], asked: "submitted", timer: "paused" });
  assert.deepEqual(handedOff, ["slatebox", "slatebox"], "the summary starts the Slatebox agent");
  // A new vote over this one: refused without replace; with replace (it removes the dots), held for the person.
  const restart = await ok(`try { await slatebox.votes.start({ shareId: "canvas" }); return "started" }
catch (error) { return error.code }`);
  assert.equal(restart, "vote_in_progress");
  const replacedVote = await confirmed(`return slatebox.votes.start({ shareId: "canvas", budget: 1, replace: true })`, ["removes"]);
  assert.deepEqual([replacedVote.round.budget, replacedVote.round.dots], [1, 0]);
  const clearedVote = await confirmed(`return slatebox.votes.clear({ shareId: "canvas" })`, ["removes"]);
  assert.deepEqual([clearedVote.round, clearedVote.timer.state], [null, "paused"]);

  // Private ideas (ideas.*): start a round, add an idea only the agent's person sees, reveal it onto the slate as a
  // note, and clear the round (held: it removes ideas). Grouping the notes is a draft the Slatebox agent files as
  // suggestions to keep or discard (scripts/agent-tasks.test.mjs); this app runs without the suggestion store
  // (below), so it refuses the grouping rather than let the agent save it, and starts no agent.
  const ideaRound = await ok(`await slatebox.ideas.start({ shareId: "canvas", prompt: "What went well?" })
const added = await slatebox.ideas.add({ shareId: "canvas", text: "Shorter standups" })
const read = await slatebox.ideas.get({ shareId: "canvas" })
const shown = await slatebox.ideas.reveal({ shareId: "canvas" })
let asked
try { asked = (await slatebox.ideas.cluster({ shareId: "canvas" })).status } catch (error) { asked = error.status + " " + error.code }
return { mine: added.round.mine.length, counted: read.round.ideas, status: shown.round.status, notes: shown.round.noteIds.length, asked }`);
  assert.deepEqual(ideaRound, { mine: 1, counted: 1, status: "revealed", notes: 1, asked: "503 suggestions_unavailable" });
  assert.deepEqual(handedOff, ["slatebox", "slatebox"], "a grouping that could not be a draft starts no agent");
  const clearedIdeas = await confirmed(`return slatebox.ideas.clear({ shareId: "canvas" })`, ["removes"]);
  assert.equal(clearedIdeas.round, null);

  // Knowledge checks (learn.*): set a check's answer (kept apart from the board) and read it back, then take the check as
  // the agent's person: start, answer, submit (graded on the server; an agent's attempt is practice) and list.
  const checked = await ok(`const set = await slatebox.learn.setKey({ shareId: "quiz", keys: { "k-q1": { lane: "c2" } } })
const key = await slatebox.learn.getKey({ shareId: "quiz" })
const start = await slatebox.learn.startAttempt({ shareId: "quiz" })
const answered = await slatebox.learn.answer({ shareId: "quiz", attemptId: start.attemptId, rev: start.rev, placements: [{ cardId: "q1-answer", laneId: "c2" }] })
const done = await slatebox.learn.submit({ shareId: "quiz", attemptId: start.attemptId })
const list = await slatebox.learn.attempts({ shareId: "quiz" })
return { missing: set.missing, lane: key.keys["k-q1"].lane, rev: answered.rev, score: done.scoreText, via: done.via, sentence: done.perQuestion[0].sentence, attempts: list.attempts.length }`);
  assert.deepEqual(checked, { missing: [], lane: "c2", rev: 2, score: "1 of 1", via: "agent", sentence: "Question 1: right.", attempts: 1 });

  // Walkthroughs (walkthroughs.*): list the canvas's, read one to cite it (summary, chapters, what was said; never the
  // player's deck), and delete it (held: it removes the recording).
  const walked = await ok(`const list = await slatebox.walkthroughs.list({ shareId: "canvas" })
const one = await slatebox.walkthroughs.get({ shareId: "canvas", id: list.walkthroughs[0].id })
return { count: list.walkthroughs.length, summary: one.summary, said: one.chapters[0].transcript, start: one.chapters[0].start, deck: one.deck === undefined }`);
  assert.deepEqual(walked, { count: 1, summary: "A short tour.", said: "Hello there.", start: 0, deck: true });
  const deletedWalk = await confirmed(`return slatebox.walkthroughs.delete({ shareId: "canvas", id: "walk1" })`, ["removes"]);
  assert.equal(deletedWalk.deleted, true);

  // Agent suggestions need the app's suggestion store, which this app runs without (its agents save,
  // as a self-hosted app before suggestions did): the call is refused in the API's words.
  const decided = await exec(`return slatebox.suggestions.decide({ shareId: "canvas", decision: "discard", actionId: "a1" })`);
  assert.deepEqual([decided.error.status, decided.error.code], [501, "not_available"]);

  // Video notes: the lookup (its host calls and poster storage have their own tests,
  // scripts/media-notes.test.mjs) and the add, saved like any other edit.
  const video = await ok(`return slatebox.media.lookup({ url: "https://youtu.be/dQw4w9WgXcQ" })`);
  assert.deepEqual([video.found, video.media.provider, video.media.title], [true, "youtube", "A talk"]);
  const added = await ok(`return slatebox.slates.addMedia({ shareId: "canvas", url: "https://youtu.be/dQw4w9WgXcQ", x: 900, y: 40 })`);
  assert.equal(added.media.id, "dQw4w9WgXcQ");
  assert.ok(added.nodeId);

  // Photos and pictures (2026-12-21): an agent adds a photo by its address and finds pictures anyone may use, and has the
  // slate's photo link: starting and stopping it, and the photos waiting. Deleting some waits for the person.
  const snap = await ok(`return slatebox.slates.addPhoto({ shareId: "canvas", url: "https://pictures.example/dog.jpg", alt: "A dog", center: { x: 900, y: 600 } })`);
  assert.ok(snap.nodeId);
  assert.equal(roomFiles.size, 1, "the photo is stored");
  roomFiles.clear(); // the QR picture's own file is counted further down
  const [free] = (await ok(`return slatebox.pictures.search({ q: "lighthouse", shareId: "canvas" })`)).pictures;
  assert.equal(free.credit.license, "CC0 1.0");
  assert.ok((await ok(`return slatebox.slates.addPicture({ shareId: "canvas", pictureId: "cma:1" })`)).nodeId);
  // cutting a photo out happens in a person's browser: the answer is the link (on where the server names the folder of its files)
  process.env.SLATEBOX_CUTOUT_DIR = "/srv/cutout";
  t.after(() => { delete process.env.SLATEBOX_CUTOUT_DIR; });
  const cut = await ok(`return slatebox.pictures.cutOut({ shareId: "canvas" })`);
  assert.deepEqual([cut.done, cut.photos.length > 0, cut.photos.every(({ url }) => /\/canvas\/canvas\?/.test(url))], [false, true, true], JSON.stringify(cut));
  const fonts = await ok(`return slatebox.fonts.list({ q: "tall poster", limit: 3 })`);
  assert.equal(fonts.fonts.length, 3);
  await confirmed(`return slatebox.photoLinks.start({ shareId: "canvas" })`, ["widens_access"]);
  const waiting = await ok(`return slatebox.photoLinks.get({ shareId: "canvas" })`);
  assert.deepEqual([waiting.link.on, waiting.photos.map((photo) => photo.id)], [true, ["lp1", "lp2"]]);
  assert.equal((await ok(`return slatebox.photoLinks.place({ shareId: "canvas", photoIds: ["lp1"] })`)).nodeIds.length, 1);
  assert.equal((await confirmed(`return slatebox.photoLinks.remove({ shareId: "canvas", photoIds: ["lp2"] })`, ["removes"])).removed, 1);
  assert.equal((await ok(`return slatebox.photoLinks.stop({ shareId: "canvas" })`)).link.on, false);

  // The shared library (new): browse and use it, build and submit a component, review and publish it,
  // through scripts. The probe's owner is this server's only administrator, so it reviews its own
  // submissions by saying so (selfReview); a second administrator would review them instead. Submitting and approving widen who sees something, so they wait for the person;
  // discarding and unpublishing take something away, so they do too.
  assert.equal((await ok(`return slatebox.library.stats({})`)).components.total, builtinCatalog.length);
  assert.deepEqual((await ok(`return slatebox.library.list({ kind: "component", category: "meetings" })`)).items.map((item) => item.slug).sort(), ["confidence-scale", "incident-review", "quick-poll", "retro"]);
  assert.equal((await ok(`return slatebox.library.get({ itemId: "retro" })`)).version.content.kind, "component");
  // what an item of the library plays: a component plays nothing
  assert.deepEqual(await ok(`return slatebox.presentations.library.getSound({ itemId: "retro" })`), { on: false });
  // Counted inside the script: the whole export (every board with its content) is larger than a
  // script result may be, and a longer result comes back truncated (exec/result.js).
  assert.equal(await ok(`return (await slatebox.library.export({})).items.length`), builtinCatalog.length);
  const builder = await ok(`return slatebox.library.branch({ itemId: "retro" })`);
  const draft = await ok(`return slatebox.library.saveDraft({ shareId: ${JSON.stringify(builder.shareId)}, title: "Probe retro", summary: "Went well, change, try" })`);
  const lib = (code) => code.replaceAll("ITEM", JSON.stringify(draft.itemId));
  assert.equal((await confirmed(lib(`return slatebox.library.submit({ kind: "component", itemId: ITEM, note: "Please look" })`), ["widens_access"])).status, "submitted");
  assert.ok((await ok(lib(`return slatebox.library.comment({ itemId: ITEM, message: "One more thing" })`))).eventId);
  assert.equal((await ok(`return slatebox.library.mine({})`)).items[0].status, "submitted");
  assert.deepEqual((await ok(`return slatebox.library.review.queue({})`)).items.map((item) => item.id), [draft.itemId]);
  assert.equal((await ok(lib(`return slatebox.library.review.open({ itemId: ITEM, selfReview: true })`))).status, "in_review");
  assert.deepEqual((await ok(lib(`return slatebox.library.review.refine({ itemId: ITEM, message: "rename it to Probe retro board", mode: "preview", selfReview: true })`))).diff.meta.title, ["Probe retro", "Probe retro board"]);
  assert.equal((await ok(lib(`return slatebox.library.review.refine({ itemId: ITEM, message: "put it in Meetings", selfReview: true })`))).kept, false, "already in Meetings: nothing to keep");
  assert.equal((await ok(lib(`return slatebox.library.review.update({ itemId: ITEM, summary: "Three columns, one rule", selfReview: true })`))).item.summary, "Three columns, one rule");
  const approved = await confirmed(lib(`return slatebox.library.review.approve({ itemId: ITEM, message: "Published", selfReview: true })`), ["widens_access"]);
  assert.deepEqual([approved.status, approved.publishedVersion], ["published", 1]);
  const use = await ok(lib(`return slatebox.library.fork({ itemId: ITEM, mode: "preview" })`));
  assert.equal(use.canvas.workshop.title, "Probe retro");
  const used = await ok(lib(`return slatebox.library.fork({ itemId: ITEM })`));
  assert.equal((await stored(used.shareId)).libraryOrigin.itemId, draft.itemId);
  assert.equal((await confirmed(lib(`return slatebox.library.review.unpublish({ itemId: ITEM, message: "A duplicate" })`), ["removes"])).status, "unpublished");
  // library.review.feature (2026-12-06) is for courses, presentations and infographics published at once: a smart
  // component is approved from the queue instead, so it answers 409 not_open_published.
  const featureCall = lib(`return slatebox.library.review.feature({ itemId: ITEM, action: "index" })`);
  let featured = await exec(featureCall);
  if (featured.status === "confirmation_required") featured = await exec(featureCall, { confirm: featured.confirmation.id, idempotencyKey: featured.idempotencyKey });
  assert.deepEqual([featured.error?.status, featured.error?.code], [409, "not_open_published"], JSON.stringify(featured).slice(0, 300));
  // Sign-offs: list a slate's, then check one.
  const signoffs = await ok(`return slatebox.attestations.list({ shareId: "canvas" })`);
  assert.deepEqual([signoffs.current.reviewed, signoffs.chain.ok], [true, true]);
  assert.equal((await ok(`return slatebox.attestations.get({ attestationId: "attAbcdefgh123456789" })`)).chainOk, true);
  // Conversational parity u5: the brand kit (none for a person on no team: nothing to apply) and an agent's card for its
  // person, for what only the person does: a sign-off (slates.attest) and a send to a compliance tool (evidence.send).
  assert.equal((await ok(`return slatebox.brand.get({})`)).hasKit, false);
  assert.deepEqual((await ok(`return slatebox.brand.apply({ shareId: "canvas", mode: "preview" })`)).operations, []);
  const signAsk = await ok(`return slatebox.signoffs.request({ shareId: "canvas", note: "Checked against the repo" })`);
  assert.deepEqual([signAsk.pending, /\/canvas\/canvas\?card=/.test(signAsk.url)], [true, true]);
  assert.equal((await ok(`return slatebox.evidence.request({ shareId: "canvas", destination: "vanta" })`)).pending, true);
  // Conversational parity U4: the huddle's link starts nothing (no call open), and invite by email, where this server
  // has no email-invite service, refuses with its status and code kept.
  const huddle = await ok(`return slatebox.huddle.link({ shareId: "canvas" })`);
  assert.deepEqual([huddle.available, huddle.open, huddle.joinsOnClick, huddle.url], [true, false, true, "http://127.0.0.1/canvas/canvas?huddle=join"]);
  // it reaches an outside address, so it is held for the person's confirm first; confirmed, it refuses
  const mailCode = `return slatebox.invites.email({ shareId: "canvas", email: "ana@example.com", role: "read" })`;
  const heldMail = await exec(mailCode);
  assert.equal(heldMail.status, "confirmation_required", JSON.stringify(heldMail).slice(0, 300));
  const mailed = await exec(mailCode, { confirm: heldMail.confirmation.id, idempotencyKey: heldMail.idempotencyKey });
  assert.deepEqual([mailed.error?.status, mailed.error?.code], [503, "unavailable"], JSON.stringify(mailed).slice(0, 300));
  // A smart component from plain words: on a new builder slate, saved to the library from there as a branch is.
  const drafted = await ok(`return slatebox.smartComponents.draft({ description: "A hiring pipeline: Applied, Phone screen, Onsite that holds five, Offer. Cards are candidates; one step at a time." })`);
  assert.deepEqual([drafted.title, drafted.outline.lanes.length, (await stored(drafted.shareId)).library.mode], ["Hiring pipeline", 4, "build"]);
  assert.equal((await ok(`return slatebox.library.saveDraft({ shareId: ${JSON.stringify(drafted.shareId)}, title: "Probe hiring", summary: "Applied to offer" })`)).status, "draft");
  // Changed in words (smartComponents.refine): the board's proposal saved as workshop_edits, by its rules.
  const refined = await ok(`return slatebox.smartComponents.refine({ shareId: ${JSON.stringify(drafted.shareId)}, words: "Add a Blocked lane that holds three." })`);
  assert.deepEqual([refined.outcome, (await stored(drafted.shareId)).creative.model.workshop.lanes.map((lane) => lane.label).at(-1)], ["saved", "Blocked"]);
  // A slate's settings (slates.updateSettings): the agent conversation switched off, saved as an edit.
  assert.equal((await ok(`return slatebox.slates.updateSettings({ shareId: "canvas", aiConversation: { active: false } })`)).shareId, "canvas");
  // Versions: list, read one, and put it back once the person agrees (a restore replaces the slate).
  const versions = await ok(`return slatebox.versions.list({ shareId: "canvas" })`);
  assert.equal(versions.versions.length, 1);
  assert.ok((await ok(`return slatebox.versions.get({ shareId: "canvas", versionId: "ver1" })`)).slate);
  await confirmed(`return slatebox.versions.restore({ shareId: "canvas", versionId: "ver1" })`, ["removes"]);
  // Presenting live: start, move, read, end, on the probe's deck.
  const live = await ok(`const s = await slatebox.presentations.live.start({ shareId: "canvas" });
const moved = await slatebox.presentations.live.move({ shareId: "canvas", sessionId: s.sessionId, controlKey: s.controlKey, revision: s.revision, step: 1 });
const seen = await slatebox.presentations.live.get({ shareId: "canvas" });
const ended = await slatebox.presentations.live.end({ shareId: "canvas", sessionId: s.sessionId, controlKey: s.controlKey, revision: moved.revision });
return { step: moved.step, following: Boolean(seen), ended: ended.ended }`);
  assert.deepEqual(live, { step: 1, following: true, ended: true });
  const second = await ok(`const { shareId } = await slatebox.library.branch({ itemId: "triage" });
return slatebox.library.saveDraft({ shareId, title: "Probe triage", summary: "Sort what comes in" })`);
  const lib2 = (code) => code.replaceAll("ITEM", JSON.stringify(second.itemId));
  await confirmed(lib2(`return slatebox.library.submit({ kind: "component", itemId: ITEM })`), ["widens_access"]);
  assert.equal((await ok(lib2(`return slatebox.library.withdraw({ itemId: ITEM })`))).status, "draft");
  // Who sees it (library.setAudience): everyone is a submission for review, held for the person as
  // library.submit is; taken back, it is a draft again.
  assert.equal((await confirmed(lib2(`return slatebox.library.setAudience({ itemId: ITEM, audience: "public", note: "For everyone" })`), ["widens_access"])).status, "submitted");
  assert.equal((await ok(lib2(`return slatebox.library.withdraw({ itemId: ITEM })`))).status, "draft");
  assert.equal((await confirmed(lib2(`return slatebox.library.discard({ itemId: ITEM })`), ["removes"])).discarded, true);
  const slateItem = await confirmed(`return slatebox.library.submit({ kind: "slate", shareId: "canvas", summary: "The probe's canvas" })`, ["widens_access"]);
  const lib3 = (code) => code.replaceAll("ITEM", JSON.stringify(slateItem.itemId));
  await ok(lib3(`return slatebox.library.review.open({ itemId: ITEM, selfReview: true })`));
  assert.equal((await ok(lib3(`return slatebox.library.review.requestChanges({ itemId: ITEM, message: "Name the notes" })`))).status, "changes_requested");
  await confirmed(lib3(`return slatebox.library.submit({ kind: "slate", shareId: "canvas" })`), ["widens_access"]);
  assert.equal((await ok(lib3(`return slatebox.library.review.reject({ itemId: ITEM, message: "Not for the library" })`))).status, "rejected");
  const refusedReview = await exec(`return slatebox.library.review.reject({ itemId: "retro", message: "No" })`);
  assert.deepEqual([refusedReview.error.status, refusedReview.error.code], [409, "builtin"]);

  // AI control (the admin toolset): client methods every script has, refused by scope for a token
  // without ai:admin:read or ai:admin, at once and with the scope to ask for; a reset is refused,
  // never held for a yes first. (Administrators' reads and resets: scripts/ai-control-auth.test.mjs.)
  for (const call of ["ai.control.get({})", "ai.control.effective({ surface: \"chat\" })", "ai.control.health({})", "ai.audit.list({})"]) {
    const refusedRead = await exec(`return slatebox.${call}`);
    assert.deepEqual([refusedRead.error.status, refusedRead.error.code, refusedRead.error.details?.requiredScope], [403, "insufficient_scope", "ai:admin:read"], call);
  }
  const refusedReset = await exec(`return slatebox.ai.control.reset({ target: "bindings", reason: "probe" })`);
  assert.deepEqual([refusedReset.status, refusedReset.error.status, refusedReset.error.code, refusedReset.error.details?.requiredScope], ["failed", 403, "insufficient_scope", "ai:admin"]);
  // Providers, keys, models and bindings, the same way (adding, switching, revoking and deleting a key,
  // archiving a provider, removing a model and the global switch are a person's, in the app only, so
  // they are no client methods; their rules: scripts/ai-providers.test.mjs, ai-keys.test.mjs, ai-bindings.test.mjs)
  // AI control S6: prompts, the same way (publish and rollback are a person's, in the app only;
  // their rules: scripts/ai-prompt-publish.test.mjs)
  for (const call of ["ai.keys.list({})", "ai.models.discover({ provider: \"meta\" })", "ai.bindings.list({})",
    "ai.prompts.list({})", "ai.prompts.get({ id: \"shape.system\" })", "ai.prompts.render({ id: \"shape.system\" })"]) {
    const refusedRead = await exec(`return slatebox.${call}`);
    assert.deepEqual([refusedRead.error.status, refusedRead.error.code, refusedRead.error.details?.requiredScope], [403, "insufficient_scope", "ai:admin:read"], call);
  }
  for (const call of [
    "ai.providers.add({ provider: { preset: \"meta\" } })",
    "ai.providers.save({ provider: { id: \"meta\", label: \"Meta\" } })",
    "ai.keys.test({ id: \"k1\" })",
    "ai.models.save({ models: [{ provider: \"meta\", model: \"m\" }] })",
    "ai.models.test({ id: \"meta:m\" })",
    "ai.bindings.set({ changes: [{ surface: \"shape\", use: \"off\" }] })",
    "ai.prompts.saveDraft({ id: \"shape.system\", body: \"Draw {{count}} outlines.\" })",
    "ai.prompts.test({ id: \"shape.system\" })",
  ]) {
    const refusedWrite = await exec(`return slatebox.${call}`);
    assert.deepEqual([refusedWrite.status, refusedWrite.error.status, refusedWrite.error.code, refusedWrite.error.details?.requiredScope], ["failed", 403, "insufficient_scope", "ai:admin"], call);
  }

  // Turned-off accounts (a self-hosted server's administrator) and the cut-out, by who may not: a student, a teacher of another
  // school, and a guest, who has no token. The first two hold the scopes, so it is the app's own rule that refuses, a yes given
  // or not; and nothing about the accounts or the photos is in the answer.
  {
    const refusals = async (from, code) => {
      let out = await exec(`return slatebox.${code}`, {}, from);
      if (out.status === "confirmation_required") out = await exec(`return slatebox.${code}`, { confirm: out.confirmation.id, idempotencyKey: out.idempotencyKey }, from);
      assert.doesNotMatch(JSON.stringify([out.result ?? null, out.error]), /nia|ola@|example\.test|cutout=|photos/, code);
      return [out.status, out.error?.status, out.error?.code];
    };
    const [student, otherTeacher, guest, admin] = [await connect("student-token"), await connect("other-teacher-token"), await connect("no-token"), await connect("admin-token")];
    for (const call of ["accounts.turnedOff({})", "accounts.turnOn({ userId: \"nia\" })"]) {
      const scope = call.startsWith("accounts.turnOn(") ? "ai:admin" : "ai:admin:read";
      const plain = await exec(`return slatebox.${call}`);
      assert.deepEqual([plain.error.status, plain.error.code, plain.error.details?.requiredScope], [403, "insufficient_scope", scope], call);
      for (const from of [student, otherTeacher]) assert.deepEqual(await refusals(from, call), ["failed", 403, "forbidden"], call);
      assert.deepEqual(await refusals(guest, call), ["failed", 401, "unauthorized"], call);
    }
    for (const from of [student, otherTeacher]) assert.deepEqual(await refusals(from, `pictures.cutOut({ shareId: "canvas" })`), ["failed", 404, "not_found"]);
    assert.deepEqual(await refusals(guest, `pictures.cutOut({ shareId: "canvas" })`), ["failed", 401, "unauthorized"]);
    assert.equal([...people.values()].filter((user) => user.isDisabled).length, 3, "nobody was turned on");

    const list = async () => { const out = await exec("return slatebox.accounts.turnedOff({})", {}, admin); assert.equal(out.status, "completed", JSON.stringify(out.error)); return out.result.accounts; };
    const before = await list();
    assert.deepEqual(before.map(({ userId, email, canTurnOn }) => [userId, email, canTurnOn]), [["nia", "nia@example.test", true], ["ola", "ola@example.test", true], ["tom", "tom@example.test", false]]);
    assert.ok(before.every(({ words }) => words.length > 20) && /Printers Guild/.test(before[1].words), JSON.stringify(before));
    const on = await confirmed(`return slatebox.accounts.turnOn({ email: "ola@example.test" })`, ["widens_access"], admin);
    assert.deepEqual(on, { userId: "ola", on: true, teams: 1, mode: "save" });
    assert.deepEqual((await list()).map(({ userId }) => userId), ["nia", "tom"]);
    assert.deepEqual(accountLog, [{ action: "account.turnedOn", target: { type: "person", id: "ola" }, orgId: "crew" }]);
  }

  // Public course caps (2026-12-03): the course builder caps are the admin toolset's, refused by scope for this
  // token at once; what you can build today is everyone's, and this probe server runs no public course
  // builder, so it answers 501 not_available. (The caps and the ledger: scripts/learn-public-caps.test.mjs.)
  const refusedCaps = await exec(`return slatebox.learn.publicCourses.caps.get({})`);
  assert.deepEqual([refusedCaps.error.status, refusedCaps.error.code, refusedCaps.error.details?.requiredScope], [403, "insufficient_scope", "ai:admin:read"]);
  const refusedCapsSet = await exec(`return slatebox.learn.publicCourses.caps.set({ caps: { guestBuildsPerDay: 1 } })`);
  assert.deepEqual([refusedCapsSet.status, refusedCapsSet.error.status, refusedCapsSet.error.code, refusedCapsSet.error.details?.requiredScope], ["failed", 403, "insufficient_scope", "ai:admin"]);
  const noBuilder = await exec(`return slatebox.learn.publicCourses.today({})`);
  assert.deepEqual([noBuilder.error?.status, noBuilder.error?.code], [501, "not_available"], JSON.stringify(noBuilder).slice(0, 300));
  // The public course builder (2026-12-03): starting a build, the interview, revising, keeping, discarding, reading
  // builds and previewing one as slates are everyone's (a guest too), and this probe server runs no public course builder, so each answers 501
  // not_available. (The builder itself, with stand-in providers: scripts/learn-public-builder.test.mjs.)
  for (const call of [
    "courses.build.start({ topic: \"The race to the Moon\" })",
    "courses.build.answer({ draftId: \"b1\", skip: true })",
    "courses.build.revise({ draftId: \"b1\", sectionId: \"s1\", message: \"Shorter please\" })",
    "courses.build.keep({ draftId: \"b1\", sectionId: \"s1\" })",
    "courses.build.discard({ draftId: \"b1\", sectionId: \"s1\" })",
    "courses.build.status({})",
    "courses.build.preview({ draftId: \"b1\" })",
    // u11 (MCP, CLI and API parity): a component, the quality checklist and the preview as slates
    "courses.build.component({ draftId: \"b1\", sectionId: \"s1\", action: \"remove\", stepId: \"s1-4\" })",
    "courses.build.slates({ draftId: \"b1\" })",
    // u07 (the builder page): trying a component of the preview
    "courses.build.try({ draftId: \"b1\", componentId: \"c1\", answer: { text: \"hi\" } })",
    // course-bar coaching (2026-12-05): improving a build is the builder's work too
    "courses.build.improve({ draftId: \"b1\" })",
  ]) {
    const noCourseBuilder = await exec(`return slatebox.${call}`);
    assert.deepEqual([noCourseBuilder.error?.status, noCourseBuilder.error?.code], [501, "not_available"], `${call}: ${JSON.stringify(noCourseBuilder).slice(0, 300)}`);
  }

  // Public courses (u06, 2026-12-03): publish, visibility, report, rate and an administrator's index run where the app
  // keeps public courses; this probe server keeps none, so each answers 501 not_available (publish only once the person
  // agreed: it is held first). (The work itself: scripts/learn-public-publish.test.mjs, learn-course-moderation.test.mjs.)
  const publishCall = `return slatebox.courses.publish({ draftId: "probe-draft", authorName: "Probe author" })`;
  const heldPublish = await exec(publishCall);
  assert.equal(heldPublish.status, "confirmation_required", JSON.stringify(heldPublish.error ?? heldPublish).slice(0, 300));
  const noCourses = await exec(publishCall, { confirm: heldPublish.confirmation.id, idempotencyKey: heldPublish.idempotencyKey });
  assert.deepEqual([noCourses.error?.status, noCourses.error?.code], [501, "not_available"], JSON.stringify(noCourses).slice(0, 300));
  for (const call of [
    "courses.setVisibility({ itemId: \"probe-course\", visibility: \"unlisted\" })",
    "courses.report({ itemId: \"probe-course\", reason: \"spam\", note: \"A probe\" })",
    "courses.rate({ itemId: \"probe-course\", stars: 5 })",
    "courses.feature({ itemId: \"probe-course\", action: \"index\" })",
    // u11: the author's own courses, the quality checklist, and taking a course down (held for the person first)
    "courses.mine({})",
    "courses.build.check({ draftId: \"b1\" })",
    "courses.unpublish({ itemId: \"probe-course\" })",
    // agent course preview (show_course): a draft is read through the course builder, which this probe server has none of
    "courses.view({ draftId: \"b1\" })",
  ]) {
    // visibility can widen who finds a course, so the gate holds it for the person first, as it holds publish
    let out = await exec(`return slatebox.${call}`);
    if (out.status === "confirmation_required") out = await exec(`return slatebox.${call}`, { confirm: out.confirmation.id, idempotencyKey: out.idempotencyKey });
    assert.deepEqual([out.error?.status, out.error?.code], [501, "not_available"], `${call}: ${JSON.stringify(out).slice(0, 300)}`);
  }

  // Courses from the person's own resources (post-to-course, 2026-12-05): reading a resource and the talk run in the
  // public course builder, which this probe server has none of, so each answers 501 not_available.
  // Course from a slate (2026-12-10) is built by the same public course builder, so it answers 501 not_available here too.
  // (Reading the slate and the build: scripts/learn-course-from-slate.test.mjs.)
  for (const call of ["courses.resources.add({ url: \"https://example.com/my-post\" })", "courses.build.talk({ draftId: \"b1\", message: \"go now\" })", "courses.fromSlate({ shareId: \"canvas\", go: true })"]) {
    const noResources = await exec(`return slatebox.${call}`);
    assert.deepEqual([noResources.error?.status, noResources.error?.code], [501, "not_available"], `${call}: ${JSON.stringify(noResources).slice(0, 300)}`);
  }
  // Library packages (library-everywhere): this server's catalog and one built-in as a package are anyone's; the Slatebox
  // library as this server reaches it is empty with getting more off (locked by the server); a package that is not a
  // library kind is refused with the field named; and the switch answers library_off where the server never reaches it.
  const shared = await ok(`return slatebox.packages.catalog({})`);
  assert.ok(shared.items.some((item) => item.id === "builtin-break-down-problem" && item.origin === "builtin" && item.license === "CC-BY-4.0"));
  const retroPackage = await ok(`return slatebox.packages.get({ itemId: "retro" })`);
  assert.deepEqual([retroPackage.format, retroPackage.version, retroPackage.item.kind, retroPackage.item.title], ["slatebox-library-package", 1, "component", "Retro"]);
  const reached = await ok(`return slatebox.packages.remote({})`);
  assert.deepEqual([reached.items, reached.source, reached.sync.on, reached.sync.locked], [[], "none", false, true]);
  const badPackage = await exec(`return slatebox.packages.import({ package: { format: "slatebox-library-package", version: 1 } })`);
  assert.deepEqual([badPackage.error?.status, badPackage.error?.code, badPackage.error?.details?.field], [400, "invalid_package", "item.kind"], JSON.stringify(badPackage).slice(0, 300));
  const noSync = await exec(`return slatebox.packages.setSync({ on: false })`);
  assert.deepEqual([noSync.error?.status, noSync.error?.code], [404, "library_off"], JSON.stringify(noSync).slice(0, 300));

  // My courses (2026-12-05): the probe's owner has started, finished and made nothing, so only find has courses, and
  // its search reads the catalog.
  const mine = await ok(`return slatebox.courses.myCourses({})`);
  assert.deepEqual([mine.continue, mine.completed, mine.made], [[], [], []]);
  // (find lists FIND_LIMIT = 6 by default; the catalog now seeds 16 library courses, so a named one is looked for in a
  // longer list, and the default list is held to its 6)
  assert.equal(mine.find.courses.length, 6, JSON.stringify(mine.find.courses.map((course) => course.slug)));
  const longer = await ok(`return slatebox.courses.myCourses({ findLimit: 24 })`);
  assert.ok(longer.find.courses.some((course) => course.slug === "security-awareness"), JSON.stringify(longer.find.courses.map((course) => course.slug)));
  const searched = await ok(`return slatebox.courses.myCourses({ q: "security" })`);
  assert.equal(searched.find.q, "security");
  assert.ok(searched.find.courses.every((course) => /security/i.test(`${course.title} ${course.summary} ${(course.tags || []).join(" ")}`)), JSON.stringify(searched.find.courses.map((course) => course.slug)));
  // Staff educator mode (2026-12-05) needs profile:write, which this token was not given: refused with that scope named.
  for (const call of ["education.staffMode({ on: true })", "education.staffMode({ on: false })"]) {
    const refused = await exec(`return slatebox.${call}`);
    assert.deepEqual([refused.error?.status, refused.error?.code, refused.error?.details?.requiredScope], [403, "insufficient_scope", "profile:write"], call);
  }

  // The public course catalog (2026-12-03): anyone reads it; the seeded library course is listed, staff-picked and
  // indexable, so it is in the site's export with its canonical slatebox.com address.
  const catalogPage = await ok(`return slatebox.courses.catalog({ topic: "ai" })`);
  // (since 2026-12-06 every library course is seeded: the AI topic holds the deep AI track and AI literacy too)
  assert.deepEqual(catalogPage.courses.map((course) => course.slug).sort(), ["agents-on-your-canvas", "ai-2010-2026", "ai-literacy-at-work", "backprop-from-scratch", "bigrams-to-mlp", "evals-for-llm-apps", "gpt-from-scratch", "tokenizer-from-scratch", "transformer-visually"]);
  // (16 seeded courses make the whole shelves read longer than exec's result limit: the script returns what is checked)
  const shelves = await ok(`const read = await slatebox.courses.shelves({}); return { shelves: read.shelves.map((shelf) => ({ id: shelf.id, courses: shelf.courses.length })), continue: read.continue }`);
  assert.equal(shelves.shelves[0].id, "staff-picks");
  assert.deepEqual(shelves.continue, [], "the probe's owner takes no course yet");
  const coursePage = await ok(`return slatebox.courses.page({ slug: "ai-2010-2026" })`);
  assert.deepEqual([coursePage.indexable, coursePage.canonical, coursePage.jsonLd["@type"]], [true, "https://slatebox.com/courses/ai-2010-2026/", "Course"]);
  assert.equal((await ok(`return slatebox.courses.export({})`)).courses[0].url, "https://slatebox.com/courses/ai-2010-2026/");
  const noCourse = await exec(`return slatebox.courses.page({ slug: "no-such-course" })`);
  assert.deepEqual([noCourse.error?.status, noCourse.error?.code], [404, "not_found"]);

  // About you and For you (2026-11-26) need profile:read / profile:write, which this token was not given:
  // each is refused with that scope named, and nothing about the person is read or written.
  for (const call of [
    "profile.facts.list({})", "profile.settings.get({})", "personal.ideas.list({})",
    "profile.facts.add({ kind: \"role\", text: \"Leads product\" })", "profile.facts.update({ factId: \"f1\", text: \"x\" })",
    "profile.facts.hide({ factId: \"f1\", hidden: true })", "profile.facts.remove({ factId: \"f1\" })", "profile.facts.clear({})",
    "personal.ideas.refresh({})", "personal.ideas.dismiss({ ideaId: \"i1\" })", "personal.ideas.build({ ideaId: \"i1\" })",
  ]) {
    const refused = await exec(`return slatebox.${call}`);
    assert.equal(refused.error?.status, 403, call);
    assert.equal(refused.error?.code, "insufficient_scope", call);
    assert.match(String(refused.error?.details?.requiredScope), /^profile:(read|write)$/, call);
  }

  // Projects: make a drive and a folder in it, rename it, move a slate in (held: who can open the
  // slate changes), list its slates, share it (held: it widens access), read who can open it, take the
  // slate out again (held too: a move either way changes who can open it), and delete the drive
  // (held: it cannot be undone).
  const drive = await ok(`return slatebox.projects.create({ name: "Probe drive" })`);
  assert.equal(drive.mode, "save");
  const P = (code) => code.replaceAll("DRIVE", JSON.stringify(drive.projectId));
  const folder = await ok(P(`return slatebox.projects.create({ name: "Probe folder", parentId: DRIVE })`));
  assert.equal(folder.kind, "folder");
  assert.deepEqual((await ok(`return slatebox.projects.list({})`)).projects.map((p) => p.name), ["Probe drive"]);
  assert.equal((await ok(P(`return slatebox.projects.update({ projectId: DRIVE, name: "Probe plans" })`))).name, "Probe plans");
  assert.deepEqual((await ok(`return slatebox.projects.get({ projectId: ${JSON.stringify(folder.projectId)} })`)).path.map((p) => p.name), ["Probe plans"]);
  await projectsWorld.slate("m1", "owner");
  const movedIn = await confirmed(P(`return slatebox.projects.moveSlate({ shareId: "s-m1", projectId: DRIVE })`), ["widens_access"]);
  assert.deepEqual([movedIn.projectId, movedIn.moved], [drive.projectId, true]);
  assert.deepEqual((await ok(P(`return slatebox.projects.slates({ projectId: DRIVE })`))).slates.map((s) => s.shareId), ["s-m1"]);
  // Library items (Learn U1, 2026-12-03): a copy of a library item in the project, and what the project holds by kind
  // (this probe's library writes the app's slates store, apart from the projects world's, so the list holds s-m1 only).
  const addedItem = await ok(P(`return slatebox.projects.items.add({ projectId: DRIVE, itemId: "retro" })`));
  assert.deepEqual([addedItem.kind, addedItem.projectId], ["component", drive.projectId]);
  assert.deepEqual([(await stored(addedItem.shareId)).projectId, (await stored(addedItem.shareId)).libraryRef.kind], [drive.projectId, "component"]);
  assert.deepEqual((await ok(P(`return slatebox.projects.items.list({ projectId: DRIVE })`))).items.map((i) => [i.shareId, i.kind]), [["s-m1", "slate"]]);
  const sharedDrive = await confirmed(P(`return slatebox.projects.share({ projectId: DRIVE, userId: "ben", role: "viewer" })`), ["widens_access"]);
  assert.deepEqual(sharedDrive.grants.map((g) => [g.userId, g.role]), [["ben", "viewer"]]);
  assert.equal((await ok(P(`return slatebox.projects.access({ projectId: DRIVE })`))).owner.userId, "owner");
  assert.equal((await confirmed(`return slatebox.projects.moveSlate({ shareId: "s-m1", projectId: null })`, ["widens_access"])).projectId, null);
  // Folders (2026-11-30): move slates between a project's folders (not held: who can open them does not
  // change), keep a view, and Auto-organize: propose (an agent request; nothing moves), read it, keep it
  // (held for a person's yes: it moves slates), undo it (held too: it moves them back).
  // (a teammate's slates: the drive's owner tidies anyone's, and deleting the drive gives them back)
  await projectsWorld.slate("m2", "ben", drive.projectId);
  await projectsWorld.slate("m3", "ben", drive.projectId);
  const tidied = await ok(P(`return slatebox.projects.organize.moveSlates({ projectId: DRIVE, moves: [{ shareId: "s-m2", projectId: ${JSON.stringify(folder.projectId)} }] })`));
  assert.equal(tidied.moved, 1);
  assert.equal((await ok(P(`return slatebox.projects.view.set({ projectId: DRIVE, view: "list", sort: "name" })`))).view, "list");
  const proposal = await ok(P(`return slatebox.projects.organize.propose({ projectId: DRIVE })`));
  assert.deepEqual([proposal.status, proposal.moves.length], ["proposed", 2]);
  assert.equal((await ok(P(`return slatebox.projects.organize.get({ projectId: DRIVE })`))).proposals[0].proposalId, proposal.proposalId);
  const keptTree = await confirmed(`return slatebox.projects.organize.apply({ proposalId: ${JSON.stringify(proposal.proposalId)}, accept: "all" })`, ["widens_access"]);
  assert.deepEqual([keptTree.status, keptTree.applied.moved, keptTree.applied.foldersMade], ["applied", 2, 1]);
  const undoneTree = await confirmed(`return slatebox.projects.organize.undo({ proposalId: ${JSON.stringify(proposal.proposalId)} })`, ["widens_access"]);
  assert.deepEqual([undoneTree.status, undoneTree.undone.restored], ["undone", 2]);
  // Courses (learn.*): make the drive a course with a teammate's slate as its one lesson, change its path, read it and
  // mark the lesson seen as its learner, publish it, list the person's learning; and nest one slate under another
  // (trail.setParent) and read its trail (trail.get).
  await projectsWorld.slate("m4", "ben", drive.projectId);
  const course = await ok(P(`const set = await slatebox.learn.setCourse({ projectId: DRIVE, course: { title: "Probe course", path: [{ stepId: "one", kind: "read", shareId: "s-m4" }] } })
const path = await slatebox.learn.updatePath({ projectId: DRIVE, rev: set.course.rev, path: [{ stepId: "one", kind: "read", shareId: "s-m4", title: "First" }, { stepId: "two", kind: "read", shareId: "s-m3", parentStepId: "one" }] })
const seen = await slatebox.learn.markSeen({ projectId: DRIVE, stepId: "two", event: "open" })
const read = await slatebox.learn.progress({ projectId: DRIVE })
const published = await slatebox.learn.publishCourse({ projectId: DRIVE })
const mine = await slatebox.learn.mine({})
return { rev: path.course.rev, steps: read.course.path.map((s) => s.title), seen: seen.progress.steps.find((s) => s.stepId === "two").seen, version: published.version, mine: mine.courses.map((c) => c.title) }`));
  assert.deepEqual(course, { rev: 2, steps: ["First", "Slate m3"], seen: true, version: 1, mine: ["Probe course"] });
  // A library course in the guided player (Learn v2): enroll (no copy), open a step, answer the era check (one question at a
  // time, graded on the server: as a whole it is refused, and the refusal names each question), read the course and the courses being taken, and the owner reads the results (labels, never names).
  const taken = await ok(`const e = await slatebox.learn.enroll({ itemId: "ai-2010-2026" })
const first = e.script.steps[0].id
const step = await slatebox.learn.courseStep({ itemId: "ai-2010-2026", stepId: first })
const check = e.script.steps.find((s) => s.kind === "eraCheck")
let refused = null
try { await slatebox.learn.respond({ itemId: "ai-2010-2026", stepId: check.id, answer: { placements: [] } }) } catch (error) { refused = { status: error.status, code: error.code, message: error.message, details: error.details } }
const own = [{ t: "values", at: { alexnet: 2012, alphago: 2016, gans: 2014, deepmind: 2010 } }, { placements: [{ cardId: "q1-answer", laneId: "c1" }] }, { placements: [{ cardId: "q1-1m1crhb", laneId: "c1" }, { cardId: "q1-a8k9lf", laneId: "c2" }, { cardId: "q1-saf13a", laneId: "c3" }] }, { placements: [{ cardId: "q1-answer", laneId: "c1" }] }]
const answers = []
for (const [i, componentId] of refused.details.componentIds.entries()) answers.push(await slatebox.learn.respond({ itemId: "ai-2010-2026", stepId: check.id, componentId, answer: own[i] }))
const course = await slatebox.learn.course({ itemId: "ai-2010-2026" })
const list = await slatebox.learn.myEnrollments({})
const results = await slatebox.learn.courseResults({ itemId: "ai-2010-2026" })
const voted = await slatebox.learn.respond({ itemId: "ai-2010-2026", stepId: "q-start-spectrum", componentId: "q-start-spectrum__board", answer: { t: "values", at: { me: 60 } } })
const tally = await slatebox.learn.tally({ itemId: "ai-2010-2026", componentId: "q-start-spectrum__board" })
return { at: course.enrollment.at === first, step: step.stepId === first, refused, answered: answers.map((a) => [a.componentId, a.group.answered, a.group.of, a.group.complete]), graded: answers.at(-1).group.checkStepId === check.id && typeof answers.at(-1).group.passed === "boolean", list: list.courses.map((c) => c.slug), learners: results.learners, label: results.people[0].label, voted: voted.componentId, tally: [tally.as, tally.total] }`);
  // Restated (PROD course flip, owner-authorized 2026-12-06): production and self-host now seed the newest AI course, whose
  // start poll is a spectrum (the class's spread: a distribution tally) and whose check is the Transformer check (was Watson).
  const questions = [1, 2, 3, 4].map((n) => `c-check-era-1-q${n}__board`);
  assert.deepEqual(taken, { at: true, step: true, refused: { status: 409, code: "answer_each_question", message: `This check is answered one question at a time. Call learn.respond once for each, with this stepId and the question's own componentId, in this order: ${questions.join(", ")}. What each one asks is on the course slate, on the board with that componentId (learn.course names the slates). Ask your person first: an attempt counts as one of theirs, and yours earns no certificate.`, details: { componentIds: questions } }, answered: questions.map((id, i) => [id, i + 1, 4, i === 3]), graded: true, list: ["ai-2010-2026"], learners: 1, label: "Learner 1", voted: "q-start-spectrum__board", tally: ["distribution", 1] });
  // Coming back (public courses u08), by conversation alone: answer a check board, which makes a quick recall (due in 3
  // days, so none due now); a recall that is not due is refused as such. The finale's rating board answers through
  // u06's one rate (courses.rate), which this probe server does not keep: 501 not_available, as courses.rate above.
  const back = await ok(`await slatebox.learn.respond({ itemId: "ai-2010-2026", stepId: "q-check-transformer", componentId: "q-check-transformer__board", answer: { placements: [{ cardId: "answer", laneId: "c1" }] } })
const due = await slatebox.courses.recall({})
const mine = await slatebox.courses.recall({ itemId: "ai-2010-2026" })
const asked = mine.recalls[0].rounds[0].questions.map((q) => q.interactionId)
const opened = await slatebox.learn.course({ itemId: "ai-2010-2026" })
return { due: due.recalls.length, mine: mine.recalls.length, asked, canRate: opened.rating.canRate, finale: opened.script.steps.find((s) => s.kind === "finale").id }`);
  assert.deepEqual([back.due, back.mine, back.asked, back.canRate], [0, 1, ["q-check-transformer"], false]);
  const byBoard = await exec(`return slatebox.learn.respond({ itemId: "ai-2010-2026", stepId: ${JSON.stringify(back.finale)}, componentId: ${JSON.stringify(back.finale + "-rating__board")}, answer: { placements: [{ cardId: "me", laneId: "c4" }] } })`);
  assert.deepEqual([byBoard.error?.status, byBoard.error?.code], [501, "not_available"], JSON.stringify(byBoard).slice(0, 300));
  const notDue = await exec(`return slatebox.courses.recallAnswer({ itemId: "ai-2010-2026", day: 3, answers: { "q-check-transformer": 0 } })`);
  assert.deepEqual([notDue.error?.status, notDue.error?.code], [409, "not_due"]);
  // Certificates, assignments and the learners report (Learn U4): assign the course to a person and take it back, read
  // the learners as its owner, list the person's certificates (none yet); a certificate that is not there is a 404.
  const learners = await ok(P(`const given = await slatebox.learn.assign({ projectId: DRIVE, email: "fay@example.com", dueAt: "2026-12-31" })
const report = await slatebox.learn.report({ projectId: DRIVE })
const back = await slatebox.learn.unassign({ projectId: DRIVE, assignmentId: given.assignment.assignmentId })
const certificates = await slatebox.learn.certificates({})
return { granted: given.granted, assigned: report.learners.filter((row) => row.assigned).map((row) => row.name), back: back.ok, certificates: certificates.certificates.length }`));
  assert.deepEqual(learners, { granted: true, assigned: ["Fay"], back: true, certificates: 0 });
  const noCertificate = await exec(`return slatebox.learn.getCertificate({ certificateId: "nocertificate00000000" })`);
  assert.deepEqual([noCertificate.error?.status, noCertificate.error?.code], [404, "not_found"]);
  // only the holder chooses whether their name is on a badge share card: there is no such certificate here
  const noSharing = await exec(`return slatebox.learn.setCertificateSharing({ certificateId: "nocertificate00000000", showName: true })`);
  assert.deepEqual([noSharing.error?.status, noSharing.error?.code], [404, "not_found"], JSON.stringify(noSharing).slice(0, 300));
  // revoking (signed certificates, OB3) removes, so an agent's revoke is held for its person's yes, never done outright
  const heldRevoke = await exec(`return slatebox.learn.revokeCertificate({ certificateId: "nocertificate00000000", reason: "test" })`);
  assert.equal(heldRevoke.status, "confirmation_required");
  assert.deepEqual([heldRevoke.calls[0].method, heldRevoke.calls[0].code, heldRevoke.confirmation.reasons[0].rule], ["learn.revokeCertificate", "confirmation_required", "removes"]);
  // The course builder (Learn U5a): the agent proposes an outline (nothing changes), keeping it is held for the person's
  // yes; the agent drafts a lesson and revises it, the review lists what to fix (the course's first lesson and this one
  // have no check after them), and the kept outline is undone (held too).
  const outline = await ok(P(`const o = await slatebox.learn.build.propose({ projectId: DRIVE, topic: "What AI is, for new hires" })
const listed = await slatebox.learn.build.list({ projectId: DRIVE })
return { id: o.suggestionId, status: o.status, steps: o.outline.modules[0].steps.map((s) => s.ref), listed: listed.suggestions.length }`));
  assert.deepEqual([outline.status, outline.steps, outline.listed], ["proposed", ["intro", "drill"], 1]);
  const keptOutline = await confirmed(`return slatebox.learn.build.apply({ suggestionId: ${JSON.stringify(outline.id)} })`, ["widens_access"]);
  assert.deepEqual(keptOutline.applied.steps.map((s) => s.stepId), ["intro", "drill"]);
  const stepDraft = await ok(P(`const d = await slatebox.learn.build.draftStep({ projectId: DRIVE, stepId: "intro" })
const r = await slatebox.learn.build.revise({ projectId: DRIVE, stepId: "intro", feedback: "Simpler words" })
const review = await slatebox.learn.build.review({ projectId: DRIVE })
return { first: d.draft.notes[0].text, revised: r.draft.notes[0].text, from: r.revisedFrom === d.suggestionId, items: review.items.map((i) => i.code) }`));
  assert.deepEqual(stepDraft, { first: "A model learns from examples.", revised: "Models learn from examples, simply put.", from: true, items: ["lesson_without_check", "lesson_without_check"] });
  // Making the course into slates (A9: a course IS a slate) goes through the course publisher; this probe server has
  // none, so it answers 501 not_available as it says (scripts/learn-course-slate-play.test.mjs publishes for real).
  const noPublisher = await exec(P(`return slatebox.learn.build.slates({ projectId: DRIVE })`));
  assert.deepEqual([noPublisher.error?.status, noPublisher.error?.code], [501, "not_available"]);
  // Group exercises (Learn U5b): the facilitator starts the tabletop (no injects drafted: it waits), a learner joins and
  // reads it; an idea or a dot before a round is refused, as is Next with no inject left; ending it credits nobody.
  const ran = await ok(P(`const start = await slatebox.learn.exercise.start({ projectId: DRIVE, stepId: "drill" })
const joined = await slatebox.learn.exercise.join({ projectId: DRIVE, stepId: "drill" })
const got = await slatebox.learn.exercise.get({ projectId: DRIVE, stepId: "drill" })
return { phase: start.session.phase, joined: joined.session.joined, injects: got.session.injects.length }`));
  assert.deepEqual(ran, { phase: "waiting", joined: true, injects: 0 });
  for (const [code, status, problem] of [
    [`slatebox.learn.exercise.idea({ projectId: DRIVE, stepId: "drill", text: "Isolate it" })`, 409, "wrong_phase"],
    [`slatebox.learn.exercise.vote({ projectId: DRIVE, stepId: "drill", noteId: "n1" })`, 409, "wrong_phase"],
    [`slatebox.learn.exercise.next({ projectId: DRIVE, stepId: "drill" })`, 409, "no_injects_left"],
    [`slatebox.learn.exercise.reveal({ projectId: DRIVE, stepId: "drill" })`, 409, "no_round"],
  ]) {
    const refused = await exec(P(`return ${code}`));
    assert.deepEqual([refused.error?.status, refused.error?.code], [status, problem], code);
  }
  const ended = await ok(P(`return slatebox.learn.exercise.close({ projectId: DRIVE, stepId: "drill" })`));
  assert.deepEqual([ended.session.state, ended.session.creditedCount], ["closed", 0]);
  const undoneOutline = await confirmed(`return slatebox.learn.build.undo({ suggestionId: ${JSON.stringify(outline.id)} })`, ["removes", "widens_access"]);
  assert.equal(undoneOutline.status, "undone");
  const nested = await ok(`const set = await slatebox.trail.setParent({ shareId: "s-m3", parent: "s-m4" })
const trail = await slatebox.trail.get({ shareId: "s-m3", links: ["s-m2"] })
return { parent: set.parent, trail: trail.trail.map((e) => e.shareId), links: trail.links.map((l) => l.state) }`);
  assert.deepEqual(nested, { parent: "s-m4", trail: ["s-m4", "s-m3"], links: ["open"] });
  const unknownDrive = await exec(`return slatebox.projects.get({ projectId: "nope" })`);
  assert.equal(unknownDrive.error?.status, 404);
  const removedDrive = await confirmed(P(`return slatebox.projects.delete({ projectId: DRIVE })`), ["removes"]);
  assert.deepEqual([removedDrive.deleted, removedDrive.deletedSlates], [true, 0]);

  // Send feedback: an agent's send_feedback waits for the person to agree (held, as it reaches outside), then goes to
  // the Slatebox team.
  const sentFeedback = await confirmed(`return slatebox.feedback.send({ text: "The person asked for PDF export", kind: "idea" })`, ["widens_access"]);
  assert.deepEqual([sentFeedback.to, sentFeedback.received], ["slatebox", true]);

  // Embed code (oEmbed): a published deck's link embeds its player; the private slate itself, which the agent may open,
  // says why it does not, with its code and details.
  const embedded = await ok(`return slatebox.embeds.get({ url: "http://127.0.0.1/present/canvas", maxwidth: 480 })`);
  assert.deepEqual([embedded.type, embedded.kind, embedded.embed_url, embedded.width, embedded.height], ["rich", "presentation", "http://127.0.0.1/present/canvas", 480, 270]);
  const privateEmbed = await exec(`return slatebox.embeds.get({ url: "http://127.0.0.1/canvas/canvas" })`);
  assert.deepEqual([privateEmbed.error?.status, privateEmbed.error?.code, privateEmbed.error?.details], [403, "not_embeddable", { shareId: "canvas", kind: "slate", reason: "private" }]);

  // Free Pro for teachers (education.*) is Slatebox Cloud only: this app world has no education service, so reading
  // it answers 404 not_on_this_server; verify and request need profile:write, which the probe token does not carry
  // (403 insufficient_scope). Each refusal keeps its status and code (the service itself: scripts/education*.test.mjs).
  for (const [code, expected] of [
    [`return slatebox.education.get({})`, [404, "not_on_this_server"]],
    [`return slatebox.education.verify({ email: "teacher@school.example.edu", attest: true })`, [403, "insufficient_scope"]],
    [`return slatebox.education.request({ email: "teacher@school.example.edu", schoolName: "Probe School", website: "https://school.example.edu", attest: true })`, [403, "insufficient_scope"]],
  ]) {
    const refused = await exec(code);
    assert.equal(refused.status, "failed", JSON.stringify(refused));
    assert.deepEqual([refused.error?.status, refused.error?.code], expected);
  }
  // LMS classes over LTI 1.3 (ltiClasses.*, ltiPlatforms.get): this app world registers no LMS and has no LTI key, so a
  // teachers LMS class list is empty, reading or syncing one class answers 503 unavailable, and the admins LMS list
  // needs an admin scope the probe token does not carry (403). The LTI service itself: scripts/lti.test.mjs.
  assert.deepEqual(await ok(`return slatebox.ltiClasses.list({})`), { classes: [] });
  for (const [code, expected] of [
    [`return slatebox.ltiPlatforms.get({})`, [403, "insufficient_scope"]],
    [`return slatebox.ltiClasses.get({ classId: "c1" })`, [503, "unavailable"]],
    [`return slatebox.ltiClasses.sync({ classId: "c1" })`, [503, "unavailable"]],
  ]) {
    const refused = await exec(code);
    assert.equal(refused.status, "failed", JSON.stringify(refused));
    assert.deepEqual([refused.error?.status, refused.error?.code], expected);
  }
  // Google Classroom (classroom.*): this app world has no Google set up, so status says available false and every
  // other call answers 422 not_configured with its own status and code (the service: scripts/google-classroom.test.mjs).
  const classroom = await ok(`return slatebox.classroom.status({})`);
  assert.deepEqual([classroom.available, classroom.connected], [false, false]);
  // Posting, sending grades and disconnecting are held for the person first (confirm), then refused the same way.
  for (const [code, held] of [
    [`return slatebox.classroom.courses({})`, false],
    [`return slatebox.classroom.posts({})`, false],
    [`return slatebox.classroom.importClass({ courseId: "c1" })`, false],
    [`return slatebox.classroom.post({ courseId: "c1", kind: "slate", shareId: "canvas" })`, true],
    [`return slatebox.classroom.sendGrades({ postId: "p1" })`, true],
    [`return slatebox.classroom.disconnect({})`, true],
  ]) {
    let refused = await exec(code);
    if (held) {
      assert.equal(refused.status, "confirmation_required", code);
      refused = await exec(code, { confirm: refused.confirmation.id, idempotencyKey: refused.idempotencyKey });
    }
    assert.deepEqual([refused.status, refused.error?.status, refused.error?.code], ["failed", 422, "not_configured"], code);
  }
  // Join by phone (rooms.*): open a room on the slate (the code and QR link answered once), ask the room a poll, a
  // phone answers it (the store's own join and respond: the phones' routes are not on /api/v1), read the counts,
  // lock and unlock, a new code, moderate a question, close answers (the recount), and take a seat out and end the
  // room (held: they are destructive).
  const room = await ok(`return slatebox.rooms.open({ shareId: "canvas", caption: "Q3 all-hands" })`);
  assert.match(room.code, /^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  assert.match(room.link, /^http:\/\/127\.0\.0\.1\/j\/[A-Z2-9]{6}#k=/);
  const roomId = room.room.roomId;
  const phone = await rooms.join({ code: room.code, k: room.link.split("#k=")[1] });
  const roomRun = await ok(`const opened = await slatebox.rooms.openActivity({ roomId: ${JSON.stringify(roomId)}, kind: "poll", activityId: "q1", publicPart: { question: "Ship it?", options: ["Yes", "Not yet"] } })
const read = await slatebox.rooms.get({ roomId: ${JSON.stringify(roomId)} })
return { kind: opened.activity.kind, seats: read.seatCount }`);
  assert.deepEqual(roomRun, { kind: "poll", seats: 1 });
  await rooms.respond(roomId, phone.token, { activityId: "q1", response: { choices: [0] } });
  const question = await rooms.ask(roomId, phone.token, "When does it ship?");
  const roomCounts = await ok(`const live = await slatebox.rooms.results({ roomId: ${JSON.stringify(roomId)} })
const locked = await slatebox.rooms.lock({ roomId: ${JSON.stringify(roomId)} })
const unlocked = await slatebox.rooms.unlock({ roomId: ${JSON.stringify(roomId)} })
const rotated = await slatebox.rooms.rotateCode({ roomId: ${JSON.stringify(roomId)} })
const shown = await slatebox.rooms.moderateQuestion({ roomId: ${JSON.stringify(roomId)}, questionId: ${JSON.stringify(question.id)}, status: "shown" })
const closed = await slatebox.rooms.closeActivity({ roomId: ${JSON.stringify(roomId)} })
return { live: live.results.rows.map((r) => r.count), locked: locked.status, unlocked: unlocked.status, newCode: rotated.code !== ${JSON.stringify(room.code)}, shown: shown.status, closed: closed.results.rows.map((r) => r.count) }`);
  assert.deepEqual(roomCounts, { live: [1, 0], locked: "locked", unlocked: "open", newCode: true, shown: "shown", closed: [1, 0] });
  // What a room draws on its slate (rooms-drawing.mjs): Ask the room (a pace check on step 0, kept with the slate),
  // opened in the room by askId; the phone answers; the reveal draws it once (again: nothing more); the questions
  // drawn as a list; a new code and the join card with it; the panel's seats and question queue; the ask removed.
  const roomAsk = await ok(`const ask = await slatebox.rooms.ask({ shareId: "canvas", kind: "pulse" })
const asks = await slatebox.rooms.asks({ shareId: "canvas" })
const opened = await slatebox.rooms.openActivity({ roomId: ${JSON.stringify(roomId)}, askId: ask.askId })
return { askId: ask.askId, listed: asks.asks.map((a) => a.askId), kind: opened.activity.kind }`);
  assert.deepEqual([roomAsk.listed, roomAsk.kind], [[roomAsk.askId], "pulse"]);
  assert.ok((await texts()).includes("How is the pace?\nToo slow · Just right · Too fast"));
  await rooms.respond(roomId, phone.token, { activityId: roomAsk.askId, response: { value: "fast" } });
  const revealedRoom = await ok(`const revealed = await slatebox.rooms.reveal({ roomId: ${JSON.stringify(roomId)} })
const again = await slatebox.rooms.reveal({ roomId: ${JSON.stringify(roomId)} })
const listed = await slatebox.rooms.reveal({ roomId: ${JSON.stringify(roomId)}, what: "questions" })
const fresh = await slatebox.rooms.rotateCode({ roomId: ${JSON.stringify(roomId)} })
const card = await slatebox.rooms.showJoinCard({ roomId: ${JSON.stringify(roomId)}, code: fresh.code, link: fresh.link })
const seats = await slatebox.rooms.people({ roomId: ${JSON.stringify(roomId)} })
const queue = await slatebox.rooms.questions({ roomId: ${JSON.stringify(roomId)} })
const removed = await slatebox.rooms.removeAsk({ shareId: "canvas", askId: ${JSON.stringify(roomAsk.askId)} })
return { drawn: revealed.drawn, counts: revealed.results.rows.map((r) => r.count), again: again.drawn, questions: listed.drawn, card: card.noteIds.length, code: fresh.code, seats: seats.seatCount, queue: queue.questions.map((q) => q.status), removed: removed.removed }`);
  const { code: newRoomCode, ...drawnRoom } = revealedRoom;
  assert.deepEqual(drawnRoom, { drawn: true, counts: [0, 0, 1], again: false, questions: true, card: 5, seats: 1, queue: ["shown"], removed: true });
  assert.ok((await texts()).includes(newRoomCode), "the typed code is on the slate beside the QR");
  assert.equal([...roomFiles.values()].filter(Boolean).length, 1, "the QR picture is stored");
  const removedSeat = await confirmed(`return slatebox.rooms.removeSeat({ roomId: ${JSON.stringify(roomId)}, seatId: ${JSON.stringify(phone.seat._id)} })`, ["removes"]);
  assert.equal(removedSeat.removed, true);
  const endedRoom = await confirmed(`return slatebox.rooms.end({ roomId: ${JSON.stringify(roomId)} })`, ["removes"]);
  assert.equal(endedRoom.status, "ended");
  const notHere = await exec(`return slatebox.rooms.get({ roomId: "nosuchroom0001" })`);
  assert.deepEqual([notHere.error?.status, notHere.error?.code], [404, "room_not_found"]);

  // Infographics: the looks; a plan from pasted text (the stand-in model: a fact sheet, then the plan; three looks);
  // a preview of it on the slate places nothing; reading, re-laying out, a hero picture and the facts of a slate that was
  // not made as an infographic are refused with the reason (the change as a preview and the hero as a proposal, so the gate
  // asks no one first; an agent's Keep and the rest: scripts/infographic-actions.test.mjs). Any slate exports (§12: an
  // infographic is a slate), cropped to its notes.
  const looks = await ok(`return slatebox.infographics.themes({})`);
  assert.ok(looks.themes.length >= 4 && looks.kinds.data.includes("funnel"));
  const igPlan = await ok(`return slatebox.infographics.plan({ brief: "Remote work in 2026", text: "In 2026, 52% of US workers were on a hybrid schedule." })`);
  assert.deepEqual([typeof igPlan.planId, igPlan.variants.length, igPlan.factSheet.facts.length], ["string", 3, 1]);
  assert.deepEqual(igPlan.unsourced, [], "the number is quoted from the pasted text (source s2: the text; s1 is the brief)");
  const igPreview = await ok(`return slatebox.infographics.create({ planId: ${JSON.stringify(igPlan.planId)}, shareId: "canvas", mode: "preview" })`);
  assert.equal(igPreview.outcome, "preview");
  assert.ok(igPreview.operations.some((op) => op.kind === "update_slate"));
  assert.equal((await stored("canvas")).options?.infographic, undefined, "a preview places nothing");
  for (const [code, status, problem] of [
    [`slatebox.infographics.get({ shareId: "canvas" })`, 404, "no_infographic"],
    [`slatebox.infographics.update({ shareId: "canvas", title: "Remote work", mode: "preview" })`, 404, "no_infographic"],
    [`slatebox.infographics.hero({ shareId: "canvas", mode: "propose" })`, 404, "no_infographic"],
    [`slatebox.infographics.relayout({ shareId: "canvas", mode: "preview" })`, 404, "no_infographic"],
    [`slatebox.infographics.facts.update({ shareId: "canvas", factId: "f1", display: "60%", expectedRevision: (await slatebox.slates.get({ shareId: "canvas" })).revision, mode: "preview" })`, 404, "no_fact"],
  ]) {
    const refused = await exec(`return ${code}`);
    assert.deepEqual([refused.error?.status, refused.error?.code], [status, problem], `${code}: ${JSON.stringify(refused).slice(0, 400)}`);
  }
  const anySlate = await ok(`return slatebox.infographics.export({ shareId: "canvas", format: "svg" })`)
  assert.deepEqual([anySlate.format, anySlate.mimeType], ["svg", "image/svg+xml"], "any slate exports")
  assert.deepEqual((await ok(`return slatebox.infographics.facts.get({ shareId: "canvas" })`)).facts, [], "a slate made by hand cites no facts")

  // Slatebox Classes (2026-12-03): a teacher's class from typed names and its group work; a roster file
  // for their own classes, its status, sync, policy, age band, export, and the roster disconnected.
  // Whatever the gate holds (removing, widening who can open) is confirmed as a person would.
  const done = async (code) => {
    const held = await exec(code);
    if (held.status === "completed") return held.result;
    assert.equal(held.status, "confirmation_required", JSON.stringify(held.error ?? held));
    const out = await exec(code, { confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey });
    assert.equal(out.status, "completed", JSON.stringify(out.error ?? out.confirmation ?? out));
    return out.result;
  };
  const personsOnly = async (script) => {
    const refused = await exec(script);
    assert.deepEqual([refused.status, refused.error?.status, refused.error?.code], ["failed", 403, "person_required"], JSON.stringify(refused).slice(0, 300));
  };
  const klass = await done(`return slatebox.classes.create({ name: "Room 4", namesText: "Maya Rivera\\nNoah Khan", ages: "under13", attest: true })`);
  assert.deepEqual(klass.students.map((st) => st.name), ["Maya R.", "Noah K."]);
  const ROOM = JSON.stringify(klass.classId);
  assert.equal((await done(`return slatebox.classes.get({ classId: ${ROOM} })`)).studentCount, 2);
  assert.equal((await done(`return slatebox.classes.list({})`)).classes.length, 1);
  assert.deepEqual((await done(`return slatebox.classes.readPhoto({ data: "aGVsbG8=" })`)).people, [{ first: "Maya", last: "R" }]);
  assert.equal((await done(`return slatebox.classes.addStudents({ classId: ${ROOM}, namesText: "Zoe Park" })`)).studentCount, 3);
  const gone = klass.students[1].studentId;
  assert.equal((await done(`return slatebox.classes.removeStudent({ classId: ${ROOM}, studentId: ${JSON.stringify(gone)} })`)).studentCount, 2);
  // a person makes class codes and sign-in cards, on the Classes page
  assert.deepEqual([klass.hasCode, klass.code, klass.link], [false, undefined, undefined]);
  await personsOnly(`return slatebox.classes.rotateCode({ classId: ${ROOM} })`);
  await personsOnly(`return slatebox.classes.cards({ classId: ${ROOM} })`);
  await personsOnly(`return slatebox.classes.cardsPrinted({ classId: ${ROOM}, studentIds: [] })`);
  await personsOnly(`return slatebox.classes.cardsSafe({ classId: ${ROOM} })`);
  assert.equal((await done(`return slatebox.classes.setGroupWork({ classId: ${ROOM}, on: true })`)).groupWork, true);
  // copy forward (2026-12-03): the teacher's slates in Room 4, not students' work, into another class of theirs
  const next = await done(`return slatebox.classes.create({ name: "Room 5", ages: "13+" })`);
  const project = (await rosterStore.classes.findOne({ _id: klass.classId })).projectId;
  await rosterStore.slates.insertOne({ _id: "lesson", userId: "owner", projectId: project, options: { name: "Lesson 1" } });
  const forward = await done(`return slatebox.classes.copyForward({ fromClassId: ${ROOM}, toClassId: ${JSON.stringify(next.classId)} })`);
  assert.deepEqual([forward.classId, forward.copied], [next.classId, 1]);
  const upload = await done(`return slatebox.rosters.importCsv({ data: ${JSON.stringify(sampleZip().toString("base64"))}, scope: "teacher" })`);
  assert.equal(upload.ok, true);
  const CONN = JSON.stringify(upload.connectionId);
  assert.ok((await done(`return slatebox.rosters.status({})`)).connections.some((c) => c.connectionId === upload.connectionId));
  // a file roster updates by uploading the file again: Sync now answers why, and archives nothing
  assert.deepEqual(await done(`return slatebox.rosters.sync({ connectionId: ${CONN} })`).then((r) => [r.ok, r.error]), [false, "roster_upload"]);
  assert.equal((await done(`return slatebox.rosters.setPolicy({ connectionId: ${CONN}, groupWork: true })`)).policy.groupWork, true);
  // students 13 and over linking Google or Microsoft sign-in: a district's roster only, never a teacher's own file
  const signIn = await exec(`return slatebox.rosters.setPolicy({ connectionId: ${CONN}, studentSignIn: true })`);
  assert.deepEqual([signIn.error?.status, signIn.error?.code], [403, "district_only"], JSON.stringify(signIn).slice(0, 300));
  const ageBand = await exec(`return slatebox.rosters.setSchoolBand({ connectionId: ${CONN}, schoolId: "nope", band: "13-17", reason: "High school only" })`);
  assert.equal(ageBand.error?.status, 404);
  assert.ok((await done(`return slatebox.rosters.export({ connectionId: ${CONN} })`)).classes.length >= 1);
  await personsOnly(`return slatebox.rosters.deleteStudent({ connectionId: ${CONN}, studentId: "u1" })`);
  assert.equal((await done(`return slatebox.rosters.disconnect({ connectionId: ${CONN} })`)).status, "disconnected");

  // A design: find one for the words, start it beside what the slate holds, check its page, make it in another size, and be told where its file is made.
  {
    const found = await ok(`return slatebox.designs.starters({ kind: "invitation", words: "a wedding invitation for Wren and Otis" })`);
    assert.ok(found.starters.length > 0 && found.sizes.length > 0);
    const started = await ok(`return slatebox.designs.start({ shareId: "canvas", kind: "invitation", words: "Wren and Otis are getting married, Saturday June 6 2027, 3 pm, in the orchard" })`);
    assert.ok((await stored("canvas")).nodes.some((n) => /Wren/.test(n.options.text ?? "")));
    const checked = await ok(`return slatebox.designs.check({ shareId: ${JSON.stringify(started.shareId)} })`);
    assert.ok(Array.isArray(checked.pages));
    const sized = await ok(`return slatebox.designs.resize({ shareId: ${JSON.stringify(started.shareId)}, sizes: ["story"] })`);
    assert.deepEqual(sized.pages.map((page) => [page.size.w, page.size.h, page.size.unit]), [[1080, 1920, "px"]]);
    assert.ok((await stored("canvas")).nodes.some((n) => n.options.id === sized.pages[0].id), "the other size is saved beside it");
    assert.equal((await ok(`return slatebox.designs.export({ shareId: ${JSON.stringify(started.shareId)} })`)).file, null);
  }

  assert.deepEqual([...called].sort(), [...defaultGenerated().methods.keys()].sort(), "every client method was called");
});

test("a rerun with the same key replays its saved calls instead of saving twice", async (t) => {
  const { exec, texts } = await instance(t);
  const code = edit([{ kind: "add_nodes", count: 1, shape: "rectangle", text: "Once" }]);
  const first = await exec(code, { idempotencyKey: "probe-once" });
  assert.equal(first.status, "completed", JSON.stringify(first));
  const again = await exec(code, { idempotencyKey: "probe-once" });
  assert.equal(again.status, "completed");
  // calls[0] is the script's read of the slate; the save is calls[1].
  assert.equal(again.calls[1].replayed, true);
  assert.deepEqual(again.result, first.result);
  assert.deepEqual(await texts(), ["Alpha", "Beta", "Gamma", "Once"]);
  const diverged = await exec(edit([{ kind: "add_nodes", count: 1, shape: "rectangle", text: "Other" }]), { idempotencyKey: "probe-once" });
  assert.equal(diverged.error.code, "idempotency_conflict");
  assert.deepEqual(await texts(), ["Alpha", "Beta", "Gamma", "Once"]);
});

test("describe's three recipes run against the app", async (t) => {
  const { ok } = await instance(t);
  const { recipes } = defaultGenerated().manifest;
  assert.equal(recipes.length, 3);
  for (const [i, recipe] of recipes.entries()) {
    const shareId = i === 2 ? "lanes" : "canvas";
    const code = recipe.code.replace(/const shareId = "[^"]*";/, `const shareId = "${shareId}";`);
    await ok(code);
  }
});

test("the CLI runs a script locally and, with --remote, in the app's sealed runner, under the same rules", async (t) => {
  const { makeExecWorld } = await import(new URL("../../scripts/exec-test-world.mjs", app));
  const { spawn } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const world = makeExecWorld();
  t.after(() => world.close());
  const call = await world.serve(t);
  const { token } = await world.mint();
  const bin = fileURLToPath(new URL("../src/cli.js", import.meta.url));
  const cli = (args) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [bin, ...args], { env: { PATH: process.env.PATH, SLATEBOX_API_TOKEN: token, SLATEBOX_BASE_URL: call.base } });
    let out = "", err = "";
    child.stdout.on("data", (c) => { out += c; });
    child.stderr.on("data", (c) => { err += c; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out, err }));
    child.stdin.end();
  });
  const count = `return (await slatebox.slates.get({ shareId: "demo" })).nodeCount`;
  const local = await cli(["exec", "-e", count, "--json"]);
  const remote = await cli(["exec", "-e", count, "--json", "--remote"]);
  assert.equal(local.code, 0, local.err);
  assert.equal(remote.code, 0, remote.err);
  assert.equal(JSON.parse(local.out).result, JSON.parse(remote.out).result);
  assert.equal(JSON.parse(remote.out).status, "completed");
  // A delete is held on both paths, and neither saves.
  const before = world.slate("demo").nodes.length;
  const del = `const { revision, nodes } = await slatebox.slates.get({ shareId: "demo" });
return slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: revision, plan: { message: "Remove", operations: [{ kind: "delete_nodes", target: { ids: [nodes[0].id] } }] } })`;
  for (const extra of [[], ["--remote"]]) {
    const held = await cli(["exec", "-e", del, "--json", ...extra]);
    assert.equal(held.code, 6, held.err);
    assert.equal(JSON.parse(held.out).status, "confirmation_required");
    // The hint names the command that was run: this is the slatebox-mcp bin (the slatebox bin's
    // own "slatebox exec" hint is pinned in shell.integration.test.js and packages/slatebox).
    assert.match(held.err, /To save, run:\n {2}slatebox-mcp exec -e [\s\S]* --confirm cf_[A-Za-z0-9]{24} --idempotency-key \S+\n/);
  }
  assert.equal(world.slate("demo").nodes.length, before);
});
