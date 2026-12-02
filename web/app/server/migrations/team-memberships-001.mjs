/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax */
// team-memberships-001: every account in a team gets `teams`, the list of its teams
// (server/teams/memberships.mjs), holding the one team it has today; and every API token (and
// connected app's token) gets the team it acts for (`orgId`, null for a person in no team), so a
// token never acts in a team its person joins later.
//   account with orgId and no `teams`   teams: [{ orgId, owner: isOrgOwner, via: 'migrated', joinedAt }]
//   account whose `teams` lacks orgId  that team added to its list
//   token with no `orgId` field         orgId: its person's current team, or null
// Only adds fields: `orgId` and `isOrgOwner` (the current team) do not move, so every person keeps
// their one team as the current one and nothing is lost. Idempotent, at every boot (only what is
// still missing is looked at); the rules read accounts without `teams` the same way meanwhile.
// After a pass it checks that every account with a team lists it, and says so when one does not.
export const TEAM_MEMBERSHIPS_001 = 'migration:team-memberships-001'

const team = (value) => (typeof value === 'string' && value ? value : null)

/**
 * deps: users and apiTokens (raw collections: find().toArray(), updateOne, updateMany,
 * countDocuments), log. → { accounts, tokens, unlisted } (counts)
 */
export async function addTeamMemberships({ users, apiTokens, log = console, now = Date.now() }) {
  const report = { accounts: 0, tokens: 0, unlisted: 0 }
  const rows = await users.find({ orgId: { $type: 'string', $ne: '' }, teams: { $exists: false } }, { projection: { _id: 1, orgId: 1, isOrgOwner: 1, createdAt: 1 } }).toArray()
  for (const row of rows) {
    const joinedAt = row.createdAt instanceof Date ? row.createdAt : new Date(now)
    const entry = { orgId: row.orgId, owner: row.isOrgOwner === true, joinedAt, via: 'migrated' }
    // only while the account is as it was read (a switch or a join meanwhile writes its own list)
    const result = await users.updateOne({ _id: row._id, orgId: row.orgId, teams: { $exists: false } }, { $set: { teams: [entry] } })
    report.accounts += result.matchedCount ? 1 : 0
  }
  const tokens = await apiTokens.find({ orgId: { $exists: false } }, { projection: { _id: 1, userId: 1 } }).toArray()
  const owners = [...new Set(tokens.map((token) => token.userId).filter(Boolean))]
  for (const userId of owners) {
    const person = await users.findOne({ _id: userId }, { projection: { orgId: 1 } })
    const result = await apiTokens.updateMany({ userId, orgId: { $exists: false } }, { $set: { orgId: team(person?.orgId) } })
    report.tokens += result.modifiedCount ?? result.matchedCount ?? 0
  }
  // an account a path that sets only orgId joined to a team after it had a list: the team goes on its list
  const listed = await users.find({ orgId: { $type: 'string', $ne: '' }, teams: { $type: 'array' } }, { projection: { _id: 1, orgId: 1, isOrgOwner: 1, teams: 1 } }).toArray()
  for (const row of listed.filter((user) => !user.teams.some((m) => m?.orgId === user.orgId))) {
    const entry = { orgId: row.orgId, owner: row.isOrgOwner === true, joinedAt: new Date(now), via: 'migrated' }
    const result = await users.updateOne({ _id: row._id, orgId: row.orgId, 'teams.orgId': { $ne: row.orgId } }, { $push: { teams: entry } })
    report.accounts += result.matchedCount ? 1 : 0
  }
  // the check: every account with a team lists it
  report.unlisted = await users.countDocuments({ orgId: { $type: 'string', $ne: '' }, teams: { $exists: false } })
  if (report.accounts || report.tokens) log.info?.(`team-memberships-001: ${report.accounts} accounts list their team, ${report.tokens} tokens act for their team`)
  if (report.unlisted) log.warn?.(`team-memberships-001: ${report.unlisted} accounts with a team do not list it yet (asked again at the next boot)`)
  return report
}
