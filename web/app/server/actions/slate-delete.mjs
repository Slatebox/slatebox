// Delete a slate, for agents and for Ask Slatebox (a person's "delete this slate", after its confirm card): the rule the Slates page's Delete follows (slates.remove). Only
// the slate's owner may, and the owner of the project it sits in (server/projects). The slate goes
// to the trash with its sharing, comments and messages for 30 days (trash.restore brings it back,
// server/trash). In an exec script it is held for the person to agree.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlateForCaller } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'

export default defineAction({
  id: 'slates.delete',
  title: 'Delete slate',
  description:
    'Delete one of your own slates: it goes to the trash with its sharing, comments and messages, and is deleted for good after 30 days unless trash.restore brings it back. Only the slate\'s owner can, or the owner of the project it is in.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:delete',
  // A guest deletes the slates it made (the canvas menu's Delete slate, as before parity wave-1); load
  // still asks for the owner, so a guest deletes nobody else's slate.
  principals: ['person', 'guest', 'agent'],
  destructive: true,
  // A retried delete answers what the first one did.
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'DELETE', path: '/slates/{shareId}', operationId: 'deleteSlate' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { shareId: { type: 'string' }, deleted: { type: 'boolean' } },
    required: ['shareId', 'deleted'],
  },
  successStatus: 200,
  async load(principal, input, ctx) {
    const slate = await loadSlateForCaller(true)(principal, input, ctx)
    if (ctx.access?.isOwner) return slate
    const projectRole = slate?.projectId && ctx.deps.projects
      ? await ctx.deps.projects.access.slateProjectRole(slate, { _id: principal.userId }, { token: principal.kind === 'agent' })
      : null
    if (projectRole !== 'owner') throw problem(403, 'forbidden', 'Only the slate\'s owner, or the owner of its project, can delete it.')
    return slate
  },
  tool: { name: 'delete_slate', title: 'Delete a slate', description: 'Delete one of the person\'s own slates. It stays in the trash for 30 days (restore_slate).' },
  async handler(_principal, input, { deps, resource: slate }) {
    await deps.deleteSlate(slate)
    return { shareId: input.shareId, deleted: true }
  },
})
