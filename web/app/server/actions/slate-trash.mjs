// The trash (server/trash), free for everyone: a deleted slate is kept 30 days. The Trash page and
// an agent list it and restore a slate, by the rule of Delete: the slate's owner, or the owner of the
// project it was in. Only a person deletes one for good or empties it (personOnly):
// nothing brings a slate back after this.
import { defineAction } from './registry.mjs'
import { shareIdInput } from './slate-schemas.mjs'

const PURGE_IS_A_PERSONS =
  'Only a person can delete a slate for good, in Slatebox. An agent can move a slate to the trash (delete_slate), where it is kept 30 days; the person can delete it for good on the Trash page.'
const EMPTY_IS_A_PERSONS =
  'Only a person can empty the trash, in Slatebox. An agent can move a slate to the trash (delete_slate), where it is kept 30 days; the person can delete slates for good on the Trash page.'

// A slate whose removals failed is never named in the log.
const logFailure = (error) => console.log('[trash] a slate could not be deleted for good', { name: error?.name }) // eslint-disable-line no-console

const trashed = {
  type: 'object',
  properties: {
    shareId: { type: 'string' },
    name: { type: 'string' },
    projectId: { type: ['string', 'null'], description: 'The project it was in, or null.' },
    yours: { type: 'boolean', description: 'false: a slate of someone else\'s, in a project you own.' },
    deletedAt: { type: 'string', format: 'date-time' },
    purgeAt: { type: 'string', format: 'date-time', description: 'When it is deleted for good.' },
  },
  required: ['shareId', 'name', 'projectId', 'yours', 'deletedAt', 'purgeAt'],
}

export const slatesListTrash = defineAction({
  id: 'trash.list',
  title: 'Trash',
  description:
    'Slates in the trash. Kept 30 days. You may restore yours, and those in projects you own; each is deleted for good 30 days after it was deleted.',
  toolset: 'safety',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/trash', operationId: 'listTrash' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      slates: { type: 'array', items: trashed },
      keptDays: { type: 'integer' },
      total: { type: 'integer', description: 'How many slates are in the trash in all (the list shows the latest 100): what trash.purgeAll deletes.' },
    },
    required: ['slates'],
  },
  tool: { name: 'list_trash', title: 'List the trash', description: 'List deleted slates that can still be restored, with when each is deleted for good.' },
  handler: (principal, _input, { deps }) => deps.trash.list(principal),
})

export const slatesRestore = defineAction({
  id: 'trash.restore',
  title: 'Restore',
  description:
    'Undo a delete. Sharing comes back. The slate leaves the trash; its comments and messages come back with it, into its project when that is still there. Only its owner, or the owner of its project, can.',
  toolset: 'safety',
  kind: 'write',
  scope: 'slates:delete',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/trash/{shareId}/restore', operationId: 'restoreSlate' } },
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { shareId: { type: 'string' }, restored: { type: 'boolean' }, projectId: { type: ['string', 'null'] } },
    required: ['shareId', 'restored'],
  },
  tool: { name: 'restore_slate', title: 'Restore a deleted slate', description: 'Bring a slate back from the trash (list_trash), with its sharing and comments.' },
  handler: (principal, input, { deps }) => deps.trash.restore(principal, input.shareId),
})

export const slatesPurge = defineAction({
  id: 'trash.purge',
  title: 'Delete for good',
  description:
    'Delete a trashed slate for good. No undo. Its sharing, comments, chat and versions go with it. Only its owner, or the owner of its project, can.',
  toolset: 'safety',
  kind: 'write',
  scope: 'slates:delete',
  principals: ['person', 'guest', 'agent'],
  destructive: true,
  mounts: { ddp: true, http: { method: 'DELETE', path: '/trash/{shareId}', operationId: 'purgeSlate' } },
  // A retried delete answers what the first one did.
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { shareId: { type: 'string' }, purged: { type: 'boolean' } },
    required: ['shareId', 'purged'],
  },
  tool: { name: 'delete_slate_for_good', title: 'Delete a slate for good', description: 'Delete a slate in the trash for good. This cannot be undone.' },
  personOnly: PURGE_IS_A_PERSONS,
  handler: (principal, input, { deps }) => deps.trash.purge(principal, input.shareId, { onFailure: logFailure }),
})

export const slatesPurgeAll = defineAction({
  id: 'trash.purgeAll',
  title: 'Empty the trash',
  description:
    'Delete every slate in the trash for good. No undo. Only the slates you could delete for good one by one: your own, and those in projects you own. Their sharing, comments, chat and versions go with them. Answers how many were deleted; more: true means call again.',
  toolset: 'safety',
  kind: 'write',
  scope: 'slates:delete',
  principals: ['person', 'guest', 'agent'],
  destructive: true,
  mounts: { ddp: true, http: { method: 'DELETE', path: '/trash', operationId: 'emptyTrash' } },
  // A retried call answers what the first one did; a new call finds an empty trash and answers 0.
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      purged: { type: 'integer', description: 'How many slates were deleted for good.' },
      failed: { type: 'integer', description: 'How many could not be deleted now (the 30-day sweep deletes them).' },
      more: { type: 'boolean', description: 'true: it stopped at its limit, and there may be more to delete.' },
    },
    required: ['purged', 'failed', 'more'],
  },
  tool: { name: 'empty_trash', title: 'Empty the trash', description: 'Delete every slate in the trash for good (list_trash shows them). This cannot be undone.' },
  personOnly: EMPTY_IS_A_PERSONS,
  // The Trash page asks for all of them in one call: they are claimed at once, so the page may be left and the server goes on.
  handler: (principal, _input, { deps, inPage }) =>
    deps.trash.purgeAll(principal, { ...(inPage && { max: Infinity }), onFailure: logFailure }),
})

export default [slatesListTrash, slatesRestore, slatesPurge, slatesPurgeAll]
