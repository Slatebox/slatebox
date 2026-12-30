// A page of a presentation's file shows whole notes, and whole groups. The stage dims the notes round a step, so one that ends at the
// screen's edge is a neighbor there; on a page nothing is dimmed, half a note looked like a fault, and a table without its last column
// like all there is. A page that would cut a neighbor steps back until its group (a board, a branch, notes that stand together) is on it
// whole, all of it that some step shows. Where words would get too small for that, the group is left out, all but what the step frames, with its lines. A note that is
// then whole on no page has one at the end, when a step showed at least half of it: what only peeked in is no part of the presentation. What the step frames stays, and so do the shapes of a drawing (water, a floor, a street)
// that run off a page. For the files a person makes (slatePdf.js) and the ones the server makes (slate-export.mjs).

/** The smallest letters of a page, as a part of its height: those of a picture's credit (creditedPage.mjs). */
export const SMALLEST_LETTERS = 0.02
/** Whether one sees through a note to what lies under it: no picture, no gradient, and no fill or one of opacity 0. */
export const seenThrough = ({ picture, gradient, fill, opacity }) => !picture && !gradient && (Number(opacity ?? 1) === 0 || /^(?:transparent|none)$/i.test(String(fill ?? '')))
/** How large a note's smallest words are: a paragraph may have a size of its own. */
export const smallestOf = (fontSize, textLines) => Math.min(fontSize, ...(Array.isArray(textLines) ? textLines : []).map((one) => Number(one?.fontSize)).filter((size) => size > 0))
// How much further back a page goes at each try, and how often, once a group is inside its frame but not yet whole (the camera leans).
const BACK = 1.06, TRIES = 8

const cornersOf = ({ x, y, width, height, turn = 0 }) => {
  const lean = (turn * Math.PI) / 180, cos = Math.cos(lean), sin = Math.sin(lean), cx = x + width / 2, cy = y + height / 2
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([across, down]) => { const dx = (across * width) / 2, dy = (down * height) / 2; return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos] })
}
const span = (points, [ax, ay]) => { const at = points.map(([x, y]) => x * ax + y * ay); return [Math.min(...at), Math.max(...at)] }

/** A note's corners on the page. (The slate turns about the middle of a level page.) */
function pointsOn({ frame, roll = 0 }, note) {
  const lean = (roll * Math.PI) / 180, cos = Math.cos(lean), sin = Math.sin(lean), middle = [frame.x + frame.width / 2, frame.y + frame.height / 2]
  return cornersOf(note).map(([x, y]) => { const dx = x - middle[0], dy = y - middle[1]; return [dx * cos - dy * sin + frame.width / 2, dx * sin + dy * cos + frame.height / 2] })
}
const areaOf = (points) => Math.abs(points.reduce((sum, [x, y], i) => { const [nx, ny] = points[(i + 1) % points.length]; return sum + x * ny - nx * y }, 0)) / 2

/** How much of a note is on the page, from 0 to 1. page, top: as for onPage. */
export function partShown(page, note, top = 0) {
  const { width, height } = page.frame, corners = pointsOn(page, note)
  // (cut at each of the page's four edges in turn: axis, where, which side stays)
  const left = [[0, 0, 1], [0, width, -1], [1, height * top, 1], [1, height, -1]].reduce((points, [axis, at, side]) => points.flatMap((to, i) => {
    const from = points.at(i - 1), a = (from[axis] - at) * side, b = (to[axis] - at) * side, cut = [0, 1].map((k) => from[k] + ((to[k] - from[k]) * a) / (a - b))
    return [...(a >= 0 !== b >= 0 ? [cut] : []), ...(b >= 0 ? [to] : [])]
  }), corners)
  return areaOf(left) / (areaOf(corners) || 1)
}

