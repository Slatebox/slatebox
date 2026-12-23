// The comment drawer resolves and removes through the registry's comments.* actions, as it posts,
// so the web page follows the API's, MCP's and exec's rules (slate check, rate limit, audit
// record) and shows a refusal instead of swallowing it. Only the deleted-note cascade stays a
// method (comments.removeForDeletedNote), and it checks slate access.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { commentCall } from "../web/app/imports/ui/components/comment-calls.mjs";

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
  assert.equal((methods.match(/^method\[/gm) || []).length, 2);
  assert.match(methods, /createdByUserId: this\.userId \}\)\n\s+if \(!comment \|\| !await canCommentSlate\(this\.userId, /);
  assert.match(methods, /method\[CONSTANTS\.methods\.comments\.removeForDeletedNote\]/);
  assert.match(methods, /!this\.userId \|\| !await canEditSlate\(this\.userId, await findSlate\(\{ slateId: opts\.slateId \}\), \{ projectKey: cleanProjectKey\(opts\.projectKey\), inPage: true \}\)\)\s*throw new Meteor\.Error\(403/);
  assert.match(methods, /check\(opts, \{ slateId: String, nodeId: String, projectKey: Match\.Maybe\(String\) \}\)/);
  const canvas = app("imports/ui/pages/Canvas.jsx");
  assert.match(canvas, /CONSTANTS\.methods\.comments\.removeForDeletedNote, \{\s*nodeId: pkg\.data\.id,/);
});
