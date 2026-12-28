// The pictures' credits as a note of the slate (pure): a CC BY license asks that whoever sees the picture can see who made it, and a
// credit kept with the note (picture-credit.mjs) is seen by those who open its picture panel. One small locked note under the
// drawing, as the icon sets' credits have (vendor-icons/legend.mjs), so it is in every view, copy, presentation and
// export of the slate. Pictures that ask for no name (public domain, CC0) are not on it. Made where a drawing is laid out
// (components/ai/AIContentListener.jsx), and kept to the pictures the slate shows by whoever changes them: a person's page
// (keepPictureCredits.js) and the server's own edits (actions/slate-operations.mjs). It goes with the last picture it names.
import { applyPlanToJSON, notePos } from 'slateboxjs/operations'
import { PICTURE_CREDITS_ID, asksForName, pictureCreditOf } from './picture-credit.mjs'
import { CREDIT_NOTE_STYLE, creditSize } from './vendor-icons/legend.mjs'

export { PICTURE_CREDITS_ID }
const optionsOf = (n) => n?.options ?? n ?? {}

/** The words for the pictures these notes show, one line each, or '' where none asks for a name. In the order of
 *  the alphabet: two people's pages can hold the same notes in another order, and must not write the note over each other's. */
export function pictureCreditWords(nodes = []) {
  const lines = (nodes || []).map((n) => pictureCreditOf(optionsOf(n))).filter((credit) => credit && asksForName(credit.license))
    .map((credit) => `${credit.line} ${credit.page}`)
  return lines.length ? ['Picture credits', ...[...new Set(lines)].sort()].join('\n') : ''
}

/** The operations that bring the note in line with the pictures: made, changed and moved under the drawing, or taken away. */
export function pictureCreditOperations(nodes = []) {
  const all = (nodes || []).map(optionsOf)
  const had = all.find((o) => o.id === PICTURE_CREDITS_ID)
  const text = pictureCreditWords(all)
  const target = { ids: [PICTURE_CREDITS_ID] }
  if (!text) return had ? [{ kind: 'update_nodes', target, changes: { locked: false } }, { kind: 'delete_nodes', target }] : []
  const boxes = all.filter((o) => o.id !== PICTURE_CREDITS_ID).map((o) => ({ ...notePos(o), height: Number(o.height) || 0 })).filter((b) => Number.isFinite(b.x) && Number.isFinite(b.y))
  const size = creditSize(text)
  const x = Math.round(Math.min(...boxes.map((b) => b.x))), y = Math.round(Math.max(...boxes.map((b) => b.y + b.height)) + 40)
  if (!had) return [{ kind: 'add_nodes', count: 1, ids: [PICTURE_CREDITS_ID], shape: 'rectangle', text, x, y, ...size, style: { ...CREDIT_NOTE_STYLE, locked: true } }]
  const at = notePos(had)
  if (had.text === text && Math.round(at.x) === x && Math.round(at.y) === y) return []
  return [{ kind: 'update_nodes', target, changes: { locked: false, text, x, y, ...size } }, { kind: 'update_nodes', target, changes: { locked: true } }]
}

/** The same after an edit: nothing to do while the note says what the pictures ask for, wherever it has been put. */
export function pictureCreditFollow(nodes = []) {
  const all = (nodes || []).map(optionsOf)
  const had = all.find((o) => o.id === PICTURE_CREDITS_ID)
  return (had?.text ?? '') === pictureCreditWords(all) ? [] : pictureCreditOperations(all)
}

/** A stored slate whose note says what its pictures ask for now: the slate itself where it does already. For what writes a slate whole
 *  (a style put on, taken off or gone back from: presentationBake.mjs), as nobody's page may ever open it to bring the note along. */
export function withPictureCredits(slate) {
  const operations = pictureCreditFollow(slate?.nodes)
  return operations.length ? { ...slate, nodes: applyPlanToJSON(slate, { message: 'Named who made the pictures.', operations }, { requireMatches: true }).slate.nodes } : slate
}
