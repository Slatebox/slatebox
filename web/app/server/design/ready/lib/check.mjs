import { contrast, mix } from './theme.mjs'
import { behind } from '../../measure.mjs'
import { layWords, smallestWords, wordArea } from 'slateboxjs/design/content'
import { noteFont } from '../../../common/note-fonts.mjs'
import { beside, between } from './letters.mjs'
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** The notes as the operations a save makes: a real page of the studio, its parts with their names and their places. */
export function opsOf(notes, page, { name = 'Page', prefix = '' } = {}) {
  // (a card for a pocket keeps an eighth of an inch free, as the studio's own business cards do)
  const mm = page.unit === 'mm', small = Math.min(page.w, page.h) <= (mm ? 70 : 2.75)
  const size = page.unit === 'px' ? { unit: 'px', w: page.width, h: page.height } : { unit: page.unit, w: page.w, h: page.h, bleed: mm ? 3 : 0.125, margin: small ? (mm ? 4 : 0.125) : mm ? 6 : 0.25 }
  return notes.map((n) => ({ kind: 'add_nodes', count: 1, ids: [prefix + n.id], shape: n.shape ?? 'rectangle', text: n.text ?? '', x: n.x, y: n.y, width: n.w, height: n.h,
    style: { borderWidth: 0, ...(n.words && { backgroundColor: 'transparent' }), ...n.style, groupId: `${prefix}page-group`, ...(n.page ? { role: 'background', page: { ...size, name: name.slice(0, 40) } } : { role: n.words ? 'body' : 'art', design: { page: `${prefix}page`, part: String(n.part).slice(0, 40), ...(n.words && { fit: 'shrink' }), ...(n.sample && { slot: 'words' }), ...(n.slot && { slot: n.slot }) } }) } }))
}
// what a reader looks for from across a room, or at arm's length on a card: as small as these may be, and no smaller. On paper in
// units of 1/96 inch on a letter page (a poster's grow with it), on a screen in its own points.
const SPECKS = 0.12
const CALLS = new Set(['day', 'time', 'place', 'when', 'where', 'phone', 'reach', 'rsvp'])
const LEAST = { event: { paper: 18, screen: 38 }, invite: { paper: 20, screen: 32 }, post: { paper: 18, screen: 32 } }
/** The lines of a page whose letters touch, or stand closer than a hair: [[id, id]]. */
export function touching(words) {
  const rows = words.flatMap((n) => (n.rows ?? []).map((row, i) => ({ ...row, id: n.id, i, top: row.y + row.ink.high * row.size, foot: row.y + row.ink.low * row.size }))).sort((a, b) => a.top - b.top), out = []
  rows.forEach((a, i) => { for (const b of rows.slice(i + 1)) { if (b.top > a.foot + a.size * 0.03) break; if (beside(a, b)) continue; const [up, low] = a.y <= b.y ? [a, b] : [b, a]; if (between(up, low) < Math.min(up.size, low.size) * 0.02) out.push([up.id, low.id]) } })
  return out
}
/** Whether something is drawn over some letters: a note that comes later and lies on them. */
export const over = (notes, n, at) => notes.slice(at + 1).find((one) => !one.words && one.shape !== 'line' && n.letters.some((box) => meet(box, one)))
/** The largest field of a page with nothing on it, as shares of its width and height: { w, h, y } (y: where it begins), from its picture without words and the words' own places. */
export function emptyField(bare, words, page, [cols, rows] = [34, 44]) {
  const scale = bare.width / page.width, cw = page.width / cols, ch = page.height / rows, still = []
  for (let r = 0; r < rows; r += 1) for (let q = 0; q < cols; q += 1) {
    const box = { x: q * cw, y: r * ch, w: cw, h: ch }, groups = behind(bare, box, scale), taken = words.some((n) => (n.rows ?? []).some((row) => meet(box, { x: n.ink.x, y: row.y + row.ink.high * row.size, w: n.ink.w, h: (row.ink.low - row.ink.high) * row.size })))
    still.push(!taken && groups[0].share > 0.985)
  }
  let best = { w: 0, h: 0, y: 0 }
  const run = Array(cols).fill(0)
  for (let r = 0; r < rows; r += 1) {
    for (let q = 0; q < cols; q += 1) run[q] = still[r * cols + q] ? run[q] + 1 : 0
    for (let q = 0; q < cols; q += 1) { let high = Infinity; for (let k = q; k < cols && run[k]; k += 1) { high = Math.min(high, run[k]); if (high * (k - q + 1) > best.h * rows * best.w * cols + 1e-6) best = { w: (k - q + 1) / cols, h: high / rows, y: (r - high + 1) / rows, x: q / cols } } }
  }
  return best
}
/** Something of another color that runs through a line of words without being their ground: a snowflake on an M, a fold between two lines. share of its letters' boxes. */
export function speckled(bare, n, page) {
  const scale = bare.width / page.width
  let most = 0
  for (const box of n.letters) {
    const groups = behind(bare, { x: box.x - box.w * 0.1, y: box.y - box.h * 0.1, w: box.w * 1.2, h: box.h * 1.2 }, scale), ground = groups[0]
    const off = groups.slice(1).filter((g) => contrast(hex(g.rgb), hex(ground.rgb)) > 2).reduce((sum, g) => sum + g.share, 0)
    if (off > 0.02 && off < 0.35) most += 1
  }
  return most / Math.max(1, n.letters.length)
}
/** What only says what goes there stands lighter than what they said, on a dark band and in a loud color too: { id: its color }. A
 *  template that has set one of its quieter colors there already is left alone. */
