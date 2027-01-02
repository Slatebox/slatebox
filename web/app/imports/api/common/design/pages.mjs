// The pages of a slate and what is on them, read from its notes as they are stored, so the canvas, Ask Slatebox and the
// API all mean the same thing by "the page", "the photo" and "the names". Pure: no Meteor, no engine, no DOM.
//
// A page is a note with `page` (slateboxjs src/design). A design drawn before pages, or a starter, is one plain note named
// background with its parts in its group: it reads as a page too (`plain`), and becomes a real one the first time something
// changes it as a page (stampPage).
import { designDrawingOf } from '../design-art/brief.mjs'
import { partNames } from '../part-names.mjs'

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0)
export const boxOf = (o) => ({ x: num(o.x ?? o.xPos), y: num(o.y ?? o.yPos), width: num(o.width), height: num(o.height) })
export const optionsOf = (nodes) => (nodes || []).map((node) => node?.options).filter((o) => o && typeof o.id === 'string')
export const middleIn = (o, box) => { const b = boxOf(o), x = b.x + b.width / 2, y = b.y + b.height / 2; return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height }
export const wordsOf = (o) => String(o?.text ?? '').replace(/\s+/g, ' ').trim()
const isPage = (o) => Boolean(o.page && typeof o.page === 'object')
const isPlain = (o) => o.sbRole === 'background' && typeof o.groupId === 'string' && !o.pageId && !o.sbPart && !wordsOf(o) && num(o.width) >= 100 && num(o.height) >= 100
/** What code draws behind the words of a design (server/design/compose.mjs): its bands and patterns, and the dots and hairlines of its rows. */
export const PATTERN = 'Pattern', LINES = 'Lines'
const UNITS = { px: 1, in: 96, mm: 96 / 25.4 }
const tidy = (n, places = 2) => Math.round(n * 10 ** places) / 10 ** places

