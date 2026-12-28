// A comment whose note was taken away stays readable, and says what it was about: as a save takes notes away, the comments on
// them keep what the note said (noteWords; comments.list tells a person on the page, while the note is not on the slate). What people sent from
// their phones leaves no words behind, nor does a slate whose board keeps notes back until it is answered (a quiz). Without Meteor (slate-save.js wires it).
import { isAnswersNote } from '../../imports/api/common/rooms/layout.mjs'
import { heldNotes } from '../../imports/api/common/waiting-notes.mjs'
import { cardsOf } from '../slate-versions/emptied.mjs'

export const NOTE_WORDS = 120
const words = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, NOTE_WORDS)

/** comments: the raw collection. → keep(change): told of every save (slate-save-core.mjs onWrite). Never rejects. */
export const createNoteWordsKeeper = ({ comments, onError = () => {} }) => async function keep({ kind, slate, set }) {
  try {
    if (kind !== 'saved' || !Array.isArray(set?.nodes) || !Array.isArray(slate?.nodes)) return
    // (a note that became a card is still there)
    const there = new Set([...set.nodes.map((note) => note?.options?.id), ...cardsOf(set)])
    const gone = new Map(slate.nodes.filter((note) => note?.options?.id && !there.has(note.options.id)).map(({ options }) => [options.id, options]))
    if (!gone.size || heldNotes(slate).size) return
    for (const id of await comments.distinct('nodeId', { slateId: slate._id })) {
      const note = gone.get(id)
      if (note && !note.isComment && !isAnswersNote(id) && words(note.text)) await comments.updateMany({ slateId: slate._id, nodeId: id }, { $set: { noteWords: words(note.text) } })
    }
  } catch (error) { onError(error, slate?._id) }
}
