// A comment whose note was taken away stays readable, and says what it was about: as a save takes notes away, the comments on
// them keep what the note said (noteWords; comments.list tells it to who sees deleted notes in Versions, while the note is gone). They keep it only
// that long: a note that is back takes the words off its comments again, and one that said nothing as it went leaves none, nor do
// what people sent from their phones and a slate whose board keeps notes back until it is answered (a quiz). Without Meteor (slate-save.js wires it).
import { isAnswersNote } from '../../imports/api/common/rooms/layout.mjs'
import { heldNotes } from '../../imports/api/common/waiting-notes.mjs'
import { cardsOf } from '../slate-versions/emptied.mjs'

export const NOTE_WORDS = 120
const words = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, NOTE_WORDS)
const byId = (notes) => new Map(notes.filter((note) => note?.options?.id).map(({ options }) => [options.id, options]))

/** comments: the raw collection. → keep(change): told of every save (slate-save-core.mjs onWrite). Never rejects. */
export const createNoteWordsKeeper = ({ comments, onError = () => {} }) => async function keep({ kind, slate, set, revision }) {
  try {
    if (kind !== 'saved' || !Array.isArray(set?.nodes) || !Array.isArray(slate?.nodes)) return
    const before = byId(slate.nodes), after = byId(set.nodes)
    // (a note that became a card is still there)
    const cards = cardsOf(set)
    const gone = [...before.keys()].filter((id) => !after.has(id) && !cards.has(id)), back = [...after.keys()].filter((id) => !before.has(id))
    if (!gone.length && !back.length) return
    const changed = new Set([...gone, ...back]), quiz = heldNotes(slate).size > 0
    const said = ({ isComment, text } = {}, id) => (quiz || isComment || isAnswersNote(id) ? '' : words(text))
    // Two saves may be told out of turn: what a newer one wrote (noteWordsAt, its revision) stands.
    const at = Number.isFinite(revision) ? revision : null
    for (const id of await comments.distinct('nodeId', { slateId: slate._id })) {
      if (!changed.has(id)) continue
      const kept = after.has(id) ? '' : said(before.get(id), id)
      await comments.updateMany({ slateId: slate._id, nodeId: id, ...(at !== null && { noteWordsAt: { $not: { $gt: at } } }) }, {
        ...((kept || at !== null) && { $set: { ...(kept && { noteWords: kept }), ...(at !== null && { noteWordsAt: at }) } }),
        ...(!kept && { $unset: { noteWords: '' } }),
      })
    }
  } catch (error) { onError(error, slate?._id) }
}
