// A presentation made for a wide screen, laid out anew for a tall or a square film. What a wide screen shows in one look would be too small
// to read there, or cut at the sides: such a step becomes a few stops, each with whole notes at a size that can be read, in the
// order a person reads them. The slate stays as it is; only where the camera stops changes. Pure.

import { isTall } from '../presentationCamera.mjs'

/** Words smaller than this, in pixels of a film 1080 wide, are not read on a phone in the hand. */
const READ = 25
/** And where nothing better could be made, smaller than this is said to the one who makes the film. */
export const SMALL = 18
/** The most stops one step becomes. */
const STOPS = 4
/** Fewer letters than this are a heading, a number or a drawing: no stop of its own. */
const ALONE = 26
/** A card comes whole where the picture stays about as large: it is at most so much wider than what the step is about. */
const CARD = 1.3
/** The fewest letters of a title. */
const TITLE = 8
/** From here on a step that lights everything is a map: it is looked at, not read. */
const MAP = 40
/** So much of the letters of a picture too small to be read, and it is a look at the whole, not something to read. */
const UNREAD = 2 / 3
/** Air round a stop, as a part of its frame's shorter side. */
const FILL = 0.88
/** The same for a step its deck laid out for a phone. */
const SIDES = 0.9

const boxOf = ({ xPos, yPos, width, height }) => ({ x: xPos, y: yPos, width, height })
const right = (b) => b.x + b.width, foot = (b) => b.y + b.height
export function around(boxes) {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y))
  return { x, y, width: Math.max(...boxes.map(right)) - x, height: Math.max(...boxes.map(foot)) - y }
}
const holds = (outer, inner, slack = 1) => inner.x >= outer.x - slack && inner.y >= outer.y - slack && right(inner) <= right(outer) + slack && foot(inner) <= foot(outer) + slack
const meets = (a, b) => a.x < right(b) && right(a) > b.x && a.y < foot(b) && foot(a) > b.y
const plain = (text) => String(text ?? '').replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const letters = (text) => (text.match(/\p{L}/gu) ?? []).length

/** A source under what it is of, a line under its heading: words of two sizes, one close over the other. (Rows of one size are things of their own.) */
function below(a, b) {
  if (!letters(a.text) || !letters(b.text) || Math.min(a.font, b.font) > 0.9 * Math.max(a.font, b.font)) return false
  const [top, low] = a.box.y <= b.box.y ? [a.box, b.box] : [b.box, a.box], over = Math.min(right(top), right(low)) - Math.max(top.x, low.x)
  return low.y - foot(top) <= 0.6 * Math.min(a.font, b.font) && over >= 0.8 * Math.min(top.width, low.width)
}
/** Notes that belong together, as one thing: those that lie on or over one another (a card and its words), and words with the line under them. */
function things(notes) {
  const out = []
  for (const note of notes) {
    const same = out.filter((other) => meets(other.box, note.box) || other.notes.some((it) => below(it, note))), one = { notes: [note], box: note.box }
    for (const other of same) { one.notes.push(...other.notes); one.box = around([one.box, other.box]); out.splice(out.indexOf(other), 1) }
    out.push(one)
  }
  // (one grown by its last note may touch another now)
  const again = out.findIndex((a, i) => out.some((b, k) => k > i && meets(a.box, b.box)))
  if (again < 0) return out
  const k = out.findIndex((b, i) => i > again && meets(out[again].box, b.box)), [b] = out.splice(k, 1), a = out[again]
  a.notes.push(...b.notes); a.box = around([a.box, b.box])
  return settle(out)
}
function settle(all) {
  for (let i = 0; i < all.length; i += 1) for (let k = i + 1; k < all.length; k += 1) if (meets(all[i].box, all[k].box)) {
    const [b] = all.splice(k, 1); all[i] = { notes: [...all[i].notes, ...b.notes], box: around([all[i].box, b.box]) }
    return settle(all)
  }
  return all
}
/** Things in the order they are read: rows from the top down, each from the left. */
function inOrder(all) {
  const rows = []
  for (const one of [...all].sort((a, b) => a.box.y - b.box.y)) {
    const row = rows.at(-1), over = row ? Math.min(foot(row.box), foot(one.box)) - Math.max(row.box.y, one.box.y) : 0
    if (row && over > 0.5 * Math.min(row.box.height, one.box.height)) { row.all.push(one); row.box = around([row.box, one.box]) } else rows.push({ all: [one], box: one.box })
  }
  return rows.flatMap(({ all: row }) => row.sort((a, b) => a.box.x - b.box.x))
}

