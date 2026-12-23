// Which names a page is told on a slate, the team's or an outsider's, for as long as the page is open. One decision
// (slate-people.mjs inSlateTeam) for every live list that carries people's names: comments, chat, agent tasks, suggestions,
// invited agents, agents at work. A publication never asks once at its start; names-follow.test.mjs looks for one that does.
// No Meteor: outside-names-meteor.js followReader gives it the accounts.
import { inSlateTeam } from './slate-people.mjs'

/**
 * Follows how this page's person may read a slate's names: they leave the team or join it, their role in it changes, or the
 * slate moves to another team or owner.
 *   sub                   the publication's `this`
 *   slate                 { _id, userId, orgId }
 *   outside(slate, id)    → how someone outside the team reads (outside-names.mjs); in the team it is null, rows as they are
 *   watchViewer(tell)     tell(account with VIEWER_FIELDS, or null) at once and at each change → a handle to stop
 *   watchSlate(tell)      tell({ userId, orgId }) likewise
 *   changed()             called after each change of the answer: what the page has is to be sent again
 * → { team(), read(work, send) }: read runs work(reader) and gives send its answer, asked again if the reading changed
 * meanwhile, so nothing prepared for the team is sent to someone who has just left it.
 */
export async function followNames(sub, { slate, outside = () => null, watchViewer, watchSlate, changed = () => {} }) {
  const readerId = sub.userId ?? null
  let place = { _id: slate._id, userId: slate.userId ?? null, orgId: slate.orgId ?? null }
  let viewer = null
  let team = false
  let reader = outside(place, readerId)
  let turn = 0
  let started = false
  let stopped = false
  const handles = []
  sub.onStop(() => { stopped = true; for (const handle of handles.splice(0)) handle.stop() })
  const look = (moved = false) => {
    const now = inSlateTeam(viewer, place)
    if (now === team && (now || !moved)) return
    team = now
    reader = team ? null : outside(place, readerId)
    turn += 1
    if (started && !stopped) changed()
  }
  // no account is never in a team: nothing to follow
  if (readerId) {
    const keep = (handle) => { if (stopped) handle.stop(); else handles.push(handle) }
    keep(await watchViewer((account) => { viewer = account ?? null; look() }))
    keep(await watchSlate(({ userId = null, orgId = null }) => {
      const moved = userId !== place.userId || orgId !== place.orgId
      place = { ...place, userId, orgId }
      look(moved)
    }))
  }
  started = true
  return {
    team: () => team,
    async read(work, send = (answer) => answer) {
      for (;;) {
        const asked = turn
        const answer = await work(reader) // eslint-disable-line no-await-in-loop
        if (stopped) return undefined
        if (asked === turn) return send(answer)
      }
    },
  }
}
