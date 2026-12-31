// Changes agents suggest to notes that stand already: each is a row of its own (NoteRows.jsx), the agent's name, what it
// suggests, and its own Keep and Discard. Which rows there are and what they say, and where a note's rows stand so that they
// cover no note and no other rows. No DOM, no engine.
const CHANGES = new Set(['update', 'remove'])
const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1 : JSON.stringify(plain(a)) === JSON.stringify(plain(b)))
const plain = (value) => (typeof value === 'string' && value.startsWith('#') ? value.toLowerCase() : value ?? null)
const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
const cut = (text, most) => { const letters = [...oneLine(text)]; return letters.length > most ? `${letters.slice(0, most - 1).join('').trimEnd()}…` : letters.join('') }

/** Which way a note goes, in words: 'left', 'up and right', or '' when it hardly moves. A small part of a slanted way isn't named. */
export function wayTo(from, to) {
  const x = (to.x ?? from.x) - from.x, y = (to.y ?? from.y) - from.y, most = Math.max(Math.abs(x), Math.abs(y))
  if (most < 1) return ''
  return [Math.abs(y) > most / 3 && (y < 0 ? 'up' : 'down'), Math.abs(x) > most / 3 && (x < 0 ? 'left' : 'right')].filter(Boolean).join(' and ')
}

/**
 * What a change does to the note as it is now, read on from its agent's name: { words, whole, fits }. whole: the same with nothing
 * cut. fits: 'yes'; 'gone', its note is no longer there; 'done', the note is like that already. note: { text, x, y, width, height,
 * … } as the canvas has it, or null.
 */
export function changeSays({ kind, changes }, note) {
  const say = (words, fits = 'yes', whole = words) => ({ words, whole, fits })
  if (!note) return say('No longer fits: the note is gone', 'gone')
  if (kind === 'remove') return say('suggests removing it')
  const keys = Object.keys(changes ?? {})
  if (keys.length && keys.every((key) => key in note && same(changes[key], note[key]))) return say('The note is like that already', 'done')
  const any = (...names) => names.some((name) => changes?.[name] !== undefined && !same(changes[name], note[name]))
  const parts = [], put = (part, whole = part) => parts.push([part, whole])
  if (any('text')) { if (oneLine(changes.text)) put(`“${cut(changes.text, 60)}”`, `“${oneLine(changes.text)}”`); else put('no words in it') }
  if (any('x', 'y')) put(`moving it ${wayTo(note, changes)}`.trim())
  if (any('width', 'height')) {
    const area = (changes.width ?? note.width) * (changes.height ?? note.height), was = note.width * note.height
    put(area > was * 1.02 ? 'making it larger' : area < was * 0.98 ? 'making it smaller' : 'another size')
  }
  if (any('backgroundColor', 'foregroundColor', 'borderColor', 'fillGradient')) put('another color')
  if (any('shape')) put('another shape')
  if (!parts.length) put('another look')
  const list = (which) => { const all = parts.map((part) => part[which]), last = all.length > 1 ? all.pop() : null; return `suggests ${all.join(', ')}${last ? ` and ${last}` : ''}` }
  return say(list(0), 'yes', list(1))
}

const TAKES_AWAY = new Set(['remove', 'unlink'])
/** What several waiting changes of one agent are, in words: '3 changes, removes 1 note'. What takes a note away is always said. */
export function countSays(items) {
  const n = items.length
  if (n === 1) return { add: 'a new note', link: 'a new line', unlink: 'removing a line', remove: 'removing a note' }[items[0].kind] ?? '1 change'
  return `${n} changes${notesGone([{ items }])}`
}
/** ', removes 2 notes' for an agent's waiting actions, or '' when no note goes. */
export const notesGone = (actions) => {
  const gone = (actions ?? []).flatMap(({ items }) => items ?? []).filter(({ kind, state }) => kind === 'remove' && state === 'pending').length
  return gone ? `, removes ${gone} ${gone === 1 ? 'note' : 'notes'}` : ''
}
/** What goes, when that is all these changes do: 'note', '2 notes', 'line', 'all' (notes and lines); null when anything else is among them. */
function goes(items) {
  if (!items.length || !items.every(({ kind }) => TAKES_AWAY.has(kind))) return null
  const n = items.length, notes = items.filter(({ kind }) => kind === 'remove').length, one = notes ? 'note' : 'line'
  return notes && notes < n ? 'all' : n > 1 ? `${n} ${one}s` : one
}
/** The words on the two buttons for these changes: nobody presses Keep and loses a note. 'all' from two changes on. */
export function buttonsFor(items) {
  const all = items.length > 1 ? ' all' : '', gone = goes(items)
  return { yes: gone ? `Remove ${gone}` : `Keep${all}`, no: `Discard${all}` }
}
/** The word on a button that never says how much it keeps (in the conversation and in 3D): 'Keep', or what it takes away. */
export const keepWord = (items) => (goes(items) ? buttonsFor(items).yes : 'Keep')
/** What a screen reader says for a button that takes something away, so that it can't be heard as turning the agent down; undefined for one that keeps. */
export function removeSays(items, name) {
  const gone = goes(items)
  return gone ? `Remove ${gone === 'all' ? 'all of it' : items.length === 1 ? `the ${gone}` : gone}, as ${name} suggests` : undefined
}

/**
 * The row whose change stands on its note, or null: the one pointed at; with one change only at a note, that one, with nobody pointing
 * (not while the note is in somebody's hand, nor over words written since the agent read it). Never over a note this person writes in.
 * inHand(nodeId): it is selected here; writes(nodeId): its words are open here.
 */
