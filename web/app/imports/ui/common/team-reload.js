// A page shows one team at a time (server/teams). When the person's current team changes (a switch
// in this tab or another, leaving or losing a team), the page reloads, so nothing of the team before
// stays on screen and every subscription reads the new team. A flow that changes the current team on
// purpose and has more to do first (making another team, then inviting people) holds the reload and
// leaves the page itself when done.
let held = 0

/** Hold the reload while a flow runs; call the returned function to let go. */
export function holdTeamReload() {
  held += 1
  let released = false
  return () => { if (!released) { released = true; held -= 1 } }
}

export const teamReloadHeld = () => held > 0

/**
 * Whether the page should reload: the same person, signed in, who was in a team and whose current
 * team is now another one (or none). Pure, for the tests.
 */
export function teamChanged(before, after) {
  if (!before?.userId || !after?.userId || before.userId !== after.userId) return false
  // a first team (or the team field arriving with the account) is not a change of team
  if (typeof before.orgId !== 'string' || !before.orgId) return false
  return before.orgId !== (after.orgId || null)
}
