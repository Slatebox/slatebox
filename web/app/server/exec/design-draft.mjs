// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A design in Ask Slatebox (a post, a flyer, an invitation, a menu, a card, a badge), on the server's side of the drawing: what
// the model is told, what its drawing is asked again for, and what is put right. All of it runs only when the agent says it is
// making a design: the start conversation's plan (settled), or its own answer here (exec-chat.mjs `design`).
//
// The words on it are the agent's: nothing here changes, cuts or removes one. A contact or a price is compared with the
// person's (design-words.mjs), and what differs is said beside the preview.
//
//   createDesigns({ message, board, history, settled })  { settled, place, read(labels) }: the design to draw or null, where a
//                                       page would go, and the design an answer names
//   designContext(design, message, board, now, history, files, paper, selection)  the page (or one for each piece) and what they gave to put on it
//   designProblem(nodes, design)        the contacts and prices of their last message that are not on it, in words for its one
//                                       redraft, or null
//   designWarning(nodes, design)        the same for the person, with the ones on it they never gave and the prices the agent
//                                       worked out, or null
//   designSafety(nodes, design)         what they say about allergies and safety and the drawing lacks, or claims without them, or null
//   fitDesignPlan(operations, nodes, design)  the plan with its page made right without a model: a page behind the words,
//                                       at the size asked for, holding every note; no lines; no words that cannot be read.
//                                       Null when nothing needs doing.
//   designSheets(plans, board, design)  what stands on each of its pages (design-sheets.mjs standing), or null when it has one; plans: the operations of each call
//   withoutSheets(operations, board, sheets)  the plan without those pages and what is on them, or null when nothing is left
//   designPages(operations, board, design)  the plan with its page a page of a design and what is on it its parts, as the ones made
//                                       in steps are kept: it downloads, takes another size, and a place left for a photo
//                                       takes one. Null when it has no page.
//   designFrame(nodes)                  the box round the pages, for the preview, or null
//
// No Meteor, no model.
import { withoutIdle } from '../../imports/api/common/idle-words.mjs'
import { answersIn } from '../../imports/api/common/design/held-asked.mjs'
import { isLineShape } from '../../imports/api/common/drawn-line.mjs'
import { applyPlanToJSON, notePos } from 'slateboxjs/operations'
import { briefTurns, dateLine, designOf, designSpec, sizeAsked } from '../../imports/api/common/design/request.mjs'
import { givesWords } from '../../imports/api/common/design/pages-asked.mjs'
import { exactCheck } from './design-words.mjs'
import { speaksOf, takenApart } from '../design/ready/another.mjs'
import { monthsIn, weekdaysIn } from '../design/given.mjs'
import { tokensOf } from '../design/words.mjs'
import { ogCardMeasure } from '../methods/presentationCard.mjs'
import { textArea } from '../../imports/api/common/architecture/geometry.mjs'
import { pageFields } from '../../imports/api/common/design/pages.mjs'
import { cardOfResume, requestIn, wantsBoth } from '../../imports/api/common/make/resume-card.mjs'
import settledDesign from '../../imports/api/common/design/settled.mjs'
import { COLUMN, askedOf, besideOf, namesWork, withoutPlease, workToo } from '../../imports/api/common/make/pair.mjs'
import { noteLeast } from '../../imports/api/common/solids/flag.mjs'
import { quotingArt, waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { boardAreas } from '../actions/beside-boards.mjs'
import { tidyPage } from './design-tidy.mjs'
import { nearest, ownPages, standing } from './design-sheets.mjs'
import { spokenTo } from '../../imports/api/common/design/lang.mjs'
import { keptSmall, smallTold } from '../design/spelling.mjs'
import { safetyDoubt, safetyMadeUp, withSafety } from '../design/safety.mjs'
import { layoutNote } from '../common/note-words.mjs'
import { noteFont } from '../common/note-fonts.mjs'

export const PAGE_ID = 'design-page'
/** The space between what is on the slate already and the page. */
const BESIDE = 80
const MAX_OPERATIONS = 50
/** The least side of a note with words, and of any other: a line or a dot is as thin as it was drawn, down to what a slate takes here. */
const LEAST = 20
const leastBare = () => noteLeast().noteMin ?? 2
const MOST = 5000

const boxOf = (node) => {
  const o = node?.options || {}
  const { x, y } = notePos(o)
  const width = Number(o.width), height = Number(o.height)
  return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0 ? { x, y, width, height } : null
}
const wordsOf = (node) => String(node?.options?.text ?? '').trim()

/** Where a new page goes on a slate, and its id: beside everything on it, its boards too (they are not among its notes), an earlier design keeping its own page. */
function placeOn(board) {
  const nodes = board?.nodes || []
  const boxes = [...nodes.map(boxOf).filter(Boolean), ...boardAreas(board)]
  const taken = (id) => nodes.some((node) => String(node?.options?.id ?? '').startsWith(id))
  let id = PAGE_ID
  for (let n = 2; taken(id); n += 1) id = `${PAGE_ID}-of${n}`
  return { id, x: boxes.length ? Math.round(Math.max(...boxes.map((b) => b.x + b.width)) + BESIDE) : 0, y: boxes.length ? Math.round(Math.min(...boxes.map((b) => b.y))) : 0 }
}

/** The designs of one request: { settled, place, read }. `settled`: the kinds the start conversation's agent named (["flyer"]), or null. */
// newest: what they said now, where message holds the first words of a waiting preview too.
export function createDesigns({ message, newest = message, board = null, history = [], settled = null, more = null, paper = null, now = new Date(), files = null }) {
  const answers = answersIn(history, newest)
  if (more) return { settled: { ...pagesMore(more, message, board, now, history, files, paper), labels: [more.label] }, place: placeOn(board), read: () => null, paper }
  const context = (labels) => { const design = designOf(labels); return design && { ...designContext(design, message, board, now, history, files, paper), ...(answers.length && { answers }), labels: [labels].flat() } }
  const size = sizeAsked(message)
  return { settled: settled ? context(settled) : null, place: { ...placeOn(board), ...(size && { width: size.width, height: size.height }) }, read: context, paper }
}

/**
 * What Slatebox makes beside this design from the same words, by itself: the other boards of the start conversation's plan (a flyer
 * and a task board), by their names. Only for the drawing that plan asked for, and never one that could not be made.
 */
function madeApart(board, message) {
  const talk = board?.options?.startTalk
  if (!settledDesign(board, message)) return []
  return (talk.plan?.boards ?? []).filter((each) => !each?.design && !(talk.missing ?? []).includes(String(each?.name ?? '').trim()))
    .map((each) => String(each?.name ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
}

/** Pages more of a design that has several (page-talk.mjs pageAdded): in the room left for them when nothing stands there, else beside everything. */
function pagesMore(more, message, board, now, history, files, paper) {
  const about = more.pages.map((page) => page.about).filter(Boolean).join('\n')
  const { pages: _pages, pieces: _pieces, asked: _asked, wanted: _wanted, ...design } = designContext(designOf(more.label), about || message, board, now, history, files, paper)
  const notes = (board?.nodes ?? []).map(boxOf).filter(Boolean), clear = !more.pages.some((page) => notes.some((b) => b.x < page.x + page.width && page.x < b.x + b.width && b.y < page.y + page.height && page.y < b.y + b.height))
  const free = placeOn(board), pages = clear ? more.pages : more.pages.map((page, i) => ({ ...page, id: more.pages.length > 1 ? `${free.id}-${i + 1}` : free.id, x: free.x + i * (page.width + BESIDE), y: free.y }))
  return { ...design, theirRequest: more.asked, page: pages[0], ...(pages.length > 1 && { pages }) }
}

// "a poster for the wall and as an Instagram story", where the agent named the poster alone: their words name the other format plainly
const FORMAT = '(?:(?:instagram|ig|facebook|linkedin|social media|social) )?(story|post|poster|flyer|banner|postcard|thumbnail)'
function alsoAs(design, words) {
  if (!design || design.also?.length) return design
  const more = [...words.matchAll(new RegExp(`(?:\\band|\\balso|\\bplus|,)\\s+(?:also\\s+)?as an? ${FORMAT}\\b`, 'gi')), ...words.matchAll(new RegExp(`\\ban? (?:[\\w-]+ )?${design.label} and an? ${FORMAT}\\b`, 'gi'))].map(([, label]) => designOf(label.toLowerCase())).filter((one, i, all) => one && one.id !== design.id && all.findIndex(({ id }) => id === one.id) === i)
  return more.length ? { ...design, also: more.slice(0, 3) } : design
}

// the first page of a talk has the shape of the screen it is shown on, unless they gave it another. The cover of an album or a book keeps its own
const OF_A_TALK = /\b(?:presentation|(?:slide|pitch|sales|board|investor)[ -]?decks?|(?:my|our|the|a) deck(?=\s*(?:$|[.,:;!?\n]|(?:on|for|about|to|called|at|with)\b))|slides?|slide ?show|keynote|webinar|power ?point)\b/i
const FIRST_SLIDE = /\b(?:(?:title|cover|opening|intro|first|closing|section) slide|slide cover|presentation cover|cover (?:page )?(?:for|of|to) (?:(?:my|our|the|a|an|this) )?(?:[\w-]+ ){0,3}(?:presentation|deck(?=\s*(?:$|[.,:;!?\n]|(?:on|for|about|to|called|at|with|in|and)\b))|slides|keynote|webinar|talk))(?!\p{L})/iu
function asCover(spec, words) {
  if (!spec) return spec
  const shaped = ({ id, page }) => (!page.asked && (id === 'cover' ? OF_A_TALK.test(words) : ['post', 'banner'].includes(id) && FIRST_SLIDE.test(words)) ? { ...page, width: 1920, height: 1080, said: '1920 x 1080 px', asked: true } : page)
  return { ...spec, page: shaped(spec), ...(spec.pieces && { pieces: spec.pieces.map((piece) => ({ ...piece, page: shaped(piece) })) }) }
}

const CARD_NEXT = {
  en: 'This is the resume. For the business card, paste the resume again and ask for the card alone.', es: 'Este es el currículum. Para la tarjeta, pega el currículum otra vez y pide solo la tarjeta.', pt: 'Este é o currículo. Para o cartão, cole o currículo de novo e peça só o cartão.',
  fr: 'Voici le CV. Pour la carte de visite, collez le CV à nouveau et demandez la carte seule.', de: 'Das ist der Lebenslauf. Für die Visitenkarte füge den Lebenslauf noch einmal ein und bitte nur um die Karte.',
}
/**
 * A whole resume pasted where a business card is asked for: the request as whoever draws it is given it, with who, what and how to
 * reach them alone, and what the person is told is left off. → { message, says, design } | null. The same reading as without an agent
 * (make/said.mjs), so neither puts a school or a year of it on a card. design: what is made of it, said here once: nobody reads the
 * words that are left a second time for another kind ("here is my resume, make a business card" is a card). Where the resume itself is
 * asked for as well, it is that, with every word of theirs, and the reply says how to get the card.
 */
export function cardRequest(design, message) {
  if (design?.id !== 'business-card' || design.also) return null
  const words = briefTurns(message).turns.join('\n'), card = cardOfResume(words)
  if (!card) return null
  // what they ask of the card stands over or under the resume, and is asked in their own words still ("..., in navy", "make it green"):
  // the words of a request alone, so no line of the resume goes along (make/resume-card.mjs requestIn)
  const [first, ...facts] = card.text.split('\n'), who = card.name ? facts[0] : null
  const rows = words.split(/\r?\n/).map((row) => row.trim()).filter(Boolean), outer = [...rows.slice(0, 2), ...rows.slice(2).slice(-2)], ends = outer.map((row) => requestIn(row, who))
  if (wantsBoth(outer, who)) return { message, says: null, design: { ...designOf('resume'), kindId: 'resume', told: CARD_NEXT[spokenTo(message)] ?? CARD_NEXT.en } }
  const says = [card.resume.says, card.resume.asks].filter(Boolean).join(' '), asks = ends.flatMap(({ ask, wishes }) => [ask, ...wishes].filter(Boolean))
  return { message: [...(ends.some(({ ask }) => ask) ? asks : [first, ...asks]), ...facts].join('\n'), says, design: { id: design.id, label: design.label, kindId: 'business-card', card: card.facts, told: says, heard: [words] } }
}

// Empty lines and spaces in their hundreds say nothing, and every reader below would look at each: a paragraph, and the columns of a resume, stay.
const withoutGaps = (text) => String(text ?? '').replace(/[^\S\n]{5,}/g, '    ').replace(/\n(?:[^\S\n]{0,4}\n){2,}/g, '\n\n')
/** What a design's drawing keeps to: designSpec, their words turn by turn, its place. */
// files: what is attached to the message ({ words, seen: the names of those only the agent can read, a picture or a PDF }): given too
/** What the slate says to whoever asks: a note a board still hides is not read, nor what a style wrote out of it. */
const seenOn = (board) => { const nodes = board?.nodes ?? [], hidden = nodes.length ? waitingNotes(board) : new Set(), quoting = quotingArt(nodes, hidden); return nodes.filter(({ options }) => !hidden.has(options?.id) && !quoting.has(options?.id)) }
/** The same as sources of a page: a note each, and a page of a design whole. selected: they chose it. */
function slateSources(nodes, selection) {
  const chosen = new Set(selection?.kind === 'notes' ? selection.ids : []), pages = new Map(), out = []
  for (const node of nodes) {
    const text = withoutGaps(wordsOf(node)), id = node.options?.id, page = node.options?.page ? id : node.options?.pageId
    if (!text) continue
    if (!page) { out.push({ kind: 'note', text, ...(chosen.has(id) && { selected: true }) }); continue }
    if (!pages.has(page)) { pages.set(page, { kind: 'page', text: '' }); out.push(pages.get(page)) }
    const one = pages.get(page)
    one.text += `${one.text && '\n'}${text}`
    if (chosen.has(id)) one.selected = true
  }
  return out
}
export function designContext(design, asked, board = null, now = new Date(), history = [], files = null, paper = null, selection = null) {
  const message = withoutIdle(asked), { turns, site } = briefTurns(withoutGaps(message))
  const apart = madeApart(board, message)
  const spec = { ...asCover(designSpec(turns, alsoAs(design, turns.join('\n')), now, paper), turns.join('\n')), ...(paper && { paper }), ...(design.kindId && { kindId: design.kindId }), ...(design.card && { card: design.card }), ...(design.heard && { heard: design.heard }), ...(design.told && { told: design.told }) }
  const { id, x, y } = placeOn(board)
  // what they said before, what their site says, and what the slate says already was given too (gave: of those, the person's own words alone)
  const earlier = (history ?? []).map((turn) => turn?.message).filter((text) => typeof text === 'string')
  const seen = seenOn(board), slate = slateSources(seen, selection), answers = answersIn(history, message)
  const base = { ...spec, turns, words: turns.join('\n'), before: [...earlier, ...turns.slice(0, -1)].join('\n'), known: [site, ...earlier, ...seen.map(wordsOf), ...(files?.words ? [files.words] : [])].join('\n'), ...(files?.seen?.length && { seen: files.seen }), ...((earlier.length || files?.own || slate.length) && { gave: { files: withoutGaps(files?.own), earlier: earlier.map(withoutGaps), site: site ?? '', slate, told: files?.words ?? '' } }), ...(answers.length && { answers }), lines: LINES.test(message), ...(apart.length && { apart }) }
  if (!spec.pieces) return { ...base, page: { ...spec.page, id, x, y } }
  // a flyer, a poster and an invitation: a page for each, side by side
  let left = x
  const pages = spec.pieces.map(({ label, page }, i) => { const at = { ...page, label, id: `${id}-${i + 1}`, x: left, y }; left += page.width + BESIDE; return at })
  return { ...base, page: pages[0], pages }
}
/**
 * designContext for a design that is made as finished pages: something to work with that they asked for beside it is no part of what
 * goes on them, and nobody makes it there, so the reply names it (notYet). The plan of the start page makes it itself.
 */
export function pagesContext(design, asked, ...rest) {
  const message = withoutIdle(asked)
  const whole = designContext(design, message, ...rest)
  // ("a task list: book tables by May 2, print maps": only its name could be cut out, and its jobs would stand on the page with nobody
  // knowing whose they are. The agent reads the whole request then, and says which words are of the list)
  const beside = besideOf(message, { design: true }), flat = message.replace(/\s+/g, ' '), behind = beside ? flat.slice(flat.indexOf(beside.part) + beside.part.length) : '', halved = /^\s*[:(]\s*[\p{L}\d]/u.test(behind) || (/\d$/.test(beside?.part ?? '') && /^\.\s*\p{L}/u.test(behind))
  const words = withoutPlease(halved ? message : beside?.text ?? message), things = askedOf(message, { design: true }).things
  // (one of the pages is that already)
  const made = (part) => whole.pieces?.some(({ label }) => new RegExp(`^\\S+ ${label}(?!\\p{L})`, 'iu').test(part))
  if (beside && made(beside.part)) return whole
  // (the start page's plan makes it itself: it is on the slate, so nothing is missing, and it is no word of the page all the same)
  if (whole.apart) return words === message ? whole : { ...designContext(design, words, ...rest), apart: whole.apart }
  const at = (part) => { const found = message.replace(/\s+/g, ' ').indexOf(part); return found < 0 ? Infinity : found }
  // every further thing is named: the one that was cut out by its whole name, any other as they said it
  const notYet = [...things.filter((one) => !made(one) && !(beside && (beside.part.includes(one) || one.startsWith(beside.part)))), ...(beside ? [beside.part] : [])].sort((a, b) => at(a) - at(b))
  const its = words === message ? whole : designContext(design, words, ...rest)
  return notYet.length ? { ...its, notYet: notYet.length > 1 ? notYet : notYet[0] } : its
}
// they want lines or arrows on it; otherwise a design has none
const LINES = /\b(?:arrows?|connect(?:ed|ors?|ing)?|dotted lines?|lines? (?:from|to|between))\b/i
/** The page a piece of the design keeps to, by the id of the note that is its page. */
const pageOf = (design, id) => design.pages?.find((page) => page.id === id) ?? design.page

/** The design as the model reads it: only what they gave, and the page it goes on. */
export const designLines = (design) => ({
  kind: design.label,
  ...(design.pages
    ? { pages: design.pages.map(({ label, about, id, x, y, width, height, said }) => ({ kind: label, id, x, y, width, height, size: said, ...(about && { theirWords: about }) })) }
    : { page: { id: design.page.id, x: design.page.x, y: design.page.y, width: design.page.width, height: design.page.height, size: design.page.said, ...(design.page.about && { kind: design.page.label, theirWords: design.page.about }) } }),
  ...(design.apart && { madeApart: design.apart }),
  ...(design.quoted.length && { exactWords: design.quoted }),
  ...(design.colors.length && { colors: design.colors.map(({ said, hex, exact }) => (exact ? hex : `${said}, such as ${hex}`)) }),
  ...(design.avoid.length && { colorsTheyDoNotWant: design.avoid.map(({ said }) => said) }),
  ...(design.dates.length && { calendar: design.dates.map(dateLine) }),
  ...(design.noPictures && { noPictures: true }),
  ...(design.only && { nothingElse: true }),
  ...(design.wanted && { firstPagesOf: `They want ${design.wanted} pages. Draw only the first ${design.pages.length} now: the rest comes after.` }),
  ...(design.theirRequest && { morePagesOf: design.theirRequest }),
  ...(design.id === 'slide' && !givesWords(design.theirRequest ?? design.turns) && { wordsToWrite: 'They gave the subject and ask you to write the words of each page: a heading and two or three short true lines on it, with no figure they did not give.' }),
})

// ---- a drawing against their words -----------------------------------------------------------------------------------

const drawnWords = (nodes) => (nodes ?? []).map(wordsOf).filter(Boolean).join('\n')
/** The notes of the design itself: what they gave that stands only on a board beside it is not on it. */
function notesOnIt(nodes, design) {
  const apart = apartFrom(nodes, design)
  return apart.size ? nodes.filter((node) => !apart.has(node?.options?.id)) : nodes ?? []
}

/** The name of what is made apart that the drawing holds too, as a title or by a board's columns, or null. */
function drawnTwice(nodes, design) {
  if (!design.apart) return null
  const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), words = (nodes ?? []).map(wordsOf).map(plain).filter(Boolean)
  // (a board called what the event is called stands there as the headline: only a name that says work is a board's by itself)
  return design.apart.find((name) => namesWork(name) && words.includes(plain(name))) ?? (new Set(words.filter((said) => COLUMN.test(said))).size > 1 || apartFrom(nodes, design).size ? design.apart[0] : null)
}

/** What their last message gave and the drawing lacks, in words for its one redraft, or null. `nodes`: the notes it adds. */
export function designProblem(nodes, design) {
  const { missing } = exactCheck(design, drawnWords(nodes)), twice = drawnTwice(nodes, design)
  // (what they gave may be the other one's: a budget, a helper's number)
  const elsewhere = design.apart ? `, or it belongs to ${design.apart.join(' or ')} and not on a ${design.label}` : ''
  const why = [...(twice ? [`it draws ${twice}, which Slatebox makes by itself beside it. Draw the ${design.label} alone, over its whole page, with no part of ${twice}`] : []),
    ...(missing.length ? [`the ${design.label} leaves out ${missing.join(', ')}, which they gave in their last message. Draw the whole ${design.label} again with it, unless they asked to leave it off${elsewhere} or to work a price out from it: then list that price in workedOut`] : [])]
  return why.length ? why.join('; ') : null
}

const CHECK_IT = {
  en: { check: 'Check it before you use it', off: (all) => `${all.join(', ')} ${all.length > 1 ? 'are' : 'is'} not on it`, beside: (all) => `${all.join(', ')} ${all.length > 1 ? 'stand' : 'stands'} only on what is beside it`, shows: (all) => `it shows ${all}`, read: (from) => `read from ${from.join(' and ')}`, not: 'which you did not give', worked: 'Worked out', replaced: (all) => `${all} not shown` },
  es: { check: 'Revísalo antes de usarlo', off: (all) => `no está en la página: ${all.join(', ')}`, beside: (all) => `solo está en lo que hay al lado: ${all.join(', ')}`, shows: (all) => `muestra ${all}`, read: (from) => `leído de ${from.join(' y ')}`, not: 'que no me diste', worked: 'Calculado', replaced: (all) => `no se muestra: ${all}` },
  pt: { check: 'Confira antes de usar', off: (all) => `não está na página: ${all.join(', ')}`, beside: (all) => `só está no que fica ao lado: ${all.join(', ')}`, shows: (all) => `mostra ${all}`, read: (from) => `lido de ${from.join(' e ')}`, not: 'que você não me deu', worked: 'Calculado', replaced: (all) => `não aparece: ${all}` },
  fr: { check: 'Vérifiez avant de l’utiliser', off: (all) => `absent de la page : ${all.join(', ')}`, beside: (all) => `seulement sur ce qui est à côté : ${all.join(', ')}`, shows: (all) => `on y voit ${all}`, read: (from) => `lu dans ${from.join(' et ')}`, not: 'que vous n’avez pas donné', worked: 'Calculé', replaced: (all) => `non affiché : ${all}` },
  de: { check: 'Bitte vor dem Verwenden prüfen', off: (all) => `nicht auf der Seite: ${all.join(', ')}`, beside: (all) => `nur auf dem, was daneben steht: ${all.join(', ')}`, shows: (all) => `darauf steht ${all}`, read: (from) => `gelesen aus ${from.join(' und ')}`, not: 'das hast du nicht angegeben', worked: 'Ausgerechnet', replaced: (all) => `nicht gezeigt: ${all}` },
}
/** What to look at before they use it, in one plain line for the person, in the language they asked in, or null. */
export function designWarning(nodes, design) {
  // (what stands only on the board beside it is said to stand there: an amount may be the board's alone, a phone number hardly)
  const { missing, added, worked, replaced } = exactCheck(design, drawnWords(nodes)), beside = exactCheck(design, drawnWords(notesOnIt(nodes, design))).missing.filter((said) => !missing.includes(said))
  const lang = spokenTo(design.words), says = CHECK_IT[lang] ?? CHECK_IT.en
  const told = [...(missing.length ? [says.off(missing)] : []), ...(beside.length ? [says.beside(beside)] : []), ...(added.length ? [`${says.shows(added.join(', '))}, ${design.seen?.length ? says.read(design.seen) : says.not}`] : [])], colon = lang === 'fr' ? ' :' : ':'
  const small = keptSmall((nodes ?? []).filter((node) => (node?.options ?? node)?.textTransform !== 'uppercase').map(wordsOf).filter(Boolean), design)
  return [...(told.length ? [`${says.check}${colon} ${told.join('; ')}.`] : []), ...(worked.length ? [`${says.worked}${colon} ${worked.join(', ')}${replaced.length ? ` (${says.replaced(replaced.join(', '))})` : ''}.`] : []), ...(small.length && says === CHECK_IT.en ? [smallTold(small)] : [])].join(' ') || null
}

const SAFETY = {
  en: ['Allergies and safety', (all) => `${all} not on it`, (all) => `it says ${all}, which you did not say`], es: ['Alergias y seguridad', (all) => `falta ${all}`, (all) => `dice ${all}, y tú no lo dijiste`], pt: ['Alergias e segurança', (all) => `falta ${all}`, (all) => `diz ${all}, e você não disse isso`],
  fr: ['Allergies et sécurité', (all) => `il manque ${all}`, (all) => `il est écrit ${all}, ce que vous n’avez pas dit`], de: ['Allergien und Sicherheit', (all) => `es fehlt ${all}`, (all) => `es steht ${all} darauf, das kam nicht von dir`],
}
/**
 * What they say about allergies and safety that the drawing lacks, and what it claims of it that they never said, in one plain line in their
 * language, or null: whatever stands beside it in the same sentence (../design/safety.mjs).
 */
export function designSafety(nodes, design, lang = 'en') {
  const texts = (nodes ?? []).map(wordsOf).filter(Boolean), theirs = [...design.turns, design.before, design.known].filter(Boolean).join('\n'), show = (all) => all.map((text) => `“${text.replace(/\s+/g, ' ').slice(0, 90)}”`).join(', ')
  const missing = withSafety([], notesOnIt(nodes, design).map(wordsOf).filter(Boolean), design.turns.at(-1), { gone: true }), added = [...new Set(texts.filter((text) => safetyMadeUp(text, theirs)))], [head, lacks, claims] = SAFETY[lang] ?? SAFETY.en
  const told = [...(missing.length ? [lacks(show(missing))] : []), ...(added.length ? [claims(show(added))] : [])]
  // (and what may be true of their own plate alone, in a sentence of its own)
  return [told.length ? `${head}: ${told.join('; ')}.` : '', safetyDoubt(texts, theirs, lang)].filter(Boolean).join(' ') || null
}

// ---- putting a drawing right -----------------------------------------------------------------------------------------

const rgb = (color) => {
  const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})(?:[0-9a-f]{2})?$/i.exec(String(color ?? '').trim())?.[1]
  if (!hex) return { white: [255, 255, 255], black: [0, 0, 0] }[String(color ?? '').trim().toLowerCase()] ?? null
  const six = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
  return [0, 2, 4].map((i) => parseInt(six.slice(i, i + 2), 16))
}

/** The pages of a drawing, the largest first when none carries the page's id: [{ node, box }]. */
function pagesOf(nodes, design = null) {
  const all = nodes.map((node) => ({ node, box: boxOf(node) })).filter((n) => n.box)
  const named = all.filter(({ node }) => String(node.options?.id ?? '').startsWith(PAGE_ID))
  const middle = (b) => [b.x + b.width / 2, b.y + b.height / 2]
  // "design-page-name", "design-page-frame": a part of a page whose id begins like the page's own
  const partOf = (n, page) => { const [x, y] = middle(n.box); return page !== n && page.box.width * page.box.height > n.box.width * n.box.height && x > page.box.x && x < page.box.x + page.box.width && y > page.box.y && y < page.box.y + page.box.height }
  // (asked for by number, each page has an id of its own and the notes on it are often named after it)
  const own = design?.pages ? named.filter(({ node }) => ITS_PAGE.test(node.options.id) && !wordsOf(node)) : []
  if (own.length) return own
  if (named.length) return named.filter((n) => !named.some((page) => partOf(n, page)))
  // ... or none was named: the empty rectangles as large as the pages asked for
  const sized = design?.pages ? all.filter(({ node, box }) => !wordsOf(node) && design.pages.some((page) => Math.abs(page.width - box.width) < 4 && Math.abs(page.height - box.height) < 4)) : []
  if (sized.length > 1) return sized
  const holds = (page) => all.filter((n) => { const [x, y] = middle(n.box); return x >= page.box.x && x <= page.box.x + page.box.width && y >= page.box.y && y <= page.box.y + page.box.height }).length
  const best = all.filter(({ node }) => !wordsOf(node)).sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0]
  return best && holds(best) >= Math.max(2, all.length * 0.6) ? [best] : []
}
const ITS_PAGE = /^design-page(?:-of\d+)?(?:-(?:\d{1,3}|[a-z]))?$/i
/**
 * What was drawn beside the pages and is no part of them: a board, a plan or a list they asked for as well, by its notes' ids. A page
 * used to take it in as if its words had run over: the flyer shrank to half its width with a tiny board on it (TEST, 2026-12-31).
 * Only where something else was asked for (by their words, or as the agent that drew it says: design.another), or a board's own columns stand there: words of the design itself are never left off its page,
 * wherever they were drawn. It stands clear of every page and of all that touches one, three notes with words at least. What hangs
 * together under a page is that page's words run over, also with a board beside it, unless it is headed as work, has a board's columns or
 * is made of cards: three with a ground of their own side by side. What holds nothing but words of the other thing, as the agent says which those are,
 * is none of a page wherever it was drawn: beside it, touching it or under it. What was drawn on the page leaves it only when it stands beside it as
 * well, or when nothing of the other thing was drawn beside it, and then never a day, an hour or a price, nor what they said in a later sentence.
 */
