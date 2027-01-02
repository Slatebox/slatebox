/* eslint-disable no-underscore-dangle */
// A token works in the team it was made in, whichever other teams its person is in: what belongs to another of them is
// answered as if it were not there. One place says whose a thing is (whose) and what a call may do with it (place, named),
// however the call came to the thing: named in its input (actions/registry.mjs), found by the slate rules
// (api-token-core.mjs, methods/creative-slates.js), a project's role (projects/project-access.mjs), a row of a list (keep),
// or an address opened later (mcp/slate-view.mjs, actions/export-files.mjs, common/relay-seats-meteor.js).
//
//   of the token's team                                   it goes on
//   of another team its person is in                      the call names nothing by it (instead); its owner, and somebody
//                                                         named on it, hear where to go
//   a public slate of such a team                         read as somebody signed out reads it, and nothing else
//   of no team, or of a team its person is not in         as the slate and project rules say
//
// A token made in no team keeps to no team: what is in a team its person joined later is another team's. The page, a job
// and what Slatebox runs for its person's own click keep to nothing. The phone app is the person's own and neither does it.
// Meteor-free: own-team-meteor.js has the real collections. Tests: scripts/own-team*.test.mjs
import { createHash } from 'node:crypto'
import { problem } from '../actions/errors.mjs'
import { auditContext } from '../audit/recorder.mjs'
import { classroomRefusal } from '../../imports/api/common/classroom.mjs'
import { slateVisibility } from '../methods/slate-role.mjs'
import { activeMemberships, asMemberOf, isMemberOf, membershipsOf } from './memberships.mjs'

const text = (value) => (typeof value === 'string' && value ? value : null)

export const OTHER_TEAM_SLATE = 'This slate is in another of your teams. Connect in that team to work with it.'
export const OTHER_TEAM = 'This is in another of your teams. Connect in that team to work with it.'

/** Whether a principal is a token of somebody's (a personal one, a connected app): what Slatebox runs itself has an id with a kind (chat:…, session:…). */
export const isToken = (principal) => principal?.kind === 'agent' && Boolean(principal.tokenId) && !String(principal.tokenId).includes(':')

/**
 * The team a caller keeps to: its id, null (no team), or undefined: to none in particular. What the Slatebox agent does for a
 * token's task keeps to that token's team (agents/teammate.mjs).
 */
export function keptTeam(principal) {
  if (principal?.kind !== 'agent' || principal.firstParty === 'viewer') return undefined
  if (isToken(principal)) return text(principal.teamId)
  return String(principal.tokenId ?? '').startsWith('agent:slatebox:') && principal.teamId !== undefined ? text(principal.teamId) : undefined
}

/** The fields a token's account is judged by (accountActs, and the rules of its teams). */
export const ACTING_FIELDS = Object.freeze({ _id: 1, isAnonymous: 1, isDisabled: 1, 'services.sso.revokedAt': 1, orgId: 1, isOrgOwner: 1, teams: 1, classroom: 1, rosterHolder: 1 })

/**
 * Whether a token of this account may act at all: none for one that was deleted, turned off, or whose single sign-on took
 * the person away; none for a school roster's holder account or a student's.
 */
export const accountActs = (account) => Boolean(account) && !account.isAnonymous && !account.isDisabled && !account.services?.sso?.revokedAt &&
  !account.rosterHolder && !classroomRefusal(account, 'apiTokens')

/** The account as the team it keeps to sees it: null when it is not in that team (now). team null: in no team. */
export function actingIn(account, team) {
  if (!account || team === undefined) return account
  if (team === null) return { ...account, orgId: null, isOrgOwner: false, teams: [] }
  return isMemberOf(account, team) ? asMemberOf(account, team) : null
}

/** Whether one of these teams is another one the account has a place in (one that turned it off counts), and not the team it keeps to. */
export const elsewhere = (orgIds, account, team) => team !== undefined && orgIds.some((id) => id && id !== team && membershipsOf(account).some((m) => m.orgId === id))