export function paler({ notes }, c, page, bare) {
  const out = {}, own = new Set(['soft', 'quiet', 'onBandQuiet'].map((name) => c.color[name]))
  for (const n of bare ? notes : []) {
    const full = n.style.foregroundColor
    if (!n.words || !n.sample || own.has(full)) continue
    const grounds = behind(bare, n.ink, bare.width / page.width).filter((g) => g.share > 0.03).map((g) => hex(g.rgb)), need = n.size >= 24 ? 3.4 : 4.8, reads = (color) => grounds.every((ground) => contrast(color, ground) >= need)
    if (!grounds.length) continue
    // (what checkOf asks and a little more, by the same sizes: a paler color must never cost the page its place)
    // (toward what is behind it, as far as it can still be read; a color that has no room for that gives way to a quiet one)
    const next = [0.45, 0.4, 0.35, 0.3, 0.25, 0.2].map((k) => mix(full, grounds[0], k)).find(reads) ?? [...own].filter((color) => color && reads(color)).sort((a, b) => contrast(a, grounds[0]) - contrast(b, grounds[0]))[0]
    if (next) out[n.id] = next
  }
  return out
}
/** The same, set on a laid sheet and on its notes as they are saved (opsOf). */
export function paled(sheet, notes, { c, page }, bare) {
  const pale = paler(sheet, c, page, bare)
  sheet.notes.forEach((note, i) => { if (pale[note.id]) { note.style = { ...note.style, foregroundColor: pale[note.id] }; notes[i].style.foregroundColor = pale[note.id] } })
}
const meet = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5
/** What is wrong with a filled page: words that shrink on the canvas, meet, leave the page's margins, are too small or cannot be read. */
export function checkOf({ notes }, c, page, bare, { kind = null, ask = null, form = false, theirs = false, family = null, list = false } = {}) {
  const words = notes.filter((n) => n.words), faults = [], edge = page.unit === 'px' ? page.width * 0.05 : 24 * c.u, least = page.unit === 'px' ? 24 : 10.6
  // (a note with no place to stand is on nobody's page)
  for (const n of notes) if (![n.x, n.y, n.w, n.h].every(Number.isFinite)) faults.push(`${n.id}: has no place on the page`)
  // (a color by a name the page does not have would be saved as that name, and shown black)
  for (const n of notes) for (const key of ['foregroundColor', 'backgroundColor']) if (n.style?.[key] !== undefined && !/^(?:#[\da-f]{6}(?:[\da-f]{2})?|transparent)$/i.test(n.style[key])) faults.push(`${n.id}: ${n.style[key]} is no color`)
  for (const n of words) {
    const f = { family: n.style.fontFamily, weight: n.style.fontWeight, italic: n.style.fontStyle === 'italic' }, font = noteFont(f), sp = n.style.letterSpacing || 0
    const measure = (text, _, size) => { const parts = text.split(' '); return (parts.reduce((s, w) => s + (w ? font.width(w, Boolean(sp)) : 0), 0) + font.space * (parts.length - 1) + sp * [...text].length) * size }
    const o = { text: n.text, width: n.w, height: n.h, shape: 'rectangle', textFit: 'shrink', ...n.style }, laid = layWords(o, measure, 0, wordArea(o))
    if (laid.size < n.size - 0.01) faults.push(`${n.id}: the canvas would set it at ${laid.size.toFixed(1)}, not ${n.size}`)
    if (font.lacks(n.text.replace(/\s+/g, ' ')).length) faults.push(`${n.id}: letters its font lacks`)
    if (n.ink.x < edge || n.ink.y < edge * 0.8 || n.ink.x + n.ink.w > page.width - edge || n.ink.y + n.ink.h > page.height - edge * 0.5) faults.push(`${n.id}: near the edge`)
    // (what hangs under its last line counts, too: the tail of a "y")
    else if (n.rows?.length && n.rows.at(-1).y + n.rows.at(-1).ink.low * n.size > page.height - edge * 0.12) faults.push(`${n.id}: its letters hang over the foot of the page`)
    if (n.size < least) faults.push(`${n.id}: ${n.size} is small`)
    if (!bare) continue
    const groups = behind(bare, n.ink, bare.width / page.width), worst = Math.min(...groups.filter((g) => g.share > 0.03).map((g) => contrast(n.style.foregroundColor, hex(g.rgb))))
    // a letter that lies on something of nearly its own color, though the line as a whole reads well
    const like = (box) => behind(bare, box, bare.width / page.width).filter((g) => contrast(n.style.foregroundColor, hex(g.rgb)) < (n.size >= 24 ? 3 : 4.5)).reduce((s, g) => s + g.share, 0)
    const parts = (b) => (n.size < 24 ? [b] : [0, 1, 2, 3, 4, 5].map((i) => ({ x: b.x + ((i % 2) * b.w) / 2, y: b.y + (Math.floor(i / 2) * b.h) / 3, w: b.w / 2, h: b.h / 3 })))
    const lost = n.letters.filter((box) => parts(box).some((part) => like(part) > (n.size < 24 ? 0.25 : 0.4)))
    if (lost.length) faults.push(`${n.id}: ${lost.length} letters lie on their own color`)
    if (worst < (n.size >= 24 ? 3 : 4.5)) faults.push(`${n.id}: contrast ${worst.toFixed(1)}`)
  }
  // letters that touch the line above or below, a drawing over words, snow or a fold behind them, and what has to be read from afar
  for (const [a, b] of touching(words)) faults.push(a === b ? `${a}: its lines touch` : `${a} touches ${b}`)
  notes.forEach((n, i) => { const top = n.words && over(notes, n, i); if (top) faults.push(`${n.id}: under ${top.id}`) })
  if (bare) for (const n of words) if (speckled(bare, n, page) > SPECKS) faults.push(`${n.id}: something lies on its ground`)
  const call = LEAST[family]?.[page.unit === 'px' ? 'screen' : 'paper'] * (page.unit === 'px' ? page.width / 1080 : c.u)
  if (call) for (const n of words) if ((CALLS.has(n.id) || (family === 'post' && /^fact\d$/.test(n.id))) && n.size < call * (n.id === 'reach' || n.id === 'rsvp' ? 0.78 : 1)) faults.push(`${n.id}: ${n.size} is small to read`)
  // the page itself: a picture, no empty field, nothing past its edge, the kind and the request never read on it
  const say = (t) => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), named = say(kind), asked = ask ? say(ask) : ''
  if (!notes.some((n) => n.art || n.slot === 'picture')) faults.push('no picture')
  for (const n of words) { const own = say(n.text); if (own && (own === named || (asked.length > 8 && own.includes(asked)))) faults.push(`${n.id}: says the ${own === named ? 'kind' : 'request'}`) }
  for (const n of notes) if (n.x < -0.6 || n.y < -0.6 || n.x + n.w > page.width + (n.words ? 8 : 0.6) || n.y + n.h > page.height + (n.words ? 8 : 0.6)) faults.push(`${n.id}: past the page's edge`)
  const full = notes.filter((n) => !n.page).map((n) => (n.words ? [n.ink.y, n.ink.y + n.ink.h] : [n.y, n.y + n.h])).sort((a, b) => a[0] - b[0])
  let end = 0, hole = 0
  // (a short resume of theirs begins at the top, and what is free is at its foot)
  for (const [a, b] of [...full, ...(theirs ? [] : [[page.height, page.height]])]) { hole = Math.max(hole, a - end); end = Math.max(end, b) }
  if (hole > page.height * 0.14) faults.push(`empty over ${Math.round((hole / page.height) * 100)} hundredths of the page`)
  const letters = (list) => list.reduce((sum, n) => sum + n.text.length, 0), ours = letters(words.filter((n) => n.sample)) / Math.max(1, letters(words))
  // (a page of many words: a quarter of them; a page of few: four parts, and never the title)
  const few = letters(words) < 320, own = list ? words.filter((n) => !/^(?:section|item|i|s)\d/.test(n.id)) : words, count = new Set(own.filter((n) => n.sample).map((n) => n.text)).size + (own.length < words.length) // ("Name of the dish" in four rows is one thing to fill in)
  // (a resume whose person has told nothing of their work is a form by its nature: what goes where, each thing asked for once, and no life made up for them)
  if (form) { if (count > 14) faults.push(`${count} parts are samples`) } else if (few || list ? count > 4 || words.some((n) => n.sample && n.id === 'title') : ours > 0.25) faults.push(few || list ? `${count} parts are samples` : `samples are ${Math.round(ours * 100)} hundredths of the words`)
  words.forEach((a, i) => words.slice(i + 1).forEach((b) => { if (meet(a.ink, b.ink)) faults.push(`${a.id} meets ${b.id}`) }))
  return faults
}
