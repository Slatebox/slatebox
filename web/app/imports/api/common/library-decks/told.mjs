// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A catalog deck told one thing at a time. The deck's cards were drawn to be read on the slate, up to 150 words on one; as a
// presentation nobody could read them before the camera went on. Its slate keeps every card; under them stands the telling:
// a place for each step, with few large words, a drawing, a number. One place is laid out twice: two columns side by side
// on a wide screen, the same columns one under the other on a phone.
//
//   const b = board({ paper, ink, muted, display, displayWeight, body, mono })      the look
//     b.t(words, size, look)          words; a line is broken where it is full. look: w, face, weight, color, italic, upper, ax, gap
//     b.card(blocks, look)            blocks on a filled card. look: fill, line, border, pad, w, h, shape
//     b.icon(key, size, color, look)  an icon of the kit
//     b.shape(shape, w, h, look)      one of the engine's shapes, or an outline { name, d }
//     b.row(blocks, look)             blocks side by side, on a phone too. look: gap, ay ('top' | 'middle')
//     b.over(blocks)                  blocks on top of each other, the first one under the rest; look x, y on each
//     b.space(h)
//   Any block may have beat: 2 (it comes with the place's second step) and name (its notes' ids, else counted).
//     b.place(id, { l: [blocks], r: [blocks], side, mid, gap, turn, steps: [{ id, move, reason, kicker, say, fill, roll, ms }] })
//     b.close(id, thought, source, { id, move, face, weight })   the last place: a closing thought, its source small under it
//   b.at(x, y): where the telling begins on the slate. → b.ops, b.steps (deck steps, with their notes, wide and on a phone)
//
//   build: told(() => ENTRY, () => [b, order])   order: ids of the board's steps, or { id, show, focus, tall, ... } a step on the deck's own cards
//
// Used where 3D is on, like a deck's scene (scene.mjs): a server with it off keeps what it has published.
import { solidsHere } from '../solids/flag.mjs'
import { lineWidth } from '../library-talks/type.mjs'
import { buildDeck, creditsOf, deckOf, drawnOf, drawSlate, icon as iconNote, line, note } from './kit.mjs'
import { timed } from './reading.mjs'

const COLUMN = 1000, BETWEEN = 110, LINE = 1.2, PITCH = { x: 2700, y: 1900 }
const ROOM = 1.05 // a browser sets some letters a little wider than they are measured

/** Words broken into lines of at most `width`. */
export function wrap(text, face, weight, size, width) {
  return String(text).split('\n').flatMap((part) => {
    const rows = []
    for (const word of part.split(' ')) {
      const longer = rows.length ? `${rows[rows.length - 1]} ${word}` : word
      if (rows.length && lineWidth(longer, face, weight, size) * ROOM <= width) rows[rows.length - 1] = longer
      else rows.push(word)
    }
    return rows
  })
}

