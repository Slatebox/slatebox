// Where a finished drawing's notes go. Timelines, presentations and pitch decks come with a place for every note: a
// background, a dot on a line and an icon on a card lie over each other on purpose, so they stay as the agent put them.
// Other kinds are a connected tree and laid out as one, until somebody moves a note of it. Only what the agent drew on this
// page is ever moved, never a person's own note.
import { isPlace } from './drawn-place.mjs'
import { treeOperations, treePlaces } from './drawn-tree.mjs'

const GAP = 48
const inReach = (height) => Math.min(5000, Math.max(20, height)) // the heights the engine takes
/** Whether a kind's notes come with places: it asks for no layout, and its tool has a field for them. */
export const givesPlaces = (context) => context?.layoutType?.val === 'none'
  && (context.functions ?? []).some((tool) => Boolean(tool?.parameters?.properties?.notes?.items?.properties?.xPos))

/** Whether the agent left out where this note goes. */
export const withoutPlace = (note) => !isPlace(note?.xPos) || !isPlace(note?.yPos)

/** Whether a note keeps the size the agent planned for it: the text is fitted into it, or it would cover its neighbors. */
export const keepsSize = (context, note) => givesPlaces(context) && !withoutPlace(note) && Number(note.width) > 0 && Number(note.height) > 0

// (a in b)
const inside = (a, b) => b.x <= a.x && b.y <= a.y && b.x + b.width >= a.x + a.width && b.y + b.height >= a.y + a.height

/**
 * Room for the notes whose words need more than was planned: each grows, and the slate gets a strip as high as that right
 * below it. What the agent drew below the strip moves down by it. What the strip crosses grows by it when something in it grows
 * or moves (a background, a card) or when it is an upright line, so nothing comes to lie over a neighbor that did not before. A person's own notes stay, and so does what a
 * person has moved (isOurs).
 */
function makeRoom(notes, short, isOurs) {
  const crossed = (strip, note) => strip.at > note.y + 1 && strip.at < note.y + note.height - 1
  // (what each note has in it: the lowest of ours, and the ones that need more)
  const within = new Map(notes.map((note) => {
    const all = notes.filter((one) => one !== note && inside(one, note))
    return [note, { lowest: Math.max(...all.filter((one) => isOurs(one.id)).map((one) => one.y)), grown: new Set(all.filter((one) => short.has(one.id))) }]
  }))
  // (or one whose own strip was left out, as a strip beside it had made that room already)
  const besideOf = (note, strip) => [...within.get(note).grown].some((one) => strip.at > one.y + 1 && strip.at <= one.y + one.height + 1)
  const holds = (note, strip) => within.get(note).grown.has(strip.note) || within.get(note).lowest >= strip.at - 1 || besideOf(note, strip)
  const isLine = (note) => !note.text?.trim() && note.height > 8 * note.width
  const strips = []
  for (const note of notes.filter((one) => short.has(one.id)).sort((a, b) => a.y + a.height - b.y - b.height)) {
    const bottom = note.y + note.height
    // (a strip beside it has already moved down what lies below)
    const there = strips.reduce((sum, strip) => sum + (strip.at > note.y + 1 && strip.at <= bottom + 1 ? strip.by : 0), 0)
    const by = inReach(short.get(note.id)) - note.height - there
    if (by > 0) strips.push({ at: bottom, by, note })
  }
  const after = notes.map((note) => {
    if (!isOurs(note.id) && !short.has(note.id)) return note
    const down = strips.reduce((sum, strip) => sum + (strip.at <= note.y + 1 ? strip.by : 0), 0)
    const more = strips.reduce((sum, strip) => sum + (strip.note !== note && (holds(note, strip) || (isLine(note) && crossed(strip, note))) && strip.at > note.y + 1 ? strip.by : 0), 0)
    return { ...note, y: isOurs(note.id) ? note.y + down : note.y, height: short.has(note.id) ? Math.max(note.height + more, inReach(short.get(note.id))) : note.height + more }
  })
  return { after, strips }
}

/**
 * The notes the agent draws while this page is open. Notes are { id, x, y, width, height, fitted }, always the whole slate
 * (fitted: the heights the engine gave the note itself, for its words).
 *   add(note, context)              one arrived; answers the note to draw (a change that moves nothing comes without a place)
 *   needs(id, height)               its words need that much, more than was planned
 *   operations(context, notes, how, lines) what lays the drawing out now, none when everything stays (how: the engine's layout;
 *                                   lines: the slate's connections, which note hangs on which)
 *   settled(notes, after)           those operations are done: the notes they saw, and where all notes are now
 */
