// The slate this page shows, as a list to read (api/common/slate-reading.mjs): what this person sees of it, and nothing else.
// MIT, no Meteor, no React.
import { readingOf } from '../../api/common/slate-reading.mjs'
import { boardsOn, cardsOn, onBoardsChange } from './boardPlaces.mjs'
import { hiddenNotes, onHiddenChange } from './hiddenNotes.mjs'
import { MARK, unseenOn } from './unseenNotes.mjs'

// What a board draws (slateboxjs workshops/native.ts partOf), with the board's own name before it on a slate of many.
const PART = /^((?:[a-z0-9]{1,12}:)?)(lane|card|caption|column|handle)-(.+)$/
const linesIn = (text) => String(text ?? '').split('\n').map((line) => line.replace(/^—\s*/, '').trim()).filter(Boolean).join(', ')
const middleIn = (box, { x, y, width, height }) => box.x <= x + width / 2 && box.x + box.width >= x + width / 2 && box.y <= y + height / 2 && box.y + box.height >= y + height / 2

/**
 * The boards of a slate as readingOf takes them. A board is a heading with its title. It draws a lane as its name, a counter
 * and a column behind both and its cards: here the lane is one heading, in the words the board has for it ("Must, 2 of 3"),
 * and so is a field of a matrix by its caption. A card says what stands on it, under the card or the lane it is in, and leads
 * to the tasks that wait for it. Its grips are for the hand.
 */
function boardParts(engine, notes) {
  const names = new Map(), lanes = new Set(), boards = new Set(), under = new Map(), parts = new Map(), columns = new Map(), out = [], cards = []
  for (const { options } of notes) {
    const [, board, kind, key] = (engine.isDerivedNode?.(engine.nodes.one(options.id)) && PART.exec(options.id)) || []
    if (kind) parts.set(options.id, { board, kind, key })
    if (kind === 'column') columns.set(board + key, options)
  }
  for (const note of notes) {
    const { id, text } = note.options, { board, kind, key } = parts.get(id) ?? {}
    if (!kind) { out.push(note); continue }
    const column = columns.get(board + key), lane = kind === 'lane' || (kind === 'caption' && column && !parts.has(`${board}lane-${key}`))
    if (!lane && kind !== 'card' && (kind !== 'caption' || column)) continue
    const words = lane ? engine.nodes.one(id).svgGroup?.node?.getAttribute('aria-label') : linesIn(text)
    if (words) names.set(id, words)
    if (lane) lanes.add(id)
    else if (kind === 'card') cards.push(note)
    const { x, y, width, height } = (lane && column) || note.options
    out.push({ ...note, options: { ...note.options, x, y, width, height } })
  }
  const around = out.filter(({ options: { id } }) => lanes.has(id)).map(({ options }) => options).sort((a, b) => a.width * a.height - b.width * b.height)
  for (const { options } of cards) { const lane = around.find((one) => middleIn(one, options)); if (lane) under.set(options.id, lane.id) }
  const drawn = new Map(cards.map((note) => [note.options.id, out.find((one) => one.options.id === note.options.id)]))
  for (const { id, title, box } of boardsOn(engine)) {
    const own = id === 'main' ? '' : `${id}:`, heading = `board:${id}`
    if (title.trim()) { boards.add(heading); out.push({ options: { id: heading, text: title, ...box } }) }
    for (const card of cardsOn(engine, id)) {
      const name = `${own}card-${card.id}`, over = `${own}card-${card.parentId}`
      if (!drawn.has(name)) continue
      if (card.parentId && drawn.has(over)) under.set(name, over)
      for (const first of card.dependsOn ?? []) drawn.get(`${own}card-${first}`)?.relationships.associations.push({ parentId: `${own}card-${first}`, childId: name })
    }
  }
  return { nodes: out, names, lanes, boards, under }
}

// What changes in the drawing when a note comes, goes, moves, is written in, or is hidden or shown by its board (the last: the
// mark on a line that ends on an unseen note, hiddenNotes.mjs).
const DRAWN = ['transform', 'aria-label', 'marker-start', 'marker-end', 'opacity', MARK, 'data-line-waits']

/**
 * changed() when the reading may be another: once nothing has changed for `quiet` ms, or after `latest` ms of nothing but
 * changes (a large slate takes a while to read, which a drag would show: then later still). And at once, before the browser
 * shows anything, when this person sees other notes than before, so that one a board hides again is named nowhere. Until
 * the returned function is called.
 */
export function onReadingChange(slate, changed, quiet, latest = Infinity) {
  const engine = slate?.v2 ?? slate, drawing = engine?.canvas?.node, sees = () => [...unseenOn(engine)].sort().join('\n')
  if (!drawing) return () => {}
  let soon = 0, since = 0, took = 0, last = sees()
  const now = () => {
    const began = performance.now()
    clearTimeout(soon)
    since = 0
    last = sees()
    changed()
    took = performance.now() - began
  }
  const look = () => {
    if (sees() !== last) return now()
    since ||= performance.now()
    clearTimeout(soon)
    soon = setTimeout(now, Math.max(0, Math.min(quiet, since + Math.max(latest, 20 * took) - performance.now())))
  }
  const watch = new MutationObserver(look), stops = [onHiddenChange(slate, now), onBoardsChange(slate, look)]
  watch.observe(drawing, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: DRAWN })
  return () => { watch.disconnect(); clearTimeout(soon); stops.forEach((stop) => stop()) }
}

/** slate: the page's, or the engine's. */
export function seenReading(slate) {
  const engine = slate?.v2 ?? slate, unseen = unseenOn(engine)
  // (whoever has answered sees it in full, and it waits for them no more)
  const faint = (id) => Number(engine.nodes?.one?.(id)?.svgGroup?.node?.getAttribute('opacity') ?? 1) < 1
  const waiting = new Set([...hiddenNotes(engine)].filter((id) => !unseen.has(id) && faint(id)))
  const notes = (engine.nodes?.allNodes ?? []).map(({ options, relationships }) => ({ options, relationships: { associations: [...(relationships?.serialize?.().associations ?? [])] } }))
  const { nodes, ...board } = boardParts(engine, notes)
  return readingOf({ options: { name: engine.options?.name }, nodes }, { unseen, waiting, ...board })
}
