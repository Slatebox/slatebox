// The lines of a new drawing as the canvas will draw them, looked at before it is shown: one that would run behind a note is led round
// it, and the word on one that would lie on a note or on another word goes to a free place along its line. Measured with the engine's own
// lines, and only what gets better is changed. Pure: scripts/first-drawings.test.mjs.
import { slateLineLayout } from 'slateboxjs/lines'
import { pointsOn } from '../common/slate-sight.mjs'
import { widthOfLetters } from '../common/letters.mjs'

/** How wide a word on a line is about (its letters are 13 high unless it says so). */
export const labelWidth = (label, size = 13) => widthOfLetters(String(label ?? '')) * size
/** Along a line, from its middle outward: where its word may go. */
const PLACES = [0.5, ...Array.from({ length: 10 }, (_, i) => [0.5 - 0.04 * (i + 1), 0.5 + 0.04 * (i + 1)]).flat()].map((place) => Math.round(place * 100) / 100)
const AIR = 14 // between a word on a line and a note, besides what the word's own box has
const MOST = 80 // lines: past this a drawing stays as it is
const WORK = 12000 // lines laid out at most, over all that is tried: a slate of many lines has fewer tries. Between two lines others have their turn.
const SIDES = { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 }, left: { x: 0, y: 0.5 }, right: { x: 1, y: 0.5 } }
// (as lines are drawn by themselves, with square bends, and with those from one side to another)
const sidesOf = (lineType) => Object.keys(SIDES).flatMap((fromEnd) => Object.keys(SIDES).map((toEnd) => ({ lineType, fromEnd, toEnd })))
const WAYS = [{ lineType: 'bezier' }, { lineType: 'orthogonal' }, ...sidesOf('orthogonal')]
const waysOf = (lineType) => [{ lineType }, ...sidesOf(lineType)] // (one whose form was asked for)
// What is bad about a line, against its length: not to touch one of its notes, to run behind a note, across the word of another, on top of another, along a note's edge, across another; and each of its bends.
const COST = { loose: 4000, behind: 2000, word: 700, along: 6, edge: 6, cross: 45, bend: 25, length: 0.25 }
const STEP = 4, CLOSE = 7 // the places looked at along a line lie so far apart, and two lines this close are one to the eye
const REACHES = 4, HEAD = 20 // a line starts at its note, and ends an arrow's head before the other
const BREATH = 8 // ms at work before others have their turn
// How much work one drawing's lines may be, about 300 ms on a quiet machine: what is better by then is kept, the rest stays as it is. The work is
// counted by what is looked at, each about the billionths of a second it takes, and not by the clock: so the same request is drawn the same way on
// a busy server. The time (ms) is only for a server that hangs.
const WORTH = 3e8, PATIENCE = 5000

const FLAT = new Set(['rectangle', 'roundedrectangle']) // (as wide at every height as its box)
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const holds = (box, p, by = 0) => p.x > box.x + by && p.x < box.x + box.width - by && p.y > box.y + by && p.y < box.y + box.height - by
const within = (outer, box) => outer.x <= box.x && outer.y <= box.y && outer.x + outer.width >= box.x + box.width && outer.y + outer.height >= box.y + box.height
const wordOf = (line) => { const width = labelWidth(line.label, line.labelSize) + 16, height = line.labelSize * 1.5; return { x: line.labelAt[0] - width / 2, y: line.labelAt[1] - height / 2, width, height } }
const key = (from, to) => JSON.stringify([from, to])

const turn = () => new Promise((resolve) => { setImmediate(resolve) })

/** nodes: the slate with the plan on it. own(from, to): whether the line is the plan's to change; formed(from, to): one whose
 * form the plan says: it keeps it, unless it still runs behind a note so (never where the person asked for that form: asked). → operations for after the plan */
