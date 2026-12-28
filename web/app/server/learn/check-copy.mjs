// The slate of a quiz, a course's knowledge check or one that was only shared, as the page of whoever takes it gets it. Notes
// its board keeps back until it is answered (imports/api/common/waiting-notes.mjs) are not sent to them: they come once this
// person has submitted an attempt that answers the board, and from then on whenever they open it. Nothing is stored for it.
//   who takes it   whoever may not edit the slate, and an editor whose page came from the course (?learn=<projectId>)
//   where          each board that somebody answers for themselves (isGraded), and every board of a slate that is a check step
//                  of its own project's course; what any other board keeps back, its page shows as soon as it is played
//   by what        this person's own answers alone. Where the chips lie on the stored slate (its author tried the quiz) says
//                  nothing: whoever only reads gets the slate as everybody starts it (start), before any other rule is asked
// No Meteor here: the stores are handed in (check-copy-meteor.js).
import { applyPlacements, revealRule } from 'slateboxjs/workshops/model'
import { revealDue } from 'slateboxjs/workshops/learn'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { isGraded, startingBoard, submittedBoard, unansweredBoard } from '../../imports/api/common/learn/check-taking.mjs'
import { waitingNotes, waitingOn } from '../../imports/api/common/waiting-notes.mjs'
import { holdsExplanations, unexplainedBoard } from '../common/quiet-boards.mjs'
import { madeOfPast, quizzesOn } from '../common/past-quizzes.mjs'
import { slateForReader } from '../common/slate-for-reader.mjs'
import { learnerOf } from './attempts.mjs'

/** Whether this attempt answers the board, as its own rule says (what a host lets one person see is never kept in one). */
function answers(workshop, attempt) {
  if (attempt?.state !== 'submitted') return false
  try {
    const board = submittedBoard(applyPlacements(workshop, attempt.placements ?? []))
    return revealDue(board, revealRule(board)?.after, false)
  } catch { return false }
}

const started = (record, start) => {
  const workshop = record?.model?.workshop, board = workshop && start(workshop)
  return board === workshop ? record : { ...record, model: { ...record.model, workshop: board } }
}
/** The slate with no question on it answered yet, graded or not: as whoever comes to it from the library starts there. */
export const asUnanswered = (slate) => asStarted(slate, unansweredBoard)

/** The slate with every check on it as a learner starts it, or the same slate when they all lie so. */
export function asStarted(slate, start = startingBoard) {
  const creative = started(slate.creative, start)
  const boards = Object.entries(slate.boards || {}).map(([id, record]) => [id, started(record, start)])
  const same = creative === slate.creative && boards.every(([id, record]) => record === slate.boards[id])
  return same ? slate : { ...slate, creative, ...(slate.boards && { boards: Object.fromEntries(boards) }) }
}

/**
 * The slate without what its quizzes say only to whoever made them, or the same slate: the reason beside a question, which the
 * grading says once an answer is in (learn.submit) and the board never does; the step before (undo), which has the chips where
 * they lay then; and the words of a note a quiz keeps back among the notes that were cards once (trades).
 */
function withoutSteps(slate) {
  const records = [slate.creative, ...Object.values(slate.boards || {})], tells = (board) => isGraded(board) || holdsExplanations(board)
  if (!records.some((record) => tells(record?.model?.workshop) || tells(record?.undo?.workshop))) return slate
  const quizzes = records.map((record) => record?.model?.workshop).filter(isGraded)
  const kept = new Set(quizzes.flatMap(waitingOn)), led = (line) => kept.has(line?.parentId) || kept.has(line?.childId)
  // (a note that was a card once is kept with its lines, beside it and in it)
  const withoutLines = (trade) => {
    const own = trade?.note?.relationships
    return { ...trade, ...(trade?.lines && { lines: trade.lines.filter((line) => !led(line)) }), ...(own?.associations?.some(led) && { note: { ...trade.note, relationships: { ...own, associations: own.associations.filter((line) => !led(line)) } } }) }
  }
  const clean = (record) => {
    const { undo, trades, ...stays } = record ?? {}, leaves = undo && (tells(stays.model?.workshop) || tells(undo.workshop))
    const reasons = holdsExplanations(stays.model?.workshop), rest = reasons ? { ...stays, model: { ...stays.model, workshop: unexplainedBoard(stays.model.workshop) } } : stays
    const said = Object.values(trades ?? {}).some((trade) => kept.has(trade?.note?.options?.id) || trade?.lines?.some(led) || trade?.note?.relationships?.associations?.some(led))
    if (!leaves && !reasons && !said) return record
    const left = Object.fromEntries(Object.entries(trades ?? {}).flatMap(([id, trade]) => (kept.has(trade?.note?.options?.id) ? [] : [[id, withoutLines(trade)]])))
    return { ...rest, ...(undo && !leaves && { undo }), ...(trades && { trades: left }) }
  }
  const creative = clean(slate.creative), boards = Object.entries(slate.boards || {}).map(([id, record]) => [id, clean(record)])
  const same = creative === slate.creative && boards.every(([id, record]) => record === slate.boards[id])
  return same ? slate : { ...slate, ...(slate.creative && { creative }), ...(slate.boards && { boards: Object.fromEntries(boards) }) }
}

