// Cut out: a photo note's background taken away, in the browser. This file holds what the page, the chat, the server
// and the tests all need to agree on: which notes it works on, where the original is kept, and the words. The work itself is
// in public/cutout (the worker) and ui/components/design/cutout (the card). Pure.
//
// It is a part of the design studio with a switch of its own (parts.mjs cutOutHere): on where the server has the files.
import { citeWithPicture, hasPictureCredit, isPictureFact, pictureCreditOf } from '../picture-credit.mjs'
import { MAX_ADDRESS, originalOf, pictureOnly, withOriginal } from './cutout-address.mjs'

export { everyAddress, originalOf, pictureOnly, withOriginal, withoutOriginals } from './cutout-address.mjs'

const SPARE = `https://${'x'.repeat(200)}` // as long as a stored cut-out's own address gets

// ── The note ─────────────────────────────────────────────────────────────────────────────────

/** Whether a note (its options) holds a photo that can be cut out here: one picture, not a drawing, video or logo file. */
export function canCutOut(options) {
  if (!options || typeof options !== 'object') return false
  if (typeof options.image !== 'string' || !options.image || options.isLocked) return false
  // a video's still, artwork drawn over the picture, a board's own card
  if (options.media || options.artwork || options.isComment) return false
  // (a picture written into the note itself, or on an address too long, has no address to go back to. The length first: a bar asks this
  // each time it is drawn, and such a picture is many MB)
  if (options.image.length > MAX_ADDRESS || !originalOf(withOriginal(SPARE, options.image))) return false
  const path = pictureOnly(options.image)
  return !/\.(svg|gif)$/i.test(path.split('?')[0]) && !path.includes('/sbimages/icons/')
}

/** What More says beside Cut out on a note, or null where it holds no photo to cut out. */
export const cutOutValue = (options) => (canCutOut(options) ? (originalOf(options.image) ? 'Done, change it' : 'Remove the background') : null)

// Another picture on a note takes away what belonged to the one before: its words, the part of it that was shown and who made
// it. A cut-out is the same photo, in the same proportions, so all three stay, in the same step.
function samePhoto(img, { width, height, options }) {
  const alt = options?.photo && options.photo.url === options.image ? options.photo.alt ?? '' : null
  const kept = {
    ...(options?.imageCrop && { imageCrop: { ...options.imageCrop } }),
    ...(hasPictureCredit(options) && { cite: creditFor(options, img) }),
  }
  return [
    { type: 'onNodeImageChanged', data: { img, w: width, h: height, ...(alt !== null && { alt }) } },
    ...(Object.keys(kept).length ? [{ type: 'onNodeOptionsChanged', data: { options: kept } }] : []),
  ]
}
/** The note's facts with the credit now for this picture (picture-credit.mjs ties it to the stored file). An old one of a picture before goes. */
function creditFor(options, img) {
  if (!pictureCreditOf(options)) return citeWithPicture(options.cite, img, null)
  return { facts: options.cite.facts.map((fact) => (isPictureFact(fact) && fact.source?.kind === 'doc' ? { ...fact, source: { ...fact.source, ref: pictureOnly(img) } } : fact)) }
}

/** The changes that put a cut-out on its note (options: the note's), one step to undo; none when its address has no room for the original's. */
export function cutOutPackages({ address, picture, width, height, options = null }) {
  const img = withOriginal(address, picture)
  return img ? samePhoto(img, { width, height, options }) : []
}

/** The changes that put the original back, or none when the note holds no cut-out. */
export function originalPackages({ picture, width, height, options = null }) {
  const from = originalOf(picture)
  return from ? samePhoto(from, { width, height, options }) : []
}

/**
 * The size a photo is cut out at: its own, or 2560 on the longer side (the size this app keeps photos at).
 */
