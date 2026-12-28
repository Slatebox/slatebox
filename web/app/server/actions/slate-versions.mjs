// versions.*: a slate's automatic versions (the Versions panel's Recent tab), for a person's
// agent (the app's panel reads them through slates.getSnapshots). The rules and the save are server/slate-versions/core.mjs
// (deps.slateVersions); who may: the slate's owner, or a manager or owner of its project, and each
// sees their own versions, as in the app. Putting a version back replaces the slate's notes, so it is
// destructive: an exec script holds it for the person's OK (removes), as it holds slates.delete (not
// confirm, which the gate reads as widening who sees the slate; a restore keeps sharing as it is), and an agent restores only by the rules its
// edits meet (slate-undo.mjs): not while people paused the slate's agents, and only where a person
// lets it edit directly.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate, loadSlateForCaller } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { slateTarget } from '../audit/action-specs.mjs'

const versionIdInput = { type: 'string', minLength: 1, maxLength: 40, pattern: '^[A-Za-z0-9_-]+$', description: 'The version\'s id (versions.list).' }

const serviceOf = (deps) => {
  if (!deps.slateVersions) throw problem(501, 'not_available', 'Versions are not available on this server.')
  return deps.slateVersions
}

/** An agent restores by the rules its edits meet (slate-undo.mjs asAgent). */
async function agentMay(principal, slate, deps) {
  // a person restores by their own right (the panel's rule); paused agents and suggestion mode bind agents only
  if (principal.kind !== 'agent') return
  const store = deps.suggestions
  if (!store) return
  if ((await store.controlsOf(slate._id)).paused)
    throw problem(423, 'agents_paused', 'People on this slate paused its agents. Ask one of them to resume agents, then retry.')
  if (principal.builtin === 'slatebox' || !deps.presence?.identify) return
  const who = await deps.presence.identify(principal, slate)
  const direct = (await store.modeOf(slate._id, who.agentId, Boolean(deps.agentOptions?.editDirectly?.()))) === 'direct'
  if (!direct)
    throw problem(409, 'needs_direct_edit', 'People on this slate see this agent\'s edits as suggestions, so it cannot put back an earlier version. Ask a person to let it edit directly, or to restore the version in the app.')
}

const versionSummary = {
  type: 'object',
  properties: {
    versionId: { type: 'string' },
    created: { type: 'string', format: 'date-time' },
    notes: { type: 'integer', minimum: 0, description: 'How many notes the slate had then.' },
  },
  required: ['versionId', 'created', 'notes'],
}

export const slatesVersionsList = defineAction({
  id: 'versions.list',
  title: 'Recent versions',
  description:
    'A slate\'s recent versions, newest first. A version is kept when somebody undoes or redoes on the canvas, and when all or most of the notes are removed at once, for three days. For the slate\'s owner, or a manager or owner of its project; each sees the versions they made and those kept before notes were removed, as the Versions panel shows them. Paged (skip, limit up to 50). 403 forbidden for anyone else. On a slate with a board, versions holds only those kept before notes were removed, and changes says who changed what on the board and when, newest first, for the slate\'s team ({ at, who, text, cardId }, by the same skip and limit, with changeCount and changesSince; a quiz\'s or an estimate\'s only for whoever may edit the slate). 409 workshop_slate when there is neither.',
  // The Versions panel's other tab: a typed tool of its own, beside the sign-offs (client-render.mjs TOOL_ONLY_TOOLSETS).
  toolset: 'signoffs',
  kind: 'read',
  scope: 'slates:read',
  // Ask Slatebox ("show versions") calls it for its person too, by the same rule.
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/versions', operationId: 'listSlateVersions' } },
  tool: { name: 'list_slate_versions', title: 'List a slate\'s recent versions', description: 'List the earlier versions of a slate that Slatebox kept when somebody undid or redid (the owner\'s, or a project manager\'s), newest first.' },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, skip: { type: 'integer', minimum: 0, maximum: 10000 }, limit: { type: 'integer', minimum: 1, maximum: 50 } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { shareId: { type: 'string' }, count: { type: 'integer', minimum: 0 }, versions: { type: 'array', items: versionSummary } },
    required: ['shareId', 'count', 'versions'],
  },
  load: loadSlateForCaller(false),
  handler(principal, input, { deps, resource, access }) {
    return serviceOf(deps).list(principal, resource, { skip: input.skip, limit: input.limit, canEdit: access?.canEdit === true || access?.isOwner === true })
  },
})