// What an input's field names, and where it is kept. A row says whose it is by its own team (orgId, team.orgId) and by what
// it belongs to (a slate, a project, a recipe). only: the actions whose field of this name is that thing. Several: the first
// that is there.
const RECIPES = /^(recipes|architecture)\./
export const NAMED_THINGS = Object.freeze({
  shareId: { in: 'slates', by: 'shareId' },
  targetShareId: { in: 'slates', by: 'shareId' },
  slateId: { in: 'slates' },
  projectId: { in: 'projects' },
  parentId: { in: 'projects' },
  folderId: { in: 'projects' },
  // a link by its id, by its slate's address, or a published presentation's (actions/links.mjs)
  linkId: [{ in: 'sharedLinks' }, { in: 'slates', by: 'shareId' }, { in: 'slatePresentations', id: (value) => (value.startsWith('p_') ? value.slice(2) : null) }],
  roomId: { in: 'rooms' },
  itemId: { in: 'libraryItems' },
  classId: { in: 'rosterClasses', except: /^ltiClasses\./ },
  fromClassId: { in: 'rosterClasses' },
  toClassId: { in: 'rosterClasses' },
  certificateId: { in: 'learnCertificates' },
  attestationId: { in: 'slateAttestations' },
  instanceId: { in: 'recipeInstances', only: RECIPES },
  runId: { in: 'recipeRuns', only: RECIPES },
  hookId: { in: 'recipeHooks', only: RECIPES },
  cardId: { in: 'recipeCards', only: RECIPES },
  grantId: { in: 'recipeGrants', only: RECIPES },
  postId: { in: 'classroomPosts', only: /^classroom\./ },
  sessionId: { in: 'liveSessions', only: /^live\./ },
})
/** The fields of this input that name a thing for this action. */
export const namedFields = (action, input) => Object.entries(NAMED_THINGS)
  .filter(([field, things]) => text(input?.[field]) && !(things.only && !things.only.test(action.id)) && !things.except?.test(action.id)).map(([field]) => field)

