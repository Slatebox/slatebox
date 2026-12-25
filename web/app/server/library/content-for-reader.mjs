// A library version's content ({ slate, deck }) as whoever only looks at the item is given it: without the notes its boards
// keep back from somebody who starts there, in the slate and in its presentation. Asked by everything that reads a version
// for the public: library.get and the export, the item page's words, its share pictures. Its author and the reviewers read it
// whole, and so is what is copied (core.mjs). Nothing stored changes.
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { slateForReader } from '../common/slate-for-reader.mjs'
import { asUnanswered } from '../learn/check-copy.mjs'
import { deckForReader } from '../methods/hidden-decks.mjs'

/** What a version's projection needs beside what it reads itself, for the boards to say what they keep back. */
export const READER_FIELDS = Object.freeze({
  'content.slate.nodes.options.id': 1, 'content.slate.nodes.options.text': 1, 'content.slate.nodes.options.styleRole': 1, 'content.slate.nodes.options.sbPart': 1,
  'content.slate.nodes.options.sbCite': 1, 'content.slate.nodes.relationships.associations': 1, 'content.slate.creative.model': 1, 'content.slate.boards': 1,
})

// A course is taken, and its checks are judged by the server from the stored version: what is said once an answer is in (the
// explanation a check's board carries beside each question) is not handed out with the course either.
const quiet = (record) => {
  const workshop = record?.model?.workshop, rules = workshop?.behaviour?.rules
  if (!Array.isArray(rules) || !rules.some((rule) => rule?.questions?.some?.((question) => question?.explain !== undefined))) return record
  const without = ({ explain: _explain, ...question }) => question
  return { ...record, model: { ...record.model, workshop: { ...workshop, behaviour: { ...workshop.behaviour, rules: rules.map((rule) => (Array.isArray(rule?.questions) ? { ...rule, questions: rule.questions.map(without) } : rule)) } } } }
}
const quietSlate = (slate) => (slate && typeof slate === 'object' ? {
  ...slate, ...(slate.creative && { creative: quiet(slate.creative) }), ...(slate.boards && !Array.isArray(slate.boards) && { boards: Object.fromEntries(Object.entries(slate.boards).map(([id, record]) => [id, quiet(record)])) }),
} : slate)
function courseForReader({ steps, ...content }) {
  const own = (part) => { const shown = slateContent(part); return shown?.slate ? { ...shown, slate: quietSlate(shown.slate) } : shown }
  return { ...own(content), ...(steps && { steps: Object.fromEntries(Object.entries(steps).map(([id, step]) => [id, own(step)])) }) }
}

/** The content without them, or the same object when nothing waits (a course is always a copy). */
export const contentForReader = (content) => (content?.kind === 'course' ? courseForReader(content) : slateContent(content))

function slateContent(content) {
  if (!content?.slate || typeof content.slate !== 'object') return content
  const slate = asUnanswered(content.slate)
  if (!waitingNotes(slate).size) return content
  const { deck } = content
  // (a deck's copy of the slate is kept as text; one kept as it is reads the same)
  const row = deck?.slateJSON && typeof deck.slateJSON === 'object' ? { ...deck, slateJSON: JSON.stringify(deck.slateJSON) } : deck
  return { ...content, slate: slateForReader(slate), ...(deck && { deck: deckForReader(row, slate) }) }
}
