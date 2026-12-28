// A presentation's deck on the server: its art direction (the AI's or the local one) with the
// workshop's lanes first, its pictures found (searched, else generated, else the style's own
// art), composed in its style into the steps that are saved and played. Switching the style
// composes the same direction again: no AI is asked. Pure: what it needs is passed in.
import { carried } from '../../imports/api/common/hidden-lines.mjs'
import { upTo } from '../../imports/api/common/mermaid/text-scan.mjs'
import { sanitizeArtwork } from 'slateboxjs/operations'
import { field, freshTextSet, wordsKey } from 'slateboxjs/design'
import { cleanBeats } from '../../imports/api/common/learn/course-journey.mjs'
import {
  SEEN_PICTURES, pictureCreditOfDeck, seenPictures,
  STEP_LAYOUTS, composeDeck, deckFor, deckQuality, deckRecord, directionToWear, pictureSlots, remixDirection, stepImageUrl, withLanes,
} from '../../imports/ui/components/presentations/presentationCompose.mjs'
import { cleanStyleRef, resolveStyle } from '../../imports/ui/components/presentations/presentationStyles.mjs'
import { creditRows, creditText, stepCredit } from '../../imports/api/common/picture-credit.mjs'
import { leftOut } from '../../imports/ui/components/presentations/styleRoom.mjs'
import { presentationQuality, stampQuality } from '../../imports/api/common/presentation-quality.mjs'
import { pictureFonts } from '../common/served-fonts.mjs'
import { breaksOf, lengthOf } from '../common/letters.mjs'
import { ogCardMeasure, ogCardText } from './presentationCard.mjs'
import { PUBLIC_DOMAIN_ONLY } from '../pictures/choice.mjs'
import { artImage } from '../../imports/ui/components/presentations/presentationArt.mjs'
import { MASKS, swoosh } from '../../imports/ui/components/presentations/presentationPaths.mjs'
import { ownNotesOf, stepArt, wearStyle, withOwnSteps } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { layoutIds } from '../../imports/ui/components/presentations/pageLook.mjs'
import { waitingNotes, withoutWaitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { layoutOfNodes, wordless } from '../../imports/api/common/slate-layout-core.mjs'
import { publishedPicture } from '../../imports/api/common/published-photos.mjs'
import { waitsForPhoto } from '../../imports/api/common/design/empty-place.mjs'
import { asKept, heldDeck, inTheirTime, liftField, oneSceneEach, stepFields } from '../../imports/api/common/presentation-lift.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { piecesIn } from '../../imports/api/common/design/piece.mjs'
import { SOLID_NOTE_OPTIONS } from '../../imports/api/common/solids/note-options.mjs'
import { SPACE3D_FIELDS } from '../common/solid-fields.mjs'

/** How long a deck's pictures may take to find, all of them together. */
export const IMAGE_TIME_LIMIT_MS = 7000
/**
 * The longest a deck takes on the server, plan and pictures together, when the part's own model plans it. A plan
 * a second model finished past it (PLAN_RACING_LIMIT_MS) has no time left for pictures (pictureTime 0): it plays
 * with its style's own art.
 */
export const DECK_TIME_LIMIT_MS = 32_000
/** The time left for a deck's pictures, `elapsed` ms after the request began (0: none). */
export const pictureTime = (elapsed) => {
  const left = Math.min(IMAGE_TIME_LIMIT_MS, DECK_TIME_LIMIT_MS - elapsed - 300)
  return left >= 800 ? left : 0
}
/** The most pictures a deck asks for. */
export const MAX_DECK_IMAGES = 6
/** The most pictures a deck generates (each is paid for when it is asked for). */
export const MAX_DECK_GENERATIONS = 2
/** The most new pictures one person's decks of one slate find in a day (refines included). */
export const MAX_DECK_IMAGES_PER_DAY = 18
/** What a presentation asks Google for. */
export const LICENCE_FILTER = PUBLIC_DOMAIN_ONLY
// "Another picture" looks through this many pages of what the search found, and tries to copy this many of them.
const NEXT_PICTURE_PAGES = [0, 1, 2]
const NEXT_PICTURE_TRIES = 4
/** How long a generated picture usually takes: with less time left, none is asked for. */
export const GENERATE_TYPICAL_MS = 6000

/**
 * What finding a deck's pictures may cost at most, for the meter's pre-check: one search for each
 * picture wanted, and the generations allowed. `prices`: { search, generate } in micros.
 */
export function imageEstimateMicros(count, { generations = MAX_DECK_GENERATIONS, prices = { search: 5000, generate: 30000 } } = {}) {
  const n = Math.max(0, Math.min(MAX_DECK_IMAGES, count))
  return n * prices.search + Math.min(n, generations) * prices.generate
}

/** Every picture a direction still wants: [{ image, set(url, source, credit) }], at most `max`. */
function wantedImages(direction, max = MAX_DECK_IMAGES) {
  return pictureSlots(direction)
    .filter(({ image }) => !image.url && image.why && (image.query || image.prompt))
    .slice(0, Math.max(0, max))
    .map(({ image, set }) => ({ image, set: (url, source, credit) => set({ url, source, ...(credit ? { credit } : {}) }) }))
}

const https = (url) => (typeof url === 'string' && /^https:\/\//.test(url) ? url : null)
// What a deck keeps of where a found picture is from: title, maker, collection, license and page, as one line of text.
const creditOfItem = (item) => (item.picture ? creditText(item.picture) : [item.displayLink, https(item.image?.contextLink)].filter(Boolean).join(' · ') || undefined)
const TIMED_OUT = Symbol('timed out')
const within = (promise, ms) => {
  let timer
  return Promise.race([promise, new Promise((resolve) => { timer = setTimeout(() => resolve(TIMED_OUT), ms) })]).finally(() => clearTimeout(timer))
}

/**
 * The direction with its pictures found, within `timeLimitMs`. Each is searched for
 * (`search(query)` → { items: [{ link, displayLink, image: { contextLink }, picture }] }, public domain or
 * CC0) and copied into Slatebox's own storage (`copy(link, item)` → url, so a published deck never
 * hotlinks a stranger's server); else generated (`generate(prompt)` → [url] or [{ error }]), at
 * most `maxGenerations` and only with the provider's usual time still left (a generation is paid
 * for when it is asked for: one that could not finish in time is never started). A picture that
 * arrives after the deadline is handed to `onLate({ query, url, source })`, so it is kept, not
 * lost. A picture nothing finds keeps no url: the composer draws the style's own art there.
 * Nothing here throws. → { direction, found } (found: how many new pictures)
 */
export async function resolveDirectionImages(direction, {
  search = null, generate = null, copy = null, timeLimitMs = IMAGE_TIME_LIMIT_MS, max = MAX_DECK_IMAGES,
  maxGenerations = MAX_DECK_GENERATIONS, generateTypicalMs = GENERATE_TYPICAL_MS, onLate = null, track = null,
} = {}) {
  const out = JSON.parse(JSON.stringify(direction))
  const wanted = wantedImages(out, max)
  let found = 0
  if (!wanted.length || (!search && !generate)) return { direction: out, found }
  const deadline = Date.now() + timeLimitMs
  const left = () => Math.max(0, deadline - Date.now())
  let generations = 0
  let open = true
  const keep = (image, url, source, credit, set) => {
    if (open) {
      set(url, source, credit)
      found += 1
    } else onLate?.({ query: image.query, url, source, ...(credit ? { credit } : {}) })
  }
  const fromSearch = async (image) => {
    const result = await search(image.query)
    const items = (result?.items || []).filter((item) => https(item?.link)).slice(0, 3)
    for (const item of items) {
      const url = copy ? await Promise.resolve().then(() => copy(item.link, item)).catch(() => null) : item.link
      if (https(url)) return { url, credit: creditOfItem(item) }
    }
    return null
  }
  await within(Promise.all(wanted.map(async ({ image, set }) => {
    if (search && image.query) {
      const pending = Promise.resolve().then(() => fromSearch(image)).catch(() => null)
      track?.(pending)
      const hit = await within(pending, left())
      if (hit === TIMED_OUT) {
        pending.then((late) => { if (late?.url) keep(image, late.url, 'search', late.credit, set) })
        return
      }
      if (hit?.url) { keep(image, hit.url, 'search', hit.credit, set); return }
    }
    if (generate && generations < maxGenerations && left() >= generateTypicalMs) {
      generations += 1
      const pending = Promise.resolve().then(() => generate(image.prompt || image.query)).then((made) => (Array.isArray(made) ? made.map(https).find(Boolean) : null)).catch(() => null)
      track?.(pending)
      const url = await within(pending, left())
      if (url === TIMED_OUT) pending.then((late) => { if (late) keep(image, late, 'generated', null, set) })
      else if (url) keep(image, url, 'generated', null, set)
    }
  })), timeLimitMs)
  open = false
  return { direction: out, found }
}

/** A deck for whoever only plays it: without the pages of pictures it showed before ("another picture" reads them from the stored row). */
export function withoutShownBefore(row) {
  if (!row?.direction || !pictureSlots(row.direction).some(({ image }) => image.seen)) return row
  const direction = JSON.parse(JSON.stringify(row.direction))
  pictureSlots(direction).forEach(({ image }) => { delete image.seen })
  return { ...row, direction }
}

/**
 * A person's choice about one of a deck's pictures (`slot`: its place in pictureSlots order):
 * 'art' keeps the style's own drawn art there for good; 'next' finds another picture for the same
 * query (`search(query, page)`, copied with `copy(link, item)`), never the one shown now nor one shown before:
 * they are told apart by the page each is from, as every copy has a name of its own. pages, tries: the pages of results looked
 * through, and how many pictures it tries to copy. → the fields
 * to save ({ direction, viewpoints }), or null when the slot or a new picture is not there.
 */
export async function pictureChange(row, { slot, action }, { search = null, copy = null, pages = NEXT_PICTURE_PAGES, tries: most = NEXT_PICTURE_TRIES } = {}) {
  if (!row?.direction?.steps) return null
  let layout = row.presentationData
  if (typeof layout === 'string') {
    try { layout = JSON.parse(layout) } catch { return null }
  }
  const direction = JSON.parse(JSON.stringify(row.direction))
  const target = pictureSlots(direction)[slot]
  if (!target) return null
  if (action === 'art') {
    // No reason, no picture: the composer draws the style's art there, and nothing searches again.
    target.set({ url: undefined, source: undefined, credit: undefined, why: '', art: true })
  } else if (action === 'next') {
    if (!search || !target.image.query) return null
    const from = (item) => https(item.image?.contextLink) || item.link
    const now = / · (https:\/\/\S+)$/.exec(target.image.credit || '')?.[1]
    const seen = [...new Set([...(target.image.seen || []), target.image.url, now].filter(Boolean))]
    let picked = null
    let tries = 0
    for (const page of pages) {
      const result = await search(target.image.query, page)
      for (const item of (result?.items || []).filter((it) => https(it?.link) && !seen.includes(from(it)) && !seen.includes(it.link))) {
        if (picked || tries >= most) break
        tries += 1
        const url = copy ? await Promise.resolve().then(() => copy(item.link, item)).catch(() => null) : item.link
        if (https(url)) picked = { url, credit: creditOfItem(item) }
      }
      if (picked || tries >= most || !result?.queries?.nextPage?.length) break
    }
    if (!picked) return null
    target.set({ url: picked.url, source: 'search', credit: picked.credit, seen: seen.slice(-SEEN_PICTURES) })
  } else return null
  const deck = composeDeck(layout, direction, { style: row.style || direction.style })
  // (a scene, a caption, a time or a step taken off since is no part of the direction)
  return { direction, viewpoints: asKept(row.viewpoints, deck.steps, layoutIds(layout), row.viewpointsManuallyChanged) }
}

/**
 * The slate a published deck plays on, built on the server from the saved slate: each note's
 * place, size, words and everything that draws it (shape and custom outline, fills, fonts, effects;
 * pictures only of a worn style's art), its drawing where the product drew it (note key `artwork`: vector
 * markup, cleaned again here), its thickness, holes and body and the slate's real size (what a step
 * shown in 3D is built from), the connections between them with their words, the canvas background and the style the
 * slate wears.
 * A worn style's art is real notes, so it is published with the slate: the player draws only this.
 * Nothing else of the slate (its settings, comments, rules) is published. → a JSON string, or null.
 * `solids`: whether 3D is on here (solids/flag.mjs). While it is off the copy is what it was before there was any: the
 * drawings, the gradients, shadows and glows, the setting of words and the bodies are left out, so no published talk changes and none is published anew.
 * `designs`: whether the design studio is on here (design/flag.mjs). While it is off a copy has nothing of a design's pages.
 * `ownPhotos`: whether a person's own photos are in it: only Publish asks for them (ownPhotosShown).
 */
const PLAYER_NODE_KEYS = ['id', 'text', 'xPos', 'yPos', 'width', 'height', 'rotate', 'shape', 'shapeHint', 'vectorPath', 'fillRule', 'textBox', 'shapeRef',
  'fontSize', 'fontFamily', 'fontWeight', 'fontStyle', 'foregroundColor', 'fontColor', 'textXAlign', 'textYAlign', 'textOffset', 'textInset', 'textOpacity',
  'backgroundColor', 'borderColor', 'borderWidth', 'borderStyle', 'borderOpacity', 'opacity', 'filters', 'imageFit', 'imageOrigWidth', 'imageOrigHeight',
  'isLocked', 'styleRole', 'solidKind', 'solidThickness', 'solidDepth', 'solidBase']
/** What a copy has besides where 3D is on, or a design is on the slate: how words are set, a note's shadow, what it is for. */
const PLAYER_NODE_KEYS_DRESSED = [...PLAYER_NODE_KEYS, 'letterSpacing', 'lineHeight', 'textTransform', 'numeric', 'elevation', 'shadowColor', 'sbRole']
/** And where 3D is on, its body, and its group (in 3D a group's notes stand as one, and a cylinder grouped on its card lies flat on
 * it: without the group a visitor's would stand round). */
const PLAYER_NODE_KEYS_3D = [...new Set([...PLAYER_NODE_KEYS_DRESSED, 'groupId', ...SOLID_NOTE_OPTIONS])]
/** And the looks made of parts, each with the parts the engine draws and nothing else (slateboxjs operations/keys: paint.ts, textLines). */
const PLAYER_LOOKS_3D = {
  fillGradient: ({ stops, center, ...fill }) => (Array.isArray(stops) && stops.length ? { ...pick(fill, ['type', 'angle', 'radius']), ...(center && { center: pick(center, ['x', 'y']) }), stops: stops.slice(0, 8).map((stop) => pick(stop, ['offset', 'color', 'opacity'])) } : null),
  glow: (glow) => pick(glow, ['color', 'radius', 'opacity']),
  textLines: (lines) => (Array.isArray(lines) && lines.length ? lines.slice(0, 50).map((line) => (line ? pick(line, ['fontSize', 'color', 'weight']) : null)) : null),
}
const looksOf = (options, looks = PLAYER_LOOKS_3D) => Object.fromEntries(Object.entries(looks).flatMap(([key, partsOf]) => { const look = options[key] && typeof options[key] === 'object' ? partsOf(options[key]) : null; return look ? [[key, look]] : [] }))
/** The most drawings' markup a published deck carries, in characters; past it a note keeps its fill alone. */
const DRAWINGS_MOST = 1_500_000
const PLAYER_LINE_KEYS = ['parentId', 'childId', 'lineColor', 'lineWidth', 'lineType', 'lineCurviness', 'lineCurveType', 'lineDash', 'lineEffect', 'lineOpacity', 'isStraightLine', 'showChildArrow', 'showParentArrow']
/**
 * The words a copy carries. A note and a line have what a slate's own plan may give them (slateboxjs operations: a note's text,
 * a connector's label). Past what every note always has, the notes share one amount and the lines another, so no slate of many
 * long notes makes a deck without end. What is shortened is counted (playerSlate): who publishes hears of it.
 */
export const PLAYER_WORDS = Object.freeze({ note: 10_000, line: 500, always: 2000, notes: 1_000_000, lines: 200_000 })
/** The first `most` characters, never half of one. */
const beginning = (text, most) => (text.length <= most ? text : text.slice(0, most).replace(/[\uD800-\uDBFF]$/, ''))
/** What whoever publishes is told when the copy has only the beginning of some words; '' when it has them all. */
export function shortenedWords({ notes = 0, lines = 0 } = {}) {
  const where = [[notes, 'note'], [lines, 'line']].filter(([n]) => n).map(([n, one]) => `${n} ${one}${n === 1 ? '' : 's'}`).join(' and ')
  return where && `Visitors see only the beginning of the words on ${where}: they are too long for a published presentation.`
}
const numbers = (line, keys) => Object.fromEntries(keys.filter((key) => Number.isFinite(line?.[key])).map((key) => [key, line[key]]))
/** A line's ends pinned to a spot of their note, where it has them. */
const pinnedEnds = (line) => Object.fromEntries(['sourceAnchor', 'targetAnchor'].filter((key) => Number.isFinite(line?.[key]?.x) && Number.isFinite(line[key].y)).map((key) => [key, { x: line[key].x, y: line[key].y }]))
// A background picture is a person's own picture, so it stays unpublished like a note's: the player
// shows the color laid over it. A gradient is published at its angle.
const PLAYER_BACKGROUND_KEYS = ['backgroundColor', 'backgroundColorAsGradient', 'backgroundGradientType', 'backgroundGradientColors', 'backgroundGradientStrategy', 'backgroundGradientAngle']
const pick = (source, keys) => Object.fromEntries(keys.filter((key) => source?.[key] !== undefined && typeof source[key] !== 'function').map((key) => [key, source[key]]))
// A color as the engine draws one there (containerBackground.ts): #hex, a name, rgb() or hsl(). Anything else is not published.
const HUE_MOST = 64, HUE = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|(rgb|hsl)a?\([\d\s.,%/]+\))$/i
const tinted = (part, sizes) => (typeof part?.color === 'string' && part.color.length <= HUE_MOST && HUE.test(part.color.trim()) ? [{ color: part.color, ...numbers(part, sizes) }] : [])
/** What a background has besides where 3D is on, as the engine draws it (slateboxjs containerBackground.ts, Paint.ts): stops at their own places, soft glows, paper grain. */
const PLAYER_BACKGROUND_LOOKS_3D = {
  backgroundGradientStops: (stops) => { const drawn = Array.isArray(stops) ? stops.slice(0, 8).flatMap((stop) => (Number.isFinite(stop?.offset) ? tinted(stop, ['offset', 'opacity']) : [])) : []; return drawn.length ? drawn : null },
  backgroundGlows: (glows) => { const drawn = Array.isArray(glows) ? glows.slice(0, 4).flatMap((glow) => (['x', 'y', 'radius', 'opacity'].every((key) => Number.isFinite(glow?.[key])) ? tinted(glow, ['x', 'y', 'radius', 'opacity']) : [])) : []; return drawn.length ? drawn : null },
  backgroundGrain: (grain) => (Number.isFinite(grain.opacity) ? numbers(grain, ['opacity', 'frequency', 'seed']) : null),
}
/** The fields of a stored slate the copy is made of: what a caller reads. One that is not read is missing for every visitor. */
export const PLAYER_SLATE_FIELDS = Object.freeze({ nodes: 1, 'options.name': 1, 'options.viewPort': 1, 'options.containerStyle': 1, 'options.style': 1, 'options.space3d': 1,
  // (which notes the slate had before its first style: stepArt)
  'options.styleOriginal.v': 1, 'options.styleOriginal.nodes.options.id': 1 })
/**
 * What a design's notes have besides where the design studio is on too, as the engine draws them (slateboxjs design): the page
 * whose edge cuts what is on it, the page a note is on, how its words fit and where they break, and the part of a published
 * picture that shows. Names, order, looks and empty places are for whoever edits. `pages`: the ids of the pages in the copy.
 * `room`: how many more characters of laid-out words the copy may carry; past it a visitor's browser lays them out.
 */
function designOf(options, copy, pages, room) {
  const page = field(options, 'page'), crop = copy.image && field(options, 'imageCrop'), on = field(options, 'pageId')
  // (on a page that is not in the copy: its words are still laid out as they were, and the page is not named)
  const fit = field(options, 'textFit') ?? (on && !pages.has(on) ? 'grow' : undefined), its = {
    ...(page && { page: pick(page, ['v', 'unit', 'w', 'h']) }), ...(on && pages.has(on) && { pageId: on }), ...(fit && { textFit: fit }),
    ...(crop && { imageCrop: pick(crop, ['x', 'y', 'w', 'h', 'rotate', 'flipX', 'flipY']) }),
  }
  // Only while it is the layout of these very words: an older one still holds what the note said before.
  const set = (on || fit) && copy.text === options.text ? freshTextSet(options) : undefined
  if (set && set.lines.join('').length <= room.left) { room.left -= set.lines.join('').length; its.textSet = { k: wordsKey({ ...copy, ...its }), size: set.size, lines: set.lines } }
  return its
}
// Notes a board still hides are left out, and the lines that end on them: nothing on the page would hide them.
export const playerSlateCopy = (slate, options) => playerSlate(slate, options)?.slateJSON ?? null
/** The most notes a copy holds, and the most lines of one of them: what is past that is not in it. */
export const PLAYER_NOTES = 2000, PLAYER_NOTE_LINES = 200
/** The copy, and how many notes and lines have only the beginning of their words in it. → { slateJSON, shortened: { notes, lines } } or null */
export function playerSlate(slate, { solids = solidsHere(), designs = designHere(), ownPhotos = false } = {}) {
  if (!Array.isArray(slate?.nodes)) return null
  const slateDoc = withoutWaitingNotes(slate, slate), { nodes } = slateDoc
  const there = slateDoc.waiting ? new Set(nodes.map((node) => node?.options?.id)) : null
  const style = slateDoc.options?.style
  const pages = designs ? new Set(nodes.filter((node) => node?.options?.id != null).slice(0, PLAYER_NOTES).filter((node) => field(node.options, 'page')).map((node) => node.options.id)) : null, laid = { left: PLAYER_WORDS.notes }
  // (a design is whole for a visitor whether or not this server has 3D: its letters, fills and drawings, and the edge of its page)
  const dressed = solids || Boolean(pages?.size), keys = solids ? PLAYER_NODE_KEYS_3D : dressed ? PLAYER_NODE_KEYS_DRESSED : PLAYER_NODE_KEYS
  let drawn = 0
  const forSteps = stepArt(slateDoc)
  const shortened = { notes: 0, lines: 0 }, left = { notes: PLAYER_WORDS.notes, lines: PLAYER_WORDS.lines }
  const wordsOf = (value, kind, most, always) => {
    const whole = String(value ?? ''), kept = beginning(whole, Math.min(most, always + left[kind]))
    left[kind] -= Math.max(0, kept.length - always)
    if (kept.length < whole.length) shortened[kind] += 1
    return kept
  }
  const lineOf = (line) => {
    const label = typeof line?.label === 'string' && line.label ? wordsOf(line.label, 'lines', PLAYER_WORDS.line, 0) : ''
    return { ...pick(line, PLAYER_LINE_KEYS), ...pinnedEnds(line), ...(label && { label, ...numbers(line, ['labelPosition', 'labelFontSize']) }) }
  }
  const copy = {
    options: {
      name: String(slateDoc.options?.name || '').slice(0, 200),
      viewPort: pick(slateDoc.options?.viewPort, ['width', 'height']),
      ...(slateDoc.options?.containerStyle?.backgroundColor ? { containerStyle: { ...pick(slateDoc.options.containerStyle, PLAYER_BACKGROUND_KEYS), ...(dressed && looksOf(slateDoc.options.containerStyle, PLAYER_BACKGROUND_LOOKS_3D)) } } : {}),
      ...(style && typeof style === 'object' && typeof style.id === 'string' ? { style: cleanStyleRecord(style) } : {}),
      ...(slateDoc.options?.space3d && typeof slateDoc.options.space3d === 'object' ? { space3d: pick(slateDoc.options.space3d, ['v', ...SPACE3D_FIELDS]) } : {}),
    },
    nodes: nodes.filter((node) => node?.options?.id != null).slice(0, PLAYER_NOTES).map((node) => {
      const options = { ...pick(node.options, keys), ...(dressed && looksOf(node.options)), text: designs && waitsForPhoto(node.options) ? '' : wordsOf(node.options.text, 'notes', PLAYER_WORDS.note, PLAYER_WORDS.always) }
      // A person's own pictures stay unpublished; a worn style's pictures (its art, or one found for a step with
      // a reason and a credit) are part of the presentation (common/published-photos.mjs, where Publish's line comes from too).
      const image = publishedPicture(node.options, { own: ownPhotos })
      if (image) options.image = image
      if (forSteps.has(String(node.options.id))) options.styleStep = true // (decided here: what tells it is not published)
      if (pages && dressed) Object.assign(options, designOf(node.options, options, pages, laid))
      // a drawing somebody brought in as a file has no `artwork` beside it, and stays unpublished like a picture
      const { artwork, svgContent } = node.options
      if (dressed && artwork && typeof artwork === 'object' && typeof svgContent === 'string' && drawn + svgContent.length <= DRAWINGS_MOST) {
        const clean = sanitizeArtwork(svgContent)
        if (clean.ok) { drawn += clean.svg.length; options.svgContent = clean.svg; options.artwork = pick(artwork, ['fit', 'align', 'tokens', 'viewBox', 'v']) }
      }
      return {
        options,
        relationships: { associations: (node.relationships?.associations || []).filter((line) => !there || (there.has(line?.childId) && there.has(line?.parentId ?? node.options.id))).slice(0, PLAYER_NOTE_LINES).map(lineOf) },
      }
    }),
  }
  return { slateJSON: JSON.stringify(copy), shortened }
}

/** The copy a design is published with, saying which of its pages are one piece in several sizes: a visitor gets that piece once (design/piece.mjs). Decided as it is published. */
export function withPieces(slateJSON, slate) {
  const pieces = slateJSON && designHere() ? piecesIn(withoutWaitingNotes(slate, slate).nodes) : []
  if (!pieces.length) return slateJSON
  const copy = JSON.parse(slateJSON)
  return JSON.stringify({ ...copy, options: { ...copy.options, pieces } })
}

/** A style record made safe to publish: { id, overrides?, v }. A background picture is a person's own: left out. */
function cleanStyleRecord(style) {
  const ref = cleanStyleRef(style)
  if (ref.overrides?.background?.picture) {
    const { background, ...overrides } = ref.overrides
    ref.overrides = overrides
    if (!Object.keys(overrides).length) delete ref.overrides
  }
  return { ...ref, ...(Number.isInteger(style.v) ? { v: style.v } : {}) }
}

const finite = (value) => Number.isFinite(Number(value)) ? Number(value) : 0
const ids = (list, n = 400) => (Array.isArray(list) ? list : []).filter((id) => (typeof id === 'string' || typeof id === 'number') && String(id).length <= 128).slice(0, n).map(String)
/** Where a phone has the step's words (presentationCamera.mjs placesOn). */
const placeField = (step) => {
  const place = step.phone?.place
  if (!place || typeof place !== 'object' || Array.isArray(place)) return {}
  const kept = Object.entries(place).filter(([id, at]) => id.length <= 128 && at && typeof at === 'object').slice(0, 40).map(([id, at]) => [id, { x: finite(at.x), y: finite(at.y) }])
  return kept.length ? { place: Object.fromEntries(kept) } : {}
}
/**
 * A worn style's deck (version 5) from a browser, made safe: a box, the ids each step lights,
 * reveals and hides, its camera and its words, nothing else. → the deck, or null.
 */
export function sanitizeBakedDeck(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 5 || !Array.isArray(raw.steps) || !raw.steps.length) return null
  const str = (value, n) => (typeof value === 'string' ? value.slice(0, n) : '')
  // a course's tour (server/learn/course-publish.mjs) is the only deck with learn: its steps keep their learn-mode fields
  const learn = learnOfDeck(raw.learn)
  // a plain presentation that drills into the slates its notes open says so (stack: { root }): its steps keep only
  // the drill fields (presentationDrill.mjs); a deck with neither keeps none
  const stack = learn ? null : stackOfDeck(raw.stack)
  const steps = raw.steps.slice(0, learn ? LEARN_DECK_STEPS : 40).filter((step) => step && typeof step === 'object' && step.box).map((step) => ({
    layout: str(step.layout, 20) || 'group',
    box: { x: finite(step.box.x), y: finite(step.box.y), width: Math.max(1, finite(step.box.width)), height: Math.max(1, finite(step.box.height)) },
    lit: step.lit === 'all' ? 'all' : ids(step.lit),
    own: ids(step.own),
    hide: ids(step.hide, 2000),
    ...(Number.isFinite(Number(step.dim)) ? { dim: Math.min(1, Math.max(0, Number(step.dim))) } : {}),
    ...(step.deep ? { deep: true } : {}),
    camera: {
      fill: Math.min(1, Math.max(0.2, finite(step.camera?.fill) || 0.86)),
      roll: Math.min(30, Math.max(-30, finite(step.camera?.roll))),
      ...(step.camera?.cover ? { cover: true } : {}),
      ...(step.camera?.deep ? { deep: true } : {}),
      ...(step.camera?.via === 'overview' ? { via: 'overview' } : {}),
    },
    reveal: ['fade', 'pop', 'stagger', 'draw'].includes(step.reveal) ? step.reveal : 'fade',
    duration: Math.round(Math.min(10000, Math.max(1500, finite(step.duration) || 3200))),
    kicker: str(step.kicker, learn ? 120 : 48),
    narrative: str(step.narrative, 200),
    nodeIds: ids(step.nodeIds),
    ...liftField(step),
    ...(Array.isArray(step.credits) ? { credits: step.credits.slice(0, 6).map((c) => str(c, 300)).filter(Boolean) } : {}),
    // a push-in's phone frame (presentationCamera.mjs stepForScreen); a step without one reads back as before
    ...(!learn && step.phone?.box && typeof step.phone.box === 'object' ? { phone: { box: { x: finite(step.phone.box.x), y: finite(step.phone.box.y), width: Math.max(1, finite(step.phone.box.width)), height: Math.max(1, finite(step.phone.box.height)) }, fill: Math.min(1, Math.max(0.2, finite(step.phone.fill) || 0.94)), ...placeField(step) } } : {}),
    ...(learn ? learnStepFields(step) : {}),
    ...(stack ? drillStepFields(step) : {}),
  }))
  if (!steps.length) return null
  const style = raw.style && typeof raw.style === 'object' && typeof raw.style.id === 'string' ? cleanStyleRecord(raw.style) : null
  // a course's quick run (course-quick.mjs): the script step ids it plays, on a course's tour only
  const quick = learn && Array.isArray(raw.quick) ? raw.quick.map((id) => token(id)).filter(Boolean).slice(0, 40) : []
  return { version: 5, style, decor: ids(raw.decor, 400), steps, ...(!learn && raw.scenes === true ? { scenes: true } : {}), ...(learn ? { learn } : {}), ...(quick.length ? { quick } : {}), ...(stack ? { stack } : {}) }
}

