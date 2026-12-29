// The slate as it was before a save that took away all of its notes, or most of them: kept as a version for three days
// (server/indexes/sweeps.mjs), so whoever looks after the slate can put it back (core.mjs). Without Meteor
// (server/slate-save.js wires the real stores and calls keep() after such a save is written).
//
// A kept version is the slate's, not a person's: it says nobody made it, everyone who may see the slate's versions sees it
// whoever took the notes away, and it goes with the slate when that is deleted for good (trash/core.mjs purgeSelectors).
// It says whose slate it was then and in which project (placeOf): who takes the slate over later isn't shown what was there before.
// A student is not told of them (emptied-for.mjs). It never holds what people sent from their phones (rooms: the results and the questions), so taking those off the
// slate stays final. Nor its maker's own words to the agent (makers-words.mjs), which not everyone who sees the versions
// may read. Keeping never holds up a save and never fails one.
import { randomUUID } from 'node:crypto'
import { inTurns } from '../common/turns.mjs'
import { cardIds } from '../../imports/api/common/notes-back.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { MAKERS_WORDS } from '../../imports/api/common/makers-words.mjs'
import { protectedOptions } from '../../imports/api/common/protected-options.mjs'
import { isAnswersNote } from '../../imports/api/common/rooms/layout.mjs'
import { SEARCH_FIELDS } from '../slate-search-fields.mjs'

/** `kept` on a version made here. */
export const EMPTIED = 'emptied'
/** All the notes, or at least `least` of them and this share; one version of a slate in `everyMs`; `most` at a time, and `chars` of them together (one that joins two: `joined`). */
export const EMPTIED_LIMITS = Object.freeze({ share: 0.5, least: 5, everyMs: 60_000, most: 50, chars: 40_000_000, joined: 8_000_000 })

/** Whose a slate is and the project it is in, as a version kept by itself says it. */
export const placeOf = (slate) => ({ ownerId: slate?.userId ?? null, projectId: slate?.projectId ?? null })

/** The versions a person sees of a slate they look after ({ _id, userId, projectId }): their own, and those kept here and while people work
 *  (auto.mjs), if they may know of these (`told`, emptied-for.mjs): the ones from while the slate was
 *  the same person's and in the same project, and to its owner all from while it was theirs. (One without a place is from before a place was kept.) */
export const versionsSeenBy = (userId, slate, told = true) => {
  const slateId = slate._id
  if (!told) return { slateId, userId }
  return { slateId, $or: [{ userId }, { userId: null, ...placeOf(slate) }, ...(slate.userId === userId ? [{ userId: null, ownerId: userId }] : []),
    { userId: null, kept: EMPTIED, ownerId: { $exists: false } }] }
}

// A comment bubble is no note of the slate's: it goes when the person who started it takes back their words (comments.remove).
const idsOf = (notes) => new Set((Array.isArray(notes) ? notes : []).filter((note) => note?.options?.isComment !== true).map((note) => note?.options?.id)
  .filter((id) => typeof id === 'string' && !isAnswersNote(id)))

// The boards a save stores, wherever it names them (creative.model, boards.b2.model.workshop, a whole record).
function boardsIn(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 4) return []
  if (Array.isArray(value.cards)) return [value]
  return Object.values(value).flatMap((one) => boardsIn(one, depth + 1))
}

const bareId = (note) => note?.options?.id
/** The notes a save took away, comment bubbles too, if that was all the slate's notes or most of them (tookMost): their ids. Those are what the version brings back. */
export function wentWith(change) {
  if (!tookMost(change)) return []
  const { slate, set } = change
  const still = new Set([...set.nodes.map(bareId), ...cardsOf(set)])
  return slate.nodes.map(bareId).filter((id) => typeof id === 'string' && !still.has(id) && !isAnswersNote(id))
}

/** The ids of the cards on the boards a save stores. */
export const cardsOf = (set) => cardIds(Object.entries(set).filter(([path]) => /^(creative|boards)\b/.test(path)).flatMap(([, value]) => boardsIn(value)))
/** Whether a save (slate-save-core.mjs onWrite) took away all the slate's notes or most of them. A note that became a card is still there. */
export function tookMost({ kind, slate, set }) {
  if (kind !== 'saved' || !Array.isArray(set?.nodes)) return false
  const before = idsOf(slate?.nodes)
  if (!before.size) return false
  const after = idsOf(set.nodes)
  let gone = [...before].filter((id) => !after.has(id))
  if (gone.length !== before.size && (gone.length < EMPTIED_LIMITS.least || gone.length < before.size * EMPTIED_LIMITS.share)) return false
  const cards = cardsOf(set)
  if (!cards.size) return true
  gone = gone.filter((id) => !cards.has(id))
  return gone.length > 0 && (gone.length === before.size || (gone.length >= EMPTIED_LIMITS.least && gone.length >= before.size * EMPTIED_LIMITS.share))
}

