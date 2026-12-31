/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax */
// token-teams-001: once per database, a living API token (or connected app's token) that was made in no team, and whose
// person is in a team now, gets that team: it went on working there until now, and keeps on. In several teams: the one open.
// Once only: a token made in no team later does not follow its person into a team they join (server/teams/own-team.mjs), so
// this must not be asked again at the next start. The marker is set after the whole pass; a pass that failed is made again.
import { ownPhone } from '../oauth/viewer-path.mjs'
import { activeMemberships } from '../teams/memberships.mjs'

export const TOKEN_TEAMS_001 = 'migration:token-teams-001'

/** The living tokens made in no team, of one person or of all. Not the phone app's: with a team in its row it would wait whenever another is open. */
const madeInNone = async (apiTokens, who = {}) =>
  (await apiTokens.find({ ...who, orgId: null, revokedAt: null }, { projection: { _id: 1, userId: 1, kind: 1, resource: 1 } }).toArray()).filter((row) => !ownPhone(row))

/** Those of this person act in this team from now on. → how many */
export async function giveTeam(apiTokens, userId, orgId, rows = null) {
  const ids = (rows ?? await madeInNone(apiTokens, { userId })).map((row) => row._id)
  return ids.length ? (await apiTokens.updateMany({ _id: { $in: ids }, orgId: null, revokedAt: null }, { $set: { orgId } })).modifiedCount ?? 0 : 0
}

/** deps: users, apiTokens and markers (raw collections), log. → { tokens } (a count), or null when it was done before */
export async function giveTokensTheirTeam({ users, apiTokens, markers, log = console, now = Date.now() }) {
  if (await markers.findOne({ _id: TOKEN_TEAMS_001 }, { projection: { _id: 1 } })) return null
  const rows = await madeInNone(apiTokens)
  let tokens = 0
  for (const userId of new Set(rows.map((row) => row.userId).filter(Boolean))) {
    const person = await users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
    const teams = person ? activeMemberships(person).map((one) => one.orgId) : []
    const orgId = teams.length === 1 ? teams[0] : teams.find((id) => id === person.orgId)
    if (!orgId) continue
    tokens += await giveTeam(apiTokens, userId, orgId, rows.filter((row) => row.userId === userId))
  }
  await markers.updateOne({ _id: TOKEN_TEAMS_001 }, { $set: { done: now } }, { upsert: true })
  if (tokens) log.info?.(`token-teams-001: ${tokens} tokens keep to their person's team`)
  return { tokens }
}