// ---- a course's tour (learn mode) ------------------------------------------------------------------------------------
// Every other deck reads back exactly as before: these fields are kept only on a deck that says which course version it
// plays (learn), so a deck without it never gains or loses a byte (scripts/fixtures/presentation-decks-before-a3.json).

/** The most steps a course's tour keeps (the compiler's COURSE_BUDGET.steps, one slate's worth). */
export const LEARN_DECK_STEPS = 140
const LEARN_VIA = ['pan', 'drill', 'cut']
const LEARN_NEED = ['answered', 'passed']
const token = (value, n = 128) => (typeof value === 'string' && /^[A-Za-z0-9_~.:-]+$/.test(value) && value.length <= n ? value : null)
const learnBox = (b) => ({ x: finite(b.x), y: finite(b.y), width: Math.max(1, finite(b.width)), height: Math.max(1, finite(b.height)) })

function learnOfDeck(raw) {
  if (!raw || typeof raw !== 'object' || !token(raw.itemId) || !Number.isSafeInteger(raw.version) || raw.version < 1) return null
  const slates = raw.slates && typeof raw.slates === 'object' && !Array.isArray(raw.slates)
    ? Object.fromEntries(Object.entries(raw.slates).filter(([key, shareId]) => token(key, 64) && token(shareId, 64)).slice(0, 64)) : {}
  return { itemId: raw.itemId, version: raw.version, courseId: token(raw.courseId) || '', root: token(raw.root, 64) || '', slates }
}

