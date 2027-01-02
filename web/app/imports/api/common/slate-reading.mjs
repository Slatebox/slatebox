// A slate as a list to read: every note once, in reading order, each saying what it leads to. Pure: no React, no Meteor.
// Notes joined by lines stay together, and a step never comes before what leads to it. A note that wholly holds another
// is a heading over it (holds-note.mjs). A line that leaves its frame is only said: it moves nothing.
import { isInkNote, notePos } from 'slateboxjs/operations'
import { inReadingOrder } from './design/reading-order.mjs'
import { withoutDrillMark } from './drill-mark.mjs'
import { holdsNote } from './holds-note.mjs'
import { altOf } from './photos/photo-note.mjs'

const WAITS = 'hidden until its board is answered'
const MOST_NAMES = 5, NAME_LENGTH = 60
const RIGHT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u

const plain = (text) => String(text ?? '').replace(/&nbsp;/g, ' ').split('\n').map(withoutDrillMark).join(' ').replace(/\s+/g, ' ').trim()
const short = (words) => (words.length > NAME_LENGTH ? `${words.slice(0, NAME_LENGTH - 1).trimEnd()}…` : words)
const many = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`
const inOneLine = (all) => (all.length < 3 ? all.join(' and ') : `${all.slice(0, -1).join(', ')}, and ${all.at(-1)}`)

/** What a style or a presentation added: how the slate is shown, not what it says (mermaid/export.mjs isDecoration, but a legend is read). */
export const isStyling = (options) => /^sb-stage-/.test(`${options?.id ?? ''}`) || options?.decoration === true || (typeof options?.styleRole === 'string' && options.styleRole !== '')

/** A note's own words, or '' when it has none. */
function wordsOf(options) {
  const name = options.image ? plain(options.name) : ''
  return plain(options.text) || plain(altOf(options)) || plain(options.pageName) || (name !== String(options.id) ? name : '')
}

/**
 * slate: { options: { name }, nodes: [{ options, relationships: { associations } }] }, as it is stored or as the page holds it.
 * unseen: ids of notes this person does not see: they, and the lines that end on them, never come out. waiting: ids of
 * notes a board still hides from others, which this person sees faint. names: id → what a board calls that note. lanes,
 * boards: ids of what is a board's lane, or a whole board: headings, with cards or without. under: id → the id of what a
 * board puts that card under, wherever it stands.
 * → { title, count, items: [{ id, depth, heading, words, leads, says }] }
 */
export function readingOf(slate, { unseen = new Set(), waiting = new Set(), names = new Map(), lanes = new Set(), boards = new Set(), under = new Map() } = {}) {
  let strokes = 0
  const notes = new Map(), all = (Array.isArray(slate?.nodes) ? slate.nodes : []).filter(({ options } = {}) => options?.id !== undefined && !options.isComment && !isStyling(options) && !unseen.has(options.id))
  for (const { options } of all) {
    if (isInkNote(options)) { strokes += 1; continue }
    const id = String(options.id), words = plain(names.get(id)) || wordsOf(options)
    notes.set(id, { id, options, words, box: { ...notePos(options, 0), width: Number(options.width) || 0, height: Number(options.height) || 0, id, right: RIGHT.test(words) }, inside: [] })
  }
  let lines = linesOf(all, notes)
  const joined = new Set(lines.flatMap(({ from, to }) => [from, to]))
  const pages = new Set([...notes.values()].map(({ options }) => String(options.pageId || '')).filter((id) => notes.has(id)))
  hold(notes, joined, under)
  const depth = (note) => { let n = 0; for (let up = note.holder; up; up = up.holder) n += 1; return n }
  for (const [note] of [...notes.values()].map((one) => [one, depth(one)]).sort(([, a], [, b]) => b - a)) { // (what it holds comes before it, also where a board put a larger card under a smaller one)
    const listed = note.inside.reduce((n, one) => n + (one.listed ?? 1), 0)
    // only how something looks: the ground or the card of an infographic, a mark of its chart, a colored box behind one text
    note.silent = !note.words && !pages.has(note.id) && (listed === 1 || (Boolean(note.options.sbRole) && !joined.has(note.id)))
    note.listed = note.silent ? listed : 1
    note.frames = note.inside.some(({ id }) => under.get(id) !== note.id) ? listed : 0 // (a card with cards under it is a card)
  }
  // a line to a box around one note is a line to that note
  const meant = (id) => { let note = notes.get(id); while (note.silent && note.listed === 1) note = note.inside.find((one) => one.listed === 1); return note.id }
  lines = lines.map((line) => ({ ...line, from: meant(line.from), to: meant(line.to), same: line.from === line.to })).filter(({ from, to, same }) => from !== to || same)
  const items = inOrder(notes, lines, new Set([...pages, ...lanes, ...boards])), of = (ids) => items.filter(({ id }) => ids.has(id)).length
  const framed = items.filter(({ heading, id }) => heading && ![pages, lanes, boards].some((ids) => ids.has(id))).length
  const counts = [[items.length - framed - of(pages) - of(lanes) - of(boards), 'note'], [framed, 'frame'], [of(lanes), 'lane'], [of(pages), 'page'], [of(boards), 'board'], [strokes, 'pen stroke']]
  nameTheRest(items, notes, pages)
  const leads = leadsOf(items, lines, notes)
  return {
    title: plain(slate?.options?.name) || 'Untitled slate',
    count: counts.filter(([n]) => n > 0).map(([n, one]) => many(n, one)).join(', ') || 'No notes yet',
    items: items.map((item) => { const to = leads.get(item.id) ?? ''; return { ...item, leads: to, says: [item.words, to, waiting.has(item.id) && WAITS].filter(Boolean).join(', ') } }),
  }
}

/** Each line, from where it starts to where its arrowhead is: { from, to, label, kind }, kind '>' | '-' (no arrowhead) | '=' (one at each end). Both its notes hold it: it is here twice. */
function linesOf(all, notes) {
  const out = []
  for (const { options, relationships } of all) for (const line of relationships?.associations ?? []) {
    const from = String(line.parentId ?? options.id), to = String(line.childId)
    if (!notes.has(from) || !notes.has(to)) continue // (an end on the open canvas is no note)
    const there = line.showChildArrow !== false, back = line.showParentArrow === true
    out.push({ ...(back && !there ? { from: to, to: from } : { from, to }), label: plain(line.label), kind: there !== back ? '>' : there ? '=' : '-' })
  }
  return out
}

const bySize = (notes) => [...notes.values()].sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)

/** Puts each note inside the smallest one around it, on its page, or where its board has it; an icon on its note is part of that note and goes. */
function hold(notes, joined, under) {
  const sized = bySize(notes)
  sized.forEach((note, i) => {
    for (let k = i + 1; k < sized.length && !note.holder; k += 1) if (holdsNote(sized[k].box, note.box)) note.holder = sized[k]
  })
  const put = (note, over) => {
    let up = over
    while (up && up !== note) up = up.holder
    if (note && over && !up) note.holder = over // (never round in a ring)
  }
  for (const note of sized) put(note, notes.get(String(note.options.pageId || '')))
  for (const [id, by] of under) put(notes.get(id), notes.get(by))
  const holds = new Set(sized.map(({ holder }) => holder))
  const isIcon = (note) => { const { id, words, options: { groupId }, holder } = note; return !words && groupId && holder && [holder.id, holder.options.groupId].includes(groupId) && !joined.has(id) && !holds.has(note) }
  for (const note of sized) if (isIcon(note)) notes.delete(note.id)
  for (const note of notes.values()) note.holder?.inside.push(note)
}

function inOrder(notes, lines, heads) {
  const next = new Map()
  // a line counts between two that stand side by side; what a silent note holds stands beside what is around it
  const standing = (note) => { const out = [note]; while (out.at(-1).holder?.silent) out.push(out.at(-1).holder); return out }
  for (const { from, to } of lines) {
    const ends = standing(notes.get(to))
    for (const a of standing(notes.get(from))) {
      const b = ends.find((one) => one.holder === a.holder)
      if (!b) continue
      if (a !== b) next.set(a, (next.get(a) ?? new Set()).add(b))
      break
    }
  }
  const items = [], go = [...sideBySide([...notes.values()].filter(({ holder }) => !holder), next)].reverse().map((note) => [note, 0])
  while (go.length) {
    const [note, depth] = go.pop(), { id, words, silent, inside } = note
    if (!silent) items.push({ id, depth, heading: note.frames > 0 || heads.has(id), words })
    for (const one of sideBySide(inside, next).reverse()) go.push([one, silent ? depth : depth + 1])
  }
  return items
}

/** What has no words of its own says what it is; a frame, the first words in it. */
function nameTheRest(items, notes, pages) {
  const named = items.map(({ words }) => words)
  items.forEach((item, i) => {
    if (named[i]) return
    const { frames, options: { image, svgContent } } = notes.get(item.id)
    let first = ''
    for (let k = i + 1; k < items.length && items[k].depth > item.depth && !first; k += 1) first = named[k]
    item.words = pages.has(item.id) ? 'Page without a name' : image || svgContent ? 'Picture without words' : !item.heading ? 'Note without words' :
      first ? `Frame with ${short(first)}${frames > 1 ? ` and ${frames - 1} more` : ''}` : 'Frame without words'
    notes.get(item.id).words = item.words
  })
}

/** Notes of one frame in order: by where they stand, and those joined by lines together, each after all that lead to it. */
function sideBySide(some, next) {
  const notes = new Map(some.map((note) => [note.box, note])), placed = inReadingOrder(some.map(({ box }) => box)).map((box) => notes.get(box))
  if (!placed.some((note) => next.has(note))) return placed
  const at = new Map(placed.map((note, i) => [note, i])), byPlace = (a, b) => at.get(a) - at.get(b)
  const leads = new Map(placed.map((note) => [note, [...(next.get(note) ?? [])].sort(byPlace)])), beside = new Map(placed.map((note) => [note, []]))
  for (const [a, to] of leads) for (const b of to) { beside.get(a).push(b); beside.get(b).push(a) }
  // where a loop closes, its last line leads nowhere: what is left has a beginning
  const led = new Set([...leads.values()].flat()), state = new Map()
  for (const start of [...placed.filter((note) => !led.has(note)), ...placed]) {
    if (state.has(start)) continue
    state.set(start, 'open')
    for (const way = [[start, 0]]; way.length;) {
      const step = way.at(-1), to = leads.get(step[0])
      if (step[1] === to.length) { state.set(step[0], 'done'); way.pop(); continue }
      const one = to[step[1]]
      if (state.get(one) === 'open') to.splice(step[1], 1)
      else { step[1] += 1; if (!state.has(one)) { state.set(one, 'open'); way.push([one, 0]) } }
    }
  }
  const waits = new Map(placed.map((note) => [note, 0])), out = new Set()
  for (const to of leads.values()) for (const one of to) waits.set(one, waits.get(one) + 1)
  for (const first of placed) {
    if (out.has(first)) continue
    const together = new Set([first])
    for (const note of together) for (const one of beside.get(note)) together.add(one)
    const go = [...together].filter((note) => !waits.get(note)).sort(byPlace).reverse()
    while (go.length) {
      const note = go.pop()
      out.add(note)
      const ready = leads.get(note).filter((one) => { waits.set(one, waits.get(one) - 1); return !waits.get(one) })
      go.push(...ready.reverse())
    }
  }
  return [...out]
}

/** id → "leads to Approve (yes) and Ask the manager (no)". */
function leadsOf(items, lines, notes) {
  const at = new Map(items.map(({ id }, i) => [id, i])), loop = loopsOf([...at.keys()], lines.filter(({ kind }) => kind === '>')), of = new Map()
  const say = (from, how, to, label) => {
    const ways = of.get(from) ?? of.set(from, new Map()).get(from), ends = ways.get(how) ?? ways.set(how, new Map()).get(how), labels = ends.get(to) ?? ends.set(to, new Set()).get(to)
    if (label) labels.add(label)
  }
  for (const { from, to, label, kind } of lines) {
    if (kind === '>' || from === to) say(from, from === to || (loop.get(from) === loop.get(to) && at.get(to) < at.get(from)) ? 'leads back to' : 'leads to', to, label)
    else for (const [a, b] of [[from, to], [to, from]]) say(a, kind === '=' ? 'goes both ways with' : 'joined with', b, label)
  }
  return new Map([...of].map(([id, ways]) => [id, ['leads to', 'leads back to', 'goes both ways with', 'joined with'].filter((how) => ways.has(how)).map((how) => {
    const ends = [...ways.get(how)].sort(([a], [b]) => at.get(a) - at.get(b)), few = ends.length > MOST_NAMES + 1 ? ends.slice(0, MOST_NAMES) : ends
    const named = few.map(([to, labels]) => `${to === id ? 'itself' : short(notes.get(to).words)}${labels.size ? ` (${[...labels].join(', ')})` : ''}`)
    return `${how} ${inOneLine(few.length < ends.length ? [...named, `${ends.length - few.length} more`] : named)}`
  }).join(', ')]))
}

/** id → a number, the same for notes that each lead to the other in the end. */
function loopsOf(ids, lines) {
  const on = new Map(ids.map((id) => [id, []])), back = new Map(ids.map((id) => [id, []])), ended = [], seen = new Set(), out = new Map()
  for (const { from, to } of lines) { on.get(from).push(to); back.get(to).push(from) }
  for (const start of ids) {
    if (seen.has(start)) continue
    seen.add(start)
    for (const way = [[start, 0]]; way.length;) {
      const step = way.at(-1), one = on.get(step[0])[step[1]]
      step[1] += 1
      if (one === undefined) ended.push(way.pop()[0])
      else if (!seen.has(one)) { seen.add(one); way.push([one, 0]) }
    }
  }
  ended.reverse().forEach((start, n) => {
    for (const go = out.has(start) ? [] : [start]; go.length;) { const id = go.pop(); if (!out.has(id)) { out.set(id, n); go.push(...back.get(id)) } }
  })
  return out
}
