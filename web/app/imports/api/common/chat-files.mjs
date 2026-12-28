// Files a person attaches to a message in Ask Slatebox: what the paperclip offers, how many go with one message, what
// Slatebox asks when a file comes with no words, and why one is not taken. For the page and the server alike; pure, light.
// What a file is, the server says from what it holds (server/chat-files/kinds.mjs); a name only chooses the words here.
import { isPaste, shownPaste } from './pasted.mjs'
import { IMPORT_ACCEPT, IMPORT_MAX_BYTES, IMPORT_PHOTO_EXTENSIONS } from './diagram-formats.mjs'

// (what the import takes as an old Visio file, it takes only to say how to save it anew)
const IMPORTED = IMPORT_ACCEPT.filter((ending) => !['.vsd', '.vdx'].includes(ending))
/** For <input accept>. The server decides by what a file holds. */
export const CHAT_FILE_ACCEPT = Object.freeze([...new Set([...IMPORTED, ...IMPORT_PHOTO_EXTENSIONS, '.xlsx', '.xlsm', '.tsv'])])

/** With one message. One file: diagram-formats.mjs IMPORT_MAX_BYTES, a photo IMPORT_PHOTO_BYTES before it is made smaller. */
export const CHAT_FILE_LIMITS = Object.freeze({ files: 10, bytesTogether: 40 * 1024 * 1024 })

/** What an attachment is, for the page's chip and the words below. drawing: an SVG. */
export const CHAT_FILE_KINDS = Object.freeze(['picture', 'document', 'table', 'slides', 'drawing', 'diagram'])

export const CHAT_FILE_ID = /^att_[A-Za-z0-9]{24}$/

/** The files' ids a message names, or null when that is no list of them (each once, at most as many as go with a message). */
export function chatFileIds(value) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > CHAT_FILE_LIMITS.files || value.some((id) => typeof id !== 'string' || !CHAT_FILE_ID.test(id))) return null
  return [...new Set(value)]
}

// ---- a file with no words --------------------------------------------------------------------------------------------

// The answers that need no agent are read word for word by the server too (server/chat-files/place.mjs).
export const PLACE_WORDS = Object.freeze({ picture: 'Put it on the slate', table: 'Put the table on the slate', diagram: 'Draw it here', all: 'Put them on the slate' })
const ANSWERS = Object.freeze({
  document: ['Put its main points on the slate', 'Turn it into a flow', 'Make a presentation of it'],
  table: [PLACE_WORDS.table, 'Make a plan from it'],
  slides: ['Put its main points on the slate', 'Make a new presentation from it'],
  picture: [PLACE_WORDS.picture, 'Turn it into notes', 'Use its colors'],
  drawing: [PLACE_WORDS.picture, 'Use it as our logo'],
  diagram: [PLACE_WORDS.diagram, 'Explain it'],
  mixed: ['Use them together', PLACE_WORDS.all],
})
const CHART = 'Show it as a chart'
const ofMany = (words) => words.replace('Put its main', 'Put their main').replace(/\bits\b/g, 'their').replace(/\bit\b/g, 'them').replace('the table', 'the tables').replace('as our logo', 'as our logos')

const PICTURE = /\.(?:png|jpe?g|gif|webp|heic|heif|avif)$/i
/** What a file most likely is by its name, for its chip and the first question, until the server has looked inside. */
export function likelyKind(name) {
  const file = String(name ?? '').trim()
  if (/\.drawio\.(?:png|svg)$/i.test(file)) return 'diagram'
  if (PICTURE.test(file)) return 'picture'
  if (/\.(?:xlsx|xlsm|csv|tsv)$/i.test(file)) return 'table'
  if (/\.pptx$/i.test(file)) return 'slides'
  if (/\.svg$/i.test(file)) return 'drawing'
  return /\.(?:pdf|docx|txt|text|md|markdown)$/i.test(file) || !/\.[a-z0-9]{1,12}$/i.test(file) ? 'document' : 'diagram'
}
/** Whether the page sends a file at all: an ending on the list, or none (the server looks inside). */
export function mayBeTaken(name) {
  const ending = /\.[a-z0-9]{1,12}$/i.exec(String(name ?? '').trim())?.[0].toLowerCase()
  return !ending || CHAT_FILE_ACCEPT.includes(ending)
}

/**
 * What Slatebox asks by itself, no request spent, when files come with no words: { ask, answers: [{ label, message }] }, or
 * null with no files. files: { name, kind? }. charts: infographics are offered here.
 */
