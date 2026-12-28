// A library version's content ({ slate, deck }) as whoever only looks at the item is given it: without the notes its boards
// keep back from somebody who starts there and without the answers of its quizzes, in the slate and in its presentation. Asked
// by everything that reads a version for the public: library.get and the export, the item page's words, its share pictures. Its author and the reviewers read it
// whole, and so is what is copied (core.mjs). Nothing stored changes.
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { quietBoard, unexplainedBoard } from '../common/quiet-boards.mjs'
import { slateForReader } from '../common/slate-for-reader.mjs'
import { asStarted, asUnanswered } from '../learn/check-copy.mjs'
import { asItPlays } from '../../imports/api/common/kept-steps.mjs'
import { deckForReader } from '../methods/hidden-decks.mjs'
import { withoutShownBefore } from '../methods/presentationDeck.mjs'

/** What a version's projection needs beside what it reads itself, for the boards to say what they keep back. */
export const READER_FIELDS = Object.freeze({
  'content.slate.nodes.options.id': 1, 'content.slate.nodes.options.text': 1, 'content.slate.nodes.options.styleRole': 1, 'content.slate.nodes.options.sbPart': 1,
  'content.slate.nodes.options.sbCite': 1, 'content.slate.nodes.relationships.associations': 1, 'content.slate.creative.model': 1, 'content.slate.boards': 1,
  'content.workshop.kind': 1, 'content.workshop.axis.mode': 1, 'content.workshop.quiz': 1, 'content.workshop.behaviour.rules': 1,
})

// Nor is what gives a quiz away, in a course, a slate or a smart component: where its author left the chips, and what is said
// once an answer is in (the explanation beside each question).
const quiet = (record) => {
  const workshop = record?.model?.workshop, board = workshop && unexplainedBoard(workshop)
  return board === workshop ? record : { ...record, model: { ...record.model, workshop: board } }
}
const quietSlate = (slate) => (slate && typeof slate === 'object' ? {
  ...slate, ...(slate.creative && { creative: quiet(slate.creative) }), ...(slate.boards && !Array.isArray(slate.boards) && { boards: Object.fromEntries(Object.entries(slate.boards).map(([id, record]) => [id, quiet(record)])) }),
} : slate)
function courseForReader({ steps, ...content }) {
  const own = (part) => { const shown = slateContent(part); return shown?.slate ? { ...shown, slate: quietSlate(shown.slate) } : shown }
  return { ...own(content), ...(steps && { steps: Object.fromEntries(Object.entries(steps).map(([id, step]) => [id, own(step)])) }) }
}

/** The content without them, or the same object when nothing waits and no quiz is in it (a course is always a copy). */
export function contentForReader(content) {
  if (content?.kind === 'course') return courseForReader(content)
  if (!content?.workshop) return slateContent(content)
  const workshop = quietBoard(content.workshop)
  return workshop === content.workshop ? content : { ...content, workshop }
}

function slateContent(stored) {
  // (a version stored before the words of steps its author took out were left out of it is read without them)
  const plays = stored?.deck && asItPlays(withoutShownBefore(stored.deck)), content = plays && plays !== stored.deck ? { ...stored, deck: plays } : stored
  if (!content?.slate || typeof content.slate !== 'object') return content
  const slate = asUnanswered(content.slate)
  if (!waitingNotes(slate).size) {
    const quietly = asStarted(slate, quietBoard), shown = content.deck && deckForReader(content.deck, slate)
    return quietly === content.slate && shown === content.deck ? content : { ...content, slate: quietly, ...(content.deck && { deck: shown }) }
  }
  const { deck } = content
  // (a deck's copy of the slate is kept as text; one kept as it is reads the same)
  const row = deck?.slateJSON && typeof deck.slateJSON === 'object' ? { ...deck, slateJSON: JSON.stringify(deck.slateJSON) } : deck
  return { ...content, slate: asStarted(slateForReader(slate), quietBoard), ...(deck && { deck: deckForReader(row, slate) }) }
}
