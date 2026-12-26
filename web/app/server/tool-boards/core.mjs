// The boards Slatebox made for a person whose cards come from somewhere (tool-boards.mjs): what the card beside them does.
//   examples(principal, { shareId, boardId?, keep })   the agent's example cards cleared, or kept and not spoken of again
// The slate's owner only. No Meteor: meteor.js wires the real dependencies, the tests use stand-ins.
import { boardSaveWrite, slateAsBoard } from '../../imports/api/common/slate-boards.mjs'
import { withoutExamples } from './board.mjs'

const fail = (status, code, message) => Object.assign(new Error(message), { status, code })
const gone = () => fail(404, 'not_found', 'This slate is unavailable.')

/** deps: { resolveSlateForUser(shareId, userId) → { slate, canEdit } | null, saveCore } */
export function createToolBoards(deps) {
  async function owned(principal, shareId) {
    if (!principal?.userId || typeof shareId !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(shareId)) throw gone()
    const access = await deps.resolveSlateForUser(shareId, principal.userId)
    if (!access?.canEdit || access.slate?.userId !== principal.userId) throw gone()
    return access.slate
  }

  // One board's cards and what the slate says of them, in one write, made on the slate as it stands at the save.
  const save = (principal, slate, change) => deps.saveCore.save({
    slateId: slate._id, actor: principal, source: 'workshop', conditions: { userId: principal.userId },
    build(current) {
      const set = {}, inc = {}
      for (const [boardId, source] of Object.entries(current.options?.boardSource ?? {})) {
        const next = change(source, boardId, slateAsBoard(current, boardId))
        if (!next) continue
        set['options.boardSource.' + boardId] = next.source
        if (!next.workshop) continue
        const board = slateAsBoard(current, boardId)
        const write = boardSaveWrite(board, current, { model: { ...board.creative.model, workshop: next.workshop }, revision: board.creative.revision })
        Object.assign(set, write.set)
        Object.assign(inc, write.inc)
      }
      return Object.keys(set).length ? { set, inc } : null
    },
  })

  async function examples(principal, { shareId, keep = false } = {}) {
    const slate = await owned(principal, shareId)
    await save(principal, slate, (source, _boardId, board) => {
      if (source?.from !== 'examples') return null
      const workshop = board?.creative?.model?.workshop
      return { source: null, ...(keep !== true && workshop && { workshop: withoutExamples(workshop, source) }) }
    })
    return { cleared: keep !== true }
  }

  return { examples }
}