export function fileQuestion(files, { charts = false } = {}) {
  const list = Array.isArray(files) ? files : []
  if (!list.length) return null
  const kinds = new Set(list.map(({ name, kind }) => kind || likelyKind(name)))
  const kind = kinds.size === 1 ? [...kinds][0] : 'mixed'
  const one = list.length === 1
  const labels = [...(ANSWERS[kind] ?? ANSWERS.document), ...(kind === 'table' && charts ? [CHART] : [])]
  return {
    ask: one ? `What should I do with ${isPaste(list[0].name) ? `the ${shownPaste(list[0].name).slice(0, 1).toLowerCase()}${shownPaste(list[0].name).slice(1)}` : shownName(list[0].name) || 'this file'}?` : `What should I do with these ${list.length} files?`,
    answers: (one || kind === 'mixed' ? labels : labels.map(ofMany)).map((label) => ({ label, message: label })),
  }
}

/** Whether these words only put a table or a diagram on the slate as it is: drawn there by itself, never into a preview that waits. */
export const placesApart = (words, files) => [PLACE_WORDS.table, PLACE_WORDS.diagram].includes(words) && files.length > 0 && files.every(({ name, kind }) => ['table', 'diagram'].includes(kind || likelyKind(name)))

// ---- why one is not taken --------------------------------------------------------------------------------------------

/** A file's name as it is shown and kept: one line, no control characters or marks that turn words around, at most 120. */
export function shownName(name) {
  const plain = String(name ?? '').slice(0, 1000).replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/^.*[\\/]/, '').replace(/\s+/g, ' ').trim()
  if (plain.length <= 120) return plain
  const ending = /\.[A-Za-z0-9]{1,10}$/.exec(plain)?.[0] ?? ''
  return `${[...plain.slice(0, 119 - ending.length)].filter((c, i, all) => i < all.length - 1 || !/[\ud800-\udbff]/.test(c)).join('')}…${ending}`
}

const SAVE_AS = [
  [/\.(?:numbers|xls|xlt|ods|xlsb)$/i, 'Save it as Excel (.xlsx) or CSV, then attach that.'],
  [/\.(?:key|ppt|pps|odp)$/i, 'Save it as PowerPoint (.pptx) or PDF, then attach that.'],
  [/\.(?:pages|doc|dot|odt|rtf|wps|wpd|epub|hwp)$/i, 'Save it as PDF or Word, then attach that.'],
  [/\.(?:heic|heif|avif|tiff?|bmp|ico|psd|ai|eps|raw|cr2|cr3|nef|arw|dng|jxl)$/i, 'Save it as PNG or JPG, then attach that.'],
  [/\.(?:vsd|vdx)$/i, 'Save it as .vsdx, then attach that.'],
]
// a file whose name says nothing useful, by what the server found in it
const SAVE_KIND = { table: SAVE_AS[0][1], slides: SAVE_AS[1][1], document: SAVE_AS[2][1], picture: SAVE_AS[3][1] }

/** The one line under the box for a file that is not taken. code: the server's refusal, or 'not-sent' (it did not arrive). */
export function cannotTake(name, code = 'file-kind', { found = null } = {}) {
  const file = `"${shownPaste(shownName(name)) || 'That file'}"`
  if (code === 'file-locked') return `${file} is locked with a password. Save a copy without one, then attach that.`
  if (code === 'file-broken') return `${file} can't be opened. It may be damaged.`
  if (code === 'file-gone') return `I no longer have ${shownPaste(shownName(name)) || 'that file'}. Attach it again.`
  if (code === 'file-count') return tooMany(1)
  if (code === 'file-size') return `${file} is too large to read (one file may have ${IMPORT_MAX_BYTES / 1024 / 1024} MB). Save it with fewer pages or smaller pictures, then attach that.`
  if (code === 'not-sent') return `${file} didn't upload.`
  const advice = SAVE_AS.find(([ending]) => ending.test(String(name ?? '').trim()))?.[1] ?? SAVE_KIND[found]
  return `Slatebox can't read ${file}.${advice ? ` ${advice}` : ''}`
}

/** What is said when more were chosen than go with one message. left: how many were not taken. */
export const tooMany = (left) => `Up to ${CHAT_FILE_LIMITS.files} files go with one message. ${left === 1 ? 'The last one was' : `The last ${left} were`} left out.`
export const TOO_MUCH_TOGETHER = `Up to ${CHAT_FILE_LIMITS.bytesTogether / 1024 / 1024} MB of files go with one message. Send the rest with the next one.`
/** A school that has not turned the agent on for its students. */
export const SCHOOL_OFF = "Your school hasn't turned the agent on here, so it can't read this file."