/**
 * How big, in pixels of the film, the words of these notes are when all of them fill the room there is. A source or a page number
 * is small on purpose: what counts is the size most of the letters have.
 */
function readsAt(notes, box, { room, by }) {
  const scale = Math.min((room.w * FILL) / box.width, (room.h * FILL) / box.height), said = notes.filter(({ text }) => letters(text)).sort((a, b) => a.font - b.font), all = said.reduce((sum, { text }) => sum + letters(text), 0)
  let sum = 0
  for (const { text, font } of said) { sum += letters(text); if (sum > 0.3 * all) return font * scale * by }
  return Infinity
}

/** The stops of one step: lists of notes. One list where all of it can be read at once, or where nothing better can be made. brief: what a heading or a number alone is worth (1: as much as anything, and so is a drawing). over: more stops are worth it too where they alone make words as large as this. */
function stopsOf(notes, screen, brief = 0.4, over = Infinity) {
  const all = inOrder(things(notes)), read = (group) => { const flat = group.flatMap((one) => one.notes); return readsAt(flat, around(group.map(({ box }) => box)), screen) }
  if (all.length < 2 || read(all) >= READ) return [notes]
  // (as few stops as let everything be read; and of those, the ones whose smallest words are largest)
  const cost = (group) => { const said = group.reduce((sum, one) => sum + one.notes.reduce((n, { text }) => n + letters(text), 0), 0); return Math.min(READ, read(group)) * (said >= ALONE ? 1 : said ? brief : Math.floor(brief)) }
  let best = { least: cost(all), groups: [all] }
  for (let count = 2; count <= Math.min(STOPS, all.length); count += 1) {
    const cuts = (from, left) => {
      if (left === 1) { const group = all.slice(from); return { least: cost(group), sum: cost(group), groups: [group] } }
      let top = null
      for (let to = from + 1; to <= all.length - left + 1; to += 1) {
        const group = all.slice(from, to), rest = cuts(to, left - 1), here = cost(group), one = { least: Math.min(here, rest.least), sum: here + rest.sum, groups: [group, ...rest.groups] }
        if (!top || one.least > top.least + 0.5 || (Math.abs(one.least - top.least) <= 0.5 && one.sum > top.sum)) top = one
      }
      return top
    }
    const found = cuts(0, count)
    if (found.least > best.least * 1.25 || (best.least < over && found.least >= over)) best = found
    if (best.least >= READ) break
  }
  return best.groups.map((group) => group.flatMap((one) => one.notes))
}

/** What the edge of a picture (`seen`, on the slate) would cut, and is no ground `box` stands on, with what stands on that: half a word is worse than none. */
export function cutBy(seen, box, ids, hidden, all) {
  const cut = all.filter((note) => !ids.has(note.id) && !hidden.has(note.id) && meets(seen, note.box) && !holds(note.box, box, 0) && !holds(seen, note.box)).map(({ id }) => id), gone = new Set(cut)
  return [...cut, ...all.filter((note) => !ids.has(note.id) && !gone.has(note.id) && cut.some((id) => holds(all.find((one) => one.id === id).box, note.box))).map(({ id }) => id)]
}
export const notesOf = (nodes) => (nodes ?? []).map(({ options }) => ({ id: String(options?.id), box: boxOf(options ?? {}), text: plain(options?.text), font: Number(options?.fontSize) || 16 })).filter(({ box }) => [box.x, box.y, box.width, box.height].every(Number.isFinite))