/** A tour step's learn-mode fields (course-compile.mjs tourStep), made safe; none when it has no stop id. */
function learnStepFields(step) {
  const id = token(step.id)
  if (!id) return {}
  const out = { id }
  if (token(step.slate, 64)) out.slate = step.slate
  if (token(step.era, 64)) out.era = step.era
  if (token(step.kind, 24)) out.kind = step.kind
  if (typeof step.title === 'string') out.title = step.title.slice(0, 200)
  out.via = LEARN_VIA.includes(step.via) ? step.via : 'pan'
  const drill = step.drill
  if (drill && typeof drill === 'object' && token(drill.from, 64) && token(drill.to, 64) && token(drill.note)) {
    out.drill = { from: drill.from, to: drill.to, note: drill.note, ...(drill.exit === true ? { exit: true } : {}) }
  }
  if (step.explore?.box && typeof step.explore.box === 'object') out.explore = { box: learnBox(step.explore.box) }
  const gate = step.gate
  if (gate && typeof gate === 'object' && token(gate.component) && LEARN_NEED.includes(gate.need)) {
    // a check group's gate (course-compile.mjs) names its era check: the server grades the group's summed points there
    // a soft gate (an ungraded stance, course-compile.mjs softStation) asks and never holds Next
    out.gate = { component: gate.component, need: gate.need, ...(gate.soft === true ? { soft: true } : {}), ...(token(gate.callout) ? { callout: gate.callout } : {}), ...(token(gate.group) ? { group: gate.group } : {}) }
  }
  if (step.effect && typeof step.effect === 'object' && token(step.effect.node) && token(step.effect.kind, 24)) out.effect = { node: step.effect.node, kind: step.effect.kind }
  if (token(step.pathStepId)) out.pathStepId = step.pathStepId
  // the course map's entries: each a stop to go to and the notes that are pressed to go there
  if (Array.isArray(step.map)) {
    const map = step.map.slice(0, 12).map((m) => (m && token(m.to) && Array.isArray(m.notes) ? { to: m.to, notes: m.notes.filter((n) => token(n)).slice(0, 8) } : null)).filter((m) => m?.notes.length)
    if (map.length) out.map = map
  }
  // the boards that take answers at this stop besides its gate's (learnMode.mjs stopBoards): the finale's rating board
  const boards = Array.isArray(step.boards) ? [...new Set(step.boards.map((b) => token(b)).filter(Boolean))].slice(0, 8) : []
  if (boards.length) out.boards = boards
  // camera journeys (course-journey.mjs): the stop's beats, made safe; none kept when any is not one
  const beats = cleanBeats(step.beats)
  if (beats) out.beats = beats
  // a stop's closer framing on a phone (a check group's first question alone, an era's title and first moments:
  // learnMode.mjs stopBox)
  if (step.narrow && typeof step.narrow === 'object') out.narrow = learnBox(step.narrow)
  return out
}