/** Where a note is on the page: 'whole', 'cut' or 'off'. page: slidePage's; top: the part of its height that words over it take. */
export function onPage({ frame, roll = 0 }, note, top = 0) {
  const slack = frame.height * 0.002, points = pointsOn({ frame, roll }, note)
  const [left, right, up, down] = [0, frame.width, frame.height * top, frame.height]
  if (points.every(([x, y]) => x >= left - slack && x <= right + slack && y >= up - slack && y <= down + slack)) return 'whole'
  const page = [[left, up], [right, up], [right, down], [left, down]], side = [points[1][0] - points[0][0], points[1][1] - points[0][1]], long = Math.hypot(...side) || 1
  const apart = [[1, 0], [0, 1], [side[0] / long, side[1] / long], [-side[1] / long, side[0] / long]].some((axis) => { const [a, b] = span(points, axis), [c, d] = span(page, axis); return b <= c + slack || a >= d - slack })
  return apart ? 'off' : 'cut'
}

/** How high the whole page is, in the slate's units: its picture may be only a part of it, below a step's words (slidePage's place). */
const highOf = ({ frame, place, size }) => frame.height * (place && size ? size[1] / place.height : 1)

const holds = (outer, inner, slack = 1) => inner.x >= outer.x - slack && inner.y >= outer.y - slack && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack

const middleOf = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0
const apartBy = (a, b) => Math.max(a.x - b.x - b.width, b.x - a.x - a.width, a.y - b.y - b.height, b.y - a.y - a.height, 0)
const around = (boxes) => {
  const x = Math.min(...boxes.map((box) => box.x)), y = Math.min(...boxes.map((box) => box.y))
  return { x, y, width: Math.max(...boxes.map((box) => box.x + box.width)) - x, height: Math.max(...boxes.map((box) => box.y + box.height)) - y }
}
/** The level box round a note as it is turned. */
const levelBox = (note) => { const points = cornersOf(note); return around(points.map(([x, y]) => ({ x, y, width: 0, height: 0 }))) }

const shared = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
/** Whether most of `note` lies on (or under) `ground`: a callout over a screenshot's rim still belongs to it. */
const liesOn = (note, ground) => { const box = levelBox(note); return shared(box, levelBox(ground)) > 0.5 * box.width * box.height }

/** Where a note's words are, about: across all of it, as high as their lines, where it aligns them. All of it, when it has a picture. */
function toldIn(note) {
  const box = levelBox(note)
  if (!(note.letters > 0) || !(note.chars > 0) || note.pictured || note.turn) return box
  const height = Math.min(box.height, 1.3 * note.letters * (1 + Math.ceil((0.6 * note.letters * note.chars) / Math.max(1, box.width))))
  return { ...box, height, y: box.y + (note.down === 'top' ? 0 : (box.height - height) / (note.down === 'bottom' ? 1 : 2)) }
}
/** Whether `over`, drawn later, covers something `under` says: a twentieth of its words or its picture. (What has no fill covers nothing.) */
const covers = (over, under) => { const told = toldIn(under); return under.reads && !over.clear && shared(levelBox(over), told) > 0.05 * told.width * told.height }

/** ids, in sets that hang together: near(a, b) or a line between them. */
function joined(notes, links, near = () => false) {
  const left = new Map(notes.map((note) => [note.id, note])), out = []
  for (const start of notes) {
    if (!left.delete(start.id)) continue
    const group = [start]
    for (let i = 0; i < group.length; i += 1) for (const [id, other] of left) if (links.get(group[i].id)?.has(id) || near(group[i], other)) { left.delete(id); group.push(other) }
    out.push(group)
  }
  return out
}

/**
 * The groups of a slate's notes that have words or a picture, as sets of ids: a board; the branches of a tree, each without the note
 * they start from; notes that stand no further from each other than a note is large, or lie on one shape (a design). made: for each step,
 * the ids of what a style made for it (a title, its line and its caption are one group). lines: [{ from, to }].
 */
