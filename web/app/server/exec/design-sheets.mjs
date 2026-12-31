// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A design of several pages (two slides, a menu's front and back): each page holds its own words. Pure, no model.
//
//   ownPages({ pages, notes, ink })   which page each note belongs to, and how far it moves to stand on it: Map(id → { page, dx, dy }),
//                                     or null when every note is on its page already, or no reading of the drawing gives each page its own
//   standing({ pages, notes, ink })   what stands on each page: [{ id, notes, head, text, bare, piled }]
//   missingPages(sheets, design)      the pages they asked for that do not stand there, as places in design.pages: [{ i, sure }] (page-talk.mjs pagesFound)
//   sheetsProblem(sheets, design)     what is wrong with them, in words for the agent's second try, or null
//   sheetsTold({ sheets, missing, design, tell })   what the person reads: the agent's own words while they count the pages that are there,
//                                     else a sentence that does (page-talk.mjs)
//
// pages: [{ id, box }] in the order they were drawn. notes: every other one, in that order: { id, index, box, text, size, picture }.
// ink(note, box): where its words really are, { x, y, w, h }.
import { countedPages } from '../../imports/api/common/design/pages-asked.mjs'
import { pageWords, pagesFound, pagesSaid, subjectOf } from './page-talk.mjs'

/** Two pieces of words lie on each other when most of the smaller one is covered. */
const PILED = 0.6
const middle = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
const away = (b, p) => { const c = middle(b); return Math.hypot(Math.max(p.x - c.x, 0, c.x - p.x - p.width), Math.max(p.y - c.y, 0, c.y - p.y - p.height)) }
const covers = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const onEachOther = (a, b) => {
  const wide = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), tall = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return wide > 0 && tall > 0 && wide * tall >= PILED * Math.min(a.w * a.h, b.w * b.h)
}

/** The page a note's middle is on, else the nearest. */
export const nearest = (box, pages) => pages.reduce((best, page) => (away(box, page.box) < away(box, best.box) ? page : best))

/** The line a page is known by: its largest words, when they are short. */
const headOf = (words) => { const top = words.toSorted((a, b) => b.size - a.size)[0]?.text.replace(/\s+/g, ' ').trim() ?? ''; return top.length <= 60 ? top : '' }

/** place: where a note belongs, as ownPages gives it; without one it belongs where it is. */
export function standing({ pages, notes, ink, place = null }) {
  return pages.map((page) => {
    const its = notes.flatMap((note) => {
      const to = place?.get(note.id) ?? { page: nearest(note.box, pages).id, dx: 0, dy: 0 }
      return to.page === page.id ? [{ ...note, box: { ...note.box, x: note.box.x + to.dx, y: note.box.y + to.dy } }] : []
    })
    const words = its.filter((note) => note.text), inks = words.map((note) => ink(note, note.box))
    // (the same words twice are a shadow behind them)
    const piled = inks.reduce((sum, a, i) => sum + inks.slice(i + 1).filter((b, j) => words[i].text !== words[i + 1 + j].text && onEachOther(a, b)).length, 0)
    return { id: page.id, notes: its.map((note) => note.id), head: headOf(words), text: words.map((note) => note.text).join(' '), bare: !words.length && !its.some((note) => note.picture), piled }
  })
}
/** A page nobody could use: nothing on it, or words on words. */
export const unusable = (sheet) => sheet.bare || sheet.piled > 0
const usable = (sheet) => !unusable(sheet)

export function ownPages({ pages, notes, ink }) {
  const apart = !pages.some((a, i) => pages.slice(i + 1).some((b) => covers(a.box, b.box)))
  if (pages.length < 2 || (apart && standing({ pages, notes, ink }).every(usable))) return null
  const byId = new Map(pages.map((page) => [page.id, page]))
  // a note drawn for page two over page one stands on page two as it stood on page one
  const moved = (owner) => new Map(notes.map((note) => {
    const to = byId.get(owner(note)), on = nearest(note.box, pages), still = away(note.box, to.box) === 0
    return [note.id, { page: to.id, dx: still ? 0 : to.box.x - on.box.x, dy: still ? 0 : to.box.y - on.box.y }]
  }))
  const ways = []
  // drawn page by page: each note after its own page
  const order = new Map(notes.map((note) => [note.id, pages.findLast((page) => page.index < note.index)?.id ?? pages[0].id]))
  ways.push((note) => order.get(note.id))
  // named by its page: "slide-2-title", "p2-price"
  const said = new Map(notes.map((note) => [note.id, Number(/(?:^|[-_])(?:slide|page|sheet|side|p|s|pg)[-_]?(\d{1,2})(?=$|[-_])/i.exec(note.id)?.[1] ?? 0)]))
  if (notes.every((note) => !note.text || pages[said.get(note.id) - 1])) ways.push((note) => pages[said.get(note.id) - 1]?.id ?? order.get(note.id))
  // else the words in the order they were drawn, a new page where one would lie on what is there already; a shape goes with the words after it
  const run = new Map()
  let page = 0, held = [], waiting = []
  for (const note of notes) {
    if (!note.text) { waiting.push(note.id); continue }
    const at = nearest(note.box, pages).box, its = { ...note.box, x: note.box.x - at.x, y: note.box.y - at.y }, inked = ink(note, its)
    if (page + 1 < pages.length && held.some((other) => onEachOther(other, inked))) { page += 1; held = [] }
    held.push(inked)
    for (const id of [...waiting, note.id]) run.set(id, pages[page].id)
    waiting = []
  }
  for (const id of waiting) run.set(id, pages[page].id)
  ways.push((note) => run.get(note.id))
  for (const way of ways) {
    const place = moved(way)
    if (standing({ pages, notes, ink, place }).every(usable)) return place
  }
  return null
}

