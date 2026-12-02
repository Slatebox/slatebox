// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a board holds (the engine's workshop rules: slateboxjs src/workshops/edits.ts and model.ts
// label()): a lane's or card's label is 1 to 80 characters of plain text with no < or >, and a board
// is named by add_component's topic, 1 to 100 characters. A longer or marked-up label is refused
// (409 edit_refused), and a run that keeps sending one fails until the recipe pauses, so every
// recipe's board words go through boardText. Browser-safe, imports nothing.

export const BOARD_TEXT = Object.freeze({ label: 80, title: 100 })

// Control characters and the bidirectional overrides (as _shared/text.mjs plain).
const UNSAFE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]/g

/** Words a board takes: one line, < and > as ‹ ›, at most max characters (cut at a word, with an ellipsis), never empty. */
export function boardText(raw, max = BOARD_TEXT.label) {
  const text = String(raw ?? '').replace(UNSAFE, '').replace(/</g, '‹').replace(/>/g, '›').replace(/\s+/g, ' ').trim()
  if (!text) return '…'
  if (text.length <= max) return text
  return (text.slice(0, Math.max(0, max - 1)).replace(/\s+\S*$/, '').trimEnd() || text.slice(0, max - 1)) + '…'
}
