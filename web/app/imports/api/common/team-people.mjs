// The people of a person's current team as the team sees them (server/publications.js teamPeople):
// a client-only collection of { _id: userId, orgId, isOrgOwner, isDisabled, isIn }. A person may be in
// several teams (server/teams), so whether they own this team or it turned them off is the team's
// row here, never a field of their account. Pure: the name and the merge, for the tests.
export const TEAM_PEOPLE = 'teamPeople'

/** Each teammate's account fields (names, address) with this team's row (owner, turned off, team). */
export function teamMembersOf(users, rows, orgId) {
  const byId = new Map((users || []).filter(Boolean).map((user) => [user._id, user]))
  return (rows || [])
    .filter((row) => row && row.orgId === orgId && byId.has(row._id))
    .map((row) => ({ ...byId.get(row._id), orgId, isOrgOwner: row.isOrgOwner === true, isDisabled: row.isDisabled === true, ...(row.isIn === true && { isIn: true }) }))
}