export function groupsOf(notes, { lines = [], made = [] } = {}) {
  const read = notes.filter((note) => note.reads && note.width > 0 && note.height > 0), ids = new Map(read.map((note) => [String(note.id), { ...note, id: String(note.id) }]))
  const groups = []
  const take = (list) => { if (list.length) groups.push(new Set(list.map(({ id }) => id))); for (const { id } of list) ids.delete(id) }
  for (const own of made) take((own ?? []).map((id) => ids.get(String(id))).filter(Boolean))
  for (const note of [...ids.values()]) if (note.id.startsWith('sb-stage-')) take([note])
  const links = new Map()
  for (const { from, to } of lines) for (const [a, b] of [[String(from), String(to)], [String(to), String(from)]]) if (ids.has(a) && ids.has(b) && a !== b) links.set(a, (links.get(a) ?? new Set()).add(b))
  const reach = Math.min(400, Math.max(40, middleOf([...ids.values()].map(({ width, height }) => Math.max(width, height)))))
  const plates = notes.filter((note) => !note.reads && note.width > 0 && note.height > 0).map((plate) => new Set([...ids.values()].filter((note) => liesOn(note, plate)).map(({ id }) => id))).filter(({ size }) => size > 1 && size < ids.size)
  const near = (a, b) => apartBy(a, b) <= reach || plates.some((plate) => plate.has(a.id) && plate.has(b.id))
  for (const whole of joined([...ids.values()], links, near)) {
    const hub = whole.reduce((most, note) => ((links.get(note.id)?.size ?? 0) > (links.get(most.id)?.size ?? 0) ? note : most), whole[0])
    const tree = (links.get(hub.id)?.size ?? 0) > 2 && !whole.some(({ id }) => /^(?:[^:]+:)?(?:lane|card)-/.test(id))
    if (!tree) { take(whole); continue }
    const branches = joined(whole.filter((note) => note !== hub), links), alone = branches.filter((branch) => branch.length === 1 && !links.has(branch[0].id)).flat()
    for (const branch of branches) if (!alone.includes(branch[0])) take(branch)
    for (const rest of joined(alone, links, near)) take(rest)
    take([hub])
  }
  return groups
}

const litOf = ({ lit }) => (Array.isArray(lit) ? lit : [])
const holdsAny = (one, list) => list.some(({ note }) => note !== one.note && liesOn(note, one.note))

/**
 * What a page leaves out, starting from `asked`: what lies on those notes goes with them (a lane's cards), a shape that was only there to
 * hold them, and what they cover, so that nothing covered comes into sight. A note that covers something that stays has to stay too.
 */
function leftWith(seen, asked, stays) {
  const kept = new Set()
  for (;;) {
    const out = new Set([...asked].filter((id) => !kept.has(id)))
    let bared = null
    for (let size = -1; size !== out.size && !bared; ) {
      size = out.size
      const gone = seen.filter(({ id }) => out.has(id))
      for (const one of seen) {
        if (out.has(one.id)) continue
        const over = gone.find(({ note, at }) => at > one.at && covers(note, one.note))
        if (stays(one) || kept.has(one.id)) { if (over) { bared = over; break } continue }
        const carried = gone.some(({ note, at }) => at < one.at && liesOn(one.note, note))
        const plate = !one.note.reads && holdsAny(one, gone) && !seen.some((other) => other !== one && !out.has(other.id) && liesOn(other.note, one.note) && other.note.reads)
        if (over || carried || plate) out.add(one.id)
      }
    }
    if (!bared) return out
    // (what brought it along may be what covers: then that one is tried again without it, and so on)
    kept.add(bared.id)
  }
}

/**
 * A step's page: { page, out: the ids of the notes it leaves out, back: whether it stepped back }. step: { box, lit?, own?, hide?, camera? };
 * notes: [{ id, x, y, width, height, turn?, reads, pictured?, letters?, chars?, down?, clear? }] in the order they are drawn, reads: it has words or a
 * picture, letters: how large its words are, chars: how many, down: where they stand ('top', 'middle', 'bottom'), clear: one sees through it;
 * pageOf(step): its page; top: the part of its height that words over it take; stay: it may not step back;
 * unshown: the ids of notes no step shows (wholePages), which it leaves out alone, whatever their group does.
 */
