// The kit the 3D talks are made with (library-talks/). A talk is a slate with a deck that goes from flat into 3D and
// back (docs/3d.md). Everything on the screen is a note of the slate: shapes, drawings, lines, and the words of each
// step. The slate is drawn by the engine's applier (applyPlanToJSON), the same calls chat and connected agents make.
//
//   const w = talk({ name, title, ground, ink, font, titleFont, ... })
//     w.path(id, d, look)                  a note with its own outline (shapes.mjs)
//     w.strip(id, d, look)                 the same for a long thin outline (a road, a river), kept as a drawing
//     w.shape(id, shape, x, y, w, h, look) one of the engine's shapes
//     w.art(id, x, y, w, h, svg, look)     a drawing in several colors, in one note (look.box: the drawing's own width and height)
//     w.text(id, x, y, w, h, words, look)  words that lie on the slate
//     w.link(from, to, look)               a line between two notes
//     w.step(id, { ... })                  a step and its words
//   look: fill, t (how tall it stands), b (how high it starts), kind ('solid' | 'cut' | 'flat'), form ('ball glossy'), size, weight, color, ...
//   step: see (the notes it is laid out around; left out, all it does not hide), side ('l', 'r', 't', 'b': where the words
//         stand), aside ([x, y]: a step in 3D, whose camera finds the drawing by itself: its words this much further on the slate, clear of another step's), along ('start', 'middle', 'end'), cover (over 1: the drawing runs off the screen), out (further from the drawing, past the words of another step), say { kicker, words,
//         note, size (a share of the screen's height), wide (the same, how much room they take at least: two steps with the same room have the same camera), color }, lift (3D: presentation-lift.mjs), hold (the notes the 3D
//         camera keeps in view), lit, only (notes shown on this step and the others that name them), hide, alone (hides everything else), dim, ms (all its time on the screen, its move included)
//         broad (how far the drawing runs off a phone's screen, 1.2 when not said), tall ('b': under the drawing on a phone, where words go over it), with (notes that go with the words there)
//   Names ending in * mean every note that starts so.
import { cleanLift } from '../presentation-lift.mjs'
import { drawnOf, plansOf } from '../library-decks/kit.mjs'
import { timed } from '../library-decks/reading.mjs'
import { pathBox, r1 } from './shapes.mjs'
import { lineWidth } from './type.mjs'

const WEIGHT = { normal: 400, bold: 700 }
const matches = (list, id) => list.some((name) => (name.endsWith('*') ? id.startsWith(name.slice(0, -1)) : name === id))