/** Whether some words are a day, an hour or a price and nothing else. */
const onlyWhen = (text) => /\d/.test(text) && tokensOf(text).filter((word) => word.length > 2 && !/\d/.test(word) && !/^(?:uhr|euros?|dollars?)$/.test(word)).length <= monthsIn(text).length + weekdaysIn(text).length
function apartFrom(nodes, design) {
  const pages = pagesOf(nodes ?? [], design), taken = new Set(pages.map(({ node }) => node))
  if (!pages.length) return new Set()
  const near = 0.05 * Math.min(...pages.map(({ box }) => Math.min(box.width, box.height)))
  const meets = (a, b) => a.x - near < b.x + b.width && b.x - near < a.x + a.width && a.y - near < b.y + b.height && b.y - near < a.y + a.height
  const all = (nodes ?? []).filter((node) => !taken.has(node)).map((node) => ({ node, box: boxOf(node) })).filter((n) => n.box)
  const told = design.another?.length ? takenApart(design.words, design.another) : null, marked = told?.gone.length ? speaksOf(told) : null
  const its = new Set(all.filter(({ node }) => marked?.only(wordsOf(node))))
  if (its.size) {
    // (the mark may reach too far, and a poster without its day is none)
    const inside = ({ box }) => pages.some(({ box: page }) => box.x + box.width / 2 > page.x && box.x + box.width / 2 < page.x + page.width && box.y + box.height / 2 > page.y && box.y + box.height / 2 < page.y + page.height)
    const beside = [...its].filter((n) => !inside(n)), says = speaksOf({ ...told, gone: beside.length ? beside.map(({ node }) => wordsOf(node)) : told.gone.map((text) => text.split(/[.!?](?=\s)|\n/)[0]), things: beside.length ? [] : told.things })
    for (const n of its) if (inside(n) && (!says.only(wordsOf(n.node)) || (!beside.length && onlyWhen(wordsOf(n.node))))) its.delete(n)
  }
  // (and what stands over them as their heading, "Who's on the cart": no words of the request, and no larger than a heading of a list)
  const low = (text) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `, rest = low(String(design.words ?? '')), size = ({ node }) => Number(node.options.fontSize) || 16
  const first = [...its].sort((a, b) => a.box.y - b.box.y)[0]
  const over = first && all.filter((n) => !its.has(n) && wordsOf(n.node) && n.box.y < first.box.y && first.box.y - (n.box.y + n.box.height) < first.box.height * 1.5 && Math.abs(n.box.x + n.box.width / 2 - first.box.x - first.box.width / 2) < first.box.width / 2).sort((a, b) => b.box.y - a.box.y)[0]
  if (over && !/\d/.test(wordsOf(over.node)) && size(over) <= size(first) * 1.6 && !rest.includes(low(wordsOf(over.node)))) its.add(over)
  // (and the ground under them, where no other words stand on it)
  const on = (ground, { box }) => box.x + box.width / 2 > ground.x && box.x + box.width / 2 < ground.x + ground.width && box.y + box.height / 2 > ground.y && box.y + box.height / 2 < ground.y + ground.height
  for (const one of its.size ? all.filter(({ node }) => !wordsOf(node)) : []) { const held = all.filter((n) => wordsOf(n.node) && on(one.box, n)); if (held.length && held.every((n) => its.has(n))) its.add(one) }
  const ids = (list) => new Set(list.map(({ node }) => node.options.id))
  let left = all.filter((n) => !its.has(n))
  for (let reached = pages.map(({ box }) => box); reached.length;) {
    const [on, off] = [left.filter((n) => reached.some((box) => meets(n.box, box))), left.filter((n) => !reached.some((box) => meets(n.box, box)))]
    reached = on.map(({ box }) => box)
    left = off
  }
  const worded = (list) => list.filter(({ node }) => wordsOf(node)), said = (list) => worded(list).map(({ node }) => wordsOf(node).trim())
  const columns = (list) => new Set(said(list).map((words) => words.toLowerCase()).filter((words) => COLUMN.test(words))).size > 1
  const surely = design.apart || columns(left) || workToo(design.words)
  if (!surely && !marked) return new Set()
  const groups = []
  for (const n of left) { const its = groups.filter((group) => group.some(({ box }) => meets(n.box, box))); for (const group of its) groups.splice(groups.indexOf(group), 1); groups.push([n, ...its.flat()]) }
  const under = (group) => pages.some(({ box: page }) => { const x = Math.min(...group.map(({ box }) => box.x)), end = Math.max(...group.map(({ box }) => box.x + box.width)); return group.every(({ box }) => box.y >= page.y + page.height) && (x + end) / 2 > page.x && (x + end) / 2 < page.x + page.width })
  const headed = (group) => namesWork(said([...group].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x))[0])
  const filled = ({ node: { options: o } }) => rgb(o.backgroundColor) && Number(o.opacity ?? 1) > 0, level = (a, b) => a.y < b.y + b.height / 2 && b.y < a.y + a.height / 2 && (a.x + a.width <= b.x || b.x + b.width <= a.x)
  const cards = (group) => { const its = worded(group).filter(filled); return its.some((a) => its.filter((b) => level(a.box, b.box)).length > 1) }
  // (what hangs together with words of the other thing is of it; the rest is the page's own, unless it would be a board without any word of the agent)
  const speaks = (group) => Boolean(marked) && said(group).some(marked.some), beside = groups.filter(speaks).flat()
  left = surely ? groups.filter((group) => !speaks(group) && (!under(group) || columns(group) || headed(group) || cards(group))).flat() : []
  return ids([...its, ...beside, ...(worded([...left, ...its, ...beside]).length < 3 ? [] : left)])
}
const ratioOf = ({ width, height }) => width / height
/** A page keeps its shape when they gave a size, and when the kind has only one (a story fills a phone). */
const fixedShape = (design, page = design.page) => page.asked || Boolean(design.pages) || design.id === 'story'
const offShape = (box, page) => Math.abs(ratioOf(box) / ratioOf(page) - 1) > 0.03
// What is printed on one kind of paper comes on that paper: a certificate drawn 1056 x 1108 fits no printer. The other way up is
// theirs to choose, and so is a whole sheet, Letter or A4, of several small ones.
const ONE_PAPER = new Set(['menu', 'flyer', 'poster', 'sign', 'certificate', 'business-card'])
const SHEETS = [816 / 1056, 794 / 1123]
/** The paper a page drawn off its shape goes on, or null when it may stay as it was drawn. */
function paperOf(design, its, drawn) {
  if (!ONE_PAPER.has(design.id)) return null
  const shape = ratioOf(drawn), near = (ratio, by) => Math.abs(shape / ratio - 1) <= by, other = { ...its, width: its.height, height: its.width }
  if (drawn.width * drawn.height > 816 * 1056 * 0.8 && SHEETS.some((ratio) => near(ratio, 0.01) || near(1 / ratio, 0.01))) return null
  return near(ratioOf(other), 0.1) ? other : its
}
const OVAL = /ellipse|circle|oval/i
/**
 * A star, a seal, a circle, a drawing: it keeps its proportions, where a frame, a band or a line may grow one way only. Read from
 * what is drawn (vectorPath, then shape); an older name (shapeHint) can be left from another shape, so it comes last.
 */
function ownOutline(o) {
  const drawn = [o.vectorPath, o.shape?.name ?? o.shape, o.shapeHint].find((value) => (typeof value === 'string' ? value.trim() : value)) ?? 'rectangle'
  return !isLineShape(o) && !/^\s*(?:rounded)?rect(?:angle)?\s*$/i.test(typeof drawn === 'string' ? drawn : '')
}

const luminance = (color) => rgb(color).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const LEAST_CONTRAST = 2.6
// a picture, a logo or a stamp they mean to put there themselves, or a top that is to stay empty: a band may be its place
const ROOM_KEPT = new RegExp(`(?<!\\p{L})(?:${[
  'photo|picture|image|logo|foto|imagen|bild|immagine|imagem|banner|header|letter ?head|watermark',
  'empty|blank|free|spac(?:e|ing)|stamp|seal(?!\\p{L})|sticker|leave|room (?:for|at|on|to|up)|reserved?',
  'vac[ií]|en blanco|libres?(?!\\p{L})|espacio|sello|membrete|deja', 'leer|frei(?!tag)|platz|raum|stempel|briefkopf|aufkleber', 'vide|vierge|espace|place pour|tampon|cachet|en-t[eê]te|laisse',
  'vuot|in bianco|liber[oi]|spazio|timbro|intestata|lascia', 'vazi|em branco|livre|espaço|carimbo|timbrado|deixe',
].join('|')})`, 'iu')
// about how wide the engine sets words, by character: East Asian ones are as wide as the size, capitals wider than small letters
const wide = (word) => [...word].reduce((sum, c) => sum + (/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 1 : /[MWm@%]/.test(c) ? 1 : c === 'w' ? 0.85 : /[\p{Lu}0-9&]/u.test(c) ? 0.68 : /[ilj.,'|!:;]/.test(c) ? 0.3 : 0.6), 0)
// the same in the face the note is set in: a serif is wider than that ("Noon" in Fraunces was cut to "No..." in the picture)
const widthIn = ({ fontFamily, fontWeight } = {}) => (word) => Math.max(wide(word), ogCardMeasure({ text: word, size: 1000, family: fontFamily || 'Roboto', weight: fontWeight ?? 'bold' }) / 1000)
const spaced = (text) => (/[\u3040-\u30ff\u3400-\u9fff]/.test(text) ? [...text] : text.split(/\s+/)).filter(Boolean)
const linesFor = (text, width, size, measure) => String(text).split('\n').reduce((lines, para) => {
  let used = 0, count = 1
  for (const word of spaced(para)) {
    const w = measure(word) * size
    if (used && used + w > width) { count += 1; used = 0 }
    used += w + (/[\u3040-\u9fff]/.test(word) ? 0 : 0.28 * size)
  }
  return lines + count
}, 0)
const PAD = 18
/** Where a note's words are, set at b.fontSize in the middle of its box. */
function inkOf(o, b) {
  const text = String(o.text), measure = widthIn({ fontFamily: o.fontFamily, fontWeight: o.fontWeight }), wrap = Math.max(20, b.width - PAD)
  const h = Array.isArray(o.textLines) ? b.height : Math.min(b.height, linesFor(text, wrap, b.fontSize, measure) * b.fontSize * 1.2)
  const w = Math.min(wrap, Math.max(...text.split('\n').map((line) => spaced(line).reduce((sum, word) => sum + measure(word) * b.fontSize + (/[\u3040-\u9fff]/.test(word) ? 0 : 0.28 * b.fontSize), 0)), 1))
  return { x: b.x + (b.width - w) / 2, y: b.y + (b.height - h) / 2, w, h }
}

/** A drawing of several pages as design-sheets.mjs reads it. */
function sheetsRead(nodes, pages) {
  const ids = new Set(pages.map(({ node }) => node.options.id)), looks = new Map(nodes.map((node) => [node.options.id, node.options]))
  const read = nodes.map((node, index) => ({ id: node.options.id, index, box: boxOf(node), text: wordsOf(node), size: Number(node.options.fontSize) || 20, picture: Boolean(node.options.image || node.options.svgContent) })).filter(({ box }) => box)
  return { pages: read.filter(({ id }) => ids.has(id)), notes: read.filter(({ id }) => !ids.has(id)), ink: (note, box) => inkOf(looks.get(note.id), { ...box, fontSize: note.size }) }
}

/** The size a note's words fit it at, no larger than they were set: its longest word on one line, its lines in its height. */
export function sizeThatFits(text, { width, height, shape, fontSize, ...font }) {
  const measure = widthIn(font)
  const inside = Math.max(20, textArea({ x: 0, y: 0, width, height }, shape).wrap.width - PAD)
  const longest = Math.max(...spaced(text).map(measure), 0.1)
  let size = Math.min(fontSize, inside / longest)
  for (let step = 0; step < 24 && linesFor(text, inside, size, measure) * size * 1.3 + PAD > height * 1.04 && size > 6; step += 1) size *= 0.95
  return Math.max(6, Math.floor(size * 2) / 2)
}

/**
 * The plan with its drawing put right, or null when it is as it should be. `operations` are the plan's as they were
 * previewed and `created` the notes each one made ([[id]], applyPlanToJSON's report); `nodes` the new notes as drawn.
 */
export function fitDesignPlan(operations, created, nodes, design) {
  if (!design || !nodes?.length) return null
  const now = new Map(nodes.map((node) => [node.options.id, { node, box: boxOf(node), o: node.options }]).filter(([, n]) => n.box))
  if (!now.size) return null
  const sheets = pagesOf(nodes, design), pages = sheets.map(({ node }) => node.options.id)
  // what stands apart from them all is no part of one, and is never brought onto one
  const apart = apartFrom(nodes, design)
  // words drawn over another page than their own go to theirs first (design-sheets.mjs); the rest reads the drawing as if they had been there
  const place = design.pages && sheets.length > 1 ? ownPages(sheetsRead(nodes.filter(({ options }) => !apart.has(options.id)), sheets)) : null, drawnAt = new Map([...now].map(([id, { box }]) => [id, box]))
  for (const [id, { dx, dy }] of place ?? []) { const its = now.get(id); its.box = { ...its.box, x: its.box.x + dx, y: its.box.y + dy } }
  const changes = new Map()
  const set = (id, patch) => changes.set(id, { ...(changes.get(id) ?? {}), ...patch })
  const at = new Map([...now].map(([id, { box }]) => [id, { ...box, fontSize: Number(now.get(id).o.fontSize) || 20 }]))

  // each note belongs to the page its middle is on, else to the nearest
  const middle = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
  const held = new Map(pages.map((id) => [id, []]))
  for (const [id, { box }] of now) if (!held.has(id) && pages.length && !apart.has(id)) held.get(place?.get(id)?.page ?? nearest(box, sheets.map(({ node, box: its }) => ({ id: node.options.id, box: its }))).id).push(id)

  let added = null
  if (!pages.length) {
    // words with no page behind them: one, in the color they asked for or white
    const all = [...at.values()]
    const [x, y] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.y))]
    const [r, b] = [Math.max(...all.map((n) => n.x + n.width)), Math.max(...all.map((n) => n.y + n.height))]
    const margin = Math.round(Math.max(r - x, b - y) * 0.07)
    added = { x: x - margin, y: y - margin, width: r - x + margin * 2, height: b - y + margin * 2 }
    held.set(design.page.id, [...now.keys()])
    at.set(design.page.id, { ...added, fontSize: 20 })
  }

  for (const [pageId, ids] of held) {
    const page = at.get(pageId)
    // the page holds everything on it: it grows with its words. A decoration that runs off the edge is not a reason to grow.
    const worded = ids.filter((id) => wordsOf(now.get(id).node))
    const edge = Math.min(page.width, page.height) * 0.04
    const right = Math.max(page.x + page.width, ...worded.map((id) => at.get(id).x + at.get(id).width + (at.get(id).x + at.get(id).width > page.x + page.width ? edge : 0)))
    const bottom = Math.max(page.y + page.height, ...worded.map((id) => at.get(id).y + at.get(id).height + (at.get(id).y + at.get(id).height > page.y + page.height ? edge : 0)))
    const leftmost = Math.min(page.x, ...worded.map((id) => at.get(id).x - (at.get(id).x < page.x ? edge : 0)))
    const top = Math.min(page.y, ...worded.map((id) => at.get(id).y - (at.get(id).y < page.y ? edge : 0)))
    const grown = { x: leftmost, y: top, width: right - leftmost, height: bottom - top }
    // then it takes its own shape again (the size they gave, a story's, else the one it was drawn at), wide or tall as needed
    const given = pageOf(design, pageId), paper = fixedShape(design, given) || added ? null : paperOf(design, given, page), its = paper ?? given
    const kept = Boolean(paper) || fixedShape(design, its) || added
    const shape = kept ? ratioOf(its) : ratioOf(page)
    const whole = grown.width / grown.height > shape ? { width: grown.width, height: grown.width / shape } : { width: grown.height * shape, height: grown.height }
    const from = { x: grown.x - (whole.width - grown.width) / 2, y: grown.y - (whole.height - grown.height) / 2 }
    // and its size: the one they gave, else the usual one when it keeps that shape, so a design is never a thumbnail
    const target = kept || !offShape(whole, its) ? its : page
    const k = target.width / whole.width
    const place = (b) => ({ x: page.x + (b.x - from.x) * k, y: page.y + (b.y - from.y) * k, width: b.width * k, height: b.height * k, fontSize: b.fontSize * k })
    if (Math.abs(k - 1) > 0.004 || Math.abs(whole.width - page.width) > 1 || Math.abs(whole.height - page.height) > 1 || Math.abs(from.x - page.x) > 1 || Math.abs(from.y - page.y) > 1 || Math.abs(target.height - page.height) > 1) {
      for (const id of ids) at.set(id, { ...at.get(id), ...place(at.get(id)) })
      // a frame or a line that went nearly from edge to edge does so on the paper too, as far from the edge as before
      const wider = ((whole.width - grown.width) / 2) * k, taller = ((whole.height - grown.height) / 2) * k
      if (paper) for (const id of ids) {
        const { node, o, box } = now.get(id), b = at.get(id)
        // (the room a note keeps round its words does not shrink with them, or they would shrink twice)
        if (wordsOf(node)) { const more = PAD * Math.max(0, 1 - k); Object.assign(b, { x: b.x - more / 2, y: b.y - more / 2, width: b.width + more, height: b.height + more }) }
        if (wordsOf(node) || ownOutline(o)) continue
        if (wider > 1 && box.width >= page.width * 0.8) Object.assign(b, { x: b.x - wider, width: b.width + 2 * wider })
        if (taller > 1 && box.height >= page.height * 0.8) Object.assign(b, { y: b.y - taller, height: b.height + 2 * taller })
      }
      // a band or a picture drawn to the page's old edge reaches the new one
      for (const id of ids) {
        const { node, o, box: was } = now.get(id), b = at.get(id)
        if (wordsOf(node) || ownOutline(o) || Math.abs(was.x - page.x) > 2 || Math.abs(was.width - page.width) > 4) continue
        at.set(id, { ...b, x: page.x, width: target.width })
      }
      at.set(pageId, { ...page, width: target.width, height: target.height })
    }
  }

  // a shape that only decorates stays on the page: one hanging over its edge is brought back in
  for (const [pageId, ids] of held) for (const id of ids) {
    if (wordsOf(now.get(id).node)) continue
    const p = at.get(pageId), b = at.get(id)
    const by = ownOutline(now.get(id).o) ? Math.min(1, p.width / b.width, p.height / b.height) : null
    const [width, height] = by ? [b.width * by, b.height * by] : [Math.min(b.width, p.width), Math.min(b.height, p.height)]
    at.set(id, { ...b, width, height, x: Math.min(Math.max(b.x, p.x), p.x + p.width - width), y: Math.min(Math.max(b.y, p.y), p.y + p.height - height) })
  }

  // several pages stand clear of each other once they are their size
  if (pages.length > 1) {
    const first = at.get(pages[0])
    const across = Math.max(1, Math.min(pages.length, Math.round(Math.sqrt(pages.length * 1.6 * (first.height / first.width)))))
    const crowded = pages.some((a, i) => pages.slice(i + 1).some((b) => { const [p, q] = [at.get(a), at.get(b)]; return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height }))
    if (crowded) pages.forEach((id, i) => {
      const p = at.get(id)
      const to = { x: first.x + (i % across) * (first.width + 40), y: first.y + Math.floor(i / across) * (first.height + 40) }
      const [dx, dy] = [to.x - p.x, to.y - p.y]
      for (const each of [id, ...held.get(id)]) at.set(each, { ...at.get(each), x: at.get(each).x + dx, y: at.get(each).y + dy })
    })
  }

  // what stands apart keeps clear of the pages now that they have their size, all of it together
  if (apart.size) {
    const ids = [...apart], round = (boxes) => { const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y)); return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y } }
    const its = round(ids.map((id) => at.get(id))), was = round(pages.map((id) => now.get(id).box)), all = round(pages.map((id) => at.get(id)))
    const under = its.y >= was.y + was.height, clear = its.x + its.width <= was.x || its.y + its.height <= was.y
    const [dx, dy] = clear ? [0, 0] : under ? [0, Math.max(0, all.y + all.height + BESIDE - its.y)] : [Math.max(0, all.x + all.width + BESIDE - its.x), 0]
    if (dx || dy) for (const id of ids) at.set(id, { ...at.get(id), x: at.get(id).x + dx, y: at.get(id).y + dy })
  }

  // words that can be read: not see-through, not the color of what is behind them, their longest word inside the note
  const order = [...now.keys()]
  // (what they stand on: a line thinner than half their letters is drawn across them, and the page is still behind them)
  const under = (id) => {
    const c = middle(at.get(id)), thin = (Number(now.get(id).o.fontSize) || 20) / 2
    for (let i = order.indexOf(id) - 1; i >= 0; i -= 1) {
      const { o } = now.get(order[i]), b = at.get(order[i])
      if (Math.min(b.width, b.height) > thin && rgb(o.backgroundColor) && Number(o.opacity ?? 1) >= 0.6 && c.x >= b.x && c.x <= b.x + b.width && c.y >= b.y && c.y <= b.y + b.height) return { id: order[i], color: o.backgroundColor }
    }
    return { id: null, color: '#ffffff' }
  }
  // how wide the shape behind some words is across them: a circle is narrower away from its middle
  const across = (id, b, tall) => {
    const s = at.get(id), { o } = now.get(id)
    if (!OVAL.test(String(o.shape?.name ?? o.shape ?? o.shapeHint ?? ''))) return s.width
    const off = Math.min(1, (Math.abs(middle(b).y - middle(s).y) + tall / 2) / (s.height / 2))
    return s.width * Math.sqrt(1 - off * off)
  }
  for (const [id, { node, o }] of now) {
    const text = wordsOf(node)
    if (!text) continue
    const b = at.get(id)
    const seeThrough = Number(o.opacity ?? 1) < 0.6 || o.backgroundColor === 'transparent' || !rgb(o.backgroundColor)
    if (Number(o.opacity ?? 1) < 0.6) set(id, { opacity: 1, backgroundColor: 'transparent' })
    const below = under(id)
    const behind = seeThrough ? below.color : o.backgroundColor
    const ink = o.foregroundColor ?? o.fontColor ?? '#000000'
    if (rgb(ink) && contrast(ink, behind) < LEAST_CONTRAST) set(id, { foregroundColor: contrast('#ffffff', behind) > contrast('#141414', behind) ? '#ffffff' : '#141414' })
    const words = String(o.text)
    const shape = o.shape?.name ? o.shape : o.shapeHint ?? o.shape
    const face = { fontFamily: o.fontFamily, fontWeight: o.fontWeight }
    const paint = changes.get(id)?.foregroundColor ?? ink
    const page = pages.find((each) => held.get(each).includes(id))
    // words on a band that the page behind it would hide (white on a white page)
    const hidden = seeThrough && below.id && page && below.id !== page && rgb(paint) && rgb(now.get(page).o.backgroundColor) && contrast(paint, now.get(page).o.backgroundColor) < LEAST_CONTRAST
    // hanging over its edge, they move onto it
    const band = hidden && at.get(below.id)
    if (band && b.height <= band.height) b.y = Math.min(Math.max(b.y, band.y), band.y + band.height - b.height)
    if (Array.isArray(o.textLines)) {
      // lines of their own sizes shrink together, by what the largest needs
      const base = Number(o.fontSize) || 20
      const most = Math.max(base, ...o.textLines.map((line) => Number(line?.fontSize) || 0))
      const largest = most * (b.fontSize / base)
      b.fontSize *= sizeThatFits(words, { ...b, ...face, shape, fontSize: largest }) / largest
      continue
    }
    b.fontSize = sizeThatFits(words, { ...b, ...face, shape })
    // words set on a circle or a band and wider than it, in a color the page hides: they fit the shape instead
    if (!hidden) continue
    const lines = words.split('\n')
    for (let step = 0; step < 24 && b.fontSize > 6; step += 1) {
      const drawn = lines.length * b.fontSize * 1.2
      if (Math.min(b.width, Math.max(...lines.map(widthIn(face))) * b.fontSize) <= across(below.id, b, drawn) * 0.94) break
      b.fontSize = Math.floor(b.fontSize * 0.94 * 2) / 2
    }
  }

  // two pieces of words set over each other: the lower one moves down as far as it has to, and when the page has no room left
  // they are set a little smaller. Words on a band or a circle stay on it.
  const inked = (id) => inkOf(now.get(id).o, at.get(id))
  for (const [pageId, ids] of held) {
    const page = at.get(pageId), words = ids.filter((id) => wordsOf(now.get(id).node)), over = (a, b) => (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 ? Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) : 0)
    const free = new Set(words.filter((id) => { const { id: below } = under(id), { o } = now.get(id); return (!below || below === pageId) && (o.backgroundColor === 'transparent' || !rgb(o.backgroundColor)) && !Array.isArray(o.textLines) }))
    const clash = () => words.some((a, i) => words.slice(i + 1).some((b) => (free.has(a) || free.has(b)) && over(inked(a), inked(b)) > 2))
    if (words.length < 2 || words.length > 60 || !clash()) continue
    const was = new Map(words.map((id) => [id, { ...at.get(id) }])), foot = page.y + page.height * 0.965
    let done = false
    // (those that meet, and what is as large as they are: a list stays one size)
    const meet = new Set(words.filter((a) => words.some((b) => a !== b && over(inked(a), inked(b)) > 2)).map((id) => at.get(id).fontSize)), smaller = (id) => free.has(id) && meet.has(was.get(id).fontSize)
    for (let k = 1; k > 0.55 && !done; k *= 0.93) {
      for (const id of words) at.set(id, { ...was.get(id), fontSize: smaller(id) ? Math.max(6, Math.round(was.get(id).fontSize * k * 2) / 2) : was.get(id).fontSize })
      const order = words.toSorted((a, b) => { const [p, q] = [inked(a), inked(b)]; return p.y + p.h / 2 - q.y - q.h / 2 || p.x - q.x })
      for (const [i, id] of order.entries()) for (let turn = 0; turn < i && free.has(id); turn += 1) {
        const hit = Math.max(0, ...order.slice(0, i).map((other) => { const gap = over(inked(other), inked(id)); return gap > 0 ? inked(other).y + inked(other).h - inked(id).y + at.get(id).fontSize * 0.2 : 0 }))
        if (hit <= 0) break
        at.set(id, { ...at.get(id), y: at.get(id).y + hit })
      }
      done = !clash() && words.every((id) => !free.has(id) || inked(id).y + inked(id).h <= Math.max(foot, was.get(id).y + was.get(id).height))
    }
    // no arrangement holds: as it was drawn
    if (!done) for (const [id, box] of was) at.set(id, box)
    // (the note stays on the page with its words)
    else for (const id of free) { const b = at.get(id), out = b.y + b.height - (page.y + page.height); if (out > 0) { const { h } = inked(id), height = Math.max(h + 4, b.height - out * 2); at.set(id, { ...b, y: b.y + (b.height - height) / 2, height }) } }
  }

  // what stands beside its place, on a rim or on the foot (design-tidy.mjs)
  // (whether a line can be read on this color, in the one it has by now)
  const reads = (id, color, other) => { const o = now.get(id).o, paint = other ?? changes.get(id)?.foregroundColor ?? o.foregroundColor ?? o.fontColor ?? '#000000'; return !rgb(paint) || !rgb(color) || contrast(paint, color) >= LEAST_CONTRAST }
  // (as every file draws it: how wide its longest line is, and how high its note has to be, which grows downward otherwise)
  const laid = (id) => {
    const { o } = now.get(id), b = at.get(id)
    const { lines, height } = layoutNote({ text: String(o.text), w: b.width, h: b.height, shape: 'rectangle', fontFamily: o.fontFamily, weight: o.fontWeight, fontSize: b.fontSize, lineHeight: o.lineHeight, alignX: o.textXAlign, alignY: o.textYAlign }, (node, weight) => noteFont({ family: node.fontFamily, weight: weight ?? 400 }))
    return { width: Math.max(0, ...lines.map((line) => line.width)), height }
  }
  for (const [page, ids] of held) for (const [id, patch] of tidyPage({ page, ids, at, now, inked, laid, reads, roomKept: ROOM_KEPT.test(design.words ?? '') }).styles) set(id, patch)

  for (const [id, { node, o }] of now) {
    const b = at.get(id), least = wordsOf(node) ? LEAST : leastBare()
    const next = { x: Math.round(b.x), y: Math.round(b.y), width: Math.min(MOST, Math.max(least, Math.round(b.width))), height: Math.min(MOST, Math.max(least, Math.round(b.height))) }
    const drawn = drawnAt.get(id), was = { x: Math.round(drawn.x), y: Math.round(drawn.y), width: Math.round(drawn.width), height: Math.round(drawn.height) }
    const moved = Object.fromEntries(Object.entries(next).filter(([key, value]) => Math.abs(value - was[key]) > 0))
    if (Object.keys(moved).length) set(id, moved)
    if (wordsOf(now.get(id).node) && Math.abs(b.fontSize - (Number(o.fontSize) || 20)) >= 0.5) {
      const scale = b.fontSize / (Number(o.fontSize) || 20)
      set(id, { fontSize: Math.min(500, Math.round(b.fontSize * 2) / 2), ...(Array.isArray(o.textLines) && { textLines: o.textLines.map((line) => (line?.fontSize ? { ...line, fontSize: Math.round(line.fontSize * scale * 2) / 2 } : line)) }) })
    }
  }

  // (a line that carries words stays, and so does one of what stands apart)
  const ofApart = (op) => [op?.from, op?.to, op?.target].some((end) => end?.ids?.some((id) => apart.has(id)))
  const noLines = design.lines || operations.some((op) => op?.style?.label || op?.changes?.label) ? operations : operations.filter((op) => (op?.kind !== 'connect_nodes' && op?.kind !== 'update_connections') || ofApart(op))
  if (!changes.size && !added && noLines.length === operations.length) return null
  return withChanges(noLines, noLines.map((op) => created[operations.indexOf(op)]), changes, added && { ...at.get(design.page.id), id: design.page.id, color: design.colors.find(({ said }) => new RegExp(`${said}\\s+(?:back(?:ground|drop)|page|fondo|fundo|fond)`, 'i').test(design.words))?.hex ?? '#ffffff' })
}

// the one word that keeps a photo's place, as the instructions ask for it ("with the single word Photo in it (in their language)")
const PLACE = /^[\s[(]*(?:(?:your|our|a|add|tu|su|una|votre|ihr) )?(?:photo(?:graph)?|picture|foto(?:graf[ií]a)?|fotografie|imagen|image|bild|immagine|zdjęcie|фото|תמונה|صورة|写真|照片|사진)(?: here| aquí| ici| hier)?[\s\])]*$/iu

/** The notes a plan makes and which operation made each: { made, created }. */
function madeBy(operations, board) {
  const before = new Set((board?.nodes ?? []).map((node) => node.options?.id))
  const { slate, report } = applyPlanToJSON(structuredClone({ ...board, nodes: board?.nodes ?? [] }), { message: 'Preview', operations }, { requireMatches: false })
  return { made: slate.nodes.filter((node) => !before.has(node.options?.id)), created: (report?.operations ?? []).map((op) => op?.changed ?? []) }
}

export function designSheets(plans, board, design) {
  const made = plans.flatMap((operations) => madeBy(operations, board).made), pages = pagesOf(made, design)
  if (!design?.pages) return null
  // (a board made beside the pages is no part of the one it stands nearest to)
  const apart = apartFrom(made, design)
  return standing(sheetsRead(made.filter(({ options }) => !apart.has(options.id)), pages))
}

/** One note of an operation that made several, as an operation of its own. */
function alone({ texts: _texts, placement: _placement, columns: _columns, gapX: _gapX, gapY: _gapY, ...op }, { options: o }) {
  return { ...op, count: 1, ids: [o.id], ...(o.text ? { text: o.text } : {}), x: o.xPos, y: o.yPos, width: o.width, height: o.height }
}
/** gone: sheets of designSheets. */
export function withoutSheets(operations, board, gone) {
  const { made, created } = madeBy(operations, board), out = new Set(gone.flatMap(({ id, notes }) => [id, ...notes]))
  const kept = operations.flatMap((op, index) => {
    if (op?.kind === 'add_nodes') {
      const ids = created[index] ?? []
      // (several made at once, some of them left out: the others one by one, as they stand)
      return ids.every((id) => out.has(id)) ? [] : ids.some((id) => out.has(id)) ? ids.filter((id) => !out.has(id)).map((id) => alone(op, made.find((node) => node.options.id === id))) : [op]
    }
    const ids = op?.target?.ids?.filter((id) => !out.has(id))
    return !op?.target?.ids ? [op] : ids.length ? [{ ...op, target: { ...op.target, ids } }] : []
  })
  return kept.some((op) => op.kind === 'add_nodes') ? kept : null
}

export function designPages(operations, board, design) {
  if (!design) return null
  const { made, created } = madeBy(operations, board), pages = pagesOf(made, design).filter(({ node }) => !wordsOf(node))
  if (!pages.length || made.some(({ options }) => options.page)) return null
  const styles = new Map(), blank = new Set()
  for (const { node, box } of pages) {
    const its = pageOf(design, node.options.id), label = its.label ?? design.label
    const same = Math.abs(its.width - box.width) < 2 && Math.abs(its.height - box.height) < 2
    styles.set(node.options.id, { page: pageFields({ ...box, said: same ? its.said : '' }, label[0].toUpperCase() + label.slice(1)) })
  }
  for (const node of made) {
    const id = node.options.id, box = boxOf(node)
    if (styles.has(id) || !box) continue
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    const on = pages.find(({ box: p }) => x >= p.x && x <= p.x + p.width && y >= p.y && y <= p.y + p.height)
    if (!on) continue
    const place = PLACE.test(wordsOf(node)) && Boolean(rgb(node.options.backgroundColor)) && box.width * box.height > on.box.width * on.box.height * 0.03
    if (place) blank.add(id)
    styles.set(id, { design: { page: on.node.options.id, ...(place ? { slot: 'picture' } : wordsOf(node) && { part: 'Words' }) } })
  }
  const out = [], late = new Map()
  for (const [index, op] of operations.entries()) {
    const [id, ...rest] = op?.kind === 'add_nodes' ? created[index] ?? [] : []
    if (!id || rest.length || !styles.has(id)) { out.push(op); continue }
    const { text, ...bare } = op
    out.push({ ...bare, ids: [id], ...(text !== undefined && !blank.has(id) && { text }), style: { ...op.style, ...styles.get(id) } })
    styles.delete(id)
    blank.delete(id)
  }
  // (what one operation made several of)
  for (const [id, style] of styles) {
    const changes = { ...style, ...(blank.has(id) && { text: '' }) }, key = JSON.stringify(changes)
    late.set(key, { kind: 'update_nodes', target: { ids: [...(late.get(key)?.target.ids ?? []), id] }, changes })
  }
  const all = [...out, ...late.values()]
  return all.length <= MAX_OPERATIONS ? all : null
}

export function designFrame(nodes) {
  const boxes = (nodes ?? []).filter((node) => node.options?.page).map(boxOf).filter(Boolean)
  if (!boxes.length) return null
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y))
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }
}

const STYLE = ['textXAlign', 'textYAlign', 'borderWidth', 'borderColor', 'opacity', 'backgroundColor', 'foregroundColor', 'fontSize', 'textLines']
/** The operations with each note's changes made where the note is made, else by an update at the end; null past the plan's limit. */
function withChanges(operations, created, changes, page) {
  const touched = new Set(operations.flatMap((op) => (op?.kind === 'add_nodes' ? [] : op?.target?.ids ?? [])))
  const out = []
  const late = []
  for (const [index, op] of operations.entries()) {
    const ids = created[index] ?? []
    const patch = op?.kind === 'add_nodes' && ids.length === 1 && !touched.has(ids[0]) && [op.x, op.y, op.width, op.height].every(Number.isFinite) ? changes.get(ids[0]) : null
    if (!patch) { out.push(op); continue }
    const { style, own } = Object.entries(patch).reduce((all, [key, value]) => ({ ...all, [STYLE.includes(key) ? 'style' : 'own']: { ...all[STYLE.includes(key) ? 'style' : 'own'], [key]: value } }), { style: {}, own: {} })
    out.push({ ...op, ...own, ...(Object.keys(style).length && { style: { ...(op.style ?? {}), ...style } }) })
    changes.delete(ids[0])
  }
  // the notes left (several made by one operation): those with the same change share one update
  for (const [id, patch] of changes) {
    const same = late.find((op) => JSON.stringify(op.changes) === JSON.stringify(patch))
    if (same) same.target.ids.push(id)
    else late.push({ kind: 'update_nodes', target: { ids: [id] }, changes: patch })
  }
  const first = page ? [{ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [page.id], x: Math.round(page.x), y: Math.round(page.y), width: Math.round(page.width), height: Math.round(page.height), style: { backgroundColor: page.color, borderWidth: 0 } }] : []
  const all = [...first, ...out, ...late]
  return all.length <= MAX_OPERATIONS ? all : null
}