export function board({ paper, ink = '#111111', muted = ink, display = 'Manrope', displayWeight = 800, body = 'Inter', mono = 'IBM Plex Mono' }) {
  const ops = [], steps = [], places = new Map()
  let origin = { x: 0, y: 0 }, count = 0, turn = 0
  const b = {
    ops, steps, paper,
    at(x, y) { origin = { x, y }; return b },
    t(words, size, { w = COLUMN, face = size >= 80 ? display : body, weight = face === display ? displayWeight : 400, color = ink, upper = false, gap = Math.round(size * 0.45), tall = size >= 100 ? 1.06 : LINE, ax = 'left', on = paper, ...look } = {}) {
      const said = upper ? String(words).toUpperCase() : String(words), rows = wrap(said, face, weight, size * (upper && face === mono ? 1.1 : 1), w), height = Math.round(rows.length * size * tall + size * 0.3)
      return { w, h: height, gap, ...look, put: (id, x, y) => [note(id, rows.join('\n'), { x, y, width: w + 24, height }, { backgroundColor: on, opacity: 0, foregroundColor: color, fontFamily: face, fontWeight: weight, fontSize: size, lineHeight: tall, textXAlign: ax, textYAlign: 'top', ...(look.italic && { fontStyle: 'italic' }), ...(upper && face === mono && { letterSpacing: 0.1 }) })] }
    },
    small: (words, look = {}) => b.t(words, 44, { face: mono, weight: 400, color: muted, upper: true, gap: 30, ...look }),
    card(blocks, { fill = '#ffffff', line: edge, border = 0, pad = 56, w = COLUMN, h = 0, shape = 'roundedrectangle', gap = 36, ...look } = {}) {
      const inside = blocks.reduce((sum, one, i) => sum + one.h + (i < blocks.length - 1 ? one.gap ?? 20 : 0), 0), height = Math.max(h, inside + pad * 1.7)
      return { w, h: height, gap, ...look, put: (id, x, y) => {
        const out = [note(id, '', { x, y, width: w, height }, { backgroundColor: fill, ...(border && { borderColor: edge, borderWidth: border }) }, shape)]
        let top = y + (height - inside) / 2
        blocks.forEach((one, i) => { out.push(...one.put(`${id}-${i + 1}`, x + pad + (one.dx || 0), top)); top += one.h + (one.gap ?? 20) })
        return out
      } }
    },
    icon(key, size, color, look = {}) { const [op] = [iconNote('x', key, { x: 0, y: 0 }, { size, color })]; return { w: op.width, h: op.height, gap: 40, ...look, put: (id, x, y) => [iconNote(id, key, { x, y }, { size, color })] } },
    shape: (shape, w, h, { fill = ink, gap = 36, words = '', style = {}, ...look } = {}) => ({ w, h, gap, ...look, put: (id, x, y) => [note(id, words, { x, y, width: w, height: h }, { backgroundColor: fill, ...style }, shape)] }),
    space: (h) => ({ w: 0, h: 0, gap: h, put: () => [] }),
    row(blocks, { gap: between = 40, ay = 'middle', after = 36, ...look } = {}) {
      const h = Math.max(...blocks.map((one) => one.h)), w = blocks.reduce((sum, one) => sum + one.w, 0) + between * (blocks.length - 1)
      return { w, h, gap: after, ...look, put: (id, x, y) => { let left = x; return blocks.flatMap((one, i) => { const made = one.put(`${id}-${i + 1}`, left, y + (ay === 'middle' ? (h - one.h) / 2 : 0)); left += one.w + between; return made }) } }
    },
    over(blocks, { w = Math.max(...blocks.map((one) => (one.x || 0) + one.w)), h = Math.max(...blocks.map((one) => (one.y || 0) + one.h)), gap = 36, ...look } = {}) {
      return { w, h, gap, ...look, put: (id, x, y) => blocks.flatMap((one, i) => one.put(`${id}-${i + 1}`, x + (one.x || 0), y + (one.y || 0))) }
    },
    line(from, to, look) { ops.push(line(from, to, look)); return b },
    /** One place and its steps. side 'r': the words' column on the right. mid: columns lie on one middle line. */
    place(id, { l = [], r = [], side = 'l', gap = BETWEEN, x, y, steps: beats = [{}], tallFirst = 'l', fill = 0.94 }) {
      const col = Math.max(COLUMN * 0.2, ...l.map((one) => one.w)), other = r.length ? Math.max(...r.map((one) => one.w)) : 0
      const high = (list) => list.reduce((sum, one, i) => sum + one.h + (i < list.length - 1 ? one.gap ?? 36 : 0), 0)
      const [cell, row] = [turn % 4, Math.floor(turn / 4)]
      turn += 1
      const X = x ?? origin.x + (row % 2 ? 3 - cell : cell) * PITCH.x, Y = y ?? origin.y + row * PITCH.y + (cell % 2) * 420
      const tall = Math.max(high(l), high(r)), left = side === 'r' && r.length ? X + other + gap : X, right = side === 'r' ? X : X + col + gap
      const phone = (tallFirst === 'r' ? [...r, ...l] : [...l, ...r]), wide = Math.max(...phone.map((one) => one.w)), at = {}, made = []
      const lay = (list, x0, top) => { for (const one of list) { const own = one.name || `${id}-${(count += 1)}`, put = one.put(own, x0, top); made.push({ one, notes: put, flat: { x: x0, y: top } }); ops.push(...put); top += one.h + (one.gap ?? 36) } }
      lay(l, left, Y + (tall - high(l)) / 2)
      lay(r, right, Y + (tall - high(r)) / 2)
      let top = Y
      for (const one of phone) {
        const it = made.find((each) => each.one === one)
        it.upright = { x: X + (one.centered ? (wide - one.w) / 2 : 0), y: top }
        for (const n of it.notes) at[n.ids[0]] = { x: Math.round(n.x + it.upright.x - it.flat.x), y: Math.round(n.y + top - it.flat.y) }
        top += one.h + (one.gap ?? 36)
      }
      const boxOf = (list, how) => {
        const all = list.filter(({ one }) => one.h), x0 = Math.min(...all.map((it) => it[how].x)), y0 = Math.min(...all.map((it) => it[how].y))
        return { x: x0, y: y0, width: Math.max(...all.map((it) => it[how].x + it.one.w)) - x0, height: Math.max(...all.map((it) => it[how].y + it.one.h)) - y0 }
      }
      beats.forEach((beat, k) => {
        const seen = made.filter(({ one }) => (one.beat || 1) <= k + 1 && (one.until || 99) > k), about = beat.only ? seen.filter(({ one }) => beat.only.includes(one.beat || 1)) : seen
        const show = (beat.alone ? about : seen).flatMap(({ notes }) => notes.map((n) => n.ids[0]))
        const step = { id: beat.id || (k ? `${id}-${k + 1}` : id), move: beat.move || (k ? 'hold' : 'pan'), reason: beat.reason || 'follow', kicker: beat.kicker || '', narrative: beat.say || '', roll: beat.roll || 0, ms: beat.ms || 0, fill: beat.fill ?? fill, box: boxOf(about, 'flat'), show, tall: { box: boxOf(about, 'upright'), at: Object.fromEntries(show.map((n) => [n, at[n]])) } }
        steps.push(step)
        places.set(step.id, step)
      })
      return b
    },
    /** The last place: the thought to leave with, large, and small under it where it all comes from. Never a page of sources alone. */
    close(id, thought, source, { id: step = id, move = 'pull', size = 170, ...look } = {}) {
      return b.place(id, { l: [b.t(thought, size, { ...look, gap: 110 }), b.t(source, 40, { color: muted })], steps: [{ id: step, move, reason: 'arrive', fill: 0.74, kicker: 'To take away', say: thought }] })
    },
    stepOf: (id) => places.get(id),
  }
  return b
}

