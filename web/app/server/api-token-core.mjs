import { ownName, ownNameQuery, resolveSlateRole, slateVisibility } from './methods/slate-role.mjs'
import { projectRoleToSlateRole } from './projects/project-role.mjs'
/* eslint-disable no-underscore-dangle */
import { createHash, randomBytes } from 'node:crypto'
import { isMemberOf, tokenTeamRefusal } from './teams/memberships.mjs'
import { GRANT_FIELDS, PERSON_FIELDS, standingGrants } from './sharing/named-access.mjs'
import { classroomRefusal } from '../imports/api/common/classroom.mjs'
import { ACTING_FIELDS, accountActs, actingIn, isToken } from './teams/own-team.mjs'
import { everyTeam } from './teams/named-team.mjs'
import { MEANT, endedBecause } from './connections/why.mjs'

// A scope exists only while an action needs it; each package adds the scope with its action.
// ai:admin: on top of ai:settings, change or test a team's or this server's AI (the person must
// also be that team's admin or an administrator), and change AI control (administrators).
// ai:admin:read: read AI control (what answers each AI feature, its health and its audit trail)
// without being able to change anything (administrators only). ai:admin holds it too.
// team:export: download everything the team owns (the person must be a team admin).
// slates:delete: delete slates the account owns and remove comments (separate from editing).
// team:import: import a team export as a new team, and confirm or discard it (administrators).
// team:invites: see the team's open invitations, send one again or take one back (what the person may do in the team).
// team:move: move a team here from another Slatebox server (the person owns their team or is in none).
// library:review: review, refine, publish and unpublish library submissions (administrators).
// profile:read, profile:write: read, or change, what About you holds about the person (their own facts).
// projects:read, projects:write, projects:share: see, organize (make, rename, move slates into and
// delete) and share the projects (drives of slates) the person has a role in; what each call may do
// is still the person's role in that project.
export const API_TOKEN_SCOPES = [
  'slates:read', 'slates:write', 'slates:add-photo', 'slates:share', 'slates:delete', 'ai:settings', 'ai:admin', 'ai:admin:read', 'team:export', 'team:import', 'team:move', 'team:invites', 'library:review', 'profile:read', 'profile:write', 'audit:read',
  'projects:read', 'projects:write', 'projects:share',
  // Slatebox Classes (server/roster): read the person's classes and the school rosters they oversee; add and change
  // classes, sync and set up rosters (what each call may do is still the person's role: their own classes, the
  // rosters they oversee). A student account's tokens never act.
  'classes:read', 'classes:write',
  // recipes (enterprise/server/recipes): read a project's recipes, change them, run them; and recipes:grant, what
  // reaches outside Slatebox as the person would in the app (turn on one that posts outside or came from the
  // library, give a recipe a standing permission, approve its waiting changes, let its updates apply on their own)
  'recipes:read', 'recipes:write', 'recipes:run', 'recipes:grant',
  // Slatebox Live (enterprise/server/live): the person's listening status, minutes and calls; bring a past Zoom meeting in
  'live:read', 'live:write',
]
// The scopes only enterprise actions check (recipes.*, enterprise/server/recipes/actions.mjs): a
// registry built without enterprise code needs none of them (scripts/recipe-actions.test.mjs checks
// the enterprise registry needs every one).
export const ENTERPRISE_ONLY_SCOPES = Object.freeze(['recipes:read', 'recipes:write', 'recipes:run', 'recipes:grant', 'live:read', 'live:write'])
/**
 * The scopes that wait (scripts/held-tools.mjs): an app that asks for one gets the consent page for it, and the public sign-in
 * documents and refusals name none, as long as the directories review the server (scripts/sign-in-metadata-frozen.test.mjs).
 */
export const HELD_SCOPES = Object.freeze(['team:invites'])
export const ACTIVE_TOKEN_LIMIT = 10

export function hashApiToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

