import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTheme } from '@mui/material/styles'
import confirmService from '../../common/confirm'
import { BOARDS_KEPT_OFF, BOARD_AWAY_WORDS as SAID, awayStep, boardAwayAsk, boardAwayReply, boardAwaySaid, keptAwayStep } from '../../../api/common/board-away.mjs'

const FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="dialog"], [role="alertdialog"], [role="menu"]'

/**
 * Deleting a board from this page: its menu, the Delete key with the board in focus and no note chosen, and Undo.
 *   call(method, ...args): the method on this slate; what the server tells of it meanwhile is this page's own (Canvas.jsx)
 *   off(answer) / on(answer): the page goes on without the board, or with it again
 *   current: the board the page speaks for, for the key
 * → { may(): { [boardId]: null | why not }, remove(board) → what was said, said, clear(), undo() }
 */
export default function useBoardAway({ shareId, slate, enabled, current, call, off, on }) {
  const theme = useTheme()
  const [said, setSaid] = React.useState(null) // { words, step }
  const busy = React.useRef(false)
  const now = React.useRef(null)
  now.current = { slate, call, off, on, current }
  React.useEffect(() => { setSaid(null) }, [shareId])
  // (undone by the canvas's own Undo, nothing is said to be deleted any more)
  const told = React.useCallback((words, step) => {
    const own = { ...step, undo: () => { setSaid((was) => (was?.step === own ? null : was)); return step.undo() } }
    now.current.slate()?.v2?.recordHostStep?.(own)
    setSaid({ words, step: own })
  }, [])
  const may = React.useCallback(() => Meteor.callAsync('boards.mayDelete', shareId).catch(() => ({})), [shareId])
  const remove = React.useCallback(async (board) => {
    const { boardId } = board ?? {}
    if (!boardId || busy.current) return SAID.failed
    busy.current = true
    try {
      let answer = await now.current.call('boards.delete', boardId, false)
      if (answer.asks) {
        const { title, words } = boardAwayAsk(answer.asks)
        const yes = await confirmService.show({ theme, title, message: words,
          actionItems: [{ key: 'delete', label: SAID.remove, return: true }, { key: 'keep', label: SAID.keep, return: false }] })
        if (yes !== true) return SAID.stays
        answer = await now.current.call('boards.delete', boardId, true)
      }
      const step = awayStep(answer, { call: (...args) => now.current.call(...args), off: (one) => now.current.off(one), on: (one) => now.current.on(one) })
      now.current.off(answer)
      told(boardAwaySaid(answer), step)
      return boardAwayReply(answer)
    } catch (error) {
      setSaid({ words: error?.reason || SAID.failed, step: null })
      return error?.reason || SAID.failed
    }
    finally { busy.current = false }
  }, [theme, told])
  // A deletion an agent suggested, kept on this page: said, and undone, as this person's own. (Whatever `enabled` says: while the
  // page goes from the first board to the next one it may change none, and the answer to Keep comes in just then.)
  // The event names the slate by its own id; a page opened by a link has the link's key for its address.
  React.useEffect(() => {
    const kept = ({ detail }) => {
      const slateId = detail?.shareId
      if (!slateId || (slateId !== shareId && slateId !== now.current.slate()?.shareId)) return
      for (const gone of detail.gone) {
        const step = keptAwayStep(gone, { decide: (input) => Meteor.callAsync('suggestions.decide', { shareId: slateId, ...input }), call: (...args) => now.current.call(...args), off: (one) => now.current.off(one), on: (one) => now.current.on(one) })
        told(boardAwaySaid(gone), step)
      }
    }
    window.addEventListener(BOARDS_KEPT_OFF, kept)
    return () => window.removeEventListener(BOARDS_KEPT_OFF, kept)
  }, [shareId, told])
  // The board in focus and nothing chosen on it: Delete is about the board.
  React.useEffect(() => {
    if (!enabled) return undefined
    const key = (event) => {
      if ((event.key !== 'Delete' && event.key !== 'Backspace') || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      const board = now.current.current, v2 = now.current.slate()?.v2
      if (!board?.focus || board.focusLocked || board.selection || !v2 || (v2.getSelectedNodes?.() ?? []).length || now.current.slate()?.getSelectedLine?.()) return
      const at = event.target
      if (at?.closest?.(FIELDS) || (at !== document.body && at !== document.documentElement && !v2.element?.contains(at))) return
      event.preventDefault()
      remove(board)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [enabled, remove])
  const undo = async () => {
    const { step } = said
    setSaid(null)
    const history = now.current.slate()
    // (the newest of their steps: the canvas's own Undo, so Redo has it too)
    if (history?.undoRedoState?.()?.undoLabel === step.label) { history.undo(); return }
    const done = await step.undo()
    if (done.message) setSaid({ words: done.message, step: null })
  }
  return { may, remove, said, clear: () => setSaid(null), undo }
}
