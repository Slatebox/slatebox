// The room the keyboard's answer row takes over a course's stop once Tab reaches it (CheckKeys.jsx, Round2Keys.jsx: in
// the check strip, or in a panel of its own, BoardKeys.jsx). The player frames the stop below it, so the question it
// answers can be read all the time; a long row in a short window scrolls in itself (KEYS_SCROLL), so the stop keeps
// most of the window. A pointer never opens the row: nothing moves for a stop answered by drag.
import React from 'react'

/** On whatever holds the row: at most a third of the window, scrolling; its padding keeps a focus ring whole at the edges. */
export const KEYS_SCROLL = Object.freeze({
  '& [data-check-keys]:focus-within, & [data-round2-keys]:focus-within': { maxHeight: '34dvh', overflowY: 'auto', p: 0.75, scrollPadding: '6px' },
  // the question in words over the row (asked), only while the row is open
  '& [data-keys-question]': { flexBasis: '100%', px: 0.75, pt: 0.5, fontSize: 15, fontWeight: 600, lineHeight: 1.35 },
  '&:not(:has([data-check-keys]:focus-within, [data-round2-keys]:focus-within)) [data-keys-question]': { display: 'none' },
})

/** Smaller than this on screen, a question on the slate is not read: the row says it in words of its own. */
export const QUESTION_PX = 14

/**
 * The note that asks a board's question, by the board's id (course-compile.mjs: both are parts of one station; the board
 * a learner's page gets doesn't name it). An id cut to 64 characters (course-layout.mjs noteId) keeps one character less
 * before its fingerprint, as `__prompt` is one longer than `__board`.
 */
export const promptOf = (boardId) => {
  const id = String(boardId)
  return (id.length === 64 ? id.replace(/^(.{48}).(-[0-9a-z]{7}__board)$/, '$1$2') : id).replace(/__board$/, '__prompt')
}

/** The notes an answer is read from: the board's question, and its explanation where it has one. */
export const answerNotes = (board) => [promptOf(board.id), board.reveal?.note].filter(Boolean)

/** How large the words of note `id` are drawn on screen, in px (null: not drawn). */
export function wordsOnScreen(root, id) {
  const words = id ? root?.querySelector(`g[data-node-id="${id}"] text`) : null
  if (!words) return null
  return Number.parseFloat(getComputedStyle(words.querySelector('tspan') || words).fontSize) * (words.getScreenCTM()?.a || 0)
}

/** Tells `onKeys` the height of what `ref` holds while the row in it has the focus, 0 when it has not. */
export function useKeysHeight(ref, onKeys, shown) {
  React.useEffect(() => {
    const el = ref.current
    if (!onKeys || !shown || !el || typeof ResizeObserver === 'undefined') return undefined
    const report = () => onKeys(el.querySelector('[data-check-keys]:focus-within, [data-round2-keys]:focus-within') ? Math.ceil(el.getBoundingClientRect().height) : 0)
    const watch = new ResizeObserver(report)
    watch.observe(el)
    return () => { watch.disconnect(); onKeys(0) }
  }, [onKeys, shown])
}
