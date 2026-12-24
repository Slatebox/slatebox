// A page shows one team at a time (server/teams). When the person's current team changes (a switch
// in this tab or another, leaving or losing a team), the page reloads, so nothing of the team before
// stays on screen and every subscription reads the new team. A flow that changes the current team on
// purpose and has more to do first (making another team, then inviting people) holds the reload and
// leaves the page itself when done.
let held = 0
// a change of team the hold kept from reloading the page (teamWatch): the flow that let go may need to follow it
let missed = false

/**
 * Hold the reload while a flow runs; call the returned function to let go. → true, once, when the team changed while it
 * was held and nothing holds it any more: the page did not follow that change, and the flow should load it again itself.
 */
export function holdTeamReload() {
  if (held === 0) missed = false
  held += 1
  let released = false
  return () => {
    if (released) return false
    released = true
    held -= 1
    if (held > 0 || !missed) return false
    missed = false
    return true
  }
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

/**
 * The team whose data the page keeps subscribed (InitSubscriptions). The account's own team while it has one; while
 * users.me changes hands its fields are away for a moment (teamWatch), and the team read before stays. Without that the
 * team's subscriptions were dropped and asked for again: the team went from the page and came back, and the team page was
 * built a second time, with a menu or a dialog just opened on it lost (2026-12-19: Remove pressed as the page opened did
 * nothing). With users.me ready, no team is no team. Pure, for the tests.
 * @param {{ userId: string, orgId: string }|null} last the last answer
 */
export function heldTeam(last, { userId = null, orgId = null, meReady = false } = {}) {
  if (!userId) return null
  if (orgId) return last?.userId === userId && last.orgId === orgId ? last : { userId, orgId }
  return !meReady && last?.userId === userId ? last : null
}

/**
 * One look at the account from the page's watch (InitSubscriptions): → { seen, reload }. No team
 * counts only while this page's own users.me subscription is ready. Without that, a moment
 * when no users.me subscription is live on the server reads as "no team": the server clears the
 * subscription's fields (orgId with them) and sends them again once the next one is ready. That
 * happens when the subscriptions change hands as a page changes (the sign-in page's for the app's)
 * while a method that changed the team was still running: the team arrived, went for a moment and
 * came back, and the page reloaded as if the team had been lost (2026-12-18, the comment-drawer
 * spec's page.goto ERR_ABORTED right after organizations.create). A team that is there is always
 * read, ready or not: another team reloads the page at once, and one seen before users.me was ready
 * and gone once it is was lost. Pure, for the tests.
 * @param {{ userId: string|null, orgId: string|null }} seen the last account and team read
 * @param {{ userId?: string|null, orgId?: string|null, userLoaded?: boolean, meReady?: boolean, loggingOut?: boolean, holding?: () => boolean }} now
 */
export function teamWatch(seen, { userId = null, orgId = null, userLoaded = false, meReady = false, loggingOut = false, holding = teamReloadHeld } = {}) {
  if (!userId || !userLoaded || loggingOut) return { seen, reload: false }
  if (!orgId && !meReady) return { seen, reload: false }
  const next = { userId, orgId: orgId || null }
  if (teamChanged(seen, next)) {
    if (!holding()) return { seen, reload: true }
    missed = true
  }
  return { seen: next, reload: false }
}
