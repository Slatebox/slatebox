// The slates a person sees on their Slates page, for agents: their own ("mine", wherever they sit,
// projects included), their team's ("team": what the Team tab lists, the rule slateFilter applies
// there), or a project's ("project": every slate in it, whoever owns it, for anyone with a role). The query is
// built here, without Meteor, and run by the store (mount.js).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { wordsPattern } from '../../imports/api/common/search-fold.mjs'
import { TAGS_MOST, isTag } from '../../imports/api/common/slate-kinds.mjs'


/**
 * The Mongo selector for a list, the one slateFilter builds for the Slates page:
 *   mine  the caller's own slates
 *   team  the team's other slates the caller may see: public ones, and private ones (all of
 *         them for a team admin, otherwise those shared with the caller); linkedIds: those shared
 *         with the caller whose link is on, that they can open now (sharing/named-on-links.mjs)
 *   project  the slates in projectIds (a project and its folders; the caller's role in it is
 *         checked before, by the store)
 */
// adminExclusion: what a team admin's right leaves out of the team's private slates (roster/staff-reach.mjs teamListExclusion)
export function slateListSelector({ userId, scope = 'mine', orgId = null, isAdmin = false, adminExclusion = null, grantedIds = [], linkedIds = [], projectIds = null, apartFrom = null, q }) {
  const parts = []
  if (scope === 'project') {
    if (!Array.isArray(projectIds) || !projectIds.length) return null
    // (apartFrom: the owners this person is kept apart from, server/blocks: their slates open for neither of them)
    parts.push({ projectId: { $in: projectIds }, ...(apartFrom?.size && { userId: { $nin: [...apartFrom] } }) })
  } else if (scope === 'team') {
    if (!orgId) return null
    parts.push({
      orgId,
      userId: { $ne: userId },
      $or: [
        { 'options.isPublic': true },
        isAdmin ? { 'options.isPrivate': true, ...(adminExclusion || {}) } : { 'options.isPrivate': true, _id: { $in: grantedIds } },
        // what is shared with them by name, also where their admin's right does not reach
        ...(isAdmin && adminExclusion && grantedIds.length ? [{ 'options.isPrivate': true, _id: { $in: grantedIds } }] : []),
        ...(linkedIds.length ? [{ 'options.isUnlisted': true, _id: { $in: linkedIds } }] : []),
      ],
    })
  } else parts.push({ userId })
  if (q) parts.push({ 'options.name': wordsPattern(q) })
  return parts.length === 1 ? parts[0] : { $and: parts }
}

export function visibilityOf(options = {}) {
  if (options.isPublic) return 'public'
  return options.isUnlisted ? 'unlisted' : 'private'
}

// A stored time (a number of milliseconds, or a Date on older slates) as ISO text, or null.
const timeOf = (value) => {
  if (value === null || value === undefined || value === '') return null
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}

/** The store's sort for a list: the latest edit first (updated), or the newest slate first (created). */
export const slateListSort = (sort = 'updated') => (sort === 'created' ? { created: -1, _id: -1 } : { lastSaved: -1 })

export function slateListEntry(row, userId, appOrigin) {
  const options = row.options || {}
  return {
    shareId: row.shareId,
    name: options.name || '',
    description: options.description || '',
    visibility: visibilityOf(options),
    owner: row.userId === userId ? 'you' : row.projectId ? 'someone' : 'team',
    ...(row.projectId && { projectId: row.projectId }),
    created: timeOf(row.created),
    updated: timeOf(row.lastSaved),
    url: new URL(`/canvas/${row.shareId}`, appOrigin).href,
  }
}