export function extractBearerToken(req) {
  const header = req.get?.('authorization') || req.headers?.authorization || ''
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

export function createApiTokenService({
  apiTokens,
  users,
  slates,
  slateAccess,
  // (slate, { _id }) -> the account's role in the slate's project (drive) through its own and its
  // team's grants: never a drive link, never a team admin's rights (server/projects/access-meteor.js)
  projectRoleOf = null,
  // (slate) -> whether the slate sits in a read-only archive (last term's class): a token reads it, never writes it
  inArchive = null,
  // (slate) → whether anyone besides its owner may edit it through its project or team (the
  // project's people, a team admin). Null: a slate in a project or a team counts as shared.
  othersMayEdit = null,
  // (tokenId): a token or a connected app was just ended here
  onEnded = () => {},
  // apart(a, b): whether two people are kept apart (server/blocks)
  apart = null,
  // whose a slate is, for a token (teams/own-team.mjs)
  ownTeam = null,
  now = Date.now,
  randomBytesImpl = randomBytes,
}) {
  // inTeam(current): throws unless the caller asked for this team (teams/named-team.mjs)
  async function createApiToken({ userId, name, scopes, inTeam = everyTeam }) {
    // the team the token acts for: the person's current team now, null in no team (tokenTeamRefusal)
    const owner = await users.findOneAsync({ _id: userId }, { fields: { orgId: 1, classroom: 1, rosterHolder: 1 } })
    // a school roster's holder account (roster/service.mjs holderAccount) is nobody: no token of any kind
    if (owner?.rosterHolder) throw Object.assign(new Error('This account makes no tokens.'), { status: 403, code: 'not_a_person' })
    // a student account (Slatebox Classes) makes no API, MCP or CLI token
    const classroom = classroomRefusal(owner, 'apiTokens')
    if (classroom) throw Object.assign(new Error(classroom), { status: 403, code: 'classroom_blocked' })
    const orgId = inTeam(typeof owner?.orgId === 'string' && owner.orgId ? owner.orgId : null)
    const prefix = randomBytesImpl(4).toString('hex')
    const secret = randomBytesImpl(24).toString('base64url')
    const token = `sbx_${prefix}_${secret}`
    const createdAt = now()
    const doc = {
      userId,
      orgId,
      name: `${name || 'Slatebox API'}`.trim().slice(0, 80),
      prefix,
      tokenHash: hashApiToken(token),
      scopes: [...new Set(scopes)],
      createdAt,
      lastUsedAt: null,
      revokedAt: null,
    }
    const id = await apiTokens.insertAsync(doc)
    const { tokenHash, ...safeDoc } = doc
    return { id, token, ...safeDoc }
  }

  // Resolves the bearer token and the account behind it. Scopes are checked by the action
  // registry, which answers 403 insufficient_scope; a token whose account is gone, or was
  // never a registered account, does not authenticate.
  // A personal token (sbx_) works wherever tokens do. A connected app's access token (sbo_,
  // server/oauth) works only where it was issued for (audience: the /mcp resource, or on /api/v1
  // the resources of its first-party purposes, a list) and only until it expires; without an
  // audience it never authenticates.
  // waiting: this door tells a token whose person has another team open that it waits for its own ({ waits: true }), and
  // lets it do nothing (actions/registry.mjs). A door that does not ask gets nobody.
  async function authenticateApiRequest(req, { audience, waiting = false } = {}) {
    const audiences = (Array.isArray(audience) ? audience : [audience]).filter((item) => typeof item === 'string' && item)
    const rawToken = extractBearerToken(req)
    if (!rawToken?.startsWith('sbx_') && !rawToken?.startsWith('sbo_')) return null
    const token = await apiTokens.findOneAsync({
      tokenHash: hashApiToken(rawToken),
      revokedAt: null,
    })
    if (!token) return null
    const oauth = token.kind === 'oauth'
    if (oauth !== rawToken.startsWith('sbo_')) return null
    if (oauth && (!audiences.includes(token.resource) || !(token.expiresAt > now()))) return null
    // A token is only as good as its account: none for an account that was deleted, disabled,
    // or whose single sign-on identity provider has removed the person.
    const account = await users.findOneAsync(
      { _id: token.userId },
      { fields: ACTING_FIELDS }
    )
    // (nor for a school roster's holder account, which is nobody, or a student's: no API, MCP or CLI for students)
    if (!accountActs(account)) return null
    // A token acts for the team it was made in, only while that is the person's current team, and
    // never once they have left it (server/teams): it never reads or writes another of their teams.
    if (tokenTeamRefusal(token, account)) return waiting && isMemberOf(account, token.orgId) ? { token, account, waits: true } : null
    await apiTokens.updateAsync(
      { _id: token._id },
      { $set: { lastUsedAt: now() } }
    )
    return { token, account }
  }

  // Without the hashes. onlyTokenId narrows the list to one token (a token sees itself only).
  // A connected app (kind oauth) shows when its connection lapses (refreshExpiresAt).
  async function listApiTokens(userId, { onlyTokenId } = {}) {
    return apiTokens
      .find(
        { userId, ...(onlyTokenId && { _id: onlyTokenId }) },
        {
          fields: { tokenHash: 0, refreshHash: 0, refreshHashPrev: 0, codeHash: 0, clientId: 0, resource: 0, expiresAt: 0, forgetWhy: 0, forgetQueuedAt: 0, forgetKeptAt: 0, forgottenAt: 0 },
          sort: { createdAt: -1 },
        }
      )
      .fetchAsync()
  }

  // Personal tokens only: connected apps have their own limit (server/oauth).
  const countActiveApiTokens = (userId) =>
    apiTokens.find({ userId, revokedAt: null, kind: { $ne: 'oauth' } }).countAsync()

  // Revoking a revoked token is a no-op that still answers true; another account's token, or
  // one that does not exist, answers false.
  // byApp: the token ends itself, nobody pressed Disconnect (connections/why.mjs: what it left waits).
  async function revokeApiToken(userId, tokenId, { byApp = false } = {}) {
    const owned = await apiTokens.findOneAsync({ _id: tokenId, userId })
    if (!owned) return false
    if (!owned.revokedAt) {
      await apiTokens.updateAsync(
        { _id: tokenId, userId, revokedAt: null },
        { $set: { revokedAt: now(), ...(owned.kind === 'oauth' && !byApp && endedBecause(MEANT)) } }
      )
      onEnded(tokenId)
    }
    return true
  }

  // Whether the token's account may read (or write) the slate, and what it may do there:
  // access {role, canEdit, isOwner, linkRole, grantKey}. A visitor (no account) reads a public
  // slate with role READ, as the bare public address gives a signed-out person.
  // token.teamId: the team it keeps to (null: none). A slate of another team of its person is not there for it; a public one
  // it reads as a visitor does. An id of a token without its team is looked up; no such token reads nothing.
  async function authorizeTokenForSlate(token, shareId, write = false) {
    const slate = await slates.findOneAsync({ shareId })
    if (!slate) return { slate: null, authorized: false }
    let team = token.teamId
    if (ownTeam && token.userId && team === undefined) {
      if (isToken({ kind: 'agent', tokenId: token._id })) {
        const own = await ownTeam.teamOfToken(token._id)
        if (!own) return { slate: null, authorized: false }
        team = own.team
      } else team = ownTeam.runningTeam(token.userId)
    }
    let account
    if (ownTeam && token.userId && team !== undefined) {
      const found = await ownTeam.account(token.userId)
      account = actingIn(found, team)
      if (!account) return { slate: null, authorized: false }
      const place = await ownTeam.place(slate, token.userId, team, found)
      if (place === 'public' && !write) return authorizeTokenForSlate({ _id: null, userId: null }, shareId)
      if (place !== 'own') return { slate: null, authorized: false }
    }
    // kept apart from its owner (server/blocks): as a slate that is not there
    if (apart && token.userId && await apart(token.userId, slate.userId)) return { slate: null, authorized: false }
    const type = slateVisibility(slate)
    const read = (query) => slateAccess.find(query, { fields: GRANT_FIELDS }).fetchAsync()
    // on a public slate, the account's own name too (methods/slate-role.mjs ownNameQuery)
    const own = ownNameQuery(slate, token.userId ? { _id: token.userId } : null)
    const rows = [...await read({ slateId: slate._id, type }), ...ownName(own, own ? await read(own) : [])]
    // named on it: the name counts while the account is in its team (sharing/named-access.mjs), so the account is read
    const person = account ?? (token.userId && rows.some((row) => row.userId === token.userId))
      ? account ?? await users.findOneAsync({ _id: token.userId }, { fields: { _id: 1, ...PERSON_FIELDS } }) : null
    const caller = token.userId ? { ...person, _id: token.userId } : null
    const grants = standingGrants(slate, rows, caller)
    const general = grants.filter((grant) => !grant.userId)
    const linkRole = general.length === 1 && general[0].slateAccessPermissionId !== 'NONE'
      ? general[0].slateAccessPermissionId
      : null
    const isOwner = Boolean(token.userId) && slate.userId === token.userId
    // (on a public slate a name counts only where there is no general link row, as in the rule: methods/slate-role.mjs)
    const member = token.userId ? grants.find((grant) => grant.userId === token.userId && (grant.type === type || !general.length)) : undefined
    const projectRole = !isOwner && projectRoleOf && slate.projectId && token.userId
      ? await projectRoleOf(slate, account ? { _id: token.userId, orgId: account.orgId ?? null, teams: account.teams ?? null } : { _id: token.userId }) : null
    let role
    if (isOwner) role = 'EDIT'
    // A bearer token identifies an account. It does not carry an unlisted invitation: only the
    // account's role in the slate's project counts then.
    else if (!member && type !== 'public') role = resolveSlateRole(slate, caller, false, [], undefined, projectRole)
    else role = resolveSlateRole(slate, caller, false, grants, undefined, projectRole)
    // New workshop writes require an explicit collaborator (a grant, or an editor's role in the
    // slate's project). A public canvas gives a signed-in account its general link's role; with no
    // general link, the higher of READ and the account's own name on it (methods/slate-role.mjs).
    const projectEdits = projectRoleToSlateRole(projectRole) === 'EDIT'
    const archived = Boolean(inArchive && slate.projectId && await inArchive(slate))
    if (archived && role) role = 'READ'
    const canEdit = !archived && (
      isOwner ||
      (role === 'EDIT' && Boolean(token.userId) && (slate.creative?.model?.kind !== 'workshop' || Boolean(member) || projectEdits)))
    // The owner only: whether anyone else can edit the slate (a named EDIT grant, an EDIT link, its
    // project's people or a team admin). The diagram round trip sends a coding agent the owner's
    // structural edits only when this is false.
    const othersCanEdit = isOwner
      ? Boolean(
        grants.some((grant) => grant.userId && grant.userId !== slate.userId && grant.slateAccessPermissionId === 'EDIT') ||
        (type !== 'private' && grants.some((grant) => !grant.userId && grant.slateAccessPermissionId === 'EDIT')) ||
        (othersMayEdit ? await othersMayEdit(slate) : Boolean(slate.projectId || slate.orgId)))
      : undefined
    const access = { role: role || null, canEdit, isOwner, linkRole, othersCanEdit, grantKey: member?.accessKey ?? null }
    return { slate, authorized: write ? canEdit : Boolean(role), access }
  }

  return {
    createApiToken,
    authenticateApiRequest,
    authorizeTokenForSlate,
    listApiTokens,
    countActiveApiTokens,
    revokeApiToken,
  }
}
