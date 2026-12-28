// The comment drawer resolves and removes through the registry's comments.* actions, as it posts,
// so the web page follows the API's, MCP's and exec's rules (slate check, rate limit, audit
// record) and shows a refusal instead of swallowing it. Only the deleted-note cascade stays a
// method (comments.removeForDeletedNote), and it checks slate access.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { commentCall } from "../web/app/imports/ui/components/comment-calls.mjs";
import { mayEditComment, mayRemoveComment, removalQuestion } from "../web/app/imports/ui/components/comment-rights.mjs";

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");
const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } });

function makeWorld() {
  const slates = [{ _id: "s-team", shareId: "team", userId: "ana", orgId: "org", options: { id: "s-team", name: "Plan", isPrivate: true }, nodes: [note("n1")] }];
  const comments = [{ _id: "k1", slateId: "s-team", nodeId: "n1", text: "Mine", createdByUserId: "ana", createdByUserName: "Ana", resolved: false }];
  const deps = {
    loadUser: async (id) => ({ _id: id, orgId: "org" }),
    async resolveSlateForUser(shareId, userId) {
      const slate = slates.find((s) => s.shareId === shareId);
      if (!slate) return null;
      const own = slate.userId === userId;
      return { slate, canRead: own, canEdit: own, role: own ? "EDIT" : null };
    },
    comments: {
      list: async ({ slateId }) => comments.filter((c) => c.slateId === slateId),
      resolve: async ({ slateId, nodeId, resolved }) => { const hit = comments.filter((c) => c.slateId === slateId && c.nodeId === nodeId); for (const c of hit) c.resolved = resolved; return hit.length; },
      get: async ({ slateId, commentId }) => comments.find((c) => c._id === commentId && c.slateId === slateId) ?? null,
      remove: async ({ commentId }) => { comments.splice(comments.findIndex((c) => c._id === commentId), 1); return 1; },
    },
  };
  const registry = createAppRegistry({ deps, now: () => 7000 });
  const person = (userId) => ({ kind: "person", userId, tokenId: null, tokenName: null, scopes: ["slates:read", "slates:write", "slates:delete"] });
  // The drawer's Meteor.callAsync(id, input), as the DDP mount runs it for the signed-in person.
  const callAs = (userId) => async (id, input) => {
    try { const r = await registry.run(person(userId), id, input); return r.body ?? r; }
    catch (e) { const err = new Error(e.message); err.reason = e.message; err.error = e.status; throw err; }
  };
  return { comments, registry, person, callAs };
}

test("a remove by someone who is not a member of the slate is refused, and the comment stays", async () => {
  const { comments, registry, person } = makeWorld();
  await assert.rejects(registry.run(person("eve"), "comments.remove", { shareId: "team", commentId: "k1" }), (e) => [403, 404].includes(e.status));
  await assert.rejects(registry.run(person("eve"), "comments.resolve", { shareId: "team", noteId: "n1" }), (e) => [403, 404].includes(e.status));
  assert.deepEqual(comments.map((c) => [c._id, c.resolved]), [["k1", false]]);
});

test("the drawer shows the refusal in the message bar, and a member's remove goes through", async () => {
  const { comments, callAs } = makeWorld();
  const shown = [];
  const setMessage = (m) => shown.push(m);
  const refused = await commentCall({ call: callAs("eve"), setMessage }, "comments.remove", { shareId: "team", commentId: "k1" }, "The comment could not be removed.");
  assert.equal(refused.ok, false);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].severity, "error");
  assert.equal(shown[0].visible, true);
  assert.match(shown[0].text, /not found|unavailable/i);
  assert.equal(comments.length, 1);

  const resolved = await commentCall({ call: callAs("ana"), setMessage }, "comments.resolve", { shareId: "team", noteId: "n1", resolved: true }, "x");
  assert.deepEqual([resolved.ok, resolved.value.comments, comments[0].resolved], [true, 1, true]);
  const removed = await commentCall({ call: callAs("ana"), setMessage }, "comments.remove", { shareId: "team", commentId: "k1" }, "x");
  assert.deepEqual([removed.ok, removed.value.removed, comments.length, shown.length], [true, true, 0, 1]);

  const bare = [];
  await commentCall({ call: async () => { throw {}; }, setMessage: (m) => bare.push(m) }, "comments.remove", {}, "The comment could not be removed.");
  assert.equal(bare[0].text, "The comment could not be removed.");
});