// ---- a plain presentation's drill steps (course-slate A8) ------------------------------------------------------------
// Any slate presentation may zoom into the slate a note opens and back (presentationDrill.mjs, liveDeckStack.mjs).

/** A plain deck's stack: { root } (the shareId of the slate the deck belongs to), or null. */
function stackOfDeck(raw) {
  if (!raw || typeof raw !== 'object' || !token(raw.root, 64)) return null
  return { root: raw.root }
}

/** A plain deck's step on another slate: slate, via and drill only, made safe; none for a step on the root. */
function drillStepFields(step) {
  const slate = token(step.slate, 64)
  if (!slate) return {}
  const out = { slate, via: LEARN_VIA.includes(step.via) ? step.via : 'cut' }
  const drill = step.drill
  if (drill && typeof drill === 'object' && token(drill.from, 64) && token(drill.to, 64) && token(drill.note)) {
    out.drill = { from: drill.from, to: drill.to, note: drill.note, ...(drill.exit === true ? { exit: true } : {}) }
  }
  return out
}

/**
 * A direction from a browser or a live session, made safe without the slate: known fields only,
 * short strings, note ids as short strings, safe picture links, a known style. (On publish the
 * slate is at hand and normalizeDirection checks it against the slate too.)
 */
export function sanitizeDirectionShape(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps)) return null
  const str = (value, n) => (typeof value === 'string' ? value.slice(0, n) : undefined)
  const image = (value) => {
    if (!value || typeof value !== 'object') return undefined
    const url = stepImageUrl(value.url)
    return { query: str(value.query, 120), prompt: str(value.prompt, 300), why: str(value.why, 140), mask: str(value.mask, 20), role: str(value.role, 12), ...(url ? { url, source: str(value.source, 12), ...(typeof value.credit === 'string' ? { credit: pictureCreditOfDeck(value.credit) } : {}) } : {}), ...(Array.isArray(value.seen) ? { seen: seenPictures(value.seen) } : {}), ...(value.art ? { art: true } : {}) }
  }
  return {
    style: cleanStyleRef(raw.style),
    title: str(raw.title, 80), kicker: str(raw.kicker, 48), subtitle: str(raw.subtitle, 100), cta: str(raw.cta, 28), closing: str(raw.closing, 200),
    ...(raw.local === true ? { local: true } : {}),
    ...(image(raw.cover) ? { cover: image(raw.cover) } : {}),
    steps: (raw.steps.length > 24 ? oneSceneEach(raw.steps, 24) : raw.steps).slice(0, 24).filter((step) => step && typeof step === 'object').map((step) => ({
      layout: STEP_LAYOUTS.includes(step.layout) ? step.layout : 'group',
      nodeIds: [step.nodeIds ?? []].flat().filter((id) => (typeof id === 'string' || typeof id === 'number') && String(id).length <= 128).slice(0, 100).map(String),
      kicker: str(step.kicker, 48), caption: str(step.caption, 200), headline: str(step.headline, 80),
      ...(Array.isArray(step.headlines) ? { headlines: step.headlines.slice(0, 2).map((h) => str(h, 80)).filter(Boolean) } : {}),
      ...(step.quote ? { quote: str(step.quote, 120) } : {}),
      ...(step.number != null ? { number: str(String(step.number), 8), numberLabel: str(step.numberLabel, 80) } : {}),
      ...(step.detail && typeof step.detail === 'object' ? { detail: { label: str(step.detail.label, 8), fine: str(step.detail.fine, 120), caption: str(step.detail.caption, 200) } } : {}),
      ...(image(step.image) ? { image: image(step.image) } : {}),
      ...(Array.isArray(step.images) ? { images: step.images.slice(0, 3).map(image).filter(Boolean) } : {}),
      ...(Number.isFinite(Number(step.roll)) && step.roll !== null ? { roll: Math.max(-15, Math.min(15, Number(step.roll))) } : {}),
      ...(Number.isFinite(Number(step.duration)) && step.duration !== null ? { duration: Math.max(1500, Math.min(10000, Number(step.duration))) } : {}),
      ...liftField(step),
    })),
  }
}

