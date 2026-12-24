// Where the words of the note a person writes in, or has selected, are on the screen: the note's own bar never lies over
// them (stylebar/StyleBar.jsx), and neither does the slate's call (huddle/useWordsInSight.js). Boxes are in viewport px.

/** The class of the engine's open editor. */
export const EDITOR = 'sb-inline-editor'

export const boxOf = (element) => {
  const box = element?.getClientRects?.().length ? element.getBoundingClientRect() : null
  return box && box.width > 0 && box.height > 0 ? box : null
}

/** The words in an open editor, and the line with its cursor. An empty one: the line its first word will be on. */
export function wordsBox(box, node) {
  const all = box.getBoundingClientRect()
  const scale = all.height / (box.offsetHeight || all.height)
  const size = (parseFloat(getComputedStyle(box).fontSize) || 18) * 1.3 * scale
  const range = document.createRange()
  range.selectNodeContents(box)
  const words = box.textContent.trim() ? range.getBoundingClientRect() : null
  if (!words?.height) {
    const side = { top: all.top, bottom: all.bottom - size }[node?.options?.textYAlign] ?? (all.top + all.bottom - size) / 2
    const line = { left: all.left, right: all.right, top: side, bottom: side + size }
    return { words: line, line, size }
  }
  const picked = window.getSelection()
  const cursor = picked?.rangeCount && box.contains(picked.focusNode) ? [...picked.getRangeAt(0).getClientRects()].at(-1) : null
  return { words, size, line: cursor?.height ? cursor : { left: words.left, right: words.right, top: words.bottom - size, bottom: words.bottom } }
}

/** The words of the slate's open editor, else of the note with this id. → { typing, words: a box, or null for none } */
export function noteWords(v2, id) {
  const open = v2?.element?.querySelector?.(`.${EDITOR}`)
  if (open) return { typing: true, words: wordsBox(open, v2.getNode?.(id)).words }
  const node = id ? v2?.getNode?.(id) : null
  return { typing: false, words: node?.options?.text ? boxOf(node.textElement?.node) : null }
}