const LETTERS = [/[0-9]/, /[a-f]/, /[g-z]/, /[A-F]/, /[G-Z]/].map((kind) => [kind, [...'0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((c) => kind.test(c))])
/** An id of the same form as this one, always the same for it. What is before an early _ says which kind of id it is, and stays. */
export function otherId(id, turn = 0) {
  const kind = /^[^_]{1,6}_(?=.)/.exec(id)?.[0] ?? '', rest = [...id.slice(kind.length)]
  let bytes = Buffer.alloc(0)
  for (let i = 0; bytes.length < rest.length; i += 1) bytes = Buffer.concat([bytes, createHash('sha256').update(`${turn}:${i}:${id}`).digest()])
  return kind + rest.map((c, i) => { const all = LETTERS.find(([of]) => of.test(c))?.[1]; return all ? all[bytes[i] % all.length] : c }).join('')
}

// What anyone may do with something published to everyone, from whichever team it came.
const OPEN_ITEM = /^(library\.(get|fork)|packages\.get|learn\.(enroll|course|courseStep|respond|tally)|courses\.(view|recall|recallAnswer|rate|report)|presentations\.library\.getSound)$/
// The fields of a list's rows that name a thing (keep), and what a row of one list calls it.
const ROW_FIELDS = ['shareId', 'projectId', 'instanceId', 'classId', 'itemId']
const ROW_NAMES = { 'library.mine': { id: 'itemId' }, 'ltiClasses.list': { classId: null } }
const FIELDS = { _id: 1, userId: 1, ownerId: 1, authorId: 1, grantedBy: 1, orgId: 1, kind: 1, target: 1, slateShareId: 1, 'team.orgId': 1, projectId: 1, rootId: 1, slateId: 1, shareId: 1, instanceId: 1, 'scope.instanceId': 1, 'scope.projectId': 1,
  status: 1, trashedAt: 1, 'options.isPublic': 1, 'options.isUnlisted': 1, 'options.isPrivate': 1 }

/**
 * collection(name) → a raw MongoDB collection (findOne, find).
 * ownPhone(row) → whether a token's row is the phone app's.
 */
export function createOwnTeam({ collection, ownPhone = () => false }) {
  const account = (userId) => collection('users').findOne({ _id: userId }, { projection: ACTING_FIELDS })
  const one = (name, query) => collection(name).findOne(query, { projection: FIELDS })

  /** The first thing a field's value names: { row, slate, published }, or null. */
  async function thingOf(things, value) {
    for (const thing of [things].flat()) {
      const id = thing.id ? thing.id(value) : value
      const row = id && await rowOf(thing.in, id, thing.by) // eslint-disable-line no-await-in-loop
      if (row) return { row, slate: thing.in === 'slates', published: thing.in === 'libraryItems' && row.status === 'published' }
    }
    return null
  }

  async function rowOf(name, value, by = '_id') {
    if (!text(value) || value.length > 200) return null
    if (name !== 'slates') return one(name, { [by]: value })
    const queries = by === 'shareId' ? [{ shareId: value }] : [{ _id: value }, { shareId: value }]
    for (const from of ['slates', 'slateTrash']) for (const query of queries) {
      const row = await one(from, query) // eslint-disable-line no-await-in-loop
      if (row) return row
    }
    return null
  }

  /** The teams a stored row belongs to: its own, and those of the slate, project or recipe it is in. */
  async function teamsOf(row, { slate = false, depth = 0 } = {}) {
    if (!row || depth > 3) return []
    const ids = [text(row.orgId), text(row.team?.orgId)]
    const follow = async (name, value, by) => (text(value) ? teamsOf(await rowOf(name, value, by), { slate: name === 'slates', depth: depth + 1 }) : [])
    if (row.rootId && row.rootId !== row._id) ids.push(...await follow('projects', row.rootId))
    ids.push(...await follow('projects', row.projectId ?? row.scope?.projectId))
    if (!slate) ids.push(...await follow('slates', row.slateId), ...(row.slateId ? [] : await follow('slates', row.shareId ?? row.slateShareId, 'shareId')))
    // (what was posted to a class: a slate by its address, or a course, which is a project)
    if (row.target && row.kind === 'slate') ids.push(...await follow('slates', row.target, 'shareId'))
    if (row.target && row.kind === 'course') ids.push(...await follow('projects', row.target))
    ids.push(...await follow('recipeInstances', row.instanceId ?? row.scope?.instanceId))
    return [...new Set(ids.filter(Boolean))]
  }

  /** The team this person's running call keeps to: undefined when it is nobody's token. */
  const runningTeam = (userId) => {
    const principal = auditContext()?.principal
    return userId && principal?.userId === userId ? keptTeam(principal) : undefined
  }

  const teamOf = (row) => (ownPhone(row) ? undefined : text(row.orgId))
  /** The team a token keeps to, by its own row: { team } (undefined for the phone app's), or null when there is no such token. */
  async function teamOfToken(tokenId) {
    const row = await collection('slateApiTokens').findOne({ _id: tokenId }, { projection: { orgId: 1, kind: 1, resource: 1 } })
    if (!row) return null
    return { team: teamOf(row) }
  }

  const ownRow = (row, userId) => [row.userId, row.ownerId, row.authorId, row.grantedBy].includes(userId)
  // owned by the person, or shared with them by name
  async function theirs(row, userId, slate) {
    if (ownRow(row, userId)) return true
    return Boolean(slate && await collection('slateAccess').findOne({ slateId: row._id, userId, endedAt: null, slateAccessPermissionId: { $ne: 'NONE' } }, { projection: { _id: 1 } }))
  }

  /** What a slate as it is stored is to somebody who keeps to this team: 'own' (the slate rules decide), 'public' or 'elsewhere'. */
  async function place(slate, userId, team, person = null) {
    if (team === undefined || !slate || !userId) return 'own'
    const orgIds = await teamsOf(slate, { slate: true })
    if (!orgIds.some((id) => id !== team)) return 'own'
    if (!elsewhere(orgIds, person ?? await account(userId), team)) return 'own'
    return slateVisibility(slate) === 'public' ? 'public' : 'elsewhere'
  }

  return {
    account,
    teamOf,
    runningTeam,
    teamOfToken,
    place,
    /** The account as the running call may use it (keptTeam): anybody else's, and the page's, as it is. */
    acting: (user) => (user?._id ? actingIn(user, runningTeam(user._id)) : user),
    /** Whether a project (its drive) is another team's to the running call of this person. */
    async otherDrive(userId, drive) {
      const team = runningTeam(userId)
      return team !== undefined && Boolean(text(drive?.orgId)) && drive.orgId !== team && elsewhere([drive.orgId], await account(userId), team)
    },
    /** The other teams of this person, for the query of a list, and those teams' projects: null when the running call keeps to nothing. */
    async leftOut(userId) {
      const team = runningTeam(userId)
      if (team === undefined) return null
      const orgIds = membershipsOf(await account(userId)).map((m) => m.orgId).filter((id) => id !== team)
      const projectIds = orgIds.length ? await collection('projects').distinct('_id', { orgId: { $in: orgIds } }) : []
      return orgIds.length ? { orgIds, projectIds } : null
    },
    /**
     * The caller, read again: { principal, account }. Refused when the token was revoked, its account can't act, or it left the
     * team. waits: its person has another team open ('team'), or joined one after the token was made in none ('joined').
     */
    async standing(principal) {
      const team = keptTeam(principal), token = isToken(principal)
      if (!token && team === undefined) return { principal, account: null }
      const [row, person] = await Promise.all([
        token ? collection('slateApiTokens').findOne({ _id: principal.tokenId, userId: principal.userId, revokedAt: null }, { projection: { orgId: 1 } }) : null, account(principal.userId)])
      const refused = () => problem(401, 'unauthorized', 'A valid Slatebox API token or sign-in is required.')
      if ((token && !row) || !accountActs(person)) throw refused()
      const now = token ? text(row.orgId) : team
      if (now && !isMemberOf(person, now)) throw refused()
      const { waits: _before, ...caller } = principal
      // (the phone app and a team's move act for the person, as they did)
      const forPerson = principal.firstParty === 'viewer' || principal.onlyActions?.includes('teamMove.start')
      const waits = now ? (person.orgId === now || !token ? null : 'team') : !forPerson && activeMemberships(person).length ? 'joined' : null
      return { principal: { ...caller, teamId: now, ...(waits && { waits }) }, account: person }
    },
    /**
     * What a call names, before the action reads it. A thing in another team is refused to its owner and to somebody named on it,
     * who hear where to go. For everybody else the call goes on with an id that names nothing in its place, and says what it
     * says then. → { visits, instead, own }: visits: the call goes on as somebody signed out (a public slate, in a read that is open
     * to them); instead: { field: id } to go on with; own: the fields that name something of the caller's own.
     */
    async named(principal, action, input, person = null) {
      const team = keptTeam(principal), said = { visits: false, instead: {}, own: [] }
      if (team === undefined || !principal.userId) return said
      let who = person
      for (const field of namedFields(action, input)) {
        const things = NAMED_THINGS[field]
        /* eslint-disable no-await-in-loop */
        const found = await thingOf(things, input[field])
        if (!found) continue
        const { row, slate, published } = found
        if (ownRow(row, principal.userId)) said.own.push(field)
        const orgIds = await teamsOf(row, { slate })
        if (!orgIds.some((id) => id !== team)) continue
        who ??= await account(principal.userId)
        if (!elsewhere(orgIds, who, team)) continue
        if (slate && !row.trashedAt && slateVisibility(row) === 'public' && action.kind === 'read' && action.principals.includes('visitor')) { said.visits = true; continue }
        if (published && OPEN_ITEM.test(action.id)) continue
        if (await theirs(row, principal.userId, slate)) throw problem(403, 'other_team', slate ? OTHER_TEAM_SLATE : OTHER_TEAM)
        let id = otherId(input[field])
        for (let turn = 1; turn < 5 && await thingOf(things, id); turn += 1) id = otherId(input[field], turn)
        said.instead[field] = id
        /* eslint-enable no-await-in-loop */
      }
      return said
    },
    /** A read's answer without the rows of its lists that are another team's. */
    async keep(principal, action, body, person = null) {
      const team = keptTeam(principal)
      if (team === undefined || !principal.userId || action.kind !== 'read' || !body || typeof body !== 'object') return body
      const lists = Object.entries(body).filter(([, rows]) => Array.isArray(rows) && rows.length)
      if (!lists.length) return body
      const who = person ?? await account(principal.userId)
      if (!membershipsOf(who).some((m) => m.orgId !== team)) return body
      const names = ROW_NAMES[action.id] ?? {}
      const asked = new Map()
      const isAway = async (things, value) => {
        const found = await thingOf(things, value)
        return Boolean(found) && !(found.published && action.id !== 'library.mine') && elsewhere(await teamsOf(found.row, { slate: found.slate }), who, team)
      }
      const away = (said, value) => {
        const key = `${said}:${value}`
        if (!asked.has(key)) asked.set(key, isAway(NAMED_THINGS[said], value))
        return asked.get(key)
      }
      const goes = async (row) => {
        if (!row || typeof row !== 'object') return false
        if (text(row.orgId) && elsewhere([row.orgId], who, team)) return true
        for (const [field, value] of Object.entries(row)) {
          const said = names[field] === undefined ? (ROW_FIELDS.includes(field) ? field : null) : names[field]
          if (said && text(value) && await away(said, value)) return true // eslint-disable-line no-await-in-loop
        }
        return false
      }
      const out = { ...body }
      let gone = 0
      for (const [key, rows] of lists) {
        const off = await Promise.all(rows.map(goes)) // eslint-disable-line no-await-in-loop
        if (off.includes(true)) { out[key] = rows.filter((_row, i) => !off[i]); gone += rows.length - out[key].length }
      }
      if (gone && Number.isInteger(body.total)) out.total = Math.max(0, body.total - gone)
      return gone ? out : body
    },
  }
}

/**
 * What a token made in no team does while its person is in one: work on what is in no team, by these alone, none of which asks
 * which team the person is in. Every other action answers that the connection is to be allowed for that team
 * (named-team.mjs noTeamYet). exec.run's calls are each asked by themselves.
 */
export const NO_TEAM_ACTIONS = Object.freeze(new Set([
  'exec.run', 'instance.describe', 'slates.list', 'slates.get', 'slates.view', 'slates.exportMermaid', 'slates.applyOperations', 'comments.list', 'comments.add', 'comments.resolve',
]))
