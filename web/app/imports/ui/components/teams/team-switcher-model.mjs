// What the team switcher shows (TeamSwitcher.jsx), from teams.mine (server/teams/teams-core.mjs).
// Pure, for the tests.

/**
 * mine: { multi, current, teams: [{ orgId, name, owner, current }], invitations: [{ _id, orgId, teamName, invitedBy }] } | null
 * → { show, teams, invitations (each with its line), currentName, canCreate }
 * The account menu's Teams part shows where people may be in more than one team and the person has
 * a team or an invitation; it lists the teams (to switch) only when there are two or more.
 */
export function teamsMenuModel(mine, { multi = false } = {}) {
  const none = { show: false, teams: [], invitations: [], currentName: null, canCreate: false }
  if (!multi || !mine || mine.multi === false) return none
  const teams = Array.isArray(mine.teams) ? mine.teams.filter((team) => team && typeof team.orgId === 'string') : []
  const invitations = (Array.isArray(mine.invitations) ? mine.invitations : [])
    .filter((row) => row && typeof row._id === 'string')
    .map((row) => ({ ...row, line: row.invitedBy ? `${row.invitedBy} invited you. Your other teams stay as they are.` : 'You are invited. Your other teams stay as they are.' }))
  const current = teams.find((team) => team.current)
  return {
    show: teams.length > 0 || invitations.length > 0,
    teams: teams.length >= 2 ? teams : [],
    invitations,
    currentName: current?.name || null,
    canCreate: teams.length > 0,
  }
}

/**
 * Where a switch lands: the same page, except a slate (it may belong to the team just left) and
 * anything under it, which go back to My slates. Query strings for a slate are dropped with it.
 */
export function afterSwitchPath(pathname, search = '') {
  const path = typeof pathname === 'string' && pathname.startsWith('/') ? pathname : '/'
  if (/^\/(canvas|c|embed|present)(\/|$)/.test(path) || /^\/projects\/[^/]+/.test(path)) return '/'
  // a team page opened from an invitation email (?invitations=1) or a new-team form (?new=1) lands plain
  if (path === '/team') return '/team'
  return path + (typeof search === 'string' ? search : '')
}
