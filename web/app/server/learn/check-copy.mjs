// The slate of a course's knowledge check, as a learner's page gets it. Notes its board keeps back until it is answered
// (imports/api/common/waiting-notes.mjs) are not sent to someone taking the check: they come once this learner has
// submitted an attempt that answers the board, and from then on whenever they open it. Nothing is stored for it.
//   who takes it   whoever may not edit the slate, and an editor whose page came from the course (?learn=<projectId>)
//   where          only a slate that is a check step of its own project's course; any other slate opens as it is stored
//   by what        this learner's own answers alone. Where the chips lie on the stored slate (its author tried the check) says
//                  nothing: whoever only reads gets the slate as every learner starts it (start), before any other rule is asked
// No Meteor here: the stores are handed in (check-copy-meteor.js).
import { applyPlacements, revealRule } from 'slateboxjs/workshops/model'
import { revealDue } from 'slateboxjs/workshops/learn'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { startingBoard, submittedBoard, unansweredBoard } from '../../imports/api/common/learn/check-taking.mjs'
import { waitingNotes, waitingOn } from '../../imports/api/common/waiting-notes.mjs'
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
 * driveOf(projectId) → the project with its course, whichever of its folders projectId names.
 * attempts: { mine(slateId, boardId, learner) } (attempts.mjs). principalOf(user) → who answers.
 * canEdit: whether they may edit the slate, or a function that says so (asked only where it matters).
 */
export function createCheckCopies({ driveOf, attempts, principalOf }) {
  // the project whose course has this slate as a check step, or null
  async function courseOf(slate) {
    const drive = slate?.projectId ? await driveOf(slate.projectId) : null
    return drive?.course?.path?.some((step) => step.kind === 'check' && step.slateId === slate._id) ? drive : null
  }
  /**
   * The slate for whoever only reads it: on a check step as every learner starts it, any other as it is stored. The very same
   * object when there is nothing to change. Its _id, projectId, creative and boards have to be read with it.
   */
  async function start(slate) {
    const own = slate?.projectId ? asStarted(slate) : slate
    return own === slate || !(await courseOf(slate)) ? slate : own
  }
  /** Whether the slate is a check step whose boards keep notes back from a learner who starts it. */
  const keepsNotes = async (slate) => Boolean(slate?.projectId && waitingNotes(asStarted(slate)).size && await courseOf(slate))
  async function hiddenFrom(slate, user, { canEdit = false, learn = null } = {}) {
    if (!slate?.projectId || (canEdit === true && !learn)) return null
    const boards = slateBoards(asStarted(slate)).map((board) => ({ id: board.id, workshop: board.model.workshop, waiting: waitingOn(board.model.workshop) })).filter((board) => board.waiting.length)
    if (!boards.length) return null
    const drive = await courseOf(slate)
    if (!drive) return null
    if (learn !== drive._id && (typeof canEdit === 'function' ? await canEdit() : canEdit)) return null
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
    keepsNotes,
    /** The slate for a read that is no page's (an agent's, a file's): whole for whoever may edit it. access: { canEdit, isOwner } */
    async forReader(slate, access = {}) {
      return access.canEdit || access.isOwner ? slate : slateForReader(await start(slate), access)
    },
    /** The ids of the notes this person still waits for, or null: the slate is theirs whole. */
    hiddenFrom,
    /** → { slate, copy }: copy is null when the slate is whole, else what the page is told of it. */
    async open(slate, user, { canEdit = false, learn = null } = {}) {
      const hidden = await hiddenFrom(slate, user, { canEdit, learn })
      if (hidden) return { slate: slateForReader(asStarted(slate), { hidden }), copy: { mayEdit: canEdit } }
      return { slate: canEdit ? slate : await start(slate), copy: null }
    },
  }
}
