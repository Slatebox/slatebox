// A team deletion whose answer a dropped connection lost (pages/TeamSettings.jsx, components/teams/delete-team.mjs): the page
// claims neither that the team is gone nor that it is still there. Once the person is signed in again, a load asks which
// teams they are in (teams.mine: only teams that still exist) and says what is true (Main.jsx). What is kept in the tab is
// only which team it was, never an answer.
const KEY = 'slatebox.deletingTeam'

export const DROPPED_WORDS = 'The connection dropped before the answer came, so it is not known yet whether the team was deleted. Once you are signed in again, you will see which it is.'

export function markDeleting(storage, { orgId, name = '' }) {
  if (typeof orgId !== 'string' || !orgId) return
  try { storage?.setItem(KEY, JSON.stringify({ orgId, name: typeof name === 'string' ? name : '' })) } catch { /* private mode: nothing is said later */ }
}

export function deletingTeam(storage) {
  try {
    const kept = JSON.parse(storage?.getItem(KEY) || 'null')
    return kept && typeof kept.orgId === 'string' && kept.orgId ? { orgId: kept.orgId, name: typeof kept.name === 'string' ? kept.name : '' } : null
  } catch { return null }
}

const forget = (storage) => { try { storage?.removeItem(KEY) } catch { /* nothing kept */ } }

/** mine: the answer of teams.mine. */
export function deleteOutcomeWords(team, mine) {
  const name = team.name || 'The team'
  return (mine?.teams || []).some((one) => one?.orgId === team.orgId)
    ? `${name} was not deleted. You can delete it from Team settings.`
    : `${name} was deleted.`
}

/**
 * signedIn(): whether this tab is signed in now; mine(): asks teams.mine. → the words, once, or '' (nothing waiting; not
 * signed in, or no answer about their teams: it waits for a later load).
 */
export async function takeDeleteOutcome({ storage, signedIn, mine }) {
  const team = deletingTeam(storage)
  if (!team || !signedIn()) return ''
  let teams
  try { teams = await mine() } catch { return '' }
  // (the answer is about nobody when the session that asked ended meanwhile)
  if (!signedIn()) return ''
  forget(storage)
  return deleteOutcomeWords(team, teams)
}