export const slatesVersionsGet = defineAction({
  id: 'versions.get',
  title: 'Recent version',
  description:
    'One recent version of a slate. Its notes and settings as they were (slate JSON), to compare with the slate now or to show. The same people as versions.list. 404 version_not_found for a version that is not theirs or not of this slate.',
  toolset: 'signoffs',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/slates/{shareId}/versions/{versionId}', operationId: 'getSlateVersion' } },
  tool: { name: 'get_slate_version', title: 'Read an earlier version', description: 'Read one earlier version of a slate, its notes and settings as they were.' },
  input: { type: 'object', properties: { shareId: shareIdInput, versionId: versionIdInput }, required: ['shareId', 'versionId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      versionId: { type: 'string' },
      created: { type: 'string', format: 'date-time' },
      slate: { type: 'object', properties: { options: { type: 'object' }, nodes: { type: 'array', items: { type: 'object' } } }, required: ['options', 'nodes'] },
    },
    required: ['shareId', 'versionId', 'created', 'slate'],
  },
  load: loadSlate(false),
  handler(principal, input, { deps, resource }) {
    return serviceOf(deps).get(principal, resource, { versionId: input.versionId })
  },
})

export const slatesVersionsRestore = defineAction({
  id: 'versions.restore',
  title: 'Restore a version',
  description:
    'Put an earlier version back. The slate\'s notes and settings become what they were then, saved as one edit (the revision goes up and every open canvas shows it; the version kept before it stays in the list). The slate keeps its owner, team, sharing and visibility. It replaces the notes there now, so it waits for a person\'s OK. The same people as versions.list. An agent restores by the rules its edits meet: 423 agents_paused while people paused agents, 409 needs_direct_edit unless a person lets it edit directly. A version kept because notes were removed at once is put back by a person in the app: 409 put_back_in_the_app. 409 workshop_slate for a workshop slate that has no version.',
  toolset: 'signoffs',
  kind: 'write',
  destructive: true,
  scope: 'slates:write',
  // Ask Slatebox restores for its person after the confirm card ("restore yesterday's version").
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/versions/{versionId}/restore', operationId: 'restoreSlateVersion' } },
  // Sent again with the same Idempotency-Key, it answers as it did the first time and saves nothing more.
  idempotency: 'optional',
  replay: 'stored',
  tool: { name: 'restore_slate_version', title: 'Restore an earlier version', description: 'Put an earlier version of a slate back in place of what is there now. A person is asked first.' },
  input: { type: 'object', properties: { shareId: shareIdInput, versionId: versionIdInput }, required: ['shareId', 'versionId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      shareId: { type: 'string' },
      versionId: { type: 'string' },
      revision: { type: 'integer', minimum: 0, description: 'The slate revision after the restore.' },
      notes: { type: 'integer', minimum: 0, description: 'How many notes the slate has now.' },
      warnings: { type: 'array', items: { type: 'string' }, description: 'Said when pictures or drawings of the version could not be kept.' },
    },
    required: ['ok', 'shareId', 'versionId', 'revision', 'notes'],
  },
  // slate.versionRestored, beside the save core's own slate.edited (server/audit/events.mjs)
  audit: { action: 'slate.versionRestored', target: slateTarget },
  failure: { code: 'restore_failed', message: 'The version could not be restored. Try again.' },
  load: loadSlateForCaller(true),
  async handler(principal, input, { deps, resource }) {
    await agentMay(principal, resource, deps)
    return serviceOf(deps).restore(principal, resource, { versionId: input.versionId })
  },
})

export default [slatesVersionsList, slatesVersionsGet, slatesVersionsRestore]