export function onItsNote({ nodeId, rows, now }, pointed, inHand = () => false, writes = () => false) {
  if (writes(nodeId)) return null
  const own = rows.find(({ itemId }) => itemId === pointed) ?? (rows.length === 1 && !inHand(nodeId) && !writtenSince(rows[0].item, now) ? rows[0] : null)
  return own?.fits === 'yes' ? own : null
}
const writtenSince = ({ changes, previous }, now) => changes?.text !== undefined && previous?.text !== undefined && now && (previous.text ?? '') !== (now.text ?? '')

/**
 * The rows, by the note they are about, in the order the changes came: [{ nodeId, text, now, rows: [{ actionId, itemId, agentId, name,
 * colorIndex, item, words, whole, fits }] }]. noteOf(id): the note as it is on the canvas, or null; fullName(action): an agent's name and
 * where it comes from, said where two agents of one name are at the same note.
 */
export function noteRows(actions, noteOf, fullName = ({ label }) => label) {
  const groups = new Map()
  for (const action of actions ?? []) for (const item of action?.items ?? []) {
    if (item?.state !== 'pending' || !CHANGES.has(item.kind) || !item.nodeId) continue
    const note = noteOf(item.nodeId) ?? null
    if (!groups.has(item.nodeId)) groups.set(item.nodeId, { nodeId: item.nodeId, text: cut(note?.text ?? item.node?.options?.text, 40), now: note, rows: [] })
    groups.get(item.nodeId).rows.push({ actionId: action.actionId, itemId: item.id, agentId: action.agentId, name: oneLine(action.label) || 'An agent', action, colorIndex: action.colorIndex, item, ...changeSays(item, note) })
  }
  for (const { rows } of groups.values()) {
    const twice = (row) => rows.some((one) => one.name === row.name && one.agentId !== row.agentId)
    for (const [row, name] of rows.filter(twice).map((one) => [one, fullName(one.action)])) row.name = name
  }
  return [...groups.values()]
}

const over = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const EDGE = 8
/** Between the rows of two notes. */
const APART = 6
/** Between a note's outline and its rows. */
export const GAP = 12
/** How far from its note rows may go to stand clear, in steps. */
const STEP = 24, STEPS = 16

/**
 * Where each note's rows stand, in the canvas's px: Map(id -> { x, y, w, h, side } or null, its note is out of sight). cards:
 * [{ id, note: its note's box or null, w, h, was: the place it had }]; taken: the boxes of the notes and of what else is drawn;
 * view: { width, height }. Under the note, else over it, else beside it; where all of that is taken, the nearest free place in
 * these four directions. With no free place in sight, where they cover least.
 */
export function placeRows(cards, taken, view) {
  const used = [...taken], out = new Map()
  const inside = (box) => box.x >= EDGE && box.y >= EDGE && box.x + box.w <= view.width - EDGE && box.y + box.h <= view.height - EDGE
  const into = (at, size, room) => Math.max(EDGE, Math.min(at, room - EDGE - size))
  let loose = EDGE + 4
  for (const { id, note, w, h, was } of cards) {
    if (!note) { const box = { x: 12, y: loose, w, h, side: 'loose' }; loose += h + EDGE; used.push(box); out.set(id, box); continue }
    if (!(over(note, { x: 0, y: 0, w: view.width, h: view.height }) > 0)) { out.set(id, null); continue }
    const at = (side, far) => {
      const off = GAP + far * STEP
      if (side === 'under') return { x: into(note.x, w, view.width), y: note.y + note.h + off, w, h, side }
      if (side === 'over') return { x: into(note.x, w, view.width), y: note.y - off - h, w, h, side }
      if (side === 'right') return { x: note.x + note.w + off, y: into(note.y, h, view.height), w, h, side }
      return { x: note.x - off - w, y: into(note.y, h, view.height), w, h, side }
    }
    const cover = (box) => used.reduce((sum, one) => sum + over(box, one), 0)
    const free = (box) => inside(box) && !cover(box)
    const near = ['under', 'over', 'right', 'left'].map((side) => at(side, 0))
    // (where they stood last, while that is still free: a view that moves a little doesn't make them jump from side to side)
    let best = was ? near.find((box) => box.side === was.side && free(box)) ?? null : null
    best ??= near.find(free) ?? null
    for (let far = 1; !best && far <= STEPS; far += 1) best = ['under', 'over', 'right', 'left'].map((side) => at(side, far)).find(free) ?? null
    if (!best) {
      const seen = near.map((box) => ({ ...box, x: into(box.x, w, view.width), y: into(box.y, h, view.height) }))
      best = seen.reduce((a, b) => (cover(b) < cover(a) ? b : a))
    }
    used.push({ x: best.x - APART, y: best.y - APART, w: best.w + APART * 2, h: best.h + APART * 2 })
    out.set(id, best)
  }
  return out
}

/** The line from a note to its rows where they had to go further off: { x, y, w, h } one px thin, or null. */
export function leadLine(note, card) {
  if (!note || !card) return null
  if (card.side === 'under' && card.y - note.y - note.h > GAP * 2) return { x: Math.min(Math.max(note.x, card.x) + 16, note.x + note.w), y: note.y + note.h, w: 0, h: card.y - note.y - note.h }
  if (card.side === 'over' && note.y - card.y - card.h > GAP * 2) return { x: Math.min(Math.max(note.x, card.x) + 16, note.x + note.w), y: card.y + card.h, w: 0, h: note.y - card.y - card.h }
  if (card.side === 'right' && card.x - note.x - note.w > GAP * 2) return { x: note.x + note.w, y: Math.max(note.y, card.y) + 14, w: card.x - note.x - note.w, h: 0 }
  if (card.side === 'left' && note.x - card.x - card.w > GAP * 2) return { x: card.x + card.w, y: Math.max(note.y, card.y) + 14, w: note.x - card.x - card.w, h: 0 }
  return null
}