/** The cards on a slate's boards as a version was kept, when it has some: putting it back leaves what was a card then (notes-back.mjs besidePutBack). */
export const cardsThen = (slate) => {
  const cards = [...cardIds(slateBoards(slate).map((board) => board.model.workshop))]
  return cards.length ? { cards } : {}
}

/** How many notes a version of this slate holds: stored beside one kept while people work (auto.mjs), so a list need not read its text. */
export const notesIn = (slate) => (slate?.nodes ?? []).filter((note) => note && !isAnswersNote(note.options?.id)).length

/** The slate as a version holds it, note by note, as steps (imports/api/common/steps.mjs). `more`: notes from before, over its own. */
export function* versionText(slate, more = []) {
  const options = Object.fromEntries(Object.entries(slate.options ?? {})
    .filter(([key]) => key === 'id' || (!protectedOptions.has(key) && !SEARCH_FIELDS.includes(key) && !MAKERS_WORDS.includes(key) && key !== 'collabBaseline')))
  const notes = []
  for (const note of [...slate.nodes ?? [], ...more]) {
    if (!note || isAnswersNote(note.options?.id)) continue
    notes.push(JSON.stringify(note))
    yield
  }
  return `{"options":${JSON.stringify(options)},"shareId":${JSON.stringify(slate.shareId ?? '')},"nodes":[${notes.join(',')}]}`
}

// The notes of a version that `slate` doesn't have any more.
function notesOf(row, slate) {
  const here = new Set((slate.nodes ?? []).map(bareId))
  try { return JSON.parse(row.snapshot).nodes.filter((note) => !here.has(bareId(note))) } catch { return [] }
}

/** snapshots, slates: raw collections. seen(slate): whether anybody may ever see a version of it (emptied-for.mjs). → keep(change), told of every save; what it answers is for tests, and it never rejects. */
export function createEmptiedKeeper({ snapshots, slates, seen = async () => true, now = Date.now, onError = () => {} }) {
  const keeping = new Map()
  /**
   * One version a minute, however often somebody deletes and undoes; but what goes within that minute goes into the same version. So a
   * small loss never stands in for a large one after it: `slate` with what the version held besides, and all that went.
   */
  async function joins(last, slate, gone) {
    const had = new Set(last.gone)
    let snapshot = await inTurns(versionText(slate, notesOf(last, slate)))
    let all = [...new Set([...had, ...gone])]
    if (snapshot.length > EMPTIED_LIMITS.joined) {
      if (gone.length <= had.size) return false
      snapshot = await inTurns(versionText(slate))
      all = gone
    }
    if (snapshot === last.snapshot && all.length === had.size) return false
    await snapshots.updateOne({ _id: last._id }, { $set: { snapshot, gone: all, chars: snapshot.length } })
    return true
  }
  async function keepNow(slate, gone) {
    const mine = { slateId: slate._id, userId: null, kept: EMPTIED }
    const place = placeOf(slate)
    const last = await snapshots.findOne({ ...mine, ...place }, { sort: { created: -1 } })
    if (!await seen(slate)) return false
    if (last && now() - last.created.valueOf() < EMPTIED_LIMITS.everyMs) return joins(last, slate, gone)
    const snapshot = await inTurns(versionText(slate))
    // the very same slate emptied again: the version it has stays for its three days from now (not one that is only alike,
    // as keep.mjs asks: of 2,500 notes 125 can have new words and still be alike)
    if (last?.snapshot === snapshot) {
      await snapshots.updateOne({ _id: last._id }, { $set: { created: new Date(now()), gone } })
      return true
    }
    const insertedId = randomUUID()
    await snapshots.insertOne({ _id: insertedId, slateId: slate._id, kept: EMPTIED, ...place, gone, chars: snapshot.length, snapshot, created: new Date(now()) })
    // deleted for good meanwhile: nothing of it stays
    if (!await slates.findOne({ _id: slate._id }, { projection: { _id: 1 } })) {
      await snapshots.deleteOne({ _id: insertedId })
      return false
    }
    let chars = snapshot.length
    const others = await snapshots.find({ ...mine, _id: { $ne: insertedId } }, { sort: { created: -1 }, projection: { chars: 1 } }).toArray()
    const old = others.filter((one, i) => { chars += one.chars ?? 0; return i >= EMPTIED_LIMITS.most - 1 || chars > EMPTIED_LIMITS.chars })
    if (old.length) await snapshots.deleteMany({ _id: { $in: old.map(({ _id }) => _id) } })
    return true
  }
  return async function keep(change) {
    const id = change?.slate?._id
    // (one after the other: what goes while a version is still being made is not missed; a few, so that a store that hangs holds no more)
    const before = keeping.get(id)
    if (!id || before?.waits >= 5) return false
    const one = { waits: (before?.waits ?? 0) + 1 }
    try {
      const gone = wentWith(change)
      if (!gone.length) return false
      one.done = (async () => { await before?.done.catch(() => {}); return keepNow(change.slate, gone) })()
      keeping.set(id, one)
      return await one.done
    } catch (error) {
      onError(error, id)
      return false
    } finally {
      if (keeping.get(id) === one) keeping.delete(id)
    }
  }
}
