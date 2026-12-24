// Deleting a team from its own page (pages/TeamSettings.jsx). The account's team goes from the page while the server is
// still deleting, and a change of team reloads the page at once (common/team-reload.js): on this page that reload waits
// for the server's answer, so the page hears it, and at most DELETE_HOLD_MS, so a page whose answer never comes still
// follows the team. It is let go at once when the team was not deleted, or when the connection dropped before the answer:
// then the page claims neither (lost), and the next load, signed in, says what is true (delete-outcome.mjs).
export const DELETE_HOLD_MS = 20000

/** The call was sent and the connection dropped before its answer (Meteor's noRetry): whether it ran is not known. */
export const droppedBeforeAnswer = (error) => error?.error === 'invocation-failed'

/**
 * remove: asks the server (once: never sent again by itself); hold: holdTeamReload; say(words): keeps the answer for the next
 * load; signOut: ends this tab's session (one the team's own sign-on made); go: the full load that follows; lost: the
 * connection dropped before the answer. → the server's answer, or { unknown: true }.
 */
export async function deleteTeam({ remove, hold, say, signOut, go, lost, wait = DELETE_HOLD_MS, timer = setTimeout, clear = clearTimeout }) {
  const release = hold()
  const end = timer(release, wait)
  const letGo = () => { clear(end); release() }
  let out
  try {
    out = await remove()
  } catch (error) {
    letGo()
    if (!droppedBeforeAnswer(error)) throw error
    await lost()
    return { unknown: true }
  }
  if (!out?.success) {
    letGo()
    return out
  }
  if (out.reason) say(out.reason)
  if (out.signedOut) await signOut()
  go()
  return out
}