/**
 * A one-click style switch: the direction remixed for another style and composed in it. Same
 * steps (the same notes in the same order), the style's layouts, no AI. `row` is the saved deck: { presentationData, direction }.
 * → the fields to save ({ style, direction, viewpoints }), or null when the deck has no direction.
 */
export function styleChange(row, styleRef) {
  if (!row?.direction?.steps) return null
  let layout = row.presentationData
  if (typeof layout === 'string') {
    try { layout = JSON.parse(layout) } catch { return null }
  }
  const style = cleanStyleRef(styleRef)
  // The style's own beats: the same steps (notes and order), its layouts and, for Slatebox's own
  // words, its voice.
  const direction = { ...remixDirection(row.direction, layout, style, { name: row.name || '' }), style }
  const deck = composeDeck(layout, direction, { style })
  // (with what somebody set or wrote on the talk's steps, as in a style that is worn)
  const held = heldDeck(row, deck, direction)
  return stampQuality({ style, direction: held.direction, viewpoints: held.deck.steps, quality: deckQuality(deck, style) })
}

/**
 * A saved deck's style worn on the slate itself (the slate IS the presentation), as Present's "Wear
 * this style" does in the browser: the deck's steps remixed for the style from the slate's own notes
 * (not a worn style's art), and the slate wearing it. `slateDoc` is the stored slate ({ options,
 * nodes }); `row` the saved deck ({ direction, name }). `remix: false` keeps the direction as saved
 * (it was written for this style already). → { slate, deck, direction, change } where change is
 * what the deck row saves, or null when the deck has no direction to wear.
 */