const grown = ({ x, y, width, height }, pad) => ({ x: Math.round(x - pad), y: Math.round(y - pad), width: Math.round(width + 2 * pad), height: Math.round(height + 2 * pad) })
const PHONE_SHAPE = 640 / 366

/** A board's step as a deck's: its own notes and no others, framed for a wide screen and for a phone. */
export function toldStep(step, { all, credits = [] }) {
  const show = new Set(step.show), box = grown(step.box, 20), tall = grown(step.tall.box, 22)
  // a short piece stands in the middle of a phone, a wide one is never made smaller for its height
  const height = Math.max(tall.height, Math.min(tall.height, tall.width * PHONE_SHAPE))
  return {
    id: step.id, layout: 'group', move: step.move, reason: step.reason, box, lit: 'all', own: [], hide: all.filter((id) => !show.has(id)),
    camera: { fill: step.fill, roll: step.roll }, reveal: 'fade', duration: step.ms, kicker: step.kicker, narrative: step.narrative, nodeIds: step.show,
    phone: { box: { ...tall, height }, fill: 0.97, place: step.tall.at }, ...(credits.length && { credits }),
  }
}

/** The deck with its telling: { slate, deck }. order: a board's step by its id, or a step on the deck's own cards. */
export function toldDeck(entry, [b, order], apply) {
  const kept = entry.ops(), names = new Set(kept.flatMap((op) => (op.kind === 'add_nodes' ? op.ids : [])))
  for (const op of b.ops) if (op.kind === 'add_nodes' && names.has(op.ids[0])) throw new Error(`${entry.slug}: two notes are called ${op.ids[0]}`)
  const slate = drawSlate({ ...entry, ops: () => [...kept, ...b.ops] }, apply), all = slate.nodes.map(({ options }) => String(options.id)), texts = new Map(slate.nodes.map(({ options }) => [String(options.id), options.text]))
  const steps = order.map((one) => (typeof one === 'string' ? toldStep(b.stepOf(one) ?? (() => { throw new Error(`${entry.slug}: no step ${one}`) })(), { all }) : ownStep(entry, slate, one, all)))
  // whose icons there are is said once, on the last step, which has room for it
  const used = [...new Set(Object.values(creditsOf([...kept, ...b.ops])).filter(Boolean))].slice(0, 6)
  if (used.length) steps[steps.length - 1].credits = used
  return { slate, deck: { ...deckOf({ ...entry, steps: [] }, slate), scenes: true, steps: timed(steps, texts) } }
}

/** A step on the deck's own cards: `show` them and nothing else; `focus`, `tall`: what a wide screen and a phone frame. */
function ownStep(entry, slate, { show, focus = show, tall = focus, tallPad = 24, ...step }, all) {
  const [laid] = deckOf({ ...entry, steps: [{ move: 'overview', reason: 'context', narrative: '', ...step, focus, lit: show, phoneFocus: tall, phonePad: tallPad }] }, slate).steps, seen = new Set(show)
  const first = slate.nodes.find(({ options }) => String(options.id) === tall[0]).options
  return { ...laid, lit: 'all', own: [], hide: all.filter((id) => !seen.has(id)), nodeIds: focus, phone: { ...laid.phone, place: { [tall[0]]: { x: first.xPos, y: first.yPos } } } }
}

/**
 * What a visitor sees first of a telling, as data and undrawn: { count, step, ops }. A share picture's fingerprint is made of it
 * (server/library/presentation-stills.mjs), so nothing is in it that the opening doesn't show: no later step, no time, no phone.
 */
export function boardOpens(entry, [b, order]) {
  const [first] = order, own = typeof first !== 'string', { show, box, fill, roll, focus } = own ? first : b.stepOf(first)
  return { count: order.length, step: { box, fill, roll, focus }, ops: drawnOf([...(own ? entry.ops() : []), ...b.ops], show) }
}

/** entry.build of a deck that is told: with its telling where 3D is on, as it always was where it is off. */
export const told = (entry, telling) => Object.assign((apply, on = solidsHere()) => (on ? toldDeck(entry(), telling(), apply) : buildDeck(entry(), apply)), { opens: () => boardOpens(entry(), telling()) })
/** entry.build of a presentation that is nothing but its telling (brief-boards.mjs, showcase-boards.mjs). */
export const retold = (entry, telling) => Object.assign((apply) => toldDeck(entry, telling(), apply), { opens: () => boardOpens(entry, telling()) })