/** What a wide screen shows of a step, on the slate: what is lit in there is read there, so it belongs to the step. */
function wideOf({ box, camera }) {
  const fill = camera?.fill ?? 0.94, width = Math.max(box.width / fill, ((box.height / fill) * 16) / 9), height = (width * 9) / 16
  return { x: box.x + box.width / 2 - width / 2, y: box.y + box.height / 2 - height / 2, width, height }
}
/** These notes, and what is lit with them on the same card: half a card lit is no card. (Not one bar with its whole chart: that close look is meant.) */
function withCards(notes, lit) {
  const out = [...notes], most = notes.length ? around(notes.map(({ box }) => box)).width * CARD : 0, fits = ({ box }) => box.width <= most && box.height <= 2 * most
  for (let i = 0; i < out.length; i += 1) for (const one of lit) if (!out.includes(one) && fits(one) && meets(one.box, out[i].box)) out.push(one)
  return out
}
/** Words on a card that is not of this stop: the presenter would light them with a row they stand in, on a card that stays dark. */
const onOthers = (ids, box, all) => all.filter((note) => !ids.has(note.id) && note.text && all.some((card) => card !== note && !ids.has(card.id) && !card.text && holds(card.box, note.box) && !holds(card.box, box))).map(({ id }) => id)
/** The title of a slate: its largest words (no number), with the lines that belong to them; [] where nothing stands out. */
function titleOf(notes) {
  const said = notes.filter(({ text }) => letters(text) >= TITLE), size = Math.max(0, ...said.map(({ font }) => font)), one = said.filter(({ font }) => font === size)
  return one.length === 1 ? things(notes.filter((note) => letters(note.text))).find((thing) => thing.notes.includes(one[0])).notes : []
}

/** A flat step its deck laid out for a phone, without the air that frame has round what it holds: a film has no room to give away at its sides. */
function closely({ phone, nodeIds, hide }, all) {
  const { box, place } = phone, held = new Set([...[nodeIds ?? []].flat().map(String), ...Object.keys(place)]), away = new Set((hide ?? []).map(String))
  const seen = all.filter(({ id }) => held.has(id) && !away.has(id)).map((one) => ({ ...one.box, ...place[one.id] })).filter((b) => holds(box, { x: b.x + b.width / 2, y: b.y + b.height / 2, width: 0, height: 0 }))
  if (!seen.length) return phone
  const tight = around(seen), own = phone.fill ?? 0.94
  return tight.width < box.width && tight.height <= box.height ? { ...phone, box: tight, fill: Math.min(own, SIDES) } : phone
}

/**
 * steps: the deck's; nodes: the slate's notes
 * screen: { page: { w, h }, room: { y, w, h }, by }: the film's page, how much of it a step has, in its pixels, and how many of the film's one of those is
 *   told(k): whether something is said of that step; loop: whether the first step comes once more after the last
 *   plain: each step by itself: none is left out, and none leaves anything to another
 * → { steps, from, small }: the steps as they are played, which of the deck's each one is of, and which of those have words too small to read. A step in 3D stays as it is: there the
 *   camera finds its things itself, and its words have their place on a tall screen already.
 */