export function wholePage(step, notes, groups, { pageOf, top = 0, stay = false, unshown = new Set() }) {
  const hidden = new Set((step.hide ?? []).map(String)), own = new Set([...litOf(step), ...(step.own ?? [])].map(String))
  const shown = notes.map((note, at) => ({ note, at, id: String(note.id) })).filter(({ note, id }) => !hidden.has(id) && note.width > 0 && note.height > 0)
  // (a step that frames nothing shows the whole slate)
  const framed = ({ note, id }) => own.has(id) || !step.box || holds(step.box, note)
  const stays = shown.filter(framed), ofId = new Map(shown.map((one) => [one.id, one]))
  // What most of a note of the step lies on is its ground (a lane, a screenshot): it stays, whole or not.
  const grounds = new Set(shown.filter((one) => one.note.reads && !framed(one) && holdsAny(one, stays)).map(({ id }) => id)), isGround = (one) => grounds.has(one.id)
  const free = (one) => one.note.reads && !framed(one) && !isGround(one)
  const alone = (one) => free(one) && unshown.has(one.id)
  const groupOf = new Map(groups.flatMap((group) => [...group].map((id) => [id, group])))
  const first = pageOf(step)
  if (!first) return null
  // Neighbors that are cut, or whole with only a part of their group: a table without its last column looks like all there is.
  const partOn = (page) => {
    const at = new Map(shown.map((one) => [one.id, onPage(page, one.note, top)]))
    return shown.filter((one) => at.get(one.id) !== 'off' && (free(one) || isGround(one)) && !alone(one) && (at.get(one.id) === 'cut' || [...(groupOf.get(one.id) ?? [])].some((id) => ofId.has(id) && at.get(id) !== 'whole' && !framed(ofId.get(id)) && !alone(ofId.get(id)))))
  }
  const readable = (one, page) => !(one.note.letters > 0) || one.note.letters / highOf(page) >= SMALLEST_LETTERS
  // What can be read on the step's page stays readable, and the step's own words get no smaller where they are too small already.
  const words = shown.filter((one) => one.note.letters > 0 && onPage(first, one.note, top) === 'whole' && (readable(one, first) || framed(one)))
  /** The nearest page further back that has `more` whole, with all that was whole already; null when words would get too small. */
  const backFor = (more) => {
    if (stay || step.camera?.cover || !step.box) return null
    const all = [...stays, ...more], whole = around([step.box, ...more.map(({ note }) => levelBox(note))])
    for (let k = 0; k < TRIES; k += 1) {
      const by = BACK ** k - 1, tried = pageOf({ ...step, box: { x: whole.x - (whole.width * by) / 2, y: whole.y - (whole.height * by) / 2, width: whole.width * (1 + by), height: whole.height * (1 + by) } })
      if (![...words, ...more].every((one) => readable(one, tried))) return null
      if (all.every((one) => !one.note.reads || !(more.includes(one) || onPage(first, one.note, top) === 'whole') || onPage(tried, one.note, top) === 'whole')) return tried
    }
    return null
  }
  const refused = new Set()
  let page = first, taken = []
  // What the step shows comes first: a note that is larger than its step knew (its words grew it) was cut on its own page.
  const lit = new Set(litOf(step).map(String)), grown = shown.filter((one) => lit.has(one.id) && one.note.letters > 0 && onPage(first, one.note, top) === 'cut'), ownPage = grown.length ? backFor(grown) : null
  if (ownPage) { page = ownPage; taken = grown }
  for (;;) {
    const next = partOn(page).find(({ id }) => !refused.has(groupOf.get(id)))
    if (!next) break
    const group = groupOf.get(next.id) ?? new Set([next.id]), more = [...taken, ...[...group].map((id) => ofId.get(id)).filter((one) => one && !alone(one))]
    if (!groupOf.has(next.id)) groupOf.set(next.id, group)
    const further = backFor(more)
    if (further) { page = further; taken = more } else refused.add(group)
  }
  // (what only came in as the page stepped back, too small to read, is not brought along)
  if (page !== first) for (const one of shown) if (free(one) && !alone(one) && !taken.some(({ id }) => id === one.id) && !readable(one, page) && onPage(page, one.note, top) !== 'off' && onPage(first, one.note, top) !== 'whole') { groupOf.set(one.id, groupOf.get(one.id) ?? new Set([one.id])); refused.add(groupOf.get(one.id)) }
  const seen = shown.map((one) => ({ ...one, where: onPage(page, one.note, top) })).filter(({ where }) => where !== 'off')
  // (what stands whole on a ground that stays, stays on it)
  const onGround = (one) => one.where === 'whole' && seen.some((other) => isGround(other) && liesOn(one.note, other.note))
  const asked = new Set(seen.filter((one) => alone(one) || (refused.has(groupOf.get(one.id)) && free(one) && !onGround(one))).map(({ id }) => id))
  return { page, out: leftWith(seen, asked, (one) => framed(one) || isGround(one)), back: page !== first }
}

