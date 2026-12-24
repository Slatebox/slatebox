// The slate of a course's knowledge check, as a learner's page gets it. Notes its board keeps back until it is answered
// (imports/api/common/waiting-notes.mjs) are not sent to someone taking the check: they come once this learner has
// submitted an attempt that answers the board, and from then on whenever they open it. Nothing is stored for it.
//   who takes it   whoever may not edit the slate, and an editor whose page came from the course (?learn=<projectId>)
//   where          only a slate that is a check step of its own project's course; any other slate opens as it is stored
// No Meteor here: the stores are handed in (check-copy-meteor.js).
import { applyPlacements, revealRule } from 'slateboxjs/workshops/model'
import { revealDue } from 'slateboxjs/workshops/learn'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { submittedBoard } from '../../imports/api/common/learn/check-taking.mjs'
import { waitingOn } from '../../imports/api/common/waiting-notes.mjs'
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

/**
 * driveOf(projectId) → the project with its course, whichever of its folders projectId names.
 * attempts: { mine(slateId, boardId, learner) } (attempts.mjs). principalOf(user) → who answers.
 * canEdit: whether they may edit the slate, or a function that says so (asked only where it matters).
 */
export function createCheckCopies({ driveOf, attempts, principalOf }) {
  async function hiddenFrom(slate, user, { canEdit = false, learn = null } = {}) {
    if (!slate?.projectId || (canEdit === true && !learn)) return null
    const boards = slateBoards(slate).map((board) => ({ id: board.id, workshop: board.model.workshop, waiting: waitingOn(board.model.workshop) })).filter((board) => board.waiting.length)
    if (!boards.length) return null
    const drive = await driveOf(slate.projectId)
    if (!drive?.course?.path?.some((step) => step.kind === 'check' && step.slateId === slate._id)) return null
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
    /** The ids of the notes this person still waits for, or null: the slate is theirs whole. */
    hiddenFrom,
    /** → { slate, copy }: copy is null when the slate is whole, else what the page is told of it. */
    async open(slate, user, { canEdit = false, learn = null } = {}) {
      const hidden = await hiddenFrom(slate, user, { canEdit, learn })
      return hidden ? { slate: slateForReader(slate, { hidden }), copy: { mayEdit: canEdit } } : { slate, copy: null }
    },
  }
}
