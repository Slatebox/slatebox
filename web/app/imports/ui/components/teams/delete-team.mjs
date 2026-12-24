// Deleting a team from its own page (pages/TeamSettings.jsx). The account's team goes from the page while the server is
// still deleting, and a change of team reloads the page at once (common/team-reload.js): on this page that reload waits
// for the server's answer, so the page hears it. Whenever the page cannot hear it, it claims neither that the team is gone
// nor that it is still there: it notes which team it was (mark), and a load signed in as the same person finds out
// (delete-outcome.mjs). That is when the connection dropped before the answer, when no answer came within DELETE_HOLD_MS
// (the page then follows a team that changed meanwhile), and when the deletion failed after the team had changed.
// Whenever the server does answer (done, refused, or failed with the team unchanged), what it says is the truth and is
// shown, late or not, and any note of an earlier try goes (forget): a later load never says more than the answer did.
export const DELETE_HOLD_MS = 20000

/** The call was sent and the connection dropped before its answer (Meteor's noRetry): whether it ran is not known. */
export const droppedBeforeAnswer = (error) => error?.error === 'invocation-failed'

/**
 * remove: asks the server (once: never sent again by itself); hold: holdTeamReload (its let-go says whether the team changed
 * meanwhile); say(words): keeps the answer for the next load; signOut: ends this tab's session (one the team's own sign-on
 * made); go: the full load after the answer; mark / forget: note which team it was, or that the answer came after all;
 * show(words): says it on this page; reload: loads the page again; connected(): resolves once connected again.
 * → the server's answer, or { unknown: true }.
 */
export async function deleteTeam({
  remove, hold, say, signOut, go, mark, forget, show, reload, connected,
  wait = DELETE_HOLD_MS, timer = setTimeout, clear = clearTimeout,
}) {
  const release = hold()
  let late = false
  // no answer yet: from now on a load finds out, and a team that changed meanwhile is followed
  const end = timer(() => {
    late = true
    mark()
    if (release()) reload()
  }, wait)
  const letGo = () => { clear(end); return release() }
  let out
  try {
    out = await remove()
  } catch (error) {
    const changed = letGo()
    if (droppedBeforeAnswer(error)) {
      mark()
      show(DROPPED_WORDS)
      await connected()
      reload()
      return { unknown: true }
    }
    // it failed after the team had changed: how far it got is for a load to find out
    if (changed) {
      mark()
      reload()
      return { unknown: true }
    }
    // it failed and the team is as it was, also after the wait: the window shows why (a team that changes later is
    // followed by the page's own watch)
    forget()
    throw error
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