export function wearDeckOnSlate(slateDoc, row, styleRef, { remix = true, keepHand = false } = {}) {
  if (!row?.direction?.steps || !Array.isArray(slateDoc?.nodes) || !slateDoc.nodes.length) return null
  const style = cleanStyleRef(styleRef)
  const name = slateDoc.options?.name || row.name || ''
  const hidden = waitingNotes(slateDoc)
  const layout = wordless(layoutOfNodes(ownNotesOf(slateDoc)).layout, hidden)
  if (!layout.nodes.length) return null
  const { direction: whole, cut } = directionToWear(row.direction, layout)
  const direction = remix ? remixDirection(whole, layout, style, { name }) : { ...whole, style }
  // The deck the slate played before, kept with the slate's original the first time it wears a style.
  const worn = wearStyle(slateDoc, style, { direction, name, hidden, keepHand, presentation: { style: row.style ?? null, direction: row.direction ?? null, deck: row.deck ?? null } })
  // (worn again where nobody chose a style: the steps somebody changed stay theirs)
  const { deck: own } = keepHand ? withOwnSteps({ ...row, deck: worn.deck }) : worn
  if (own !== worn.deck) Object.assign(worn, { deck: own, quality: presentationQuality({ steps: own.steps, style: own.style, slateStyle: worn.slate.options.style }) })
  return {
    slate: worn.slate,
    deck: worn.deck,
    direction: worn.direction,
    quality: worn.quality,
    // (the id of the record the slate made of the deck in this step: keepOriginal)
    original: worn.original,
    change: keepHand ? inTheirTime(row, wornChange(row, worn, style)) : wornChange(row, worn, style),
    // the talk's own steps this style has no room for, so whoever wears it says so before it is worn (styleRoom.mjs)
    leftOut: solidsHere() ? leftOut(row, cut, heldDeck(row, worn.deck, worn.direction).left) : [],
  }
}
/** What a deck row saves when its style is worn: the deck as worn, each step with the scene the row has for it (presentation-lift.mjs heldDeck). */
export function wornChange(row, worn, styleRef) {
  const { deck, direction } = heldDeck(row, worn.deck, worn.direction)
  return stampQuality({
    style: cleanStyleRef(styleRef),
    deck,
    direction,
    // the quality bar over the deck as worn (presentation-quality.mjs): its coaching, kept with the deck, stamped
    ...(worn.quality && { quality: worn.quality }),
    // (a line a board hides takes its mark along: the save puts its words back)
    viewpoints: deck.steps.map((step) => ({ nodeIds: step.nodeIds, narrative: step.narrative, duration: step.duration, layout: step.layout, kicker: step.kicker, ...carried(step, { narrative: 'narrative', kicker: 'kicker' }), ...liftField(step) })),
  })
}

