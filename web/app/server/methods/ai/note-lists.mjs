// An agent's lists of notes and categories, however it wrote them. Asked for a list of objects, some models send the list as
// text (with the rest of their answer after it, or with one note broken), each object as text, an object under its own name
// ({ note: { … } }), numbered keys in place of a list, or leave the ids out. The drawing is there all the same (TEST,
// 2026-12-24: scripts/fixtures/agent-notes-as-text.json).
import { randomUUID } from 'node:crypto'

const NAMES = { notes: 'note', categories: 'category' }
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

// line breaks and tabs a model leaves unescaped inside its text
function parsed(text) {
  for (const tried of [text, text.replace(/[\u0000-\u001f]+/g, ' ')]) try { return JSON.parse(tried) } catch { /* the next one */ }
  return undefined
}

// The list a text holds: read whole, else undefined.
function fromText(value) {
  if (typeof value !== 'string') return value
  const text = value.trim(), open = text.search(/[[{]/)
  if (open < 0) return undefined
  const list = text.slice(open)
  return parsed(list.slice(0, Math.max(list.lastIndexOf(']'), list.lastIndexOf('}')) + 1))
}

// Set on an answer of which something could not be read: 'lists' (an entry, or a list), 'call' (a whole call, or its end).
// A symbol, so it is neither stored nor sent.
export const PARTLY = Symbol('partly read')

// the last note, with what closes the list and the answer still behind it
function lastOf(text) {
  for (let end = text.lastIndexOf('}'), tries = 0; end > 0 && tries < 8; end = text.lastIndexOf('}', end - 1), tries += 1) {
    const one = parsed(text.slice(0, end + 1))
    if (one) return one
  }
  return undefined
}
const LISTS = ['notes', 'categories', 'deleteNoteIds', 'deleteCategoryIds']
// An answer that can't be read as a whole, piece by piece: each list from where it begins, every entry that arrived whole.
function pieces(text) {
  const starts = LISTS.map((prop) => ({ prop, found: text.match(new RegExp(`"${prop}"\\s*:\\s*(?:(")\\s*)?\\[`)) })).filter(({ found }) => found).sort((a, b) => a.found.index - b.found.index)
  const parts = {}
  starts.forEach(({ prop, found }, i) => {
    let list = text.slice(found.index + found[0].length, starts[i + 1]?.found.index)
    if (found[1]) list = list.replace(/\\n/g, ' ').replace(/\\(["\\/])/g, '$1')
    parts[prop] = NAMES[prop]
      ? list.slice(list.indexOf('{'), list.lastIndexOf('}') + 1).split(/(?<=\})\s*,\s*(?=\{)/).map((one, at, all) => parsed(one) ?? (at === all.length - 1 ? lastOf(one) : undefined)).filter(isObject)
      : (list.split(']')[0].match(/"[^"]*"/g) ?? []).map((id) => id.slice(1, -1))
  })
  const said = text.match(/"suggestion"\s*:\s*("(?:[^"\\]|\\.)*")/)
  if (said) parts.suggestion = parsed(said[1])
  return Object.assign(parts, { [PARTLY]: 'lists' })
}

// A list sent as text, sometimes with the rest of the answer behind it: every part goes to its own place.
function unpack(args, prop) {
  const value = args[prop]
  let list = value
  if (typeof value === 'string') {
    list = fromText(value)
    if (list === undefined) {
      const text = value.slice(Math.max(0, value.search(/[[{]/)))
      list = /^\s*(none|null|n\/a|-)?\s*$/i.test(value) ? [] : parsed(`{"${prop}":${text}`) ?? parsed(`{"${prop}":${text}}`) ?? pieces(`{"${prop}":${text}`)
    }
  }
  if (isObject(list) && Array.isArray(list[prop])) {
    for (const key of [...LISTS, 'suggestion']) if (key !== prop && list[key] != null && (args[key] == null || args[key].length === 0)) args[key] = list[key]
    if (list[PARTLY]) args[PARTLY] = 'lists'
    list = list[prop]
  } else if (isObject(list) && list[PARTLY]) { args[PARTLY] = 'lists'; list = [] }
  args[prop] = list
}

// { note: { … } }, with whatever stands beside it (isUpdate)
function unwrapped(one, name) {
  const item = fromText(one)
  if (!isObject(item) || item.description != null || !isObject(item[name])) return item
  const { [name]: inner, ...beside } = item
  return { ...beside, ...inner }
}
const filled = (item) => ['description', 'noun', 'imageSearch', 'width', 'height'].some((key) => item[key] != null && item[key] !== '')

// words, however they came: a number is one, a list its parts
const wordsOf = (value) => (typeof value === 'string' ? value : Number.isFinite(value) ? String(value)
  : Array.isArray(value) ? value.filter((one) => typeof one === 'string' || Number.isFinite(one)).join(' ') : '')
const isId = (value) => (typeof value === 'string' && value.trim() !== '') || Number.isFinite(value)
const holdsNothing = (value) => value == null || typeof value === 'boolean' || (typeof value === 'object' && Object.values(value).every(holdsNothing))

/**
 * One entry with a field that is not what it should be is mended, so that it never costs the others: an odd id is none, an odd
 * flag is no change by itself (markChanges), odd parents are none. → false when it is to be left out: its words can't be read
 * (that is said), or there are none and nothing else to show.
 */
function mended(args, item) {
  if (item.id != null && !isId(item.id)) delete item.id
  if (item.isUpdate !== undefined && typeof item.isUpdate !== 'boolean') {
    if (item.isUpdate === 1 || /^\s*true\s*$/i.test(String(item.isUpdate))) item.isUpdate = true
    else { item.isUpdate = false; if (item.id != null) keyed.add(item) }
  }
  const { description } = item
  for (const key of ['description', 'noun', 'imageSearch']) {
    if (item[key] === undefined || typeof item[key] === 'string') continue
    const words = wordsOf(item[key])
    if (!words && !holdsNothing(item[key])) args[PARTLY] = 'lists'
    if (words) item[key] = words
    else delete item[key]
  }
  // whose note it hangs on: a list, the same list as text, or one id alone
  let parents = item.parentCategoryIds
  if (parents !== undefined) {
    if (typeof parents === 'string') parents = fromText(parents) ?? parents
    item.parentCategoryIds = (Array.isArray(parents) ? parents : [parents]).map((one) => (isObject(one) ? one.id : one)).filter(isId).map(String)
  }
  if (description == null || typeof description === 'string' || item.description || item.noun || item.imageSearch) return true
  return holdsNothing(description) && (item.isUpdate === true || filled(item))
}

function asList(args, prop) {
  const name = NAMES[prop]
  let list = args[prop]
  // { items: [ … ] }
  if (isObject(list) && Object.keys(list).length === 1 && Array.isArray(Object.values(list)[0])) [list] = Object.values(list)
  // one note alone, or notes under keys: a key that is no number is the note's id
  if (isObject(list)) {
    list = typeof list.description === 'string' || list.id != null || isObject(list[name]) ? [list] : Object.entries(list).map(([key, one]) => {
      const item = unwrapped(one, name)
      if (!isObject(item) || item.id != null || /^\d+$/.test(key)) return item
      const named = { ...item, id: key }
      keyed.add(named)
      return named
    })
  }
  if (!list) return []
  if (!Array.isArray(list)) { args[PARTLY] = 'lists'; return [] }
  return list.map((one) => unwrapped(one, name)).filter((item) => {
    if (!isObject(item)) { args[PARTLY] = 'lists'; return false }
    if (!mended(args, item)) return false
    if (item.id != null) { item.id = String(item.id); return true }
    // a change to a note it doesn't name is no change; a new note gets an id no earlier answer had
    if (item.isUpdate) { args[PARTLY] = 'lists'; return false }
    if (!filled(item)) return false
    item.id = newId()
    unnamed.add(item)
    return true
  })
}
const newId = () => randomUUID().slice(0, 8)
// notes whose id was their key in the list: on a later turn that names a note that is there
const keyed = new WeakSet()
/**
 * For a kind with strict rules: entries that show nothing (no words, or no id of their own) are left out beside others that
 * do, instead of refusing them all; one that doesn't say whether it is a change is looked up (markChanges).
 */
export function leaveOutEmpty(args) {
  const shows = (one) => isObject(one) && !/^\s*(main)?\s*$/i.test(one.id ?? '') && typeof one.description === 'string' && one.description.trim() !== ''
  const lists = Object.keys(NAMES).filter((prop) => Array.isArray(args[prop]))
  if (!lists.some((prop) => args[prop].some(shows))) return
  for (const prop of lists) {
    const kept = args[prop].filter(shows)
    if (kept.length < args[prop].length) { args[PARTLY] = 'lists'; args[prop] = kept }
    for (const one of kept) {
      if (one.isUpdate === undefined) { one.isUpdate = false; keyed.add(one) }
      one.parentCategoryIds ??= []
    }
  }
}
/** Such a note without isUpdate is a change to the note it names, when there is one (has: of these ids, those there are). */
export async function markChanges(args, has) {
  for (const prop of Object.keys(NAMES)) {
    const named = (args?.[prop] ?? []).filter((one) => keyed.has(one) && !one.isUpdate)
    const there = named.length ? await has(named.map((one) => `${NAMES[prop]}_${one.id}`)) : []
    for (const one of named) if (there.includes(`${NAMES[prop]}_${one.id}`)) one.isUpdate = true
  }
}
// notes that came without an id
const unnamed = new WeakSet()
const content = (one) => JSON.stringify([one.description, one.noun, one.imageSearch, one.xPos, one.yPos])

// The same note sent twice is one; two different notes under one id are two.
function eachOnce(list) {
  const seen = new Map()
  return list.filter((one) => {
    if (one.isUpdate) return true
    const had = seen.get(one.id)
    if (had?.has(content(one))) return false
    if (had) { had.add(content(one)); one.id = newId() } else seen.set(one.id, new Set([content(one)]))
    return true
  })
}

// what to take out: ids, also when the list came as text or as one id alone
function ids(args, prop) {
  const list = [typeof args[prop] === 'string' && /[[{]/.test(args[prop]) ? fromText(args[prop]) : args[prop]].flat()
  args[prop] = list.filter((id) => (typeof id === 'string' && id.trim()) || typeof id === 'number').map(String)
  if (args[prop].length < list.length) args[PARTLY] = 'lists'
}

/** The answer with `notes` and `categories` as lists of objects, each with an id. Changes the answer it is given. */
export function readLists(args) {
  if (!isObject(args)) return args
  for (const prop of Object.keys(NAMES)) if (args[prop] != null) unpack(args, prop)
  for (const prop of Object.keys(NAMES)) if (args[prop] != null) args[prop] = eachOnce(asList(args, prop))
  for (const prop of ['deleteNoteIds', 'deleteCategoryIds']) if (args[prop] != null) ids(args, prop)
  if (args.suggestion != null && typeof args.suggestion !== 'string') args.suggestion = wordsOf(args.suggestion)
  return args
}

/** Whether there is a note in it that shows something. */
export const holdsNote = (args) => Object.keys(NAMES).some((prop) => Array.isArray(args?.[prop]) && args[prop].some((one) => isObject(one) && !one.isUpdate && (one.description || one.noun || one.imageSearch)))
const changesSomething = (args) => holdsNote(args) || LISTS.some((prop) => args[prop]?.length > 0)

/**
 * A drawing in an answer that holds no call that can be read: in plain or fenced text, or in arguments that broke off half
 * way (every note that arrived whole). → the arguments `respond` would have had, or null when there is no note in it.
 */
export function drawingIn(text) {
  if (typeof text !== 'string' || !text.includes('{')) return null
  const whole = fromText(text)
  const args = readLists(Array.isArray(whole) ? { notes: whole } : isObject(whole) ? whole : {})
  if (holdsNote(args)) return args
  const parts = readLists(pieces(text))
  return holdsNote(parts) ? parts : null
}

/** Whether these tools ask for a picture's name in `noun` only where a note has no words (slides, timelines, pitch decks). */
export const picksWordsOrPicture = (tools) => Array.isArray(tools) && tools.some((tool) => /do NOT include a description/i.test(tool?.parameters?.properties?.notes?.items?.properties?.noun?.description ?? ''))

// a shape, or what a note is for: neither a picture nor words to show
const NO_PICTURE = /background|^(rounded[ _-]?)?(rectangle|square|box)$|^(title|subtitle|headline|heading|subheading|caption|label|text|body)$/i
/** Whether a noun names a thing to draw as an icon: a shape is what the note is drawn in ("rectangle" came as a hollow box beside it). */
export const namesThing = (noun) => typeof noun === 'string' && noun.trim() !== '' && !NO_PICTURE.test(noun.trim())

/**
 * `noun` names a picture to draw a note as. Agents also write what the note is for there ("title", "slide background"), or
 * the note's own words ("HOW IT WORKS"), and each became an odd picture. Kept only as a plain name of a thing.
 */
export function wordsNotPictures(notes) {
  for (const note of notes ?? []) {
    if (typeof note?.noun !== 'string') continue
    const noun = note.noun.trim(), hasWords = typeof note.description === 'string' && note.description.trim()
    if (!hasWords && !NO_PICTURE.test(noun)) {
      if (/^\p{Ll}+([ -]\p{Ll}+){0,2}$/u.test(noun)) continue
      note.description = noun
    }
    delete note.noun
  }
}

// A second call's notes beside the first's: what is there already is left out, and a note that only shares its id with
// another gets one of its own, which the notes that hang on it in the same call follow.
function beside(joined, args) {
  const renamed = new Map()
  for (const prop of Object.keys(NAMES)) {
    if (!Array.isArray(joined[prop]) || !Array.isArray(args[prop])) continue
    const ids = new Map(joined[prop].filter((one) => !one.isUpdate).map((one) => [one.id, one]))
    args[prop] = args[prop].filter((one) => {
      if (one.isUpdate) return true
      const same = ids.get(one.id) ?? (unnamed.has(one) ? joined[prop].find((other) => content(other) === content(one)) : null)
      if (!same) return true
      if (content(same) === content(one)) { renamed.set(one.id, same.id); return false }
      const id = newId()
      renamed.set(one.id, id)
      one.id = id
      return true
    })
  }
  for (const one of Object.keys(NAMES).flatMap((prop) => args[prop] ?? [])) {
    if (Array.isArray(one.parentCategoryIds)) one.parentCategoryIds = one.parentCategoryIds.map((id) => {
      const [, prefix, plain] = String(id).match(/^(note_|category_)?([\s\S]*)$/)
      return renamed.has(plain) ? `${prefix ?? ''}${renamed.get(plain)}` : id
    })
  }
  return args
}

/**
 * Several calls of `respond` in one answer, read as one: every note once, the first words kept. When one can't be read and
 * the others hold nothing, that one is handed back as it came: the answer is broken, not empty.
 */
export function joinCalls(calls) {
  const joined = {}, seen = new Set()
  let broken = null
  for (const sent of calls) {
    let args = typeof sent === 'string' ? parsed(sent) : sent
    if (!isObject(args)) {
      if (sent == null || sent === '') continue
      broken ??= sent
      args = typeof sent === 'string' ? drawingIn(sent) : null
      if (!args) continue
    }
    const key = JSON.stringify(args)
    if (seen.has(key)) continue
    seen.add(key)
    readLists(args)
    if (args[PARTLY]) joined[PARTLY] = 'lists'
    for (const [name, value] of Object.entries(beside(joined, args))) {
      if (Array.isArray(value) && Array.isArray(joined[name])) joined[name] = [...joined[name], ...value]
      else if (joined[name] == null || joined[name] === '') joined[name] = value
    }
  }
  if (broken === null) return joined
  // (what was to come in place of the notes taken out may be in the part that is missing)
  delete joined.deleteNoteIds
  delete joined.deleteCategoryIds
  if (!changesSomething(joined)) return broken
  joined[PARTLY] ??= 'call'
  return joined
}

const kindOf = (value) => (Array.isArray(value) ? `list of ${value.length}` : value === null ? 'null' : typeof value === 'string' ? `text of ${value.length}` : typeof value)
const KNOWN = ['notes', 'categories', 'suggestion', 'background', 'waiting', 'id', 'description', 'noun', 'note', 'category', 'isUpdate', 'parentCategoryIds']
/** How an answer is built, for the log: kinds and sizes; a name the agent made up is only counted, its words never logged. */
export function shapeOf(args, message) {
  const keys = (one) => {
    if (!isObject(one)) return kindOf(one)
    const others = Object.keys(one).filter((key) => !KNOWN.includes(key)).length
    return [...KNOWN.filter((key) => key in one).map((key) => `${key}: ${kindOf(one[key])}`), ...(others ? [`${others} others`] : [])].join(', ') || 'empty'
  }
  const first = [args?.notes, args?.categories].find((list) => Array.isArray(list) && list.length)?.[0]
  return { args: keys(args), ...(first !== undefined && { first: keys(first) }),
    ...(message && { calls: (message.tool_calls ?? []).map((one) => kindOf(one?.function?.arguments)), content: kindOf(message.content) }) }
}