export async function clearLines(nodes, own, { formed = () => false, asked = false, pause = turn, clock = () => performance.now() } = {}) {
  let since = clock(), spent = 0
  // (only its own work counts, not how long the others took)
  const breath = async () => { const took = clock() - since; if (took > BREATH) { spent += took; await pause(); since = clock() } }
  let looked = 0
  const late = () => looked > WORTH || spent > PATIENCE
  const boxes = new Map(nodes.filter((node) => node?.options && !node.options.isComment).map(({ options: o }) => [o.id, { x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height, flat: FLAT.has(o.shape ?? 'rectangle') }]))
  const joins = nodes.flatMap((node) => node?.relationships?.associations ?? [])
  if (!joins.length || joins.length > MOST) return []
  const slate = structuredClone({ nodes }), byPair = new Map(slate.nodes.flatMap((node) => node?.relationships?.associations ?? []).map((line) => [key(line.parentId, line.childId), line]))
  if (byPair.size !== joins.length) return [] // (two lines between the same two notes: which is which is not told apart here)
  const joinOf = (line) => byPair.get(key(line.from, line.to))
  const read = (line) => {
    const points = pointsOn(line.d, STEP) ?? [], xs = points.map((p) => p.x), ys = points.map((p) => p.y), x = Math.min(...xs) - CLOSE, y = Math.min(...ys) - CLOSE
    return { ...line, points, reach: { x, y, width: Math.max(...xs) + CLOSE - x, height: Math.max(...ys) + CLOSE - y }, word: line.label && line.labelAt ? wordOf(line) : null }
  }
  const lines = new Map(), named = [...byPair.values()].map((line) => line.id)
  for (let i = 0; i < named.length; i += 8) {
    await breath()
    if (late()) return []
    for (const line of slateLineLayout(slate, { only: named.slice(i, i + 8) }).lines) lines.set(line.id, read(line))
  }
  let left = Math.floor(WORK / joins.length)
  const again = (line) => { left -= 1; looked += 140000 + 4200 * boxes.size; return read(slateLineLayout(slate, { only: [line.id] }).lines.find((one) => one.id === line.id)) }
  const strangers = (line) => { const ends = [line.from, line.to].map((id) => boxes.get(id)); return [...boxes.values()].filter((box) => !ends.some((end) => !end || end === box || within(box, end) || within(end, box))) }

  // (from one side to the same side of a note whose edge is up to 30 further in, the engine draws a line halfway: it touches neither)
  const away = (box, p) => Math.hypot(Math.max(box.x - p.x, 0, p.x - box.x - box.width), Math.max(box.y - p.y, 0, p.y - box.y - box.height))
  // (an arrow's head stands off its note, at the start as at the end; a line without one touches it)
  const looseIn = ({ points, from, to, arrowStart, arrowEnd }) => {
    const a = boxes.get(from), b = boxes.get(to), first = points[0], last = points.at(-1)
    return !a || !b || !first ? 0 : Number(arrowStart ? away(a, first) > HEAD || (a.flat && away(a, first) < 1 && !within(a, b)) : away(a, first) > REACHES) + Number(arrowEnd ? away(b, last) > HEAD || (b.flat && away(b, last) < 1 && !within(b, a)) : away(b, last) > REACHES)
  }

  /** What is wrong with a line where it runs now, and what it costs in all. */
  const judged = (line) => {
    // (what is nowhere near it is not looked at point by point)
    const { points } = line, others = [...lines.values()].filter((one) => one.id !== line.id && (meets(one.reach, line.reach) || (one.word && meets(one.word, line.reach)) || (line.word && meets(line.word, one.reach))))
    const near = strangers(line).filter((box) => meets(box, line.reach))
    looked += points.length * (6 * near.length + 10 * others.length)
    const behind = near.filter((box) => points.some((p) => holds(box, p, 1))).length
    // (its own two notes as well: it leaves them, and does not run along their side or back through them)
    const ends = [line.from, line.to].map((id) => boxes.get(id)).filter(Boolean), beside = (box) => points.filter((p) => holds(box, p, -CLOSE)).length * STEP
    const edge = near.reduce((sum, box) => sum + beside(box), 0) + ends.reduce((sum, box) => sum + Math.max(0, beside(box) - 3 * CLOSE), 0)
    const word = others.filter((one) => one.word && points.some((p) => holds(one.word, p))).length + (line.word ? others.filter((one) => one.points.some((p) => holds(line.word, p))).length : 0)
    let along = 0, cross = 0, own = 0
    for (const one of others) {
      // (lines out of one note, or into one, may well run together)
      if (one.from === line.from || one.to === line.to) continue
      const close = points.filter((p) => holds(one.reach, p) && (looked += one.points.length) && one.points.some((q) => Math.abs(p.x - q.x) < CLOSE && Math.abs(p.y - q.y) < CLOSE)).length
      if (close * STEP > 28) along += close * STEP
      // (and a line that comes to a note does not cross those that leave it)
      else if (close) { cross += 1; if (one.to === line.from || one.from === line.to) own += 1 }
    }
    let length = 0, bend = 0
    const loose = looseIn(line)
    points.forEach((p, i) => {
      if (!i) return
      length += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y)
      if (i > 1 && Math.abs((p.x - points[i - 1].x) * (points[i - 1].y - points[i - 2].y) - (p.y - points[i - 1].y) * (points[i - 1].x - points[i - 2].x)) > 8) bend += 1
    })
    return { behind, bad: loose + behind + word + (along > 0 ? 1 : 0) + (edge > 24 ? 1 : 0) + own, cost: loose * COST.loose + behind * COST.behind + word * COST.word + along * COST.along + edge * COST.edge + cross * COST.cross + bend * COST.bend + length * COST.length }
  }
  const changed = new Map() // (a line: what of it changed)
  const NAMES = ['lineType', 'sourceAnchor', 'targetAnchor', 'labelPosition']
  const set = (join, changes) => { for (const name of NAMES) { if (changes[name] === undefined) delete join[name]; else join[name] = changes[name] } }
  const look = (join) => Object.fromEntries(NAMES.map((name) => [name, join[name]]))
  // (two notes joined both ways: a change to one line goes to the other as well)
  const mine = (line) => joinOf(line) && !byPair.has(key(line.to, line.from)) && own(line.from, line.to)

  // (twice: where one line goes says where the next may)
  for (let round = 0; round < 2; round += 1) {
    const poor = []
    for (const line of [...lines.values()].filter(mine)) { await breath(); if (late()) break; const now = judged(line); if (now.bad) poor.push({ line, now }) }
    poor.sort((a, b) => b.now.cost - a.now.cost)
    for (const { line } of poor) {
      if (left < WAYS.length || late()) break
      const join = joinOf(line), was = look(join)
      let best = null, least = judged(lines.get(line.id))
      const kept = formed(line.from, line.to), { lineType } = join
      for (const ways of kept ? [waysOf(lineType), ...(asked ? [] : [WAYS])] : [WAYS]) {
        // (in its own form nothing leads it round the note: only then it may bend)
        if (ways === WAYS && kept && !least.behind) break
        for (const way of ways) {
          await breath()
          set(join, { ...was, lineType: way.lineType, sourceAnchor: SIDES[way.fromEnd], targetAnchor: SIDES[way.toEnd] })
          const drawn = again(line), now = judged(drawn)
          if (now.cost < least.cost * 0.9) { best = { way, drawn, look: look(join) }; least = now }
        }
      }
      set(join, best?.look ?? was)
      if (best) { lines.set(line.id, best.drawn); changed.set(join, best.way) }
    }
  }

  // The words: on no note, no other word and no other line, and not where the line bends. The engine leads a line 20 out from its notes, so a
  // long word beside a note comes to its edge: between two of them, where it is free, it has room.
  const lies = (line) => strangers(line).concat([line.from, line.to].map((id) => boxes.get(id)).filter(Boolean)).reduce((sum, box) => sum + (meets(line.word, box) ? 4 : meets(line.word, { x: box.x - AIR, y: box.y - AIR, width: box.width + 2 * AIR, height: box.height + 2 * AIR }) ? 1 : 0), 0)
    + [...lines.values()].filter((one) => one.id !== line.id && ((one.word && meets(line.word, one.word)) || one.points.some((p) => holds(line.word, p)))).length * 2
    + (line.type === 'orthogonal' && line.points.some((p, i, all) => i && i < all.length - 1 && holds(line.word, p) && Math.abs((p.x - all[i - 1].x) * (all[i + 1].y - p.y) - (p.y - all[i - 1].y) * (all[i + 1].x - p.x)) > 8) ? 1 : 0)
  for (const line of [...lines.values()].filter((one) => one.word && mine(one) && joinOf(one).labelPosition === undefined)) {
    if (left < PLACES.length || late()) break
    const join = joinOf(line)
    await breath()
    let least = lies(line), best = null
    for (const labelPosition of least ? PLACES.slice(1) : []) {
      await breath()
      join.labelPosition = labelPosition
      const drawn = again(line), now = lies(drawn)
      if (now < least) { least = now; best = { labelPosition, drawn } }
      if (!now) break
    }
    if (best) { join.labelPosition = best.labelPosition; lines.set(line.id, best.drawn); changed.set(join, { ...changed.get(join), labelPosition: best.labelPosition }) } else delete join.labelPosition
  }
  // (a line that had its sides is told to find them by itself again, where it does better so)
  const sided = new Set(joins.filter((line) => line.sourceAnchor || line.targetAnchor).map((line) => key(line.parentId, line.childId)))
  return [...changed].map(([join, changes]) => ({ kind: 'update_connections', from: { ids: [join.parentId] }, to: { ids: [join.childId] },
    changes: { ...changes, ...(changes.lineType && !changes.fromEnd && sided.has(key(join.parentId, join.childId)) && { ends: 'follow' }) } }))
}