const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0])
const nameOf = (design, sheet, i) => design.pages?.find((page) => page.id === sheet.id)?.label ?? `page ${i + 1}`

/**
 * Which of the pages they asked for nobody can use or see, never by how many stand: one of theirs is gone also when another that nobody
 * asked for stands. sheets: every page of the drawing, in its order.
 */
export function missingPages(sheets, design) {
  const pages = design.pages ?? [], given = pageWords(design.theirRequest ?? design.turns, pages.length)
  return pagesFound(sheets.map((sheet) => ({ ...sheet, ok: usable(sheet) })), pages, pages.map((page, i) => page.about ?? given[i]?.words))
}

/** The sheets a request is about: an empty one more than they asked for is no page of theirs, and is only taken away. */
export const extraSheets = (sheets, design) => (design.pages && !missingPages(sheets, design).length ? sheets.filter((sheet) => sheet.bare) : [])

export function sheetsProblem(all, design) {
  const extra = extraSheets(all, design), sheets = all.filter((sheet) => !extra.includes(sheet)), asked = design.pages?.length ?? 0, faults = []
  const bare = sheets.filter((sheet) => sheet.bare), piled = sheets.filter((sheet) => sheet.piled)
  if (asked && sheets.length !== asked) faults.push(`it has ${sheets.length} ${sheets.length === 1 ? 'page' : 'pages'}, and they asked for ${asked}`)
  if (sheets.length > 1 && bare.length) faults.push(`${listed(bare.map((sheet) => sheet.id))} ${bare.length > 1 ? 'are' : 'is'} empty`)
  if (piled.length && (sheets.length > 1 || asked)) faults.push(`words lie on other words on ${listed(piled.map((sheet) => sheet.id))}`)
  if (!faults.length) return null
  const where = design.pages?.map(({ id, x, y, width, height }) => `${id} from x ${x} to ${x + width} and y ${y} to ${y + height}`).join('; ')
  return `${faults.join('; ')}. Draw the whole ${design.label} again, every page with its own words inside its own rectangle${where ? `: ${where}` : ''}`
}

/** How many pages a drawing put on the slate, whatever it called them: new notes with no words, as large as the design's page, each on a place of its own. */
export function pagesOn(nodes, board, { page }) {
  const old = new Set((board?.nodes ?? []).map(({ options }) => options?.id)), pages = []
  for (const { options: o } of nodes) {
    if (old.has(o.id) || String(o.text ?? '').trim() || o.width * o.height < page.width * page.height * 0.6) continue
    const x = Number(o.xPos) + o.width / 2, y = Number(o.yPos) + o.height / 2
    if (!pages.some((p) => x > p.x && x < p.x + p.w && y > p.y && y < p.y + p.h)) pages.push({ x: Number(o.xPos), y: Number(o.yPos), w: Number(o.width), h: Number(o.height) })
  }
  return pages.length
}
/** The person's reply about pages. sheets: the ones that stand; missing: theirs that do not (missingPages of the whole drawing). */
export function sheetsTold({ sheets, missing, design, tell = '', around = '' }) {
  const asked = design.pages?.length ?? 0, noun = design.id === 'slide' ? 'slide' : 'page', turns = design.theirRequest ?? design.turns, wanted = design.wanted ?? asked
  // (a page whose words were only not found is none to count away)
  const made = missing.length && missing.every(({ sure }) => sure) ? asked - missing.length : sheets.length
  if (missing.length) {
    const words = pageWords(turns, asked), pages = design.pages, told = ({ i, sure }) => { const page = pages[i], given = page.about ?? words[i]?.words; return { sure, words: given?.slice(0, 44).trim(), k: Number(/-(\d+)$/.exec(page.id)?.[1] ?? i + 1), subject: page.about ? subjectOf(page.about) : design.asked || design.theirRequest ? words[i]?.subject : page.label } }
    return pagesSaid({ turns, noun, made, asked, wanted, missing: missing.map(told), around: `${tell}\n${around}` })
  }
  if (wanted > asked) return pagesSaid({ turns, noun, made, asked: made, wanted, around: `${tell}\n${around}` })
  // (a number of pages it names that is not the number there)
  if (made < 2 || (tell && countedPages(tell).every((n) => n === made))) return tell
  return pagesSaid({ turns, noun, made, heads: sheets.map((sheet) => sheet.head), around: `${tell}\n${around}` })
}