// The sizes a plain page may have had, so it is named as people name it.
const PAPER = [['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['A6', 105, 148]]
const INCHES = [[5, 7], [3.5, 2], [4, 3], [8, 8], [2, 6], [6, 4], [3, 2], [5.5, 2], [4.25, 11], [5.5, 8.5], [3, 3], [8.5, 11], [11, 17]]
const close = (a, b) => Math.abs(a - b) <= 1.5
/** A page's size in the unit people know it by, from a box in canvas units. → { unit, w, h } */
export function sizeOfBox({ width, height }) {
  for (const [, w, h] of PAPER) for (const [a, b] of [[w, h], [h, w]]) if (close(width, a * UNITS.mm) && close(height, b * UNITS.mm)) return { unit: 'mm', w: a, h: b }
  for (const [w, h] of INCHES) for (const [a, b] of [[w, h], [h, w]]) if (close(width, a * 96) && close(height, b * 96)) return { unit: 'in', w: a, h: b }
  return { unit: 'px', w: Math.round(width), h: Math.round(height) }
}
/** "5 x 7 in", "A5", "1080 x 1920 px" */
export function sizeWords({ unit, w, h }) {
  if (unit === 'mm') {
    const paper = PAPER.find(([, a, b]) => (close(a, w) && close(b, h)) || (close(b, w) && close(a, h)))
    if (paper) return w > h ? `${paper[0]}, wide` : paper[0]
  }
  return `${tidy(w)} x ${tidy(h)} ${unit}`
}

/** What a page is called when nobody named it: its kind by its size, else "Page". */
function nameOf(o, size) {
  const own = typeof o.pageName === 'string' && o.pageName.trim()
  if (own) return own
  if (size.unit === 'px' && Math.abs(size.w / size.h - 9 / 16) < 0.01) return 'Story'
  return 'Page'
}

// (one written by a program may say no size, or none that is one: it is then as large as it stands on the slate)
const sound = ({ unit, w, h }) => ['in', 'mm', 'px'].includes(unit) && [w, h].every((side) => Number.isFinite(side) && side > 0)
/** The pages of a slate, in the order they are read: a set by its index, else left to right. */
export function readPages(nodes) {
  const all = optionsOf(nodes)
  const pages = all.filter((o) => !o.isComment && (isPage(o) || isPlain(o))).map((o) => {
    const real = isPage(o)
    const box = boxOf(o)
    const parts = all.filter((p) => p.id !== o.id && !p.isComment && !p.set && !isPage(p) && (real ? p.pageId === o.id || (!p.pageId && o.groupId && p.groupId === o.groupId) : p.groupId === o.groupId))
    const size = real && sound(o.page) ? { unit: o.page.unit, w: o.page.w, h: o.page.h } : sizeOfBox(box)
    const set = o.pageSet ? all.find((p) => p.id === o.pageSet) : null
    return { id: o.id, real, plain: !real, box, size, name: nameOf(o, size), set: o.pageSet ?? (o.set && typeof o.set === 'object' ? o.id : null), index: num(o.pageIndex), look: (set?.look ?? o.look) || null, options: o, parts }
  }).filter((page) => page.real || page.parts.length)
  return pages.sort((a, b) => (a.set && a.set === b.set ? a.index - b.index : 0) || Math.round((a.box.y - b.box.y) / 400) || a.box.x - b.box.x)
}
/** The pages that belong together with this one, itself first when it is alone: its set, in order. */
export const setOf = (pages, page) => (page?.set ? pages.filter((other) => other.set === page.set) : page ? [page] : [])

const wordsIn = (page) => new Set(page.parts.filter((o) => kindOf(o) === 'words').map((o) => String(o.text).toLowerCase().replace(/\s+/g, ' ').trim()))
/** The other sizes of a page: the pages of its design that say the same things. A back, or the page with the map, says others; a front that is one drawing goes with the other fronts. */
export function sizesOf(pages, page) {
  const mine = wordsIn(page)
  if (!mine.size) return setOf(pages, page).filter((mate) => mate.id !== page.id && !wordsIn(mate).size && mate.parts.length === page.parts.length)
  return setOf(pages, page).filter((mate) => mate.id !== page.id && mate.parts.some((o) => kindOf(o) === 'words') && [...wordsIn(mate)].filter((words) => mine.has(words)).length >= Math.min(2, mine.size))
}

/** Where these words stand in a text as whole words, from its start: "it" is not in "invited". -1 when they do not. */
export function wordAt(text, said) {
  // (never inside an e-mail or web address, whose parts are no longer than this: a new name leaves those as they are)
  const found = new RegExp(`(?<![\\p{L}\\p{N}@]|[\\p{L}\\p{N}]\\.)${String(said).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['‘’]/g, "['‘’]").replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}]|[^\\s@]{0,64}@|[\\p{L}\\p{N}-]{0,63}\\.\\p{L})`, 'iu').exec(String(text ?? ''))
  return found && String(said).trim() ? found.index : -1
}

/** What a note is to the person who points at it: 'page', 'photo', 'drawing', 'words' or 'note'. */
export function kindOf(o) {
  if (!o) return 'note'
  if (isPage(o) || isPlain(o)) return 'page'
  if (o.image || o.photo?.url) return 'photo'
  if (o.svgContent && (o.artwork || designDrawingOf(o))) return 'drawing'
  if (o.slot === 'picture' || o.slot === 'logo') return 'photo'
  return wordsOf(o) ? 'words' : 'note'
}

/** A logo keeps its shape wherever it goes: it is never cut or stretched to fill a place, as a photo may be. */
export const isLogo = (o) => o?.slot === 'logo' || /(?<!\p{L})logo(?!\p{L})/iu.test(o?.partName ?? '') || Boolean(o?.image) && /(?<!\p{L})logo(?!\p{L})/iu.test(o.photo?.alt ?? '')

const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text)
/** The page a note is on, by its own word, its group, or where its middle lies. */
export function pageFor(pages, o) {
  if (!o) return null
  return pages.find((page) => page.id === o.id) ?? pages.find((page) => page.parts.some((part) => part.id === o.id)) ?? pages.find((page) => middleIn(o, page.box)) ?? null
}

/**
 * What is selected, as the tag, the sentences and the actions read it, or null when nothing here is.
 * → { kind: 'page' | 'photo' | 'drawing' | 'words' | 'note' | 'several', ids, notes, page, label, thumb }
 * Every part of one page selected with it (a page is dragged as one thing) is the page.
 */
export function readSelected(nodes, ids, pages = readPages(nodes)) {
  const all = new Map(optionsOf(nodes).map((o) => [o.id, o]))
  const notes = [...new Set(ids || [])].map((id) => all.get(id)).filter((o) => o && !o.isComment)
  if (!notes.length) return null
  const whole = pages.find((page) => notes.some((o) => o.id === page.id) && notes.every((o) => o.id === page.id || page.parts.some((part) => part.id === o.id)))
  const one = whole ? whole.options : notes.length === 1 ? notes[0] : null
  const page = whole ?? pageFor(pages, notes[0])
  if (!one) return { kind: 'several', ids: notes.map((o) => o.id), notes, page: notes.every((o) => pageFor(pages, o)?.id === page?.id) ? page : null, label: `${notes.length} things`, thumb: null }
  const kind = kindOf(one)
  const where = page ? ` on the ${page.name.toLowerCase()}` : ''
  const label = kind === 'page' ? `${page.name}, ${sizeWords(page.size)}` : kind === 'photo' ? `${one.slot && !one.image ? 'Place for a photo' : 'Photo'}${where}` : kind === 'drawing' ? 'Drawing' : kind === 'words' ? `“${cut(wordsOf(one), 24)}”` : 'Note'
  return { kind, ids: [one.id], notes: [one], page, label, thumb: kind === 'photo' ? one.image ?? null : null }
}

/** A page as the selection sends it to the agent: its size, its slots and its parts, by id. */
export function pageFacts(page) {
  const called = partNames([{ ...page.options, sbRole: 'background' }, ...page.parts]) // (a shape nobody named: the border, the oval behind the title)
  return { id: page.id, name: page.name, size: sizeWords(page.size), x: Math.round(page.box.x), y: Math.round(page.box.y), width: Math.round(page.box.width), height: Math.round(page.box.height),
    parts: page.parts.slice(0, 40).map((o) => ({ id: o.id, kind: kindOf(o), ...(o.partName ? { part: String(o.partName).slice(0, 40) } : called.has(o.id) && { part: called.get(o.id) }), ...(o.slot && { slot: o.slot }), ...(wordsOf(o) && { text: wordsOf(o).slice(0, 160) }) })) }
}

/** The fields that make a note a page of this size: the plan key `page`. */
export const pageFields = ({ width, height, said = '' }, name = null, more = {}) => {
  const px = /px$/.test(said) ? { unit: 'px', w: Math.round(width), h: Math.round(height) } : sizeOfBox({ width, height })
  return { ...px, ...(px.unit !== 'px' && { bleed: px.unit === 'in' ? 0.125 : 3 }), ...(name && { name: name.slice(0, 80) }), ...more }
}
/** The changes that make a plain page, and what is on it, a page the canvas knows. [] for one that is. */
export function stampPage(page, more = {}) {
  if (page.real) return []
  const named = page.name === 'Page' ? {} : { name: page.name }
  const parts = page.parts.map((o) => o.id)
  return [
    { kind: 'update_nodes', target: { ids: [page.id] }, changes: { page: { ...page.size, ...named, ...more } } },
    ...(parts.length ? [{ kind: 'update_nodes', target: { ids: parts }, changes: { design: { page: page.id } } }] : []),
  ]
}

// ---- a thing named in words ------------------------------------------------------------------------------------------

const plain = (text) => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
const sizeOf = (o) => num(o.fontSize) || 12
const DAY = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.? \d{1,2}\b/i
const CLOCK = /\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b|\b\d{1,2}:\d{2}\b|\bnoon\b|\bmidnight\b/i
const PRICE = /[$€£]\s?\d|\bfree\b/i
const ADDRESS = /\b\d{1,5} \p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*)* (?:St|Street|Ave|Avenue|Rd|Road|Ln|Lane|Dr|Drive|Blvd|Way|Place)\b/u
const PHONE = /\+?\d[\d\s().-]{6,}\d/
const CONTACT = /(?<!\S)\S[^\s@]*@\S+\.\S+|\bwww\.|\b\S+\.(?:com|org|net|co|io)\b|\+?\d[\d\s().-]{7,}\d/