export function composed(steps, nodes, screen) {
  const all = notesOf(nodes), out = [], from = [], small = new Set()
  const textOf = (notes) => notes.map(({ text }) => text).filter(Boolean).join(' ')
  const owed = [] // (what the stops of a step left to others)
  const timed = (step) => Boolean(step.hand?.includes('time')), hiddenIn = (step) => new Set((step.hide ?? []).map(String))
  /** Whether hardly anything a flat step lights, as it is laid out here, can be read. (What stands dark round it is not asked.) */
  function unread({ phone, box: held, hide, lift, lit }) {
    const box = phone?.box ?? held, away = new Set((hide ?? []).map(String)), on = Array.isArray(lit) ? new Set(lit.map(String)) : null
    if (lift || !box || Object.keys(phone?.place ?? {}).length) return false
    const size = Math.min((screen.room.w * FILL) / box.width, (screen.room.h * FILL) / box.height) * screen.by, sum = (some) => some.reduce((n, { text }) => n + letters(text), 0)
    const said = all.filter((note) => letters(note.text) && !away.has(note.id) && (!on || on.has(note.id)) && holds(box, note.box, 0.02 * box.width))
    return said.length > 0 && sum(said.filter(({ font }) => font * size < SMALL)) > UNREAD * sum(said)
  }
  const litIn = (step) => (step.lit === 'all' || !step.lit ? all.filter(({ id, box }) => !hiddenIn(step).has(id) && holds(step.phone?.box ?? step.box, box, 1)).map(({ id }) => id) : step.lit.map(String)).filter((id) => letters(all.find((note) => note.id === id)?.text ?? '')).sort().join()
  /** Two looks at the same, at nothing that can be read: one is enough. */
  function same(a, b) {
    if (!unread(a) || !unread(b)) return false
    const one = a.phone?.box ?? a.box, two = b.phone?.box ?? b.box, off = 0.05 * Math.max(one.width, two.width)
    return holds(one, two, off) && holds(two, one, off) && litIn(a) === litIn(b)
  }
  /**
   * What a step lights on a board, as stops that can be read, or null where there are none (or it lights most of it). left: what is too wide to be read
   * here at any size, and a heading or a drawing alone: each of them has a look of its own only where no step shows it in the end (`owed`).
   */
  function litStops(notes, step) {
    const lit = Array.isArray(step.lit) ? new Set(step.lit.map(String)) : null, away = hiddenIn(step), size = (some) => readsAt(some, around(some.map(({ box }) => box)), screen), said = (some) => letters(textOf(some))
    if (screen.plain || !lit || !step.box || size(notes) >= SMALL) return null
    const on = all.filter((note) => letters(note.text) && !away.has(note.id) && holds(step.box, note.box))
    if (2 * on.filter(({ id }) => lit.has(id)).length > on.length) return null
    const wide = things(notes).filter((one) => size(one.notes) < SMALL).map((one) => one.notes), rest = notes.filter((note) => !wide.flat().includes(note))
    if (!said(rest)) return null
    const stops = stopsOf(rest, screen, 1, SMALL), long = stops.filter((some) => said(some) >= ALONE), full = long.length ? long : stops
    if (!stops.every((some) => size(some) >= SMALL)) return null
    return { stops: full, left: [...wide, ...stops.filter((some) => !full.includes(some)).flatMap((some) => things(some)).map((one) => one.notes)] }
  }
  /** Whether a step as it is played has this note lit in its picture; `least`: and its words as large as that. */
  function shows({ lit, lift, phone, box: held, hide }, note, least) {
    const box = phone?.box ?? held
    if (lift || !box || Object.keys(phone?.place ?? {}).length || (hide ?? []).map(String).includes(note.id) || (Array.isArray(lit) && !lit.map(String).includes(note.id))) return false
    return holds(box, note.box) && note.font * Math.min((screen.room.w * FILL) / box.width, (screen.room.h * FILL) / box.height) * screen.by >= least
  }
  /** One stop of step k, at the end or before the stop `at`: these notes, whole and as large as goes; what the picture's edge would cut is away. */
  function stop(notes, step, k, { sid = step.sid, share = 1, part = false }, at = out.length) {
    const ids = new Set(notes.map(({ id }) => id)), hidden = new Set((step.hide ?? []).map(String)), box = around(notes.map((note) => note.box)), scale = Math.min((screen.room.w * FILL) / box.width, (screen.room.h * FILL) / box.height)
    if (readsAt(notes, box, screen) < SMALL) small.add(k)
    const wide = (screen.page.w / scale) * 1.06, high = (screen.page.h / scale) * 1.06, middle = (screen.room.y + screen.room.h / 2) / screen.page.h
    const seen = { x: box.x + box.width / 2 - wide / 2, y: box.y + box.height / 2 - high * middle, width: wide, height: high }, away = cutBy(seen, box, ids, hidden, all), some = part || sid !== step.sid || step.lit === 'all'
    out.splice(at, 0, {
      ...step, sid, lit: [...ids], cut: onOthers(ids, box, all), box, hide: [...(step.hide ?? []), ...away], aside: [...(step.aside ?? []), ...away], duration: step.duration ? step.duration * share : step.duration,
      camera: { ...step.camera, cover: false, fill: FILL, roll: 0 }, phone: { box, fill: FILL, place: {} }, ...(some && { nodeIds: [...ids], own: (step.own ?? []).filter((id) => ids.has(String(id))) }),
    })
    from.splice(at, 0, k)
  }
  steps.forEach((step, k) => {
    const keep = (one) => { out.push(one); from.push(k) }
    if (step.lift) { keep(step); return }
    if (step.phone?.place && isTall(screen.page ?? {})) { keep({ ...step, phone: closely(step, all) }); return }
    // (its words have no place of their own on a square one: there it is all of what it is about, words and drawing, side by side)
    if (step.phone?.place) { const its = new Set([...(step.nodeIds ?? []), ...(step.own ?? [])].map(String)), seen = all.filter(({ id }) => its.has(id) && !(step.hide ?? []).map(String).includes(id)); if (seen.length) { keep({ ...step, box: around(seen.map(({ box }) => box)), camera: { ...step.camera, cover: false, fill: SIDES, roll: 0 } }); return } }
    const hidden = new Set((step.hide ?? []).map(String)), named = new Set([step.nodeIds ?? []].flat().map(String)), lit = Array.isArray(step.lit) ? new Set(step.lit.map(String)) : null, held = step.box
    const wide = lit && held ? wideOf(step) : null, inView = ({ id, box }) => Boolean(wide) && lit.has(id) && holds(wide, box)
    const about = all.filter((note) => named.has(note.id) && !hidden.has(note.id) && (!lit || lit.has(note.id)) && (!held || meets(held, note.box) || inView(note)))
    const map = about.length >= MAP || (!lit && about.length > 1 && held && readsAt(all.filter(({ box }) => holds(held, box)), held, screen) < READ / 2.5 && all.filter(({ box }) => holds(held, box)).length >= MAP)
    if (map && k === 0 && steps.length > 1) { // (a film begins with its title, not with a map nobody can read yet)
      const next = new Set([steps[1].lit ?? []].flat().map(String)), title = titleOf(all.filter(({ id, box }) => !hidden.has(id) && (!held || holds(held, box, 0.02 * held.width))))
      if (title.length && !next.has('all') && !title.some(({ id }) => next.has(id))) stop(title, step, k, {})
      return
    }
    if (!about.length || map) { if (map) small.add(k); keep({ ...step, camera: { ...step.camera, cover: false, fill: 0.94, roll: 0 }, phone: { box: about.length ? around(about.map(({ box }) => box)) : held ?? around(all.map(({ box }) => box)), fill: 0.94, place: {} } }); return }
    // (what is lit round them and lies in the frame belongs to them: a heading, a source; and so does what is written on one of them)
    const near = all.filter((note) => { const { id, box, text } = note; return !about.some((one) => one.id === id) && !hidden.has(id) && (inView(note) || (held && holds(held, box, 0.02 * held.width) && (!lit || lit.has(id))) || (text && about.some((one) => holds(one.box, box)))) })
    const whole = wide ? withCards([...about, ...near], all.filter(({ id }) => lit.has(id) && !hidden.has(id))) : [...about, ...near], some = litStops(whole, step), stops = some?.stops ?? stopsOf(whole, screen), part = Boolean(some)
    for (const [i, notes] of (some?.left ?? []).entries()) owed.push({ notes, step, k, how: { sid: `${step.sid ?? k}.with${i}`, share: Math.max(0.2, letters(textOf(notes)) / Math.max(1, letters(textOf(whole)))), part } })
    stops.forEach((notes, i) => stop(notes, step, k, stops.length > 1 ? { sid: `${step.sid ?? k}.${i}`, share: Math.max(0.2, letters(textOf(notes)) / Math.max(1, letters(textOf(stops.flat())))), part } : { part }))
  })
  // (the same board twice in a row, and at the end of a film that begins with it again)
  const kept = (k) => [...hiddenIn(steps[from[k]])].sort().join(), twice = (a, b) => kept(a) === kept(b) && same(out[a], out[b])
  const spare = (k) => !screen.told?.(from[k]) && !timed(steps[from[k]])
  if (!screen.plain) for (let k = out.length - 1; k > 0; k -= 1) if (from[k] !== from[k - 1] && spare(k) && (twice(k - 1, k) || (screen.loop && k === out.length - 1 && k > 1 && twice(0, k)))) { const [gone] = from.splice(k, 1); out.splice(k, 1); if (!from.includes(gone)) small.delete(gone) }
  // (asked of the steps as they are in the end: two of them could leave a heading to each other)
  for (const { notes, step, k, how } of owed) {
    const said = notes.filter(({ text }) => letters(text)), words = said.length ? said : notes, least = said.length && readsAt(notes, around(notes.map(({ box }) => box)), screen) >= SMALL ? SMALL : 0
    if (words.every((note) => out.some((one) => shows(one, note, least)))) continue
    // (before what stands under it; where nothing of its step is left, after the steps that come before that)
    const first = from.indexOf(k), later = from.findIndex((one) => one > k), under = first >= 0 && around(words.map(({ box }) => box)).y <= out[first].box.y
    stop(notes, step, k, how, under ? first : later < 0 ? out.length : later)
  }
  // (a time a person chose is for the step as a whole, however many looks it has here)
  const share = steps.map((step, k) => (screen.plain || !timed(step) ? 1 : (step.duration || 0) / Math.max(step.duration || 1, out.reduce((sum, one, i) => sum + (from[i] === k ? one.duration || 0 : 0), 0))))
  return { steps: out.map((one, i) => (share[from[i]] < 1 && one.duration ? { ...one, duration: one.duration * share[from[i]] } : one)), from, small: [...small] }
}