test("Delete shows exactly where comments.remove would take it: the author, or an editor for the agent's reply; a team role changes nothing", async () => {
  const rows = [
    { _id: "by-ana", createdByUserId: "ana" }, { _id: "by-cat", createdByUserId: "cat" }, { _id: "by-rob", createdByUserId: "rob" },
    { _id: "agent", createdByUserId: "slatebox-agent", fromAgent: true }, { _id: "posing", createdByUserId: "cat", fromAgent: true },
  ].map((row) => ({ slateId: "s", nodeId: "n1", text: "x", ...row }));
  // ana owns the slate and its team, cat comments, rob reads
  const roles = { ana: "EDIT", cat: "COMMENT", rob: "READ" };
  const slate = { _id: "s", shareId: "team", userId: "ana", orgId: "org", options: { id: "s" }, nodes: [note("n1")] };
  let left;
  const registry = createAppRegistry({ now: () => 7000, deps: {
    loadUser: async (id) => ({ _id: id, orgId: id === "ana" ? "org" : "other" }),
    resolveSlateForUser: async (_shareId, id) => ({ slate, canRead: true, canEdit: roles[id] === "EDIT", role: roles[id] }),
    comments: { get: async ({ commentId }) => left.find((c) => c._id === commentId) ?? null, remove: async ({ commentId }) => { left = left.filter((c) => c._id !== commentId); return 1; } },
  } });
  const seen = {};
  for (const userId of Object.keys(roles)) for (const row of rows) {
    left = rows.slice();
    const taken = await registry.run({ kind: "person", userId, tokenId: null, tokenName: null, scopes: ["slates:read", "slates:write", "slates:delete"] }, "comments.remove", { shareId: "team", commentId: row._id }).then(() => true, (e) => { assert.equal(e.status, 403); return false; });
    assert.equal(left.length, taken ? rows.length - 1 : rows.length);
    assert.equal(mayRemoveComment(row, { userId, canEdit: roles[userId] === "EDIT" }), taken, `${userId} on ${row._id}`);
    if (taken) (seen[userId] ||= []).push(row._id);
  }
  assert.deepEqual(seen, { ana: ["by-ana", "agent"], cat: ["by-cat", "posing"], rob: ["by-rob"] });
  assert.equal(mayRemoveComment({ createdByUserId: undefined }, { userId: undefined, canEdit: true }), false, "nobody signed in");
  // Edit: one's own words, while the comment role is there (comments.saveOwn)
  assert.deepEqual([["cat", true], ["cat", false], ["ana", true], [null, true]].map(([userId, mayWrite]) => mayEditComment(rows[1], { userId, mayWrite })), [true, false, false, false]);
  // the drawer asks no claim of the person's own team, and the canvas tells it whether they may edit, live
  const drawer = app("imports/ui/components/CommentDrawer.jsx");
  assert.doesNotMatch(drawer, /canRemoveComments|userHasClaim/);
  const canvas = app("imports/ui/pages/Canvas.jsx");
  assert.match(canvas, /canEdit: accessLevel\.current\.isEditable === true,/);
  assert.match(canvas, /canEdit: opened\?\.accessLevel === CONSTANTS\.slateAccessPermissions\.edit\.id,/);
});

test("another person's comment is asked about first, by name; one's own and the agent's reply are not", () => {
  const ask = (over) => removalQuestion({ createdByUserId: "ben", createdByUserName: "Ben", ...over }, { userId: "ana" });
  assert.deepEqual(ask(), { title: "Remove Ben's comment?", message: "This can't be undone." });
  assert.equal(ask({ createdByUserName: "Quinn Quie..." }).title, "Remove Quinn's comment?");
  assert.equal(ask({ createdByUserName: undefined }).title, "Remove this comment?");
  assert.equal(ask({ createdByUserId: "ana" }), null);
  assert.equal(ask({ createdByUserId: "slatebox-agent", fromAgent: true }), null);
  assert.equal(mayRemoveComment({ createdByUserId: "ben" }, { userId: "ana", others: true }), true);
  assert.equal(mayRemoveComment({ createdByUserId: "ben" }, { userId: null, others: true }), false);
});

test("the drawer posts, resolves and removes through the registry actions, with one error display", () => {
  const drawer = app("imports/ui/components/CommentDrawer.jsx");
  for (const id of ["comments.add", "comments.resolve", "comments.remove"]) assert.match(drawer, new RegExp(`commentCall\\(comment\\$, '${id.replace(".", "\\.")}', \\{ shareId`), id);
  assert.doesNotMatch(drawer, /toggleResolve|methods\.comments\.remove/);
});

test("the old messages.toggleResolve and messages.remove methods are gone; the drawer's own save and the deleted-note cascade stay, each behind slate access", () => {
  const constants = app("imports/api/common/constants.js");
  assert.doesNotMatch(constants, /messages\.toggleResolve|messages\.remove'/);
  assert.match(constants, /removeForDeletedNote: 'comments\.removeForDeletedNote'/);
  const methods = app("server/methods/comments.js");
  assert.equal((methods.match(/^method\[/gm) || []).length, 3);
  assert.match(methods, /^method\['comments\.mayRemoveOthers'\]/m);
  assert.match(methods, /createdByUserId: this\.userId \}\)\n\s+if \(!comment \|\| !await canCommentSlate\(this\.userId, /);
  assert.match(methods, /method\[CONSTANTS\.methods\.comments\.removeForDeletedNote\]/);
  assert.match(methods, /!this\.userId \|\| !await canEditSlate\(this\.userId, await findSlate\(\{ slateId: opts\.slateId \}\), \{ projectKey: cleanProjectKey\(opts\.projectKey\), inPage: true \}\)\)\s*throw new Meteor\.Error\(403/);
  assert.match(methods, /check\(opts, \{ slateId: String, nodeId: String, projectKey: Match\.Maybe\(String\) \}\)/);
  const canvas = app("imports/ui/pages/Canvas.jsx");
  assert.match(canvas, /CONSTANTS\.methods\.comments\.removeForDeletedNote, \{\s*nodeId: pkg\.data\.id,/);
});
