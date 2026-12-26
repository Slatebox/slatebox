// A team deletion whose answer the page could not hear (components/teams/delete-team.mjs): the page claims neither that the
// team is gone nor that it is still there. A load signed in as the person who deleted it asks which teams they are in
// (teams.mine: only teams that still exist) and says what is true (Main.jsx). The server may still be deleting it (it goes
// on when the connection drops, and the team goes last), so a team still listed may be being deleted, and is asked about again every few seconds.
// For as long as the server says that it is at it (deleting: true, server/teams/deleting-mark.mjs), this says "Deleting"; a minute after
// it last said so, or on a server that never does, only what is known is said. What the tab keeps is which team and whose, never an answer.
const KEY = 'slatebox.deletingTeam'
// the team this tab was followed for from an earlier day: said once in a tab, Team settings says it always
const SAID = 'slatebox.deletionSaid'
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
const listed = (team, mine) => (mine?.teams || []).find((one) => one?.orgId === team.orgId)
const named = (team) => team.name || 'The team'

export const unfinishedWords = (name) => `Deleting ${name || 'the team'} was not finished, and part of it may be gone already. To finish, open Team settings and delete it again.`

/**
 * The team they own and are in, when its deletion was begun and it is still there (organizations.deletionBegunAt): in this
 * tab or another, now or on an earlier day. This load then follows it as its own. → true when it wrote the note; not
 * while there is one already, whose page or load has its own answer, and once in a tab.
 */
export function followBegun(storage, { user, team }) {
  if (!team?.deletionBegunAt || user?.isOrgOwner !== true || team._id !== user.orgId || deletingTeam(storage)) return false
  try {
    if (storage?.getItem(SAID) === team._id) return false
    storage?.setItem(SAID, team._id)
  } catch { return false }
  markDeleting(storage, { orgId: team._id, name: team.name, userId: user._id })
  return Boolean(deletingTeam(storage))
}

/**
 * show(words): says them; the note goes only once they are on the page (it resolves), so a load that another takes the
 * place of in between leaves them to that one.
 * deleting(words): says, once, that the server is not done yet; the words this answers with take its place.
 * signedInAs(): who this tab is signed in as now; mine(): asks teams.mine; pause(ms): waits. → the words, once, or '':
 * nothing waiting, signed in as nobody or somebody else (it waits for the person who deleted it), no answer about their
 * teams within the minute (it waits for a later load), or the note went meanwhile (a new try on this page has its own answer).
 */
export async function takeDeleteOutcome({ storage, signedInAs, mine, show = async () => {}, deleting = () => {}, pause = (ms) => new Promise((done) => setTimeout(done, ms)), now = Date.now, every = ASK_EVERY_MS, within = ASK_WITHIN_MS }) {
  const team = deletingTeam(storage)
  if (!team || signedInAs() !== team.userId) return ''
  let started = now()
  let told = false
  const say = async (words) => {
    await show(words)
    forgetDeleting(storage)
    return words
  }
  for (;;) {
    let teams = null
    try { teams = await mine() } catch { /* no answer this time: asked again below */ }
    // (an answer about somebody else, or nobody, when the session changed meanwhile)
    if (signedInAs() !== team.userId || deletingTeam(storage)?.orgId !== team.orgId) return ''
    if (!teams) {
      if (now() - started >= within) return ''
      await pause(every)
      continue
    }
    if (!listed(team, teams)) {
      return say(`${named(team)} was deleted.`)
    }
    if (listed(team, teams).unfinished === true) return say(unfinishedWords(team.name))
    if (listed(team, teams).deleting === true) started = now()
    if (now() - started >= within) {
      return say(`${named(team)} is still there. If it does not go in a few minutes, delete it again from Team settings.`)
    }
    if (!told) { told = true; deleting(`Deleting ${named(team)}…`) }
    await pause(every)
  }
}