export function talk({ name, title, summary, ground, ink = '#111111', font = 'Inter', titleFont = font, titleWeight = 700, form: ownForm = null, kickerColor = ink, space3d = null, credit = '' }) {
  const ops = [], ids = [], steps = [], words = new Map(), boxes = new Map()
  const add = (id, shape, [x, y, width, height], look = {}) => {
    if (boxes.has(id)) throw new Error(`${name}: two notes are called ${id}`)
    const { fill = 'transparent', t, b, kind, depth, form = kind || look.art ? undefined : ownForm, text = '', size = 22, color = ink, weight = 400, face = font, border = 0, line = '#000000', opacity = 1, ax = 'middle', ay = 'middle', italic, role, art, tall } = look
    const solid = { ...(kind && { kind }), ...(t !== undefined && { thickness: r1(t) }), ...(b !== undefined && { base: r1(b) }), ...(depth !== undefined && { depth }), ...(form && { form }) }
    ops.push({
      kind: 'add_nodes', count: 1, ids: [id], text, shape, x: r1(x), y: r1(y), width: r1(width), height: r1(height),
      style: {
        backgroundColor: fill, borderWidth: border, borderColor: line, opacity, foregroundColor: color, fontSize: size, fontFamily: face, fontWeight: WEIGHT[weight] ?? weight, textXAlign: ax, textYAlign: ay,
        ...(italic && { fontStyle: 'italic' }), ...(role && { role }), ...(art && { artwork: art }), ...(tall && { lineHeight: tall }), ...(Object.keys(solid).length && { solid }),
      },
    })
    ids.push(id)
    boxes.set(id, { x, y, width, height })
    return id
  }
  const w = {
    name, title, summary, ground, ink, credit, ops, ids, boxes, steps,
    path(id, d, look = {}) { const [a, b, c, e] = pathBox(d); return add(id, { name: String(look.as ?? 'outline').slice(0, 40), d }, [a, b, c - a, e - b], look) },
    strip(id, d, { fill, ...look }) { const [a, b, c, e] = pathBox(d).map(r1); return add(id, 'rectangle', [a, b, c - a, e - b], { ...look, art: { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a} ${b} ${r1(c - a)} ${r1(e - b)}"><path d="${d}" fill="${fill}"/></svg>`, fit: 'meet' } }) },
    shape: (id, shape, x, y, width, height, look) => add(id, shape, [x, y, width, height], look),
    // The canvas draws words smaller until they fit their note: 1.6 times the size a line, and 7 more. A lower note is made as tall as
    // that, around the same middle: its words are then as big flat as they are in 3D.
    text(id, x, y, width, height, text, look = {}) {
      const more = look.tall ? 0 : Math.max(0, Math.ceil(text.split('\n').length * (look.size ?? 22) * 1.6 + 7) - height)
      return add(id, 'rectangle', [x, look.ay === 'top' ? y : y - more / 2, width, height + more], { kind: 'flat', ...look, text })
    },
    art: (id, x, y, width, height, ...rest) => { const [svg, look = {}] = Array.isArray(rest[0]) ? [rest[1], { ...rest[2], box: rest[0].slice(2) }] : rest; return add(id, 'rectangle', [x, y, width, height], { ...look, art: { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${(look.box || [width, height]).join(' ')}">${svg}</svg>`, fit: 'meet' } }) },
    // a drawn note once more: at another place, standing at another height
    again(from, id, dx, dy, base, form = null) {
      const op = ops.find((one) => one.ids?.[0] === from), box = boxes.get(from)
      ops.push({ ...op, ids: [id], x: r1(op.x + dx), y: r1(op.y + dy), style: { ...op.style, solid: { ...op.style.solid, base: r1(base), ...(form && { form }) } } })
      ids.push(id); boxes.set(id, { ...box, x: box.x + dx, y: box.y + dy })
      return id
    },
    // drawn notes laid elsewhere on the slate, before the steps are told: the scenes of a story in the order it is told in
    move(names, dx, dy) {
      for (const op of ops) if (op.ids && matches(names, op.ids[0])) { op.x = r1(op.x + dx); op.y = r1(op.y + dy); const box = boxes.get(op.ids[0]); boxes.set(op.ids[0], { ...box, x: box.x + dx, y: box.y + dy }) }
      return w
    },
    link(from, to, { color = ink, width = 4, curve = 'straight', arrow = true } = {}) { ops.push({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, style: { lineType: curve, lineColor: color, lineWidth: width, showChildArrow: arrow, showParentArrow: false } }) },
    step(id, step) {
      const { say } = step, own = []
      const [dx, dy] = step.aside || [0, 0], all = step.see ? around(ids.filter((one) => matches(step.see, one)).map((one) => boxes.get(one))) : around([...boxes.keys()].filter((one) => !words.has(one) && !matches(step.hide || [], one)).map((one) => boxes.get(one))), see = { ...all, x: all.x + dx, y: all.y + dy }
      const tallAll = step.phoneSee ? around(ids.filter((one) => matches(step.phoneSee, one)).map((one) => boxes.get(one))) : all
      const held = step.hold ? around(ids.filter((one) => matches(step.hold, one)).map((one) => boxes.get(one))) : all
      const lines = [
        say.kicker && { part: 'kicker', text: say.kicker, share: say.kickerSize ?? SMALL, tall: 1.35, after: 0.5, look: { weight: 700, color: say.kickerColor ?? kickerColor, role: 'kicker' } },
        { part: 'words', wide: say.wide, text: say.words, share: say.size ?? 0.115, tall: TALL, after: 0.3, look: { weight: titleWeight, face: titleFont, tall: TALL, role: 'title' } },
        say.note && { part: 'note', text: say.note, share: say.noteSize ?? SMALL * 0.88, tall: 1.35, after: 0, look: { role: 'body', tall: 1.3 } },
      ].filter(Boolean)
      const { frame, phone, at: [x, y], unit } = laidOut(lines.map((line) => ({ ...line, face: line.look.face || font, weight: WEIGHT[line.look.weight ?? 400] ?? line.look.weight ?? 400 })), see, { ...step, all: tallAll, held }, ids.filter((one) => matches(step.with || [], one)).map((one) => boxes.get(one)))
      let top = y
      for (const { part, text, share, tall, after, look } of lines) {
        const size = Math.round(share * unit * 10) / 10, rows = text.split('\n')
        const width = noteWidth(part, rows, look.face || font, WEIGHT[look.weight ?? 400] ?? look.weight ?? 400, size)
        own.push(w.text(`${id}-${part}`, x, top, width, rows.length * size * tall + size * 0.16, text, { color: say.color ?? ink, ...look, size, ax: 'left', ay: 'top' }))
        words.set(`${id}-${part}`, id)
        top += rows.length * size * tall + size * after
      }
      steps.push({ ...step, id, own, frame, phone })
      return w
    },
  }
  w.space3d = space3d
  return w
}

/** The width of a note of words: room for every line as set, in any browser's measure of the font (a note's own margin takes more of a small line). */
const noteWidth = (part, rows, face, weight, size) => Math.max(...rows.map((row) => lineWidth(row, face, weight, size))) * 1.03 + size * (part === 'words' ? 0.12 : 1.5)
const around = (list) => {
  const [x, y] = [Math.min(...list.map((b) => b.x)), Math.min(...list.map((b) => b.y))]
  return { x, y, width: Math.max(...list.map((b) => b.x + b.width)) - x, height: Math.max(...list.map((b) => b.y + b.height)) - y }
}
// Shares of the screen's height: the small type, the margins (the player's controls are at the foot), what stands between words and drawing
const SMALL = 0.036, TALL = 1.06, EDGE = { side: 0.1, top: 0.09, foot: 0.13 }, GAP = 0.06, WIDE = 16 / 9
const PHONE = { high: 640 / 390, type: 32 / 390, side: 0.07, top: 0.02, cover: 1.2 } // high: what the player leaves of a phone's screen between its bars; cover: how far a drawing that may run off the screen does

/**
 * Where a step's words go beside what it shows (`see`), and the frame that holds both: words on `side` ('l', 'r', 't' or
 * 'b'), `along` it ('start', 'middle' or 'end'), as large as they are said to be on the screen. `cover` over 1 lets the
 * drawing run off the screen on the side away from the words.
 * → { frame, phone, at: [x, y] of the words, unit: a screen's height in slate units }
 */
function laidOut(lines, see, { side = 't', along = side === 't' || side === 'b' ? 'start' : 'middle', cover = 1, out = 0, lift = null, tall, broad, all = see, held = see }, mates = []) {
  const block = {
    w: Math.max(...lines.flatMap(({ text, share, face, weight, wide = 0 }) => [wide, ...text.split('\n').map((row) => lineWidth(row, face, weight, share))])),
    h: lines.reduce((sum, { text, share, tall, after }, i) => sum + text.split('\n').length * share * tall + (i < lines.length - 1 ? share * after : 0), 0),
  }
  const place = (from, to, size) => (along === 'start' ? from : along === 'end' ? to - size : (from + to - size) / 2)
  const box = { left: EDGE.side, right: WIDE - EDGE.side, top: EDGE.top, bottom: 1 - EDGE.foot }, room = { ...box }, at = {}
  if (side === 'l' || side === 'r') {
    at.y = place(box.top, box.bottom, block.h)
    at.x = side === 'l' ? box.left : box.right - block.w
    if (side === 'l') room.left = at.x + block.w + GAP + out; else room.right = at.x - GAP - out
  } else {
    at.x = place(box.left, box.right, block.w)
    at.y = side === 't' ? box.top : box.bottom - block.h
    if (side === 't') room.top = at.y + block.h + GAP + out; else room.bottom = at.y - GAP - out
  }
  const [free, high] = [room.right - room.left, room.bottom - room.top], scale = Math.min(free / see.width, high / see.height) * cover, [sw, sh] = [see.width * scale, see.height * scale]
  // what is larger than its room starts at the words and runs off the other side
  const sx = sw > free + 1e-9 ? (side === 'r' ? room.right - sw : side === 'l' ? room.left : (room.left + room.right - sw) / 2) : (room.left + room.right - sw) / 2
  const sy = sh > high + 1e-9 ? (side === 'b' ? room.bottom - sh : side === 't' ? room.top : (room.top + room.bottom - sh) / 2) : (room.top + room.bottom - sh) / 2
  const unit = 1 / scale, frame = [see.x - sx * unit, see.y - sy * unit, WIDE * unit, unit], words = { x: frame[0] + at.x * unit, y: frame[1] + at.y * unit, width: block.w * unit, height: block.h * unit }
  const wide = Math.max(...lines.map(({ part, text, share, face, weight }) => noteWidth(part, text.split('\n'), face, weight, share * unit))), group = around([{ ...words, width: wide }, ...mates]), phone = onPhone(group, all, lines.find(({ part }) => part === 'words').share * unit, { lift, tall, cover, broad, held })
  phone.at = [phone.at[0] + words.x - group.x, phone.at[1] + words.y - group.y]
  return { frame, phone, at: [words.x, words.y], unit }
}

/**
 * The same step held upright. In 3D: the words across the screen, and the camera finds the drawing under them; they stand
 * over the drawing's edge, above what the step holds, so that it is still a picture where 3D cannot play. Flat: the
 * words go over the drawing (`tall`: 't', or 'b' under it), which has the screen's width, or a little more where it may run off; `at` is where they stand then.
 */
function onPhone(words, see, type, { lift = null, tall = 't', cover = 1, broad = PHONE.cover, held = see }) {
  const least = words.width / (1 - 2 * PHONE.side)
  if (lift) {
    const mid = held.x + held.width / 2 - least / 2, x = least < see.width ? Math.min(Math.max(mid, see.x), see.x + see.width - least) : see.x + see.width / 2 - least / 2, y = see.y - words.height - least * 0.09
    return { box: [x, y - least * PHONE.high * PHONE.top, least, least * PHONE.high], at: [x + least * PHONE.side, y] }
  }
  const width = Math.max(least, Math.min(see.width / (1 - PHONE.side) / Math.min(broad, Math.max(1, cover)), type / PHONE.type)), height = width * PHONE.high, gap = width * 0.09
  const start = height * PHONE.top + Math.max(0, height * (1 - PHONE.top) - words.height - gap - see.height) * 0.4
  const x = see.x + see.width / 2 - width / 2, y = tall === 'b' ? see.y - start : see.y - gap - words.height - start
  return { box: [x, y, width, height], at: [x + width * PHONE.side, tall === 'b' ? see.y + see.height + gap : y + start] }
}

const boxOf = ([x, y, width, height]) => ({ x: r1(x), y: r1(y), width: r1(width), height: r1(height) })

/** Where a phone has the step's words, and what goes `with` them, as they stand to each other on the slate. */
const placeOf = (w, step) => {
  const first = w.boxes.get(step.own[0])
  return Object.fromEntries([...step.own, ...w.ids.filter((id) => matches(step.with || [], id))].map((id) => { const b = w.boxes.get(id); return [id, { x: r1(b.x - first.x + step.phone.at[0]), y: r1(b.y - first.y + step.phone.at[1]) }] }))
}

/** What the player adds to a step in 3D, for its rise: BasePresent.jsx, LIFT_REST_MS + LIFT_MS. */
const RISE_MS = 1700
/** `ms` is all the time a step has on the screen, at least: one with many words has the time they need (timed). Where 3D cannot play the same step is flat and has only what is written, so never less than a short look. */
const played = ({ ms = 5000, lift }) => (lift ? Math.max(1500, ms - RISE_MS) : ms)

/** The deck of a talk: version 5, one step for each of its own. */
export function talkDeck(w) {
  const pick = (list) => w.ids.filter((id) => matches(list, id))
  const spoken = w.steps.flatMap((step) => step.own)
  // a note that some steps name in `only` is on the slate for them alone
  const kept = new Map(), texts = new Map(w.ops.flatMap((op) => (op.kind === 'add_nodes' ? op.ids.map((id) => [id, op.text ?? '']) : [])))
  for (const step of w.steps) for (const id of pick(step.only || [])) kept.set(id, [...(kept.get(id) || []), step.id])
  return {
    version: 5, style: null, decor: [], steps: timed(w.steps.map((step) => {
      const hide = w.ids.filter((id) => (spoken.includes(id) && !step.own.includes(id)) || (kept.has(id) && !kept.get(id).includes(step.id)) || (step.alone && !step.own.includes(id) && !matches(step.alone, id)) || matches(step.hide || [], id))
      const seen = w.ids.filter((id) => !hide.includes(id))
      const lit = step.lit ? [...new Set([...pick(step.lit), ...step.own])].filter((id) => seen.includes(id)) : 'all'
      const hold = step.hold ? pick(step.hold).filter((id) => seen.includes(id)) : lit === 'all' ? seen : lit
      const lift = step.lift ? cleanLift(step.lift) : null
      if (step.hold && !hold.length) throw new Error(`${w.name} ${step.id}: nothing to hold`)
      return {
        id: step.id, layout: step.layout || 'group', box: boxOf(step.frame), lit, own: [...step.own], hide, camera: { fill: 1, roll: step.roll || 0 }, reveal: 'fade', duration: played(step),
        kicker: step.say?.kicker || '', narrative: step.tell || (step.say?.words || '').replace(/\n/g, ' '), nodeIds: hold,
        ...(step.dim !== undefined && { dim: step.dim }), ...(lift && { lift }), ...(step.phone && { phone: { box: boxOf(step.phone.box), fill: 1, place: placeOf(w, step) } }),
      }
    }), texts),
  }
}

/** What a visitor sees first of a talk (or at its step `id`), as data and undrawn (boardOpens in library-decks/told.mjs says what for). */
export function talkOpens(w, id = w.steps[0].id) {
  const { steps } = talkDeck(w), { box, lit, camera, lift, dim, layout, hide } = steps.find((step) => step.id === id), gone = new Set(hide)
  return { count: steps.length, ground: w.ground, space3d: w.space3d, step: { box, lit, camera, lift, dim, layout }, ops: drawnOf(w.ops, w.ids.filter((one) => !gone.has(one))) }
}

/** A talk's slate, drawn by the engine's applier (`apply`: applyPlanToJSON), and its deck. → { slate, deck } */
export function buildTalk(w, apply) {
  const run = (doc, plan, said) => {
    try { return apply(doc, plan, { userMessage: said, requireMatches: true }).slate } catch (error) { throw new Error(`${w.name}: ${String(error?.message).slice(0, 400)}`) }
  }
  let doc = { options: { name: w.title, description: w.summary }, nodes: [] }
  doc = run(doc, { message: 'Set the canvas background', operations: [{ kind: 'update_slate', changes: { background: { color: w.ground }, ...(w.space3d && { space3d: { unit: w.space3d.unit, mmPerUnit: w.space3d.mmPerUnit } }) } }] }, 'Set the canvas background for this presentation.')
  for (const plan of plansOf(`Draw ${w.title}`, w.ops)) doc = run(doc, plan, `Draw ${w.title}.`)
  return { slate: { options: doc.options, nodes: doc.nodes }, deck: talkDeck(w) }
}
