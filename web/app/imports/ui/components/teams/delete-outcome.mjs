// A team deletion whose answer the page could not hear (components/teams/delete-team.mjs): the page claims neither that the
// team is gone nor that it is still there. A load signed in as the person who deleted it asks which teams they are in
// (teams.mine: only teams that still exist) and says what is true (Main.jsx). The server may still be deleting it (it goes
// on when the connection drops, and the team goes last), so a team still listed is asked about again every few seconds,
// and after a minute only what is known is said. What the tab keeps is which team and whose, never an answer.
const KEY = 'slatebox.deletingTeam'
export const ASK_EVERY_MS = 3000
export const ASK_WITHIN_MS = 60000

export function markDeleting(storage, { orgId, name = '', userId }) {
  if (typeof orgId !== 'string' || !orgId || typeof userId !== 'string' || !userId) return
  try { storage?.setItem(KEY, JSON.stringify({ orgId, userId, name: typeof name === 'string' ? name : '' })) } catch { /* private mode: nothing is said later */ }
}

export function deletingTeam(storage) {
  try {
    const kept = JSON.parse(storage?.getItem(KEY) || 'null')
    if (!kept || typeof kept.orgId !== 'string' || !kept.orgId || typeof kept.userId !== 'string' || !kept.userId) return null
    return { orgId: kept.orgId, userId: kept.userId, name: typeof kept.name === 'string' ? kept.name : '' }
  } catch { return null }
}

export function forgetDeleting(storage) {
  try { storage?.removeItem(KEY) } catch { /* nothing kept */ }
}

/** mine: an answer of teams.mine. */
const listed = (team, mine) => (mine?.teams || []).some((one) => one?.orgId === team.orgId)
const named = (team) => team.name || 'The team'

/**
 * signedInAs(): who this tab is signed in as now; mine(): asks teams.mine; pause(ms): waits. → the words, once, or '':
 * nothing waiting, signed in as nobody or somebody else (it waits for the person who deleted it), or no answer about their
 * teams (it waits for a later load).
 */
export async function takeDeleteOutcome({ storage, signedInAs, mine, pause = (ms) => new Promise((done) => setTimeout(done, ms)), now = Date.now, every = ASK_EVERY_MS, within = ASK_WITHIN_MS }) {
  const team = deletingTeam(storage)
  if (!team || signedInAs() !== team.userId) return ''
  const started = now()
  for (;;) {
    let teams
    try { teams = await mine() } catch { return '' }
    // (an answer about somebody else, or nobody, when the session changed meanwhile)
    if (signedInAs() !== team.userId) return ''
    if (!listed(team, teams)) {
      forgetDeleting(storage)
      return `${named(team)} was deleted.`
    }
    if (now() - started >= within) {
      forgetDeleting(storage)
      return `${named(team)} is still there. If it does not go in a few minutes, delete it again from Team settings.`
    }
    await pause(every)
  }
}
