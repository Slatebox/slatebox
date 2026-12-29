// What was put back on a slate between two restores (their numbers: slate-save-patch.mjs restoreOf), for a page that does not
// have the later one: its save (methods/native-slate-save.mjs) and its next reading of the slate (slates.open `standsOn`).
import { shownName } from '../../imports/api/common/person-name.mjs'
import { restoredTogether } from '../../imports/api/common/restored-notes.mjs'
import { inSlateTeam, outsidersView } from '../common/slate-people.mjs'
import { isMemberOf } from '../teams/memberships.mjs'

// The record is written right after the version is: one that is not there yet is waited for a moment.
const RECORD_MS = 300

/**
 * `store`: { since(slateId, number) → the records' `restored` } (slate-versions/meteor.js). null: nothing was put back.
 * Without the record of the last one (it is kept as long as any run) nothing says which notes that version left alone.
 */
export async function restoredBetween(store, slateId, from, to) {
  if (!(to > from)) return null
  let found = await store.since(slateId, from)
  if (!found.some((one) => one.all === to)) {
    await new Promise((resolve) => { setTimeout(resolve, RECORD_MS) })
    found = await store.since(slateId, from)
  }
  return restoredTogether(found, found.some((one) => one.all === to))
}

/**
 * Who put a version back last, other than `viewer`, since restore `since`: { at, name, agent }, or null. For someone who may edit
 * the slate and did not have it open then (client/restoredAway.mjs). `name` as they see names on it anyway: in its team the
 * team's people, elsewhere its owner; '' for anyone else.
 *   last(slateId, since, userId)  the newest such run that is not that person's: { userId, tokenId, createdAt }, or null
 *   findUser(id)                  the account, or null
 *   keptSince(viewer, slate, since)  whether words of theirs that a version replaced since are kept for them (core.mjs): then `kept`
 */
export async function putBackBy({ last, findUser, keptSince = async () => false }, slate, viewer, since) {
  const run = await last(slate._id, since, viewer?._id ?? null)
  if (!run) return null
  const user = await findUser(run.userId)
  const owns = run.userId === slate.userId
  const team = inSlateTeam(viewer, slate) && user && (owns || isMemberOf(user, slate.orgId))
  const seen = team ? user : owns && outsidersView(user) // eslint-disable-line no-nested-ternary
  return { at: run.createdAt, name: seen && user.isAnonymous !== true ? shownName(seen) : '', agent: Boolean(run.tokenId), ...(viewer && await keptSince(viewer, slate, since) && { kept: true }) }
}