const kindsInput = (what) => ({ type: 'string', minLength: 1, maxLength: 600, description: `${what}, separated by commas: design, presentation, board (a smart component), course, infographic, import (an imported diagram), 3d, recipe (kept by any recipe), recipe:<id> (by that one, as recipe:github-architecture), plain, private, unlisted, public.` })
/** "design, 3d" as the tags it names; a word that is none is refused, so a typing mistake never lists everything. */
function tagsAsked(text, field) {
  const tags = [...new Set(String(text ?? '').split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean))]
  const wrong = tags.find((tag) => !isTag(tag))
  if (wrong !== undefined || tags.length > TAGS_MOST) throw problem(400, 'invalid_request', wrong === undefined ? `${field} takes at most ${TAGS_MOST} kinds.` : `${field}: "${wrong.slice(0, 80)}" is not a kind of slate. Read the field's description for the ones there are.`, { details: { field } })
  return tags
}

export default defineAction({
  id: 'slates.list',
  title: 'List slates',
  description:
    'List your slates, the latest edited first (sort "updated"), or the newest made first (sort "created"), as your Slates page shows them: your own (scope "mine", wherever they are), your team\'s that you may open (scope "team": its public slates, and its private slates shared with you, or all of them for a team admin), or a project\'s (scope "project" with projectId: every slate in it and its folders, whoever owns it). Filter by name with q, and by what a slate is with kinds (only these) and notKinds (none of these): "my designs" is kinds "design", "not the recipes\' slates" is notKinds "recipe". Several kinds list the slates of any of them; private, unlisted and public narrow that: "design, private" is your private designs.',
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/slates', operationId: 'listSlates' } },
  heldInputs: ['kinds', 'notKinds'],
  input: {
    type: 'object',
    properties: {
      scope: { type: 'string', enum: ['mine', 'team', 'project'], default: 'mine' },
      projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'With scope "project": the project or folder.' },
      q: { type: 'string', minLength: 1, maxLength: 200, description: 'Part of the slate name.' },
      kinds: kindsInput('List only slates of these kinds'),
      notKinds: kindsInput('Leave out slates of these kinds'),
      limit: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
      sort: { type: 'string', enum: ['updated', 'created'], default: 'updated', description: 'updated: the latest edited first; created: the newest slate first (slates whose creation time is not known come last).' },
    },
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      slates: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            shareId: { type: 'string' },
            name: { type: 'string' },
            description: { type: 'string' },
            visibility: { type: 'string', enum: ['private', 'unlisted', 'public'] },
            owner: { type: 'string', enum: ['you', 'team', 'someone'] },
            projectId: { type: 'string', description: 'The project or folder the slate is in.' },
            created: { type: ['string', 'null'], description: 'When the slate was made (null when Slatebox does not know).' },
            updated: { type: ['string', 'null'] },
            url: { type: 'string' },
          },
          required: ['shareId', 'name', 'visibility', 'owner', 'url'],
        },
      },
    },
    required: ['slates'],
  },
  tool: { name: 'list_slates', core: true, title: 'List your slates', description: 'List the person\'s slates (diagrams, mind maps, plans, boards), or their team\'s, newest first, with each one\'s link. Filter by name.' },
  async handler(principal, input, { deps }) {
    const user = await deps.loadUser(principal.userId)
    if (!user) throw problem(404, 'not_found', 'This account no longer exists.')
    if ((input.scope === 'project') !== (input.projectId !== undefined))
      throw problem(400, 'invalid_request', 'scope "project" takes a projectId, and only it does.')
    const only = tagsAsked(input.kinds, 'kinds')
    const not = tagsAsked(input.notKinds, 'notKinds')
    const both = only.find((tag) => not.includes(tag))
    if (both) throw problem(400, 'invalid_request', `kinds and notKinds both name "${both}".`, { details: { field: 'notKinds' } })
    const rows = await deps.listSlates({ ...(only.length + not.length && { only, not }), userId: principal.userId, orgId: user.orgId || null, scope: input.scope, projectId: input.projectId, q: input.q, limit: input.limit, sort: input.sort })
    const origin = deps.appOrigin()
    return { slates: rows.map((row) => slateListEntry(row, principal.userId, origin)) }
  },
})