export const CUT_SIDE = 2560
/** A slate's exports leave out a picture larger than 8 MB (the engine's inlinePictures): a cut-out is kept under it. */
export const CUT_BYTES = 8000000
export function cutSize(width, height, side = CUT_SIDE) {
  const scale = Math.min(1, side / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

// ── The files ────────────────────────────────────────────────────────────────────────────────

/** What a browser downloads for one way of running: { bytes: what travels, model, wasm }. files: files.json. */
export function downloadBytes(files, use = 'gpu') {
  const set = files?.sets?.[use]
  if (!set) return 0
  return [set.model, set.wasm, set.runtime, set.glue].reduce((sum, name) => {
    const row = files.files.find((f) => f.name === name)
    return sum + (row?.travels ?? row?.bytes ?? 0)
  }, 0)
}

export const sizeWords = (bytes) => `${Math.max(1, Math.round(bytes / 1e6))} MB`

// ── The words asked in chat ──────────────────────────────────────────────────────────────────

const PHOTO = '(?:photo(?:graph)?|picture|image|pic|shot|selfie|portrait)'
const BACKGROUND = '(?:back\\s?ground|backdrop|bg)'
const AWAY = '(?:remove|erase|delete|cut\\s+out|cut\\s+away|cut|take\\s+(?:out|away|off)|get\\s+rid\\s+of|strip(?:\\s+out)?|drop|clear|knock\\s+out|lose)'
const OF_PHOTO = `(?:\\s+(?:from|of|in|on|behind|off)\\s+(?<where>.+))?`
// "remove the background from this photo", "take away the photo's background", "background removal"
const TAKE = [
  new RegExp(`^${AWAY}\\s+(?:the\\s+|its\\s+|that\\s+|this\\s+)?(?:(?<whose>[\\w' -]{2,40}?)(?:'s)?\\s+)?${BACKGROUND}${OF_PHOTO}$`, 'i'),
  new RegExp(`^make\\s+(?:the\\s+|its\\s+)?(?:(?<whose>[\\w' -]{2,40}?)(?:'s)?\\s+)?${BACKGROUND}${OF_PHOTO}\\s+(?:transparent|clear|see-through|disappear)$`, 'i'),
  new RegExp(`^${BACKGROUND}\\s+(?:removal|remover)${OF_PHOTO}$`, 'i'),
]
// "cut out the dog", "cut the dog out", "cut the dog out of the photo", "cut out the dog from this picture"
const OUT = [
  /^(?:cut|crop|clip)\s+out\s+(?:the\s+|my\s+|our\s+|this\s+|that\s+|her\s+|his\s+)?(?<what>[\p{L}\p{N}' -]{2,60}?)(?:\s+(?:from|of|in|on)\s+(?<where>.+))?$/iu,
  /^(?:cut|clip)\s+(?:the\s+|my\s+|our\s+|this\s+|that\s+)?(?<what>[\p{L}\p{N}' -]{2,60}?)\s+out(?:\s+(?:from|of)\s+(?<where>.+))?$/iu,
  /^(?:isolate)\s+(?:the\s+|my\s+|our\s+)?(?<what>[\p{L}\p{N}' -]{2,60}?)(?:\s+(?:from|in|on)\s+(?<where>.+))?$/iu,
  /^make\s+(?:a\s+|the\s+)?cut-?\s?out\s+(?:of|from)\s+(?:the\s+|my\s+|our\s+)?(?<what>[\p{L}\p{N}' -]{2,60}?)(?:\s+(?:from|in|on)\s+(?<where>.+))?$/iu,
]
const IS_PHOTO = new RegExp(`\\b${PHOTO}s?\\b`, 'i')
// Things on a slate that are words or notes, never something in a photo ("cut out the intro", "cut out the third row").
const NOT_IN_A_PHOTO = /\b(?:notes?|text|words?|lines?|sections?|slides?|steps?|rows?|columns?|cards?|lanes?|boards?|intro|introduction|title|heading|paragraphs?|sentences?|jargon|fluff|part|parts|scope|items?|bullets?|shapes?|arrows?|boxes|box|frames?|meetings?|middleman|risks?|costs?|slate|everything|all|noise|crap|bits?|causes?|problems?|issues?|bugs?|budgets?|spend(?:ing)?|waste|slack|delays?|early|competit(?:ion|ors?)|dependenc(?:y|ies)|features?|requirements?|tasks?|goals?|ideas?|topics?|services?|databases?|servers?|apis?|variables?|sugar|dairy|carbs|gluten|caffeine|alcohol)\b/i
const tidy = (words) => String(words ?? '').replace(/\s+/g, ' ').replace(/^(?:the|my|our|this|that|a|an)\s+/i, '').trim()

// "... and make it bigger", ", then move it left": more was asked than a cut-out, which is all that is done now.
const REST = /(?:\s*[,;.]\s*(?:and\s+)?(?:then\s+)?|\s+(?:and\s+then|and|then)\s+)(?=(?:put|place|make|move|add|change|turn|give|set|use|paste|copy|duplicate|swap|replace|remove|delete|crop|resize|rotate|flip|fill|send|bring|center|shrink|enlarge|color|write|show|save|download)\b).*$/i
const EVERY = new RegExp(`\\b(?:all|both|every|each)\\b[\\w' ]*\\b${PHOTO}s?\\b`, 'i')
const PERSON = /^(?:me|myself|him|her|them|us|everyone|everybody|it|this|that|here|slate|)$/i

/**
 * What a message asks to have cut out, or null. pictures: { count, selected } of the photos on this slate that can be
 * cut out (null where cutting out is off). → { what } the thing named, '' when only the background was named;
 * and left: 'rest' when the message asks for something after it, 'photos' when it asks for several photos.
 */
export function matchCutOut(text, pictures) {
  if (!pictures) return null
  // (one space between words, and only a sentence: these patterns are slow on a long run of spaces)
  const whole = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (whole.length > 300) return null
  const words = whole.replace(REST, '')
  const found = cutOutIn(words, pictures)
  const left = words !== whole ? 'rest' : EVERY.test(whole) ? 'photos' : ''
  return found && left ? { ...found, left } : found
}

function cutOutIn(words, pictures) {
  const named = IS_PHOTO.test(words)
  for (const pattern of TAKE) {
    const found = pattern.exec(words)
    if (!found) continue
    const { whose = '', where = '' } = found.groups ?? {}
    // "remove the background" is the slate's own background unless a photo is meant.
    if (/\b(?:slate|canvas|board|note|page|presentation|slide|frame|card)s?\b/i.test(`${whose} ${where}`) && !named) return null
    if (!named && !pictures.selected && !(pictures.count && (whose || where))) return null
    const thing = tidy(IS_PHOTO.test(where) || !where ? (IS_PHOTO.test(whose) ? '' : whose) : where)
    return { what: PERSON.test(thing) ? '' : thing.slice(0, 60) }
  }
  for (const pattern of OUT) {
    const found = pattern.exec(words)
    if (!found) continue
    const { what = '', where = '' } = found.groups ?? {}
    const inPhoto = IS_PHOTO.test(where)
    if (IS_PHOTO.test(what)) return /^(?:\w+\s+)?(?:photo|picture|image|pic|selfie|portrait)$/i.test(what.trim()) ? { what: '' } : null
    if (NOT_IN_A_PHOTO.test(what) && !inPhoto) return null
    if (where && !inPhoto && !/^(?:it|this|that|here)$/i.test(where)) return null
    if (!inPhoto && !pictures.count) return null
    // "isolate the churned accounts" is about words unless a photo is meant
    if (!inPhoto && !pictures.selected && /^isolate\b/i.test(words)) return null
    return { what: PERSON.test(tidy(what)) ? '' : tidy(what).slice(0, 60) }
  }
  return null
}

/** The photos on this slate a message may mean, best first: the selected ones, else those whose words name it, else all. */
export function pickPhotos(notes, { selected = [], what = '' } = {}) {
  const photos = (notes ?? []).filter((n) => canCutOut(n.options ?? n)).map((n) => n.options ?? n)
  const chosen = photos.filter((o) => selected.includes(o.id))
  if (chosen.length) return chosen
  const word = tidy(what).toLowerCase()
  if (word) {
    const says = photos.filter((o) => `${o.photo?.alt ?? ''} ${o.text ?? ''} ${o.partName ?? ''}`.toLowerCase().includes(word))
    if (says.length) return says
  }
  return photos
}

// What a message asked for besides, which is not done with the cut-out: said, so nothing is dropped without a word.
const LEFT = { rest: ' Only the cut-out is done now. Ask for the rest once you have used it.', photos: ' One photo at a time: ask again for the next.' }

/** What the card says first. left: matchCutOut's. what: the thing named in chat, if any. */
export const cutOutReply = (what, left = '') => (what
  ? `I can cut out what stands out in the photo, here in your browser. Check that it is the ${what}: I can't tell by name.`
  : 'I can take the background away, here in your browser.') + (LEFT[left] ?? '')

/** What is said once the card is open on a photo (options: the note's). */
export const cutOutOpened = (options, what = '', left = '') => (originalOf(options?.image)
  ? 'That photo is cut out already. It is open again: tidy its edge with the brush, or press Put the original back.'
  : `The photo is open. Press Cut out there, look at the edge, and keep it.${what ? ` Check that it is the ${what}: I can't tell by name.` : ''} One undo brings the photo back.`) + (LEFT[left] ?? '')
export const CUT_OUT_NOT_THIS = 'That picture cannot be cut out. A drawing, a video, an animated picture, a locked note, a note a board or a recipe keeps and a picture with no address of its own cannot be.'
export const CUT_OUT_NOT_NOW = 'Nothing changed: nobody is editing this slate here. Choose Edit, then say it again.'

/** Whether a press beside the card, or Escape, may close it: never while it works, and never over a cut-out or strokes nobody has used yet. */
export const closesEasily = ({ busy, strokes, fresh }) => !busy && !strokes && !fresh

/** Where an agent with no page sends its person: the slate, with this photo's card open. */
export const cutOutPath = (shareId, nodeId) => `/canvas/${encodeURIComponent(shareId)}?cutout=${encodeURIComponent(nodeId)}`

const PLAIN = {
  offline: 'The connection dropped before everything arrived. Check it and try again. Your photo is as it was.',
  file: 'The cut-out files on this server are missing or not whole, so nothing was cut out. Your photo is as it was.',
  card: 'The graphics card on this device could not do it. It can be done without the card: press the button again. Your photo is as it was.',
  memory: 'This device ran out of memory. Close other tabs and try again, or do this on a computer. Your photo is as it was.',
  failed: 'The cut-out did not work on this device. Your photo is as it was.',
  picture: 'This picture is kept on another site that does not let this page read it. Save it, add it as your own photo, then cut it out.',
  unread: 'This picture could not be read: its file may be damaged. Add the photo again, then cut it out.',
}
export const problemWords = (code) => PLAIN[code] ?? PLAIN.failed
