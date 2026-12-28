// The slates left out of a person's own lists: made by just opening a new-slate page, nothing done on them since
// (imports/api/common/only-opened.mjs has the rule). My slates, its search and slates.list read this, so they agree.
// No Meteor (scripts/only-opened.test.mjs).
import { onlyOpened, plainBackground } from '../../imports/api/common/only-opened.mjs'

/**
 * What can be kept beside a slate without a change to the slate itself: [collection, the field that names it, by its share id
 * or its id]. Any one of them shows it. Each field has an index already; the few blanks a person has are asked about.
 * scripts/slate-parts-inventory.test.mjs finds every collection that names a slate: each is here, or an exception there with why.
 * (A call, a presentation and a copy forget the slate's row as they are made instead: rows.mjs forgetSlates.)
 */
export const BESIDE = [
  ['comments', 'slateId', 'both'], ['messages', 'slateShareId', 'shareId'], ['transcripts', 'slateShareId', 'shareId'],
  ['liveSessions', 'slateId', 'id'], ['agentTasks', 'slateId', 'both'], ['agentSuggestions', 'slateId', 'both'], ['rooms', 'slateId', 'both'], ['approvalRequests', 'slateId', 'both'],
  // a design being made for it, a photo sent to it from a phone, its music, an agent connected to it, a recorded walkthrough
  ['designRuns', 'boardId', 'id'], ['linkPhotos', 'slateId', 'id'], ['sharedLinks', 'slateId', 'id'], ['slateSounds', '_id', 'id'], ['mcpConnections', 'slateId', 'id'], ['slateWalkthroughs', 'slateId', 'id'],
  ['slateEmailInvites', 'shareId', 'shareId'], // (one waiting for the owner's approval; a sent one changes the slate)
  // private ideas and a vote or a timer, each kept under the slate's own id; a question for its room; the Google Doc and the
  // chat's cards that wait for the person
  ['slateIdeas', '_id', 'id'], ['slateVotes', '_id', 'id'], ['roomAsks', 'slateId', 'id'], ['googleDocLinks', 'slateId', 'id'], ['pendingChatCards', 'slateId', 'id'],
  ['chatFiles', 'slateId', 'id'], // (a file that waits in its conversation)
  // a photo link no photo has come through yet, music made for it, Drive files picked for it, a signed-off version, a recipe
  // that watches it, what agents may do on it, and the older conversation with the agent
  ['photoLinks', 'slateId', 'id'], ['slateSoundTracks', 'slateId', 'id'], ['googleSlateFiles', 'slateId', 'id'], ['slateAttestations', 'slateId', 'id'], ['recipeInstances', 'watchSlates', 'shareId'],
  ['agentSlateControls', '_id', 'id'], ['integrationSlateSettings', '_id', 'id'], ['aiContent', 'slateShareId', 'shareId'],
]

/**
 * Their ids. `opened` ({ _id: shareId, userId }: the addresses new-slate pages were given), `slates` and
 * collection(name) are raw collections; teamStyle(orgId) → the background a team's new slates start on, or null.
 * An address whose slate shows is forgotten: it shows for good, and the few rows left are what is read.
 * `unsaved`: addresses whose browser holds words not saved yet, or a conversation (unsaved-here.mjs): something was done on them.
 * Any failure hides nothing.
 */
export async function hiddenSlateIds({ opened, slates, collection, teamStyle = async () => null }, userId, { unsaved = [] } = {}) {
  if (!userId) return []
  try {
    const rows = new Map((await opened.find({ userId }).toArray()).map((row) => [row._id, row]))
    if (!rows.size) return []
    const found = await slates.find({ shareId: { $in: [...rows.keys()] } }, { projection: { 'nodes.options': 0 } }).toArray()
    if (!found.length) return []
    // (the team's style is read only when a slate stands on something else than plain white)
    const styles = new Map()
    for (const orgId of new Set(found.filter((s) => s.orgId && !s.nodes?.length && !plainBackground(s.options?.containerStyle)).map((s) => s.orgId))) styles.set(orgId, await teamStyle(orgId)) // eslint-disable-line no-await-in-loop
    const blank = found.filter((s) => !unsaved.includes(s.shareId) && onlyOpened(s, rows.get(s.shareId), styles.get(s.orgId)))
    const beside = new Set()
    if (blank.length) {
      await Promise.all(BESIDE.map(async ([name, field, by]) => {
        const keys = blank.flatMap((s) => (by === 'both' ? [s._id, s.shareId] : [by === 'id' ? s._id : s.shareId]))
        for (const key of await collection(name).distinct(field, { [field]: { $in: keys } })) beside.add(key)
      }))
    }
    const isHidden = (s) => blank.includes(s) && !beside.has(s._id) && !beside.has(s.shareId)
    const shown = found.filter((s) => !isHidden(s)).map((s) => s.shareId)
    if (shown.length) opened.deleteMany({ _id: { $in: shown }, userId }).catch(() => {}) // (read again next time)
    return found.filter(isHidden).map((s) => s._id)
  } catch (error) {
    console.error('[slates] untouched blanks', error?.message) // eslint-disable-line no-console
    return []
  }
}

/** The clause that leaves them out, or nothing. */
export const withoutHidden = (ids) => (ids.length ? [{ _id: { $nin: ids } }] : [])
