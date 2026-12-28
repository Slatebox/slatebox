// Notes on the clipboard: what Copy on one slate puts there and Paste on another reads, in the same tab, another tab or
// another window. Beside the notes' words (an email gets those) the clipboard's HTML holds a packet: the notes with their
// looks, drawings and places, the lines between them, and which were groups or on one page.
//
// packNotes writes it from an open canvas. Notes, groups and lines get names of the packet's own (n1, g1), and what belongs
// to people or to that slate stays there: comments, who wrote a note, votes, what a connection keeps up to date, a link to
// another slate by its id. Of the slate itself it names the id alone (`from`), never its address, which opens a slate shared
// by its link: a paste hands it to the server, which looks up whether that slate is a class's (server/classroom/notes-arrive.mjs).
//
// readNotes takes a packet as what it is, somebody else's data. Only the fields listed here are read, each checked by its
// kind; a drawing goes through the reader every import uses; a picture is one this app stored, one held in its own
// address, or, where the packet was copied in this very browser (`trusted`), the one the note had. Nothing here throws.
// What could not come along is counted, and said in one sentence (pastedLine).
//
// Pure: runs in the browser and on the server (scripts/notes-clipboard.test.mjs).
import { isInkNote, parseMediaUrl } from 'slateboxjs/operations'
import { readableNote } from './readable-slate.mjs'
import { readDrawing } from './svg-repair.mjs'
import { sheetLimits } from './svg-sheet.mjs'
import { finish } from './steps.mjs'
import { loadsNothing, plainFont } from './svg-values.mjs'
import { isStoredPhotoKey } from './stored-photo.mjs'
import { webAddress } from './web-link.mjs'
import { placeOf } from './free-spot.mjs'
import { isPictureFact } from './picture-credit.mjs'
import { waitingWords } from './waiting-words.mjs'

export const NOTES_ATTRIBUTE = 'data-slatebox-notes'
/** The most one copy holds. (A slate takes more; a paste is one step on one canvas.) */
export const CLIPBOARD_LIMITS = Object.freeze({ notes: 500, lines: 1000, bytes: 8_000_000, text: 20_000, drawing: 2_000_000, picture: 3_000_000 })
const FAR = 1_000_000
const VERSION = 1

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const own = (object, key) => Object.hasOwn(object, key)
const slateId = (value) => typeof value === 'string' && /^[\w-]{1,200}$/.test(value)

// ---------- what a field may hold ----------