/**
 * What a deck row saves when its slate went back to its original ("Revert to original"): the deck it played before the
 * first style ({ deck, direction }, made safe already: its words may be the stored ones, put back where a board hides them,
 * and stay as long as they are; style as sent), each step with the scene it has now, set here or anywhere else.
 */
export function revertChange(row, { deck, direction, style }) {
  const back = heldDeck(row, deck, direction)
  // (a style only beside a deck worn in it: the camera over a slate back to wearing none has none, whatever the page sends,
  // so no suggestion of Slatebox's is kept as if it were worn)
  const was = deck?.style && style && typeof style === 'object' && typeof style.id === 'string' ? cleanStyleRef(style) : null
  const fieldsOf = stepFields(back.deck.steps)
  return {
    style: was,
    deck: back.deck,
    ...(back.direction ? { direction: { ...back.direction, ...(was ? { style: was } : {}) } } : {}),
    viewpoints: back.deck.steps.map((step) => ({ nodeIds: step.nodeIds, narrative: step.narrative, duration: step.duration, ...fieldsOf(step) })),
  }
}

/** The slate fields a worn style writes (what the save core stores), its original to go back to included. */
export const wornSlateSet = (slate) => ({
  nodes: slate.nodes,
  'options.containerStyle': slate.options.containerStyle,
  'options.style': slate.options.style,
  'options.defaultLineColor': slate.options.defaultLineColor ?? null,
  'options.styleOriginal': slate.options.styleOriginal ?? null,
})

const esc = (text) => String(text || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const lines = (text, max) => {
  const out = []
  let line = ''
  String(text || '').split(/\s+/).filter(Boolean).forEach((word) => {
    breaksOf(word).forEach((part, i) => {
      if (i) line = line.trimEnd()
      if (line && lengthOf(line + part) > max) { out.push(line.trim()); line = '' }
      line += `${part} `
    })
  })
  if (line.trim()) out.push(line.trim())
  return out.slice(0, 3)
}

// The card's hero picture. A drawn art picture (an SVG data URI) is placed as nested SVG markup:
// the renderer draws inline SVG but not an SVG inside an <image>. A raster is an <image>.
function heroImage(href, x, y, w, h) {
  const svg = /^data:image\/svg\+xml[^,]*,/.exec(href)
  if (svg) {
    const markup = decodeURIComponent(href.slice(svg[0].length))
    const open = /<svg\b[^>]*>/.exec(upTo(markup, '>'))
    const viewBox = open && /viewBox="([^"]+)"/.exec(open[0])
    if (open && viewBox) {
      const inner = markup.slice(open.index + open[0].length).replace(/<\/svg>\s*$/, '')
      return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${viewBox[1]}" preserveAspectRatio="xMidYMid slice">${inner}</svg>`
    }
  }
  return `<image href="${esc(href)}" xlink:href="${esc(href)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`
}