/** A page's name in a sentence: "the story", "the A4", "the back for Europe". */
export const spoken = (name) => String(name).toLowerCase().replace(/^a\d$/, (paper) => paper.toUpperCase()).replace(/^(?:wide|square|tall)$/, '$& page').replace(/, (\p{L})(.*)$/u, (_, first, rest) => ` for ${first.toUpperCase()}${rest}`)

/** A page as a reply names it, by its size: "the poster, 18 x 24 in", "the A4", "the Letter page, 8.5 x 11 in". */
export function pageSized({ name, size }) {
  const said = sizeWords(size), own = spoken(name)
  return said.toLowerCase().startsWith(own.toLowerCase()) ? `the ${said}` : `the ${own.replace(/^letter(?=,|$| )/, 'Letter page')}, ${said}`
}

/**
 * The parts of a page some words mean ("the names", "the date", "the photo", "the bird"), or [] when none is meant for
 * sure. page: readPages'. More than one comes back only for words that mean several ("the small words", "the photos").
 */
export function thingsSaid(page, said) {
  const name = plain(said).replace(/^(?:the|our|my|that|this|all|all the|all of the) /, '').replace(/^(?:the) /, '')
  if (!page || !name) return []
  const words = page.parts.filter((o) => kindOf(o) === 'words')
  const pictures = page.parts.filter((o) => kindOf(o) === 'photo'), drawings = page.parts.filter((o) => kindOf(o) === 'drawing')
  const largest = [...words].sort((a, b) => sizeOf(b) - sizeOf(a))
  const top = largest.filter((o) => sizeOf(o) >= sizeOf(largest[0]) * 0.95)
  if (/^(?:words|text|lettering|letters|type|writing)$/.test(name)) return words
  // (somebody's name is where the design has it, though its headline is larger)
  const names = /^names?$/.test(name) ? words.filter((o) => /^(?:name|first|second)$/i.test(o.partName ?? '')) : []
  if (names.length) return names
  if (/^(?:names?|title|headline|heading|header|big (?:words|letters|text)|main (?:words|text|title))$/.test(name)) return top
  if (/^(?:small (?:words|text|print|letters)|details|facts|rest|other words|rest of the (?:words|text))$/.test(name)) return words.filter((o) => !top.includes(o))
  const like = { date: DAY, day: DAY, dates: DAY, time: CLOCK, 'start time': CLOCK, hour: CLOCK, price: PRICE, cost: PRICE, address: ADDRESS, contact: CONTACT, website: CONTACT, phone: PHONE, 'phone number': PHONE, number: PHONE, email: /\S@\S/, 'email address': /\S@\S/ }[name]
  if (like) {
    // "the date" is the one written large, not the "Reply by May 1" at the foot
    // (a design breaks its lines where they fit: "418\nLarch Street" is one address)
    const found = largest.filter((o) => like.test(wordsOf(o)))
    if (found.length === 1 || (found.length > 1 && sizeOf(found[0]) > sizeOf(found[1]))) return [found[0]]
    // (written as large as each other: the one its design calls so)
    const called = { date: 'day', dates: 'day', address: 'place', contact: 'reply', 'start time': 'time', hour: 'time' }[name] ?? name, own = words.filter((o) => plain(o.partName) === called)
    return own.length === 1 ? own : []
  }
  if (/^(?:photos?|pictures?|images?)$/.test(name)) return /s$/.test(name) ? pictures : pictures.length === 1 ? pictures : []
  if (/^(?:drawings?|illustrations?|art|artwork)$/.test(name)) {
    // (one drawn as the page's own, and what stands behind it)
    const main = drawings.filter((o) => plain(o.partName) === 'drawing')
    return /^(?:drawing|illustration)$/.test(name) && drawings.length !== 1 ? (main.length === 1 ? main : []) : drawings
  }
  if (/^logo$/.test(name)) return page.parts.filter(isLogo)
  const named = page.parts.filter((o) => plain(o.partName) === (/^(?:reply|rsvp)(?: line)?$/.test(name) ? 'reply' : /^(?:location|venue)$/.test(name) ? 'place' : name))
  if (named.length === 1) return named
  const one = name.replace(/s$/, '')
  const holds = (text) => new RegExp(`(?:^| )${one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)?(?: |$)`).test(plain(text))
  const drawn = drawings.filter((o) => holds(o.artwork?.title) || holds(o.partName))
  if (drawn.length === 1) return drawn
  const written = words.filter((o) => holds(o.text))
  return written.length === 1 && !drawn.length ? written : []
}
