// What was made of a slate while a quiz stood on it: the picture last taken of it, a published presentation. Each keeps which
// quizzes stood there then, so once one of them is gone, or is no quiz any more, it is made anew of the slate as it is.
import { isGraded } from '../../imports/api/common/learn/check-taking.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'

/** The quizzes on a slate that a right answer is kept for: what any other board shows once it is answered, everybody sees there. */
export const gradedOn = (slate) => slateBoards(slate).filter(({ model }) => isGraded(model.workshop))
/** The same by their boards' ids: kept with what is made of the slate now. */
export const quizzesOn = (slate) => gradedOn(slate).map(({ id }) => id)
/** Whether one of the quizzes something was made with is a quiz on the slate no more. */
export const madeOfPast = (quizzes, slate) => { const now = new Set(quizzesOn(slate)); return quizzes.some((id) => !now.has(id)) }

// A board's notes in a version of the slate. An agent calls its own notes "card-1" too (unanswered.mjs drawnByBoard): where the
// slate's own notes have such names, only a column, or its caption, that a board draws says that one stood there.
const BOARD_NOTE = /"id":"(?:b\d+:)?(?:card|lane)-/, BOARD_DREW = /"id":"(?:b\d+:)?(?:column|caption)-/, NAMED_SO = /^(?:b\d+:)?(?:card|lane)-/
/**
 * Which quizzes stood on a slate when its picture was taken: → of(slate) → their boards' ids. A picture from before that was kept
 * with it is asked about once, and the answer kept: what was answered there (learnAttempts, slateId_1_boardId_1_learner_1), the
 * boards its saves name that it has no more (slateEvents, slateId_1_revision_1) and its versions (slateSnapshots,
 * slateId_1_userId_1_created_1). All raw collections, and only read but for the slate itself. A list may ask about many at
 * once: a few are asked about at a time (most), and one that could not be read in time rests before it is asked again.
 */
export function createPictureQuizzes({ slates, attempts, events, versions, maxTimeMS = 1500, most = 8, restMs = 10 * 60 * 1000, now = Date.now }) {
  const UNKNOWN = ['unknown'] // (as if one had stood there)
  const resting = new Map(), line = []
  let asking = 0
  /** → whether it is this one's turn: not when it came to none in time. */
  const turn = () => {
    if (asking < most) { asking += 1; return true }
    return new Promise((done) => {
      const mine = () => { clearTimeout(timer); done(true) }
      const timer = setTimeout(() => { line.splice(line.indexOf(mine), 1); done(false) }, maxTimeMS)
      line.push(mine)
    })
  }
  const leave = () => { const next = line.shift(); if (next) next(); else asking -= 1 }
  return async function of(slate) {
    if (Array.isArray(slate.pictureQuizzes)) return slate.pictureQuizzes
    for (const [one, until] of resting) if (until <= now()) resting.delete(one)
    if (resting.has(slate._id) || !(await turn())) return UNKNOWN
    try { return await asked(slate) } finally { leave() }
  }
  async function asked(slate) {
    const row = await slates.findOne({ _id: slate._id }, { projection: { pictureQuizzes: 1, 'options.staticImage': 1, 'creative.model': 1, boards: 1, 'nodes.options.id': 1 } })
    if (!row || Array.isArray(row.pictureQuizzes)) return row?.pictureQuizzes ?? []
    const slateId = row._id, there = new Set(slateBoards(row).map(({ id }) => id)), named = (row.nodes || []).some((node) => NAMED_SO.test(node?.options?.id))
    try {
      const [answered, saved, version] = await Promise.all([attempts.distinct('boardId', { slateId }, { maxTimeMS }), events.distinct('fields', { slateId }, { maxTimeMS }),
        there.size ? null : versions.findOne({ slateId, snapshot: named ? BOARD_DREW : BOARD_NOTE }, { projection: { _id: 1 }, maxTimeMS })])
      const written = saved.map((path) => (/^(?:workshop|creative)\b/.test(path) ? 'main' : /^boards\.([a-z0-9]{1,12})\b/.exec(path)?.[1]))
      const quizzes = [...new Set([...quizzesOn(row), ...answered, ...(version ? ['main'] : []), ...written.filter((id) => id && !there.has(id))])]
      await slates.updateOne({ _id: slateId, 'options.staticImage': row.options?.staticImage, pictureQuizzes: { $exists: false } }, { $set: { pictureQuizzes: quizzes } })
      return quizzes
    } catch {
      resting.set(slateId, now() + restMs)
      return UNKNOWN
    }
  }
}
