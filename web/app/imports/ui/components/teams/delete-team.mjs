// Deleting a team from its own page (pages/TeamSettings.jsx). The account's team goes from the page while the server is
// still deleting, and a change of team reloads the page at once (common/team-reload.js): on this page that reload waits
// for the server's answer, so the page hears it. Before the call goes out the page notes which team it is (mark). A page
// that cannot hear the answer claims neither that the team is gone nor that it is still there, and the note stays: a load
// signed in as the same person finds out (delete-outcome.mjs). That is when somebody loads the page again meanwhile, when
// the connection dropped before the answer, when no answer came within DELETE_HOLD_MS (the page then follows a team that
// changed meanwhile), and when the deletion failed after the team had changed.
// Whenever the server does answer (done, refused, or failed with the team unchanged), what it says is the truth and is
// shown, late or not, and the note goes (forget): a later load never says more than the answer did.
export const DELETE_HOLD_MS = 20000

/** The call was sent and the connection dropped before its answer (Meteor's noRetry): whether it ran is not known. */
export const droppedBeforeAnswer = (error) => error?.error === 'invocation-failed'

/** A server from before this page's call (organizations.deleteTeam): Meteor answers 404, and nothing ran. */
export const olderServer = (error) => error?.error === 404
export const updatingWords = (teamName) => `Slatebox is being updated, so ${teamName || 'the team'} was not deleted. Nothing was changed. Try again in a minute.`
/** What the window says when the call failed and the team is as it was. */
export const failedWords = (error, teamName) => (olderServer(error) ? updatingWords(teamName) : error?.reason || error?.message || 'The team was not deleted. Try again.')

const DROPPED = new Error('the connection went before the answer')

/**
 * connected(): whether there is a connection now; watch(look): runs look now and whenever that changes (Tracker.autorun).
 * → { gone: resolves once there was a connection and it went, stop() }. One pressed without a connection is sent with the
 * next one, so that wait is no drop.
 */
export function whenDropped({ connected, watch }) {
  let had = false, over = false, run = null
  const stop = () => { over = true; run?.stop() }
  const gone = new Promise((resolve) => {
    run = watch(() => {
      if (over) return
      if (connected()) had = true
      else if (had) { stop(); resolve() }
    })
  })
  if (over) run?.stop()
  return { gone, stop }
}

/**
 * remove: asks the server (once: never sent again by itself); hold: holdTeamReload (its let-go says whether the team changed
 * meanwhile); say(words): keeps the answer for the next load; signOut: ends this tab's session (one the team's own sign-on
 * made); go: the full load after the answer; mark / forget: note which team it is, before the call goes out, and that its answer came;
 * show(words): says it on this page; reload: loads the page again; connected(): resolves once connected again.
 * dropped: watches for the connection to go once the call is sent (whenDropped).
 * → the server's answer, or { unknown: true }.
 */
export async function deleteTeam({
  remove, hold, say, signOut, go, mark, forget, show, reload, connected, dropped = () => ({ gone: new Promise(() => {}), stop() {} }),
  wait = DELETE_HOLD_MS, timer = setTimeout, clear = clearTimeout,
}) {
  const release = hold()
  let late = false
  // no answer yet: from now on a load finds out, and a team that changed meanwhile is followed
  const end = timer(() => {
    late = true
    if (release()) reload()
  }, wait)
  const letGo = () => { clear(end); return release() }
  let out
  // the connection going is enough: the answer to a call that was sent is never heard after it, and Meteor says so only
  // once the page has everything new again, behind a deletion that may still be running
  const line = dropped()
  mark()
  try {
    const answer = remove()
    answer.catch(() => {})
    out = await Promise.race([answer, line.gone.then(() => { throw DROPPED })])
  } catch (error) {
    const changed = letGo()
    if (error === DROPPED || droppedBeforeAnswer(error)) {
      show(DROPPED_WORDS)
      await connected()
      reload()
      return { unknown: true }
    }
    // it failed after the team had changed: how far it got is for a load to find out
    if (changed) {
      reload()
      return { unknown: true }
    }
    // it failed and the team is as it was, also after the wait: the window shows why (a team that changes later is
    // followed by the page's own watch)
    forget()
    throw error
  } finally {
    line.stop()
  }
  // the server did nothing because an earlier press is at it, or has ended the team: a load follows that one
  if (out?.follow) {
    letGo()
    reload()
    return { unknown: true }
  }
  if (!out?.success) {
    forget()
    if (letGo()) reload()
    return out
  }
  clear(end)
  forget()
  if (out.reason) say(out.reason)
  if (out.signedOut) await signOut()
  go()
  return out
}

export const DROPPED_WORDS = 'The connection dropped before the answer came, so it is not known yet whether the team was deleted. Once you are signed in again, you will see which it is.'