const number = (least = -FAR, most = FAR) => (value) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(least, value)) : undefined)
const yes = (value) => (typeof value === 'boolean' ? value : undefined)
const oneOf = (...values) => (value) => (values.includes(value) ? value : undefined)
/** A short name out of a list the canvas knows ("dashed", "bold", "rectangle"): letters, digits, spaces and dashes. */
const name = (value) => (typeof value === 'string' && value.length <= 60 && /^[\w .-]*$/.test(value) ? value : undefined)
const words = (most) => (value) => (typeof value === 'string' ? value.slice(0, most) : undefined)
/** A color or a gradient's name: it calls nothing and ends nothing. (One no canvas reads is made readable at the end.) */
const color = (value) => (typeof value === 'string' && value.length <= 200 && !/[;{}<>\\]|\/\*/.test(value) && loadsNothing(value) ? value : undefined)
/** A font, or a list of them as a plain note has ("Arial, sans-serif"): each by its plain name, in quotes or not. */
const font = (value) => (typeof value === 'string' && value.length <= 200 && value !== 'inherit' && value.split(',').every((each) => { const family = each.trim().replace(/^(["'])(.*)\1$/, '$2'); return !family.includes("'") && plainFont(family, '') }) ? value : undefined)
const size = (value) => (typeof value === 'string' ? (/^\d{1,4}(?:\.\d+)?(?:px|pt)?$/.test(value) ? value : undefined) : number(0, 4000)(value))
const outline = (value) => (typeof value === 'string' && value.length <= 200_000 && (/^[\sMmLlHhVvCcSsQqTtAaZz0-9.,eE+-]*$/.test(value) || /^[A-Za-z][\w-]{0,59}$/.test(value)) ? value : undefined)

/** A record of plain values (a gradient, a page's size, a stroke's points): no deeper and no larger than one ever is. says: its texts are words to read, not values to draw with. */
function plain(value, { depth = 5, room = { left: 60_000 }, says = false } = {}) {
  room.left -= 1
  if (room.left < 0) return undefined
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string') return value.length <= 2000 && (says || (!/[<>\\{}]/.test(value) && loadsNothing(value))) ? value : undefined
  if (typeof value !== 'object' || depth <= 0) return undefined
  if (Array.isArray(value)) {
    const list = value.map((item) => plain(item, { depth: depth - 1, room, says }))
    return list.includes(undefined) ? undefined : list
  }
  const out = {}
  for (const [key, item] of Object.entries(value)) {
    if (!/^[A-Za-z][\w-]{0,40}$/.test(key) || ['constructor', 'prototype'].includes(key)) continue
    const read = plain(item, { depth: depth - 1, room, says })
    if (read !== undefined) out[key] = read
  }
  return out
}
const record = (value) => (isObject(value) ? plain(value) : undefined)
const list = (value) => (Array.isArray(value) ? plain(value) : undefined)

// Every field of a note that goes along. One that is not here stays behind.
const NOTE_FIELDS = Object.freeze({
  text: words(CLIPBOARD_LIMITS.text),
  width: number(1, 100_000), height: number(1, 100_000),
  fontSize: size, fontFamily: font, fontColor: color, foregroundColor: color, fontStyle: name, fontWeight: (value) => name(value) ?? number(1, 1000)(value),
  textOpacity: number(0, 1), textXAlign: oneOf('left', 'center', 'middle', 'right'), textYAlign: oneOf('top', 'middle', 'center', 'bottom'),
  textOffset: record, textBounds: record, textLines: list, textInset: record, textTransform: name, letterSpacing: number(-100, 100), lineHeight: number(0.1, 10), numeric: (value) => name(value) ?? record(value),
  backgroundColor: color, borderColor: color, borderWidth: number(0, 1000), borderStyle: name, borderOpacity: number(0, 1), borderDisplayOnly: yes,
  opacity: number(0, 1), fillGradient: record, elevation: (value) => name(value) ?? number(0, 100)(value), shadowColor: color, glow: record,
  shape: outline, shapeHint: outline, vectorPath: outline, fillRule: oneOf('nonzero', 'evenodd'), textBox: record,
  imageOrigWidth: number(1, 100_000), imageOrigHeight: number(1, 100_000), imageFit: oneOf('cover', 'contain'), imageCrop: record,
  origVectWidth: number(0, 100_000), origVectHeight: number(0, 100_000), hasResized: yes,
  rotate: record, filters: record, animations: record, artwork: record, ink: record, iconFor: words(200), pinUnderneath: yes, defaultShaped: yes,
  isLocked: yes, allowDrag: yes, allowMenu: yes, allowContext: yes, allowResize: yes,
  showMenu: yes, showColorTab: yes, showTextTab: yes, showAITab: yes, showShapeTab: yes, showImageTab: yes, showEffectTab: yes,
  lineColor: color, lineOpacity: number(0, 1), lineEffect: name, lineType: name, lineCurveType: name, lineCurviness: number(-10, 10), lineWidth: number(0, 200),
  // 3D: how thick, how deep, what it is made of
  solidKind: oneOf('add', 'cut', 'flat'), solidThickness: number(0, 100_000), solidDepth: number(0, 100_000), solidBase: number(), solidForm: name,
  // a design: the page, its set and look, and each part's place in it (pageId and pageSet are names in the packet)
  page: record, pageName: words(80), pageIndex: number(), set: record, look: record, partName: words(40), slot: oneOf('words', 'picture', 'logo'),
  textFit: oneOf('grow', 'shrink', 'fill', 'fixed'), textSet: record, styleRefs: record,
})
const LINE_FIELDS = Object.freeze({
  lineColor: color, lineOpacity: number(0, 1), lineEffect: name, lineDash: oneOf('solid', 'dashed', 'dotted'), lineType: name, lineCurveType: name, lineCurviness: number(-10, 10),
  lineWidth: number(0, 200), isStraightLine: yes, blnStraight: yes, showParentArrow: yes, showChildArrow: yes,
  sourceAnchor: record, targetAnchor: record, label: words(500), labelPosition: number(0, 1), labelFontSize: number(1, 200),
})
const fieldsOf = (value, fields) => {
  const out = {}
  for (const [key, read] of Object.entries(fields)) {
    if (!own(value, key) || value[key] === null) continue
    const item = read(value[key])
    if (item !== undefined) out[key] = item
  }
  return out
}

// ---------- copy ----------

const reading = (a, b) => (Math.abs(a.y - b.y) > Math.min(a.height, b.height) / 2 ? a.y - b.y : a.x - b.x)

/**
 * The packet of these notes (`notes`: their options, in the order they are stacked in; `lines`: [{ from, to, data }] by
 * their ids), or null when nothing of them goes along. cards: how many of them are cards of a board. from: the id of their slate.
 */
export function packNotes({ notes, lines = [], cards = 0, from = null }) {
  const taken = notes.filter((options) => options && !options.isComment && options.hidden !== true)
  if (!taken.length) return null
  const ids = new Map(taken.map((options, at) => [options.id, `n${at + 1}`])), groups = new Map()
  const packed = taken.map((options) => {
    const at = placeOf(options), out = { ...fieldsOf(options, NOTE_FIELDS), id: ids.get(options.id), x: at.x, y: at.y }
    if (options.groupId) {
      if (!groups.has(options.groupId)) groups.set(options.groupId, `g${groups.size + 1}`)
      out.groupId = groups.get(options.groupId)
    }
    for (const key of ['pageId', 'pageSet']) if (ids.has(options[key])) out[key] = ids.get(options[key])
    const drawing = options.svgContent || options.svgString
    if (typeof drawing === 'string') out.svgContent = drawing
    if (typeof options.image === 'string' && options.image) out.image = options.image
    if (isObject(options.photo)) out.photo = { url: options.photo.url, width: options.photo.width, height: options.photo.height, alt: options.photo.alt }
    // (a found picture's credit goes wherever the picture goes; what else the note's facts say is the slate's)
    const credit = Array.isArray(options.cite?.facts) ? options.cite.facts.filter(isPictureFact) : []
    if (out.image && credit.length) out.cite = { facts: credit }
    if (typeof options.media?.url === 'string') out.media = { url: options.media.url, start: options.media.start, end: options.media.end, title: options.media.title, poster: options.media.poster, posterWidth: options.media.posterWidth, posterHeight: options.media.posterHeight }
    if (options.link?.show && options.link.type === 'url') out.link = { data: options.link.data }
    return out
  })
  const kept = lines.filter(({ from, to }) => ids.has(from) && ids.has(to)).map(({ from, to, data }) => ({ from: ids.get(from), to: ids.get(to), ...fieldsOf(data ?? {}, LINE_FIELDS) }))
  return { v: VERSION, notes: packed, ...(kept.length && { lines: kept }), ...(cards && { cards }), ...(slateId(from) && { from }) }
}

/** The notes' words, as they are read: from the top, and from the left within a row. */
export function wordsOfNotes(packet) {
  return [...packet.notes].sort((a, b) => reading({ height: 0, ...a }, { height: 0, ...b })).map((note) => String(note.text ?? '').trim() || note.photo?.alt || note.media?.title || '').filter(Boolean).join('\n')
}

const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text)
  let out = ''
  for (let at = 0; at < bytes.length; at += 0x8000) out += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(out)
}
const fromBase64 = (text) => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)))
const escaped = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** What goes on the clipboard: { text, html, packed }, or null when it is more than one copy holds. */
export function clipboardOf(packet) {
  if (!packet || packet.notes.length > CLIPBOARD_LIMITS.notes) return null
  const packed = toBase64(JSON.stringify(packet))
  if (packed.length > CLIPBOARD_LIMITS.bytes) return null
  const text = wordsOfNotes(packet)
  const html = `<div ${NOTES_ATTRIBUTE}="${packed}">${text.split('\n').map((line) => `<p>${escaped(line)}</p>`).join('')}</div>`
  return { text, html, packed }
}

// ---------- paste ----------

const PACKED = new RegExp(`\\s${NOTES_ATTRIBUTE}="([A-Za-z0-9+/=]+)"`)
/** The packet's letters in the clipboard's HTML, or null when it holds no notes. */
export const packedIn = (html) => (typeof html === 'string' && html.length <= CLIPBOARD_LIMITS.bytes * 1.5 ? PACKED.exec(html)?.[1] ?? null : null)

const HELD_PICTURE = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/
/**
 * Whether a note may show this picture here. One of another site is loaded by everyone who opens the slate, so it comes
 * only from this very browser's own copy; a stored one is a picture of this app's, at this app's own address.
 */
function pictureMayGo(address, { trusted, origin }) {
  if (typeof address !== 'string' || !address) return false
  if (address.startsWith('data:')) return address.length <= CLIPBOARD_LIMITS.picture && HELD_PICTURE.test(address)
  if (address.length > 2000) return false
  if (/^\/files\//.test(address)) return isStoredPhotoKey(address.slice('/files/'.length)) || trusted
  let url
  try { url = new URL(address, origin || undefined) } catch { return false }
  if (origin && url.origin === origin && !trusted) return url.pathname.startsWith('/files/') && !url.search && isStoredPhotoKey(url.pathname.slice('/files/'.length))
  return trusted && (url.protocol === 'https:' || (Boolean(origin) && url.origin === origin))
}

// (a picture inside a drawing, by its address, as pictureMayGo has it: from this browser's own copy only)
function drawingOf(svg, { trusted }) {
  if (typeof svg !== 'string' || !svg.trim() || svg.length > CLIPBOARD_LIMITS.drawing) return null
  const whole = /<svg[\s>]/i.test(svg)
  try {
    const { svg: clean } = finish(readDrawing(whole ? svg : `<svg xmlns:xlink="http://www.w3.org/1999/xlink">${svg}</svg>`, { pictures: trusted ? 'linked' : 'data', limits: sheetLimits() }))
    return clean.replace(/^<\?xml[^>]*\?>\s*/, '')
  } catch { return null }
}

const NAME = /^[a-z]\d{1,4}$/

function readNote(from, where, left) {
  if (!isObject(from) || !NAME.test(from.id)) return null
  const x = number()(from.x), y = number()(from.y)
  if (x === undefined || y === undefined) return null
  const options = { width: 100, height: 60, text: '', ...fieldsOf(from, NOTE_FIELDS), id: from.id, x, y }
  if (typeof from.groupId === 'string' && NAME.test(from.groupId)) options.groupId = from.groupId
  for (const key of ['pageId', 'pageSet']) if (typeof from[key] === 'string' && NAME.test(from[key])) options[key] = from[key]
  if (own(from, 'svgContent')) {
    const drawing = drawingOf(from.svgContent, where)
    if (drawing) options.svgContent = drawing
    else { left.drawings += 1; delete options.artwork }
  }
  if (options.ink && !isInkNote(options)) delete options.ink
  if (own(from, 'image')) {
    if (pictureMayGo(from.image, where)) {
      options.image = from.image
      if (isObject(from.photo) && from.photo.url === from.image) options.photo = { url: from.image, ...fieldsOf(from.photo, { width: number(1, 100_000), height: number(1, 100_000) }), ...(typeof from.photo.alt === 'string' && { alt: from.photo.alt.slice(0, 300) }) }
      const credit = (Array.isArray(from.cite?.facts) ? from.cite.facts : []).filter(isPictureFact).slice(0, 2).map((fact) => plain(fact, { says: true })).filter(Boolean)
      if (credit.length) options.cite = { facts: credit }
    } else left.pictures += 1
  }
  if (!options.image) for (const key of ['imageOrigWidth', 'imageOrigHeight', 'imageCrop']) delete options[key]
  if (isObject(from.media)) {
    const media = parseMediaUrl(from.media.url)
    if (media) options.media = { ...media, ...(Number.isInteger(from.media.start) && from.media.start > 0 && { start: Math.min(from.media.start, 86_400) }), ...(Number.isInteger(from.media.end) && from.media.end > 0 && { end: Math.min(from.media.end, 86_400) }),
      ...(typeof from.media.title === 'string' && { title: from.media.title.slice(0, 200) }), ...(pictureMayGo(from.media.poster, where) && { poster: from.media.poster, ...fieldsOf(from.media, { posterWidth: number(1, 100_000), posterHeight: number(1, 100_000) }) }) }
  }
  if (isObject(from.link)) {
    const data = webAddress(from.link.data)
    if (data && data.length <= 2000 && !/^\//.test(String(from.link.data))) options.link = { show: true, type: 'url', data }
  }
  return readableNote({ options, relationships: { associations: [] } })?.options ?? null
}

const opened = (packed) => {
  if (typeof packed !== 'string' || packed.length > CLIPBOARD_LIMITS.bytes) return null
  try { const packet = JSON.parse(fromBase64(packed)); return isObject(packet) ? packet : null } catch { return null }
}

/**
 * The notes of a packet: { notes: [options], lines: [{ from, to, data }], cards, from, left: { drawings, pictures, notes } }, or
 * null when it holds none this app reads (notReadLine says why). trusted: it was copied in this browser. origin: this page's own.
 * from: the slate it says it is from, or null; only a question for the server, which knows what that slate is.
 */
export function readNotes(packed, { trusted = false, origin = '' } = {}) {
  const packet = opened(packed)
  if (packet?.v !== VERSION || !Array.isArray(packet.notes)) return null
  const left = { drawings: 0, pictures: 0, notes: 0 }, seen = new Set(), notes = []
  for (const from of packet.notes) {
    const note = notes.length < CLIPBOARD_LIMITS.notes ? readNote(from, { trusted, origin }, left) : null
    if (!note || seen.has(note.id)) { left.notes += 1; continue }
    seen.add(note.id)
    notes.push(note)
  }
  if (!notes.length) return null
  // on a page, or in a set, only where that came along too
  const pages = new Set(notes.filter((note) => note.page).map((note) => note.id)), sets = new Set(notes.filter((note) => note.set).map((note) => note.id))
  for (const note of notes) {
    if (note.pageId && !pages.has(note.pageId)) delete note.pageId
    if (note.pageSet && !sets.has(note.pageSet)) delete note.pageSet
  }
  const lines = (Array.isArray(packet.lines) ? packet.lines : []).slice(0, CLIPBOARD_LIMITS.lines)
    .filter((line) => isObject(line) && seen.has(line.from) && seen.has(line.to) && line.from !== line.to)
    .map((line) => ({ from: line.from, to: line.to, data: fieldsOf(line, LINE_FIELDS) }))
  return { notes, lines, cards: Number.isInteger(packet.cards) && packet.cards > 0 ? Math.min(packet.cards, notes.length) : 0, from: slateId(packet.from) ? packet.from : null, left }
}

/** Why readNotes read nothing: the notes were copied by a later version of the app, or what is there is none of it. */
export const notReadLine = (packed) => {
  const version = opened(packed)?.v
  return Number.isInteger(version) && version > VERSION ? COPIED_BY_A_LATER_ONE : NOT_READ
}

/** The box around notes. */
export function boxOfNotes(notes) {
  const left = Math.min(...notes.map((note) => note.x)), top = Math.min(...notes.map((note) => note.y))
  return { x: left, y: top, width: Math.max(...notes.map((note) => note.x + note.width)) - left, height: Math.max(...notes.map((note) => note.y + note.height)) - top }
}

/** The same notes with the middle of their box at this point. */
export function movedTo(notes, point) {
  const box = boxOfNotes(notes), dx = Math.round(point.x - box.x - box.width / 2), dy = Math.round(point.y - box.y - box.height / 2)
  return notes.map((note) => ({ ...note, x: note.x + dx, y: note.y + dy }))
}

/** What was read, as notes stored on a slate, the top left of their box at this point: new ids, and each its own lines. */
export function storedCopies({ notes, lines }, { at, newId }) {
  const box = boxOfNotes(notes), ids = new Map(notes.map((note) => [note.id, newId()])), groups = new Map()
  for (const { groupId } of notes) if (groupId) groups.set(groupId, groups.has(groupId) ? groups.get(groupId) ?? newId() : null)
  return notes.map((note) => {
    const options = { ...note, id: ids.get(note.id), x: Math.round(note.x - box.x + at.x), y: Math.round(note.y - box.y + at.y) }
    // (one note of a group alone is in none)
    if (groups.get(note.groupId)) options.groupId = groups.get(note.groupId)
    else delete options.groupId
    for (const key of ['pageId', 'pageSet']) if (note[key]) options[key] = ids.get(note[key])
    return { options, relationships: { associations: lines.filter(({ from }) => from === note.id).map(({ from, to, data }) => ({ ...data, id: newId(), parentId: ids.get(from), childId: ids.get(to) })) } }
  })
}

const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`
export const copiedLine = (count) => `${many(count, 'note')} copied. Paste ${count === 1 ? 'it' : 'them'} on any slate.`
/** Said to who sees such notes and takes them along: where they arrive, no board hides them. */
export const alsoWaiting = (count) => `This copy also holds notes a board still hides: ${waitingWords(count)[0]}.`
export const TOO_MUCH_TO_COPY = `That is more than one copy holds (${CLIPBOARD_LIMITS.notes} notes). Copy the slate instead, or a part of it at a time.`
export const NOTHING_TO_COPY = 'Comments stay on their slate, so there is nothing to copy here.'
export const PART_OF_A_BOARD = 'This belongs to the board here, so it can\'t be copied by itself.'
export const COPIED_BY_A_LATER_ONE = 'These notes were copied in a newer version of Slatebox. Reload this page, then paste them again.'
export const NOT_READ = 'The notes on the clipboard could not be read. Copy them again.'
export const NOTHING_TO_PASTE = 'There are no notes to paste. Copy some on a slate first.'
/** What is said after a paste: what stayed behind, in one sentence; '' when everything came along. */
export function pastedLine({ cards = 0, left = {} }) {
  const gone = [left.pictures && many(left.pictures, 'picture'), left.drawings && many(left.drawings, 'drawing'), left.notes && many(left.notes, 'note')].filter(Boolean)
  const parts = [cards && `${cards === 1 ? 'The card arrived as a plain note' : 'Cards arrived as plain notes'}, without the board's rules`,
    gone.length && `${gone.join(' and ')} could not come along`].filter(Boolean)
  return parts.length ? `${parts.join('; ')}.` : ''
}