// The letters of the cover's credit on the share card.
const CARD_CREDIT = 15
/**
 * The share card (1200×630) of a styled deck: its title card in its style, not a grey snapshot.
 * The style's background, its title and kicker, its underline swoosh and the cover (or the
 * style's art) cut to a blob. `drawText({ text, x, y, size, family, weight, fill, opacity })`
 * draws each line (the server draws them as paths in bundled fonts, so the renderer needs no web
 * font); `cover` is the picture's href (the server passes it inlined as data, so the renderer
 * fetches nothing). Under a found cover stands its credit, whole, as on the stage. → an SVG string
 */
export function ogCardSvg({ direction, style: styleRef = null, drawText = null, measureText = null, cover = null }) {
  const style = resolveStyle(styleRef || direction?.style)
  const kit = style.kit
  const title = lines(direction?.title || 'A Slatebox presentation', 22)
  // The title keeps clear of the picture (x 66 to 720): a wide face is set smaller.
  const widest = measureText ? Math.max(...title.map((line) => measureText({ text: line, size: 100, family: kit.title.font, weight: kit.title.weight || 'bold' }))) : 0
  const size = Math.min(title.length > 2 ? 72 : 92, widest ? Math.floor((654 / widest) * 100) : 92)
  const art = cover || stepImageUrl(direction?.cover?.url) || artImage({ kind: style.art, palette: style.palette, bg: style.bg, seedText: direction?.title || '', width: 800, height: 800 })
  const accent = style.chrome.accent
  // whose the cover is, where the card shows it: in small letters along the foot, the last row 12 above the edge
  const { url: shown, source, credit } = direction?.cover ?? {}
  const measured = (line) => (measureText ? measureText({ text: line, size: CARD_CREDIT, family: style.fonts.body }) : line.length * CARD_CREDIT * 0.6)
  const said = stepImageUrl(shown) && source !== 'generated' && typeof credit === 'string' && credit ? creditRows(stepCredit([credit.split(' · ')[0]]), 1060, measured) : []
  const raised = Math.max(0, said.length - 1) * CARD_CREDIT * 1.25
  const text = drawText || (({ text: t, x, y, size: z, family, weight = 'normal', fill, opacity = 1 }) => `<text x="${x}" y="${y}" font-family="${esc(family)}, sans-serif" font-weight="${weight}" font-size="${z}" fill="${esc(fill)}" opacity="${opacity}">${esc(t)}</text>`)
  const pathFor = (d, x, y, w, h, fill, extra = '') => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 100 ${/V60|H0 V|,60/.test(d) ? 60 : 100}" preserveAspectRatio="none"><path d="${d}" fill="${fill}" ${extra}/></svg>`
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${style.bg}"/>
<defs><clipPath id="hero"><path transform="translate(760 95) scale(4.4)" d="${MASKS.blob}"/></clipPath></defs>
<g clip-path="url(#hero)">${heroImage(art, 760, 95, 440, 440)}</g>
${direction?.kicker ? text({ text: direction.kicker.toUpperCase(), x: 70, y: 150, size: 30, family: kit.kicker.font, weight: 'bold', fill: accent }) : ''}
${title.map((line, i) => text({ text: line, x: 66, y: 250 + i * size * 1.05, size, family: kit.title.font, weight: kit.title.weight || 'bold', fill: kit.title.color })).join('\n')}
${pathFor(kit.underline?.path && !kit.underline.bolt ? kit.underline.path : swoosh, 66, 290 + (title.length - 1) * size * 1.05, 560, 46, esc(kit.underline?.fill || accent))}
${text({ text: `${style.name} · made with Slatebox`, x: 70, y: 580 - raised, size: 24, family: style.fonts.body, fill: style.chrome.ink, opacity: 0.7 })}
${said.map((row, i) => text({ text: row, x: 70, y: 616 - (said.length - 1 - i) * CARD_CREDIT * 1.25, size: CARD_CREDIT, family: style.fonts.body, fill: style.chrome.ink, opacity: 0.85 })).join('\n')}
</svg>`
}

/**
 * The live session's deck, with its look: what a follower needs to play it as the presenter does. Where 3D is on, a talk
 * that plays on the live canvas without a style (after Revert to original) says so, `stage`, and no more: its direction's
 * words may quote a note a board still hides, and no follower reads them.
 */
export function liveDeckLook(input, { solids = solidsHere() } = {}) {
  const style = input?.style ? cleanStyleRef(input.style) : null
  let direction = null
  if (input?.direction && typeof input.direction === 'object') {
    const text = JSON.stringify(input.direction)
    // Pictures are links or drawn art; a direction is a few kilobytes. A huge one is dropped, and
    // what is kept is only the fields a follower's player reads, with safe picture links.
    if (text.length <= 60_000) direction = sanitizeDirectionShape(JSON.parse(text))
  }
  if (style && direction) return { style, direction }
  return solids && (input?.stage === true || Array.isArray(input?.direction?.steps)) ? { stage: true } : {}
}

/**
 * The share card ready for the renderer: its words drawn as paths in bundled fonts and its cover
 * inlined (`fetchImage(url)` → { bytes, contentType }, only for an https cover). → an SVG string
 */
export async function ogCardReady({ direction, style, fetchImage = null }) {
  let cover = null
  const url = stepImageUrl(direction?.cover?.url)
  if (url?.startsWith('https://') && fetchImage) {
    const image = await fetchImage(url).catch(() => null)
    if (image?.bytes) cover = `data:${image.contentType};base64,${Buffer.from(image.bytes).toString('base64')}`
  }
  const fonts = pictureFonts()
  return ogCardSvg({ direction: url?.startsWith('https://') && !cover ? { ...direction, cover: null } : direction, style, cover, drawText: (line) => ogCardText({ ...line, fonts }), measureText: (line) => ogCardMeasure({ ...line, fonts }) })
}

export { deckFor, deckRecord, withLanes }

/** A presentation's name as kept (presentations.update): one line, trimmed, 1 to 200 characters. → null when empty or longer. */
export function presentationName(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text && text.length <= 200 ? text : null
}