// the pictures last taken of a slate, by the page of whoever edits it
const PICTURES = ['staticImage', 'staticImageTimestamp', 'staticFrameImage']
/** The slate without the pictures last taken of it while a quiz on it is graded, or was when they were taken: they show it as it lay there just then. Else the same slate. */
async function withoutPictures(slate, quizzesOf) {
  if (!PICTURES.some((key) => slate.options?.[key] !== undefined) || (!quizzesOn(slate).length && !madeOfPast(await quizzesOf(slate), slate))) return slate
  return { ...slate, options: Object.fromEntries(Object.entries(slate.options).filter(([key]) => !PICTURES.includes(key))) }
}

/**
 * driveOf(projectId) → the project with its course, whichever of its folders projectId names.
 * attempts: { mine(slateId, boardId, learner) } (attempts.mjs). principalOf(user) → who answers.
 * pictureQuizzes(slate): which quizzes stood on it when its picture was taken (common/past-quizzes.mjs).
 * canEdit: whether they may edit the slate, or a function that says so (asked only where it matters).
 */
export function createCheckCopies({ driveOf, attempts, principalOf, pictureQuizzes = async (slate) => slate.pictureQuizzes ?? [] }) {
  // the project whose course has this slate as a check step, or null
  async function courseOf(slate) {
    const drive = slate?.projectId ? await driveOf(slate.projectId) : null
    return drive?.course?.path?.some((step) => step.kind === 'check' && step.slateId === slate._id) ? drive : null
  }
  /**
   * The slate for whoever only reads it: each quiz on it as everybody starts it, every other board as it is stored. The very
   * same object when there is nothing to change. Its creative and boards have to be read with it.
   */
  const start = async (slate) => (slate ? withoutPictures(withoutSteps(asStarted(slate)), pictureQuizzes) : slate)
  /** A check step as every learner starts it, for its author too; any other slate as it is stored. Its _id and projectId have to be read with it. */
  async function startForEveryone(slate) {
    const own = slate?.projectId ? asStarted(slate) : slate
    return own === slate || !(await courseOf(slate)) ? slate : own
  }
  /** The boards that keep notes back from somebody who starts there, and the course's project where the slate is a step of one: { drive, boards: [{ id, workshop, waiting }] } */
  async function keeping(slate) {
    const waits = slate ? slateBoards(asStarted(slate)).map((board) => ({ id: board.id, workshop: board.model.workshop, waiting: waitingOn(board.model.workshop) })).filter((board) => board.waiting.length) : []
    const drive = waits.length ? await courseOf(slate) : null
    return { drive, boards: drive ? waits : waits.filter((board) => isGraded(board.workshop)) }
  }
  /** Whether the slate has a quiz, or is a check step, whose boards keep notes back from somebody who starts it. */
  const keepsNotes = async (slate) => (await keeping(slate)).boards.length > 0
  async function hiddenFrom(slate, user, { canEdit = false, learn = null } = {}) {
    if (!slate || (canEdit === true && !learn)) return null
    const { drive, boards } = await keeping(slate)
    if (!boards.length) return null
    if (!(drive && learn === drive._id) && (typeof canEdit === 'function' ? await canEdit() : canEdit)) return null
    const principal = principalOf(user), learner = principal?.userId ? learnerOf(principal) : null
    const hidden = new Set()
    for (const board of boards) {
      const mine = learner ? await attempts.mine(slate._id, board.id, learner) : [] // eslint-disable-line no-await-in-loop
      if (!mine.some((attempt) => answers(board.workshop, attempt))) for (const id of board.waiting) hidden.add(id)
    }
    return hidden.size ? hidden : null
  }
  return {
    start,
    startForEveryone,
    keepsNotes,
    /** Whether the slate is a check step of its project's course. */
    onCourse: async (slate) => Boolean(await courseOf(slate)),
    /** The slate for a read that is no page's (an agent's, a file's): whole for whoever may edit it. access: { canEdit, isOwner } */
    async forReader(slate, access = {}) {
      return access.canEdit || access.isOwner ? slate : slateForReader(await start(slate), access)
    },
    /** The ids of the notes this person still waits for, or null: the slate is theirs whole. */
    hiddenFrom,
    /** → { slate, copy }: copy is null when the slate is whole, else what the page is told of it. */
    async open(slate, user, { canEdit = false, learn = null } = {}) {
      const hidden = await hiddenFrom(slate, user, { canEdit, learn })
      if (hidden) return { slate: slateForReader(await start(slate), { hidden }), copy: { mayEdit: canEdit } }
      return { slate: canEdit ? slate : await start(slate), copy: null }
    },
  }
}