/** `hidden`, and what those notes cover: with a cover gone, what it covers would come into sight. */
function withCovered(notes, hidden) {
  const all = new Set(hidden)
  for (let size = -1; size !== all.size;) {
    size = all.size
    for (const [at, over] of notes.entries()) if (all.has(String(over.id))) for (const under of notes.slice(0, at)) if (!all.has(String(under.id)) && covers(over, under)) all.add(String(under.id))
  }
  return all
}

/**
 * The pages of a file, one for each step that has one: [{ step, index, page, out }], and one more at the end when a note of the slate
 * stands whole on none of them though a step showed at least half of it (its index is that of no step). It has what the steps showed so,
 * and nothing else. What a presenter did not show is brought out by no page, also not by one that steps back. pageOf(step, index), top(index): see wholePage. lines: [{ from, to }].
 * viewOf(step, index): what the presenter shows of a step, where its page shows more than that (beside a strip of words).
 * A step with `lifted` is drawn in 3D: it does not step back, and shows what it lights.
 */
export function wholePages(steps, notes, { pageOf, viewOf = pageOf, top = () => 0, lines = [], most = Infinity }) {
  const groups = groupsOf(notes, { lines, made: steps.map((step) => step.own) })
  const made = new Set(steps.flatMap((step) => step.own ?? []).map(String)), slates = notes.filter((note) => note.reads && note.width > 0 && note.height > 0 && !made.has(String(note.id)) && !String(note.id).startsWith('sb-stage-'))
  const hides = (step, id) => (step.hide ?? []).some((other) => String(other) === id), lights = (step, id) => step.lifted && litOf(step).some((other) => String(other) === id)
  // What the presentation shows: a note that at least half of is on the stage at some step (the step's own view, before its page steps back).
  const views = steps.map((step, index) => ({ step, view: viewOf(step, index), top: top(index) })).filter(({ view }) => view)
  const shown = new Set(slates.filter((note) => views.some((one) => !hides(one.step, String(note.id)) && (lights(one.step, String(note.id)) || partShown(one.view, note, one.top) >= 0.5 - 1e-6))))
  const unshown = new Set(slates.filter((note) => !shown.has(note)).map(({ id }) => String(id)))
  const pages = steps.map((step, index) => ({ step, index, ...wholePage(step, notes, groups, { pageOf: (one) => pageOf(one, index), top: top(index), stay: Boolean(step.lifted), unshown }) })).filter(({ page }) => page)
  const stands = ({ step, page, out, index }, note) => { const id = String(note.id); return !hides(step, id) && (lights(step, id) || (!out.has(id) && onPage(page, note, top(index)) === 'whole')) }
  const stood = new Set(slates.filter((note) => pages.some((one) => stands(one, note))))
  if (pages.length >= most || ![...shown].some((note) => !stood.has(note))) return pages
  // (a note hidden on every step covered nothing on any)
  const always = notes.map(({ id }) => String(id)).filter((id) => made.has(id) || id.startsWith('sb-stage-') || steps.every((step) => hides(step, id)))
  const kept = notes.filter(({ id }) => !always.includes(String(id))), hidden = withCovered(kept, [...unshown].filter((id) => !always.includes(id)))
  const on = [...shown].filter(({ id }) => !hidden.has(String(id)))
  if (!on.some((note) => !stood.has(note))) return pages
  const step = { box: around(on.map(levelBox)), camera: { fill: 0.92, roll: 0 }, hide: [...always, ...hidden] }
  return [...pages, { step, index: steps.length, ...wholePage(step, notes, groups, { pageOf: (one) => pageOf(one, steps.length), stay: true }) }]
}