export function drawnNotes() {
  const fresh = new Set() // arrived, not laid out yet
  const loose = new Set() // the same, without a place
  const heights = new Map() // the height planned for a note that has not been looked at since it was drawn
  const drawn = new Set() // everything drawn here
  const short = new Map() // the height a note needs that was planned too low for its words
  let moving = [] // the notes the last operations move
  const laid = new Map() // where the last layout left what was drawn
  const moved = new Set() // what a person has moved since
  let room = [] // the strips made so far, in the agent's own numbers: { at, by, id and box (the note that grew; no box once it is gone), before (what was drawn by then), of (what it moved or made grow) }
  let making = []
  const asked = new Map() // the place the agent last gave a note, and its size
  const boxOf = (id) => { const { xPos, yPos, width, height } = asked.get(id) ?? {}; return [xPos, yPos, width, height].every(Number.isFinite) ? { id, x: xPos, y: yPos, width, height } : null }
  // The agent goes on in its own numbers: a note stands lower where room was made above it. What came later as a whole (a
  // new slide with all that is on it) goes by its outermost card, so that nothing slips out of it.
  const lower = (id) => {
    const box = boxOf(id), y = asked.get(id)?.yPos
    return room.reduce((sum, strip) => {
      const cards = box ? [...drawn].filter((one) => one !== id && !(strip.before.has(one) && strip.of.has(one))).map(boxOf).filter((card) => card && inside(box, card) && !(strip.box && inside(strip.box, card))) : []
      return sum + (strip.at <= Math.min(y, ...cards.map((card) => card.y)) + 1 ? strip.by : 0)
    }, 0)
  }
  // remembers what the note names of its place, and answers what of it is new
  const askFor = ({ id, xPos, yPos, width, height }) => {
    const was = asked.get(id) ?? {}, news = {}
    if (isPlace(xPos) && Number(xPos) !== was.xPos) news.xPos = Number(xPos)
    if (isPlace(yPos) && Number(yPos) !== was.yPos) news.yPos = Number(yPos)
    asked.set(id, { ...was, ...news, ...(Number(width) > 0 && { width: Number(width) }), ...(Number(height) > 0 && { height: Number(height) }) })
    return news
  }
  // (a note's further pictures are notes of their own, named after it)
  const isDrawn = (id) => drawn.has(String(id).split('_noun_')[0])
  const isFresh = (id) => fresh.has(String(id).split('_noun_')[0])

  const tree = (ids, layout = 'tree') => [{ kind: 'arrange_nodes', target: { ids }, layout }]
  const below = (ids, others) => {
    if (!others.length) return tree(ids)
    const x = Math.min(...others.map((note) => note.x)), y = Math.max(...others.map((note) => note.y + (note.height || 0))) + GAP
    return [{ kind: 'update_nodes', target: { ids }, changes: { x, y } }, { kind: 'arrange_nodes', target: { ids }, layout: 'grid', gap: GAP }]
  }

  return {
    add(note, context) {
      if (note.isUpdate) {
        // a changed note stays where it is when its kind has no places (its numbers mean nothing in a tree), and when the
        // agent only says again where it had put it: a person may have moved it since
        const { xPos, yPos, ...rest } = note
        if (!context?.isConversation) return note
        const news = givesPlaces(context) ? askFor(note) : {}
        if (Object.keys(news).length) { laid.delete(note.id); moved.delete(note.id) } // (the agent moves it)
        // (one that arrived just now is lowered with the rest of its answer, below)
        return { ...rest, ...news, ...('yPos' in news && !fresh.has(note.id) && { yPos: news.yPos + lower(note.id) }) }
      }
      askFor(note)
      for (const strip of [...room, ...making]) for (const list of [strip.before, strip.of]) list.delete(note.id) // (drawn anew)
      for (const list of [laid, moved]) list.delete(note.id)
      for (const strip of [...room, ...making]) if (strip.id === note.id) strip.box = null
      fresh.add(note.id)
      drawn.add(note.id)
      if (withoutPlace(note)) loose.add(note.id)
      if (keepsSize(context, note)) heights.set(note.id, Number(note.height))
      return note
    },

    needs(id, height) { if (height) short.set(id, height) },

    operations(context, notes, how = 'tree', lines = []) {
      // (an older way to start a slate, which draws all of it)
      if (!context?.isConversation) return [{ kind: 'arrange_nodes', target: { all: true }, layout: how }]
      const idsOf = (wanted) => notes.filter(wanted).map((note) => note.id)

      if (!notes.some((note) => laid.has(note.id))) for (const list of [laid, moved]) list.clear() // (nothing left of it: a new drawing)
      for (const note of notes) {
        const was = laid.get(note.id)
        if (was && Math.abs(was.x - note.x) + Math.abs(was.y - note.y) > 2) moved.add(note.id)
      }

      if (!givesPlaces(context)) {
        const news = idsOf((note) => isFresh(note.id) && !laid.has(note.id))
        // (from then on only what is new is placed, below the rest)
        if (moved.size) return news.length ? below(news, notes.filter((note) => !news.includes(note.id))) : []
        const ids = idsOf((note) => isFresh(note.id) || laid.has(note.id) || (!laid.size && note.id === context.mainNodeId))
        moving = ids
        if (!ids.length) return []
        // (the engine's tree, unless it would be far wider than a screen: drawn-tree.mjs)
        const ours = new Set(ids), placed = how === 'tree' && treePlaces(notes.filter((note) => ours.has(note.id)), lines, context.mainNodeId)
        if (placed) return treeOperations(placed, lines)
        // (lines pinned while it was wide follow their notes again)
        const pinned = lines.filter((line) => ours.has(line.from) && ours.has(line.to) && line.fromEnd === 'pinned').map((line) => line.id)
        return [...tree(ids, how), ...(pinned.length ? [{ kind: 'update_connections', connectionIds: pinned, changes: { ends: 'follow' } }] : [])]
      }

      room = room.filter((strip) => notes.some((note) => strip.of.has(note.id)))
      for (const strip of room) if (!notes.some((note) => note.id === strip.id)) strip.box = null
      for (const note of notes) {
        const box = fresh.has(note.id) && boxOf(note.id)
        if (box && Math.abs(note.x - box.x) + Math.abs(note.y - box.y) > 2) moved.add(note.id) // (by a person, before anything was laid out)
      }
      const loosely = notes.filter((note) => loose.has(note.id)), others = notes.filter((note) => !loose.has(note.id))
      // (a height that is neither planned nor the engine's own is a person's)
      const wanting = new Map([...short].filter(([id]) => others.some((note) => note.id === id && (note.fitted?.includes(note.height) || note.height === heights.get(id)))))
      const right = others.map((note) => {
        // measured while it still moved in, a note comes out too tall; a size a person gave it stays
        const height = inReach(heights.get(note.id))
        return height && note.fitted?.includes(note.height) && ![height, heights.get(note.id)].some((one) => Math.abs(note.height - one) <= 1) ? { ...note, height } : note
      }).map((note) => {
        const box = fresh.has(note.id) && !moved.has(note.id) && boxOf(note.id)
        if (!box) return note
        const more = room.reduce((sum, strip) => sum + (strip.box && strip.at > box.y + 1 && inside(strip.box, box) ? strip.by : 0), 0)
        return { ...note, y: note.y + lower(note.id), height: note.height + more }
      })
      const { after: planned, strips } = makeRoom(right, wanting, (id) => isDrawn(id) && !moved.has(id)), changes = new Map()
      making = strips.map(({ at, by, note }) => {
        const { yPos: y = note.y } = asked.get(note.id) ?? {}
        return { at: y + at - note.y, by, id: note.id, box: boxOf(note.id) ?? { ...note, y }, before: new Set(drawn), of: new Set(planned.filter((one, i) => one.y !== right[i].y || one.height !== right[i].height).map((one) => one.id)) }
      })
      planned.forEach((note, i) => {
        const change = { ...(note.y !== others[i].y && { y: note.y }), ...(note.height !== others[i].height && { height: note.height }) }
        if (Object.keys(change).length) changes.set(JSON.stringify(change), [...(changes.get(JSON.stringify(change)) ?? []), note.id])
      })
      return [...[...changes].map(([change, ids]) => ({ kind: 'update_nodes', target: { ids }, changes: JSON.parse(change) })),
        ...(loosely.length ? below(loosely.map((note) => note.id), planned) : [])]
    },

    settled(notes, after) {
      const now = new Map(after.map((note) => [note.id, note]))
      for (const { id } of notes) {
        if ((isDrawn(id) || moving.includes(id)) && !moved.has(id) && now.has(id)) laid.set(id, { x: now.get(id).x, y: now.get(id).y })
      }
      room.push(...making)
      making = []
      for (const { id } of notes) for (const list of [fresh, loose, heights, short]) list.delete(id)
    },
  }
}
