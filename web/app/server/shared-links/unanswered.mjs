// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A quiz behind a link anyone can open, as somebody finds it who comes to it: no answer on it. Its author may have tried it,
// and what was made while they had (a presentation, what a style wrote around it) says where the chips lay: in its words, in
// which notes a step names and in what order, in how many steps there are, in where a title stands. So nothing of that is
// carried over: a step over a quiz shows the whole quiz as it stands untried and says the quiz's own words, and what a style
// made is left out. What is behind the link then comes from the untried board alone.
// (What a presentation is made of then: common/unanswered.mjs, where the library and a reader's copy ask for it too.)
// A board without a right answer (a team's ranking, its own timeline, a poll) stays as it lies: that is everybody's. Pure.
import { axisAnswerCards, quizAnswerRule, revealRule, workshopNodeIds } from 'slateboxjs/workshops/model'
import { checkQuestions, unansweredBoard } from '../../imports/api/common/learn/check-taking.mjs'
import { withoutTheseNotes } from '../../imports/api/common/hidden-copy.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { changesOf, isStyleArt } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { plain, telling, unansweredDeck as deckOf } from '../common/unanswered.mjs'
import { asStarted } from '../learn/check-copy.mjs'

/** Whether a board has a right answer: it grades one, or shows something once one is in. */
const asks = (board) => Boolean((checkQuestions(board) || board?.kind === 'axis') && (quizAnswerRule(board) || revealRule(board)))
const quizzesOn = (slate) => slateBoards(slate).filter(({ model }) => asks(model.workshop))
/** Whether somebody can answer a quiz on this slate (its boards, as stored). */
export const holdsQuiz = (slate) => quizzesOn(slate).length > 0
/** The notes of the cards its quizzes ask about: a link shows them untried, and one that shows them otherwise waits (core.mjs open). */
export const askedCards = (slate) => quizzesOn(slate).flatMap(({ id, model: { workshop } }) =>
  (workshop.kind === 'axis' ? axisAnswerCards(workshop) : checkQuestions(workshop).flatMap(({ cards }) => cards ?? [])).map((card) => String(workshopNodeIds.of(id).card(card))))
/** The slate with no quiz on it answered, or the same slate when none is. */
export const unansweredSlate = (slate) => asStarted(slate, (board) => (asks(board) ? unansweredBoard(board) : board))

/** A presentation (its row) made of the untried quizzes: { row, left }. slate: unansweredSlate's. */
export const unansweredDeck = (row, slate) => deckOf(row, slate, row ? quizzesOn(slate) : [])

/**
 * The slate without what a style made while a quiz on it lay as it did: its titles, captions and numbers are written out of the
 * notes, and all of its art stands clear of where they stood. Words somebody wrote into it themselves stay, unless they name an
 * answer. → { slate, left }: the same slate where there is nothing to leave out.
 */
export function unstyledQuiz(slate) {
  const quizzes = quizzesOn(slate), art = quizzes.length ? (slate.nodes || []).filter(isStyleArt) : []
  if (!art.length) return { slate, left: false }
  const tells = telling(quizzes), gone = new Set(art.filter(({ options }) => !plain(options.text) || !changesOf(options).words || tells(options.text)).map(({ options }) => options.id))
  if (!gone.size) return { slate, left: false }
  // (a board whose place is not stored stands beside the slate's notes, the style's among them: it stays where it was)
  const [first] = slateBoards(slate), at = first?.id === 'main' && !slate.options?.workshopOrigin ? { workshopOrigin: first.origin } : null
  const kept = withoutTheseNotes(slate, gone)
  return { slate: at ? { ...kept, options: { ...kept.options, ...at } } : kept, left: true }
}

/** Whether a quiz is missing from the drawing (drawn) because its answers were taken off (stored → slate): this server draws it only as it lies (asStored()). */
export function quizNotDrawn(stored, slate, drawn, asStored) {
  if (slate === stored) return false
  const lacks = ({ nodes }) => { const there = new Set((nodes || []).map((node) => String(node?.options?.id))); return ({ id, model: { workshop } }) => !there.has(workshopNodeIds.of(id).lane(workshop.lanes[0].id)) }
  const missing = quizzesOn(slate).filter(lacks(drawn))
  return missing.length > 0 && !missing.every(lacks(asStored()))
}
