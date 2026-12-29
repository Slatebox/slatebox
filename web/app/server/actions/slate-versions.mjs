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
import { restoreReceipt } from './slate-operations.mjs'
import { slateTarget } from '../audit/action-specs.mjs'
import { REPLACED } from '../../imports/api/common/left-out.mjs'
import { canonicalSecurity } from '../../imports/api/common/security/model.mjs'

const versionIdInput = { type: 'string', minLength: 1, maxLength: 40, pattern: '^[A-Za-z0-9_-]+$', description: 'The version\'s id (versions.list).' }

// (an error nobody foresaw may come after the version was stored)
const NOT_KNOWN = 'Something went wrong while the version was being restored. Check the slate before you try again.'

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
    'A slate\'s recent versions, newest first. A version is kept when somebody undoes or redoes on the canvas, before an earlier version is put back (up to three for each person), and when all or most of the notes are removed at once, for three days. For the slate\'s owner, or a manager or owner of its project; each sees the versions they made and those kept before notes were removed while the slate had the same owner and project, as the Versions panel shows them. Paged (skip, limit up to 50). 403 forbidden for anyone else. On a slate with a board, a version holds what lies beside the board, and changes says who changed what on the board and when, newest first, for the slate\'s team ({ at, who, text, cardId }, by the same skip and limit, with changeCount and changesSince; a quiz\'s or an estimate\'s only for whoever may edit the slate). 409 workshop_slate when there is neither.',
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
  // (the lists agents are shown stay as they are while a directory reads them: agent-surface.mjs HELD_WORDS)
  description:
    'Put an earlier version back. The slate\'s notes and settings become what they were then, saved as one edit (the revision goes up and every open canvas shows it). What is on it now is kept as a version first, and nothing is restored where that can\'t be done (503 version_not_kept); slates.undo takes an agent\'s own restore back. On a slate with a board, the notes beside the board become what they were, and the board and the settings stay. A version kept because notes were removed at once brings back those notes alone. The slate keeps its owner, team, sharing and visibility. It replaces the notes there now, so it waits for a person\'s OK. The same people as versions.list. An agent restores by the rules its edits meet: 423 agents_paused while people paused agents, 409 needs_direct_edit unless a person lets it edit directly. 409 workshop_slate for a workshop slate that has no version.',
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
  failure: { code: 'restore_failed', message: NOT_KNOWN },
  load: loadSlateForCaller(true),
  async handler(principal, input, { deps, resource }) {
    await agentMay(principal, resource, deps)
    const { all: _all, before: _before, repeated: _repeated, others, ...answer } = await serviceOf(deps).restore(principal, resource, { versionId: input.versionId, canEdit: principal.kind !== 'agent', ...(principal.kind === 'agent' && { receipt: restoreReceipt }) })
    return others ? { ...answer, warnings: [...(answer.warnings ?? []), REPLACED] } : answer
  },
})

// The Versions panel's Restore, for whoever may restore there: a recent version of theirs, or a signed-off one with its
// security properties, by the rule that hands out its content (attestations.contentFor).
export const slatesVersionsPutBack = defineAction({
  id: 'versions.putBack',
  title: 'Restore a version from the Versions panel',
  description: 'Put a recent or a signed-off version back, for the person who pressed Restore. The slate as it was right before is kept as a version of theirs. Sent again with the same restoreId it counts once.',
  toolset: 'slates',
  kind: 'write',
  destructive: true,
  principals: ['person', 'guest'],
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      versionId: versionIdInput,
      attestationId: { ...versionIdInput, description: 'A signed-off version (attestations.list), in place of versionId.' },
      restoreId: { type: 'string', minLength: 16, maxLength: 80, pattern: '^[A-Za-z0-9_-]+$', description: 'The page\'s own name for this restore, new each time Restore is pressed.' },
      differs: { type: 'array', maxItems: 20000, items: { type: 'string', maxLength: 200 }, description: 'The ids of the notes that look different from the version on that page.' },
    },
    required: ['shareId', 'restoreId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' }, shareId: { type: 'string' }, versionId: { type: 'string' }, revision: { type: 'integer' }, notes: { type: 'integer' },
      all: { type: 'number', description: 'The restore\'s number.' }, before: { type: 'string', description: 'The version of the slate as it was.' },
      others: { type: 'boolean', description: 'It replaced something that someone else had saved in the seconds before.' },
      notesBack: { type: 'boolean', description: 'Only notes that had been removed came back; nothing was replaced.' },
      repeated: { type: 'boolean' }, warnings: { type: 'array', items: { type: 'string' } },
    },
    required: ['ok', 'shareId', 'revision', 'all'],
  },
  audit: { action: 'slate.versionRestored', target: slateTarget },
  failure: { code: 'restore_failed', message: NOT_KNOWN },
  async load(principal, input, ctx) {
    const found = principal.userId ? await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { projectKey: ctx.projectKey, inPage: ctx.inPage === true }) : null
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    if (!found.canEdit) throw problem(403, 'forbidden', 'You can no longer edit this slate, so the version was not restored.')
    return found.slate
  },
  async handler(principal, input, { deps, resource, inPage }) {
    const { versionId, attestationId, restoreId, differs } = input
    if (Boolean(versionId) === Boolean(attestationId)) throw problem(400, 'invalid_request', 'Name one version to restore.')
    let signed = null
    if (attestationId) {
      const { json, shareId } = await deps.attestations.contentFor(principal, attestationId, { inPage })
      if (shareId !== resource.shareId) throw problem(404, 'version_not_found', 'That version was not found.')
      const { slate } = JSON.parse(json)
      const { changed: _changed, ...security } = canonicalSecurity(slate?.security && typeof slate.security === 'object' ? slate.security : {})
      signed = { options: slate?.options ?? {}, nodes: slate?.nodes ?? [], security }
    }
    return serviceOf(deps).restore(principal, resource, { versionId, signed, restoreId, differs, canEdit: true, whole: true })
  },
})

export default [slatesVersionsList, slatesVersionsGet, slatesVersionsRestore, slatesVersionsPutBack]
