// A design made from finished templates (README.md here): the agent chooses three and writes the words, code holds the words to what
// the person said, lays each page out so that it is exactly full, looks at it, and gives the three side by side. The same contract as
// steps.mjs makeDesign, so runs.mjs runs either. A page is never empty and never a guess: what nobody gave is a plain stand-in.
//
//   servedBy(design, options)   { kind, family, own, offered } when templates make this, or null: then the other ways do
//   servedAgain(record)         the same for a page that is there and is laid out again (again.mjs)
//   makeReady(deps, run)        deps { ask, picture, pixels, publish, progress, remember, signal }, run { design, config, routes, recent, served }
import '../../../imports/api/common/design/fonts/offer-here.mjs'
import { loadContent } from 'slateboxjs/design'
import { createBudget } from '../budget.mjs'
import { rgbOf } from '../color.mjs'
import { LIKELY, matchOf } from '../things/match.mjs'
import { alsoIn } from '../formats.mjs'
import { safetyDoubt, withSafety } from '../safety.mjs'
import { asidesOf, offThePage } from '../asides.mjs'
import { askedPicture } from '../picture-of.mjs'
import { wantsPhoto } from '../route.mjs'
import { keepThing, THINGS } from '../things/index.mjs'
import { drawThing } from '../thing-drawn.mjs'
import { strangers, tokensOf } from '../words.mjs'
import { datesAsked, designNamed } from '../../../imports/api/common/design/request.mjs'
import { LANG_WORDS, OURS, langOf, spokenTo } from '../../../imports/api/common/design/lang.mjs'
import { resumeOf } from '../../../imports/api/common/make/resume.mjs'
import { TEMPLATES } from './index.mjs'
import { bothWays, saysMore, takenApart, withoutIts } from './another.mjs'
import { askApart, askCheck, askFill, askMay, askMend, readApart, readChecked, readFill, readMay, readMend } from './ask.mjs'
import { SHOWS_IT, darkened, offer, orderOf, rankOf, sizeFor, sizeName, themeFor, themeOf, asksLarge, onlyBig, wantsBig } from './choose.mjs'
import { byRule, complete, hostOf } from './complete.mjs'
import { openFacts, openLines, readCheck, readFacts, readNowhere, withoutLines } from './claims.mjs'
import { TIME_IS, WHEN_IS, among, besides, daysToCome, inDoubt, isMixed, isNews, isOver, namesPaper, newOf, nowhereOn, onceOnly, ofNamed, overIn, ownSentences, seasonsOff, strayed, strays, toldBehind, withLimit, withOwn } from './sure.mjs'
import { exampled } from './example.mjs'
import { checkContent, heldOff, offBills, isForUs, leftOut, mended, placedIn, pricedAs, readAnswer, textsIn, thingNamed, tooLong, without } from './guard.mjs'
import { inUse } from './in-use.mjs'
import { readable } from './length.mjs'
import { billsOf, withoutBills } from './bills.mjs'
import { familyOf, isSign, kindById, kindFor, nameTongue, plain } from './kinds.mjs'
import { eachItsHour } from './each-hour.mjs'
import { anotherOf, isReplaced, mayBeTakenBack, ruledOff, standing, standsNow } from './taken-back.mjs'
import { isSought, photoOf, photoSaysIt, placeSays, withPlace } from './photo.mjs'
import { polished } from './polish.mjs'
import { heldTo, largest, owedOn, unreadable } from './held.mjs'
import { changesOf, contentNow, printOf, shownWith } from './again.mjs'
import { withoutOpening } from './opening.mjs'
import { ruleKind, ruleMakes } from './door.mjs'
import { checkOf, emptyField, opsOf, paled } from './lib/check.mjs'
import { SIZES, fill } from './lib/fill.mjs'
import { headless, about, lostOf, mayLack, names, notOn, numbered, onlyOpens, owedOf as owedIn, passesBy, piecesOf, remarksIn, spread } from './gathered.mjs'
import { inARow } from './lib/pour.mjs'
import { notDone, apartSaid, guessedSaid, keptSaid, putRight, replyOf } from './reply.mjs'
import { LANGS, isBeyond } from './samples.mjs'
import { isBare } from './bare.mjs'
import { plainName } from './plain-names.mjs'
import { moreSaid } from '../../exec/page-talk.mjs'
import { pagesUnsure } from '../../../imports/api/common/design/pages-asked.mjs'
import { behind } from '../measure.mjs'
import { logoFor } from './logo.mjs'
import { askedLast, groundAsked, ownLook, teamLogoAsked, undone, unwished, wishesTold } from './wishes.mjs'
import { heldFor, heldSaid, leftBeside, leftOutQuietly, mayStand, notThereSaid, toldIn, unheldIn, unsureSaid } from '../held.mjs'
import { heldBack, standsIn } from '../../../imports/api/common/design/held-back.mjs'

class Stopped extends Error {}
/** A call beside the writer's. whole: its answer, for who has nothing else to wait for. here(): its answer when it is there already, else null.
 * end(): nobody needs it any more, and nobody pays for one that had not answered (req.js). */
function besideWriter(send) {
  const enough = new AbortController()
  let here = null
  const whole = send(enough.signal).then((answer) => { here = answer; return answer }, () => null)
  // (one that came in the same moment as the writer's is there)
  return { whole, here: async () => { await new Promise((resolve) => { setImmediate(resolve) }); return here }, end: () => enough.abort() }
}
/** A family needs this many layouts before its kinds are made this way: with one, everybody gets the same page. */
export const LEAST = 3
export const FILL_TOKENS = 7000, MEND_TOKENS = 3000, CHECK_TOKENS = 4000, MAY_TOKENS = 2000, APART_TOKENS = 3000
/** How many are laid out before the best so far is given as it is. */
const TRIES = 6

// ---- who is made this way -------------------------------------------------------------------------------------------------------

const FREELY = /\b(?:no templates?|without a template|from scratch|draw it (?:freely|yourself)|hand[- ]drawn by (?:you|the agent)|sin plantilla|sem modelo|sans modele|ohne vorlage)\b/
// what each writer calls the five languages: "in Spanish" is written in English, "auf Spanisch" in German
const CALLED = { en: { es: 'spanish', pt: 'portuguese', fr: 'french', de: 'german' }, es: { en: 'ingl[eé]s', pt: 'portugu[eé]s', fr: 'franc[eé]s', de: 'alem[aá]n' }, pt: { en: 'ingl[eê]s', es: 'espanhol', fr: 'franc[eê]s', de: 'alem[aã]o' }, fr: { en: 'anglais', es: 'espagnol', pt: 'portugais', de: 'allemand' }, de: { en: 'englisch', es: 'spanisch', pt: 'portugiesisch', fr: 'franz[oö]sisch' } }
const KINDLY = "(?:brazilian|european|mexican|latin american|american|british|canadian|swiss|austrian|simple|plain|good|both)"
const ASKED_IN = Object.fromEntries(LANGS.map((lang) => { const names = Object.values(CALLED).map((of) => of[lang]).filter(Boolean).join('|'); return [lang, new RegExp(`(?<!\\p{L})(?:in|into|to|be|(?:make|write|do|keep|want|need) (?:it|this|them|all)|en|al|em|no|para(?: o| el)?|auf|ins)(?: \\p{L}+ and)?(?: ${KINDLY})* (?:${names})(?!\\p{L})(?! (?:class|lesson|course|teacher|tutor|club|food|restaurant)\\p{L}*)|(?<!\\p{L})(?:${names})(?: language)?,? (?:version|text|wording|translation|flyer|poster|invitation|invite|notice|newsletter|sign|leaflet|please|pls|por favor|bitte)(?!\\p{L})`, 'iu')] }))
export { langOf }
/** Whether their words are English for sure: only then a word like "sept" or "cent" on the page is no number. */
const englishIn = (text) => { const list = new Set(LANG_WORDS.en.split(' ')); return plain(String(text ?? '').replace(OURS, '')).match(/\p{L}+/gu)?.some((word) => list.has(word)) ?? false }
const surelyEnglish = (text) => { const all = plain(text).match(/\p{L}+/gu) ?? [], list = new Set(LANG_WORDS.en.split(' ')); return langOf(text) === 'en' && all.filter((word) => list.has(word)).length > 1 }
// ("a yard sale flyer, en español please": sure English with the other language's own name for itself)
const OF_ITSELF = { es: /(?<!\p{L})en espa[ñn]ol(?!\p{L})/iu, pt: /(?<!\p{L})em portugu[eê]s(?!\p{L})/iu, fr: /(?<!\p{L})en fran[cç]ais(?!\p{L})/iu, de: /(?<!\p{L})auf deutsch(?!\p{L})/iu }
/** Whether they asked for a page in this language while they write in another one. What a request seems to be written in proves nothing. */
export const asksFor = (lang, words) => Boolean(ASKED_IN[lang]?.test(String(words ?? '')) || (OF_ITSELF[lang]?.test(String(words ?? '')) && surelyEnglish(words)))
const PAGE = { letter: '8.5 x 11 inches', a4: 'A4', wide11: '11 x 8.5 inches', a4wide: 'A4, wide', wide: '1920 x 1080 px', '5x7': '5 x 7 inches', poster: '18 x 24 inches', post: '1080 x 1350 px', square: '1080 x 1080 px', story: '1080 x 1920 px', a6: 'A6', 'business-card-us': '3.5 x 2 inches', 'business-card-eu': '85 x 55 mm', 'voucher-us': '8.5 x 3.67 inches', voucher: '210 x 99 mm' }
const ELSEWHERE = { letter: 'a4', wide11: 'a4wide', 'business-card-us': 'business-card-eu', 'voucher-us': 'voucher' }
/** The page a design gets when they gave no size: the one its kind has, A4 where paper is A4, and the card of that place:
 * by the region their browser names (design.paper), and by the language they write in when that says nothing certain. */
// (a program is one wide sheet folded once: who asks for its folded size, or for a sheet of paper folded, gets that sheet)
const FOLDED = /\b(?:fold(?:ed|s)?|dobla\w+|dobra\w+|plie\w*|gefalt\w+|gefalz\w+)\b/, SHEET = { booklet: 'wide11', a5: 'a4wide' }, OPENED = { letter: 'wide11', a4: 'a4wide' }
function pageOf(design, kind, lang) {
  const asked = design.page.asked ? sizeName(design.page) : null, sheet = asked && kind.page === 'wide11' && familyOf(kind)?.family === 'program' ? SHEET[asked] ?? (FOLDED.test(plain(design.words)) ? OPENED[asked] : null) : null
  if (sheet) return { ...design.page, width: Math.round(SIZES[sheet].width), height: Math.round(SIZES[sheet].height), said: PAGE[sheet] }
  if (design.page.asked) return design.page
  // (what is on today hangs by the door on paper; on a screen only when they say so)
  const first = kind.id === 'specials-board' && !/\b(?:digital|screens?|tv|television|monitor|pantalla|tela|ecran|bildschirm)\b/.test(plain(design.words)) ? 'letter' : kind.page
  const there = design.paper ? design.paper === 'a4' : ['de', 'fr', 'pt', 'it'].includes(lang), id = (there && ELSEWHERE[first]) || first, size = SIZES[id]
  return size && PAGE[id] ? { ...design.page, width: Math.round(size.width), height: Math.round(size.height), said: PAGE[id] } : design.page
}
/**
 * A design of several pages of one kind, asked for by number ("a 4-page newsletter", api/common/design/pages-asked.mjs), is drawn page by page
 * (exec/conversation.mjs), never made of one finished page: → null. But a business card has its front and its back here anyway, and a resume runs
 * over as many pages as it needs: → the design as one, with maybeMore where they wanted more than it may come to. Any other as it is.
 * A page that is there and is laid out again is one, whatever number its words hold ("add: free 8-page booklet"); maybeMore only where
 * this message asks for more of the page itself ("make it 2 pages"), read as on a flyer: a menu or a card would have as many, and no doubt.
 */
export function asOne(design) {
  if (design?.again || design?.ready) {
    const { asked: _asked, wanted: _wanted, maybeMore, ...one } = design
    if (design.asked) { delete one.pieces; delete one.pages }
    const more = design.again ? pagesUnsure(design.turns?.at(-1), 'flyer') : maybeMore
    return { ...one, ...(more && { maybeMore: true }) }
  }
  if (!design?.asked) return design
  const kind = kindFor(design), card = kind?.id === 'business-card' && design.asked === 2
  if (!card && !(kind && familyOf(kind)?.family === 'resume')) return null
  const { asked: _asked, wanted: _wanted, pieces: _pieces, pages: _pages, ...one } = design, { label: _label, ...page } = one.page
  return { ...one, page: { ...page, ...(page.id && { id: page.id.replace(/-1$/, '') }) }, ...(!card && { maybeMore: true }) }
}
export function servedBy(given, { templates = TEMPLATES, least = LEAST, turn = 0, recent = [] } = {}) {
  const design = asOne(given)
  // (before anything reads it: length.mjs)
  if (![given?.words, given?.turns?.join('\n')].every((text) => readable(text))) return null
  if (!design || (design.pages && !design.pieces) || design.noPictures || FREELY.test(plain(design.words))) return null
  // (Italian reads as Spanish by its small words: its pages go the way of every language we have no words in, never as a neighbor's)
  const theirs = `${design.words}\n${(design.turns ?? []).join('\n')}`, spoken = langOf(theirs) && spokenTo(theirs)
  // ("Hochzeitseinladung" has no small word to tell by: the name says it, where nothing they wrote is surely English)
  const named = plainName(design.words), lang = named && isBare(design, kindFor(design)?.id) ? (named.lang === 'en' ? spoken ?? 'en' : named.lang) : spoken === 'en' && ![design.words, ...(design.turns ?? [])].some(englishIn) ? nameTongue(design.words) ?? spoken : spoken
  if (!lang) return null
  const kind = kindFor(design), held = kind && inUse(kind) && familyOf(kind)
  if (!held) return null
  // ("a poster and an Instagram story": only one that is laid out for both)
  const whole = templates.filter(({ family }) => family === held.family), all = whole.filter((one) => alsoIn(design).every((piece) => sizeFor(one, piece.page)))
  if (whole.length < least || !all.length) return null
  const page = pageOf(design, kind, lang), asked = photoSaysIt(design) || wantsPhoto(design), at = { family: held.family, kind, design: { ...design, page }, turn, used: recent }
  const photo = asked && all.some((one) => one.takes?.photo?.[1] > 0), offered = photo ? offer(all.filter((one) => one.takes?.photo?.[1] > 0), { ...at, photo }) : offer(all, at)
  return offered.length ? { kind, ...held, offered, page, photo, lang } : null
}

export function servedAgain(record, templates = TEMPLATES) {
  const facts = templates.find(({ id }) => id === record?.template)
  // (the picture that was drawn for it comes with it)
  if (record?.pictured?.drawn) keepThing(record.pictured.drawn)
  return facts ? { kind: kindById(record.kind), family: record.family, own: true, offered: [facts], page: record.page, photo: record.photo === true, lang: record.lang } : null
}

/**
 * A whole resume pasted into the request is its words already: nobody is asked for any, and nobody pays. The design with them, read by
 * rule (api/common/make/resume.mjs), or as it is. So is the card made of one: its facts were read already (exec/design-draft.mjs
 * cardRequest), and a line of the request is none of them.
 */
export function pastedIn(design, served) {
  if (served?.family === 'business' && design.card && !design.ready && !design.again) return { ...design, ready: { content: design.card, lang: served.lang, by: 'rule', left: [] } }
  if (served?.family !== 'resume' || design.ready || design.again) return design
  // ("please make it dark" below it is said to us and is no skill of theirs; what of it is no wish we know is named with what is left off)
  const { text, ask } = askedLast(design), got = resumeOf(text), rest = got && ask ? unwished({ words: ask, ask, colors: design.colors }).words.replace(/^[\s.,;:!?]+|[\s.,;:!?]+$/g, '') : ''
  return got ? { ...design, ready: { content: got.content, lang: got.lang ?? served.lang, by: 'pasted', left: rest ? [...got.left, rest] : got.left } } : design
}

/** Whether a page of this may be made with no agent (door.mjs), asked before anything is begun. */
export function madeByRule(request, { kind, family, page, lang }) {
  const design = unheldIn(standsNow({ ...unwished(ownLook(request)), page }), heldFor(request)), { title, who } = byRule({ ...design, words: withoutOpening(design.words).words }, kind, family)
  // ("don't mention that ..." takes somebody who understands it: a page by rule could print it)
  return !heldFor(request)?.unsure && ruleMakes({ kind, words: request.words, title: title ?? who, lang, design: request })
}

/** The most and the usual cost of one, at the bound model's price. draws: { draw, look }, the prices for a picture that is drawn for it (thing-drawn.mjs), twice and looked at twice at the most. */
export function readyCost(config, price, draws = null) {
  const micros = (input, output) => (price ? Math.ceil(input * price.inPerMillion + output * price.outPerMillion) : 0)
  const at = (one, input, output) => (one ? Math.ceil(input * one.inPerMillion + output * one.outPerMillion) : 0), extra = draws ? 2 * (at(draws.draw, 2500, config.roughTokens) + at(draws.look, 5200, 2 * config.lookTokens)) : 0
  return { mostMicros: micros(5600, FILL_TOKENS) + micros(6400, MEND_TOKENS) + micros(1600, CHECK_TOKENS) + extra, typicalMicros: micros(5800, 4200) + (draws ? at(draws.draw, 2500, 3500) + at(draws.look, 2600, 500) : 0), leastMicros: micros(4600, 1400), perCallMicros: micros(4600, 2600) }
}

// ---- making one ------------------------------------------------------------------------------------------------------------------

const lum = (hex) => rgbOf(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)

const NO_PICTURE = 'the picture they asked for is not on it'
/** Whether the picture they asked for is on a page; where there is none to show, no page lacks it. */
const pictureOn = (ops, pictured) => !pictured?.thing || drawnOn(ops).includes(THINGS[pictured.thing].says.replace(/&/g, '&amp;'))
/** The templates for a picture they asked for: the ones that show it, or, when nothing could be drawn, the ones that need none. */
function showing(offered, pictured) {
  if (!pictured) return offered
  const some = offered.filter(({ id, bare }) => (pictured.thing ? SHOWS_IT.has(id) && !(pictured.drawn?.marks.length > 2500 && id === 'event/pattern-night') : !bare))
  return some.length ? some : offered
}
const OTHER_GROUND = 'another background than they asked for'
/** Whether most of a page without its words is of this color, or as dark. bare: its picture, null when it could not be drawn. */
function lies(bare, page, paper) {
  if (!bare) return true
  const own = rgbOf(paper), night = lum(paper) < 0.2, dark = (rgb) => lum(`#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`) < 0.2
  return behind(bare, { x: 0, y: 0, w: page.width, h: page.height }, bare.width / page.width).filter(({ rgb }) => (night ? dark(rgb) : Math.hypot(...rgb.map((v, i) => v - own[i])) < 60)).reduce((sum, { share }) => sum + share, 0) >= 0.45
}

const HOUR = /\d[:.h]\d\d(?!\d)|\d ?(?:[ap]\.?m\b|uhr\b|h\b)/i
const TWO_LANGUAGES = /(?<!\p{L})(?:bilingual|biling[uü]e|bilingue|zweisprachig\p{L}*|(?:in|en|em|auf) (?:both )?(?:english|spanish|french|german|portuguese|inglés|español|francés|inglês|espanhol|anglais|français|espagnol|englisch|deutsch|spanisch) (?:and|y|e|et|und) \p{L}+)(?!\p{L})/iu
export async function makeReady(deps, { design: request, config, routes, served, recent = [], count = 3, anyKind = false, now: today = new Date() }) {
  // (anyKind: how the words of any kind are read and laid out without an agent, for the tests of that; nobody is given such a page, see door.mjs)
  const now = deps.now ?? Date.now, until = now() + config.seconds * 1000, signal = deps.signal ?? new AbortController().signal
  let asked = ownLook(request), { kind, own, offered, photo } = served
  const { family } = served, log = [], plainly = !asked.ready && !asked.again
  // whole: all of their words, which is what the agent reads and what may stand on the page. design: without the wishes that are surely about
  // the look, which is what the page owes them, and what is set where no agent writes. (A wrong guess costs a line in the reply, never a fact.)
  // pictured: what they want a picture of (picture-of.mjs), kept here since the words that say so are no words for the page. A change has none: its page has its picture
  let pictured = plainly || request.ready ? request.ready?.record ? request.ready.record.pictured ?? null : askedPicture(request) : null
  // barred: what they want kept off it (held.mjs), as far as code alone can read it; the agent's answer says the rest. The agent reads all they
  // wrote, that wish too (whole); what the page owes them, and what is set by rule, is without it (design)
  const wasHeld = request.again?.record.held ?? request.ready?.record?.held ?? request.ready?.held ?? []
  let barred = heldFor(request, null, wasHeld), taken = [], unsure = [], quiet = []
  // apart: what of theirs is not on the page on purpose, and told in the reply
  let apart = []
  // (what is named as left off: "or write to ann@oak.example" is on the page without its "or")
  const withoutHeld = (list) => { const rest = leftBeside(list, barred); return quiet.length ? leftBeside(rest, { wishes: [], values: quiet }).map((text) => (rest.includes(text) ? text : text.replace(/^(?:or|oder|ou|o|u)\s+(?=\p{L}{2})/iu, ''))) : rest }
  const wholly = () => ({ ...asked, page: served.page, pictured, ...(plainly && { wishes: wishesTold(asked) }) }), owedOf = () => withoutBills(unheldIn(standsNow({ ...(plainly ? unwished(asked) : asked), page: served.page, pictured }), barred), kindFor(asked))
  // (where the bill, a delivery or the prints go is said to us: on no page, and named in the reply. Of a change, what they say now)
  const bills = () => billsOf(request.ready?.record ? toldIn(request).at(-1) : asked.words, kindFor(asked)), besideBills = (list) => { const all = bills(); return all.length ? [...all.map(({ said }) => said.trim()), ...list.filter((text) => !all.some(({ said }) => plain(said).includes(plain(text)) || plain(text).includes(plain(said))))] : list }
  let whole = wholly(), design = owedOf()
  // what they asked for beside it, which is made by nobody here: the reply names it (runs.mjs). planned: the start page's plan makes it
  const planned = Boolean(request.apart?.length)
  let notYet = null
  /** The words that belong to another thing, as the agent says (another.mjs), leave every word the page is held to. → what went. */
  const setApart = (entries, printed = [], own = []) => {
    const also = (request.pieces?.length || request.also?.length) && ((called) => designNamed(called)), { words, things, gone } = takenApart(request.words, entries, { printed, own, ...(also && { made: also }) })
    if (!gone.length) { if (entries?.length) log.push({ step: 'idea', name: 'another thing', problems: ['not in their words'] }); return gone }
    const less = (text) => (typeof text === 'string' ? takenApart(text, entries, { printed, own, part: true }).words : text), all = (texts) => texts?.map(less), { pasted } = design
    // (its dates too: a page that lacks a date of theirs gets it back)
    const on = datesAsked(words, today), off = datesAsked(gone.join('\n'), today), among = (list, day) => list.some((one) => one.month === day.month && one.day === day.day)
    log.push({ step: 'idea', name: 'another thing', problems: gone })
    request = { ...request, words, ...(request.dates && { dates: [...on, ...request.dates.filter((day) => !among(off, day) && !among(on, day))] }), ...(request.turns && { turns: request.turns.length > 1 ? all(request.turns).filter(Boolean) : [words] }), ...(request.known && { known: less(request.known) }), ...(request.its && { its: all(request.its) }), ...(request.kept && { kept: less(request.kept) }), ...(request.quoted?.length && { quoted: request.quoted.filter((one) => !gone.some((its) => its.includes(String(one?.said ?? one)))) }) }
    asked = ownLook(request); whole = wholly(); design = owedOf()
    if (pasted) design.pasted = whole.pasted = true
    if (unheaded) design.unheaded = true
    if (!planned) notYet = [...[notYet ?? request.ready?.notYet ?? request.notYet ?? []].flat().filter((one) => ![...gone, ...things].some((its) => plain(its).includes(plain(one)) || (things.includes(its) && plain(one).includes(plain(its))))), ...things]
    return gone
  }
  // (what they took back, "may 7, no wait may 8", is no fact of theirs any more: taken-back.mjs)
  const budget = createBudget({ prices: { idea: routes.idea?.price, draw: routes.draw?.price, look: routes.look?.price }, ceilingMicros: config.ceilingMicros, calls: config.calls, tokens: config.tokens })
  const stopped = () => { if (signal.aborted) throw new Stopped() }
  const progress = async (step) => { try { await deps.progress?.(step) } catch { /* it goes on */ } }
  let second = null
  const change = asked.again ?? null, base = change && contentNow(change.record, change.nodes, change.pageId)
  let shown = 0, refused = [], same = false, ended = false, unheaded = false
  // (their team's own logo, when they asked for it: read beside everything else, and none of its faults is one of the page)
  const teamLogo = !change && !request.ready?.record && deps.logo && teamLogoAsked(asked) ? logoFor(deps.logo) : null

  /** One call, inside the money and the time that are left. null: not sent, or no answer. enough: a signal that ends this call alone. */
  async function ask(name, request, step = 'idea', enough = null) {
    stopped()
    const left = until - now()
    if (ended || left < 6000 || !routes[step] || routes[step].none) return null
    const taken = budget.take(step, request)
    if (!taken) { log.push({ step, name, skipped: 'money' }); return null }
    const from = now()
    let answer = null
    try { answer = await deps.ask(step, { ...request, maxTokens: taken.maxTokens }, { signal: enough ? AbortSignal.any([signal, enough]) : signal, timeoutMs: Math.max(1000, Math.min(config.callSeconds * 1000, left)) }) } catch (error) { log.push({ step, name, failed: String(error?.message ?? 'failed').slice(0, 60) }) }
    budget.settle(taken, answer?.usage)
    log.push({ step, name, ms: now() - from, out: answer?.usage?.outputTokens })
    stopped()
    return !answer || answer.abort ? null : answer
  }

  try {
    await Promise.all([progress('idea'), loadContent()])
    // (a picture of something we have no drawing of is drawn while the words are written)
    const pictureCost = deps.costApart?.() ?? { run: (fn) => fn(), ours() {} }
    let pictureStood = false
    const picture = () => (pictured && !pictured.thing && !design.ready?.record && routes.draw && !routes.draw.none ? pictureCost.run(() => drawThing({ ask: (step, name, request) => ask(name, request, step), log, looks: config.looks !== false && Boolean(routes.look) && !routes.look.none,
      png: async (notes, page) => { try { return await (await deps.picture(notes, page))({ width: 400 }) } catch { return null } } }, { what: pictured.what, maxTokens: config.roughTokens, lookTokens: config.lookTokens }).catch((error) => { if (!(error instanceof Stopped)) log.push({ step: 'draw', name: 'the picture', failed: String(error?.message).slice(0, 80) }); return null })) : null)
    // (with messages before the request nobody knows yet which of them the page is about)
    const later = plainly && numbered(request) !== null
    let drawing = later ? null : picture()
    // (no page of ours: said in the log, and no call of it goes on behind a run that has ended)
    const notOurs = async (why) => { log.push({ step: 'idea', name: 'check', problems: [why] }); ended = true; await drawing; return { state: 'none', spent: budget.spent, log, reason: 'unfit' } }
    // ---- the words
    // what this request did not touch was held to their words when it was written, and may be what they typed themselves since
    const before = new Map(change ? textsIn(base.content, family).map(({ part, text }) => [part, text]) : []), held = (found, page = []) => (change ? { bad: found.bad.filter(({ part, text }) => before.get(part) !== text), missing: [] } : { ...found, missing: found.missing.filter(({ said }) => !isReplaced(said, design.words, page, among(said, design.words))) })
    // (what they say to us alone, and what they may want on no page: no street of theirs goes back beside the one, and the other never does)
    const forStreets = () => ({ forUs: [...(toUs ?? []), ...asidesOf(design).map(({ said }) => said)], off: leftOutQuietly({ on: `${whole.words}\n${whole.known ?? ''}`, messages: toldIn(request), held: barred }).map(({ value }) => value) })
    const unprinted = (one) => { const out = heldOff(one, family, barred, `${whole.words}\n${whole.known ?? ''}`, change && !wishNow() ? before : null); taken.push(...out.taken); return offBills(out.content, family, bills(), change ? before : null) }, wishNow = () => Boolean(heldBack({ messages: [toldIn(request).at(-1)], beside: toldIn(request) })?.values.length) || Boolean(request.answered) || Boolean(barred?.took?.length)
    let content = design.ready?.content ?? null, lang = design.ready?.lang ?? served.lang, choices = [], by = design.ready?.by ?? (change?.record.by === 'pasted' ? 'pasted' : 'agent'), left = design.ready?.left ?? [], doubt = null, nowhere = [], byRules = null, papers = [], truly = new Set(), several = false, weekly = false, abroad = false, toUs = null, lost = false
    // (their own words that were too long for their line twice: "Every second Tuesday of the month from January" must not end as "Tuesday" unsaid)
    const overlong = []
    // (what they pasted: nothing of ours stands between their words, now or after a change)
    if (by === 'pasted') design.pasted = whole.pasted = true
    /**
     * The short question for what belongs to another thing, where no agent writes the page: asked when they say more than a page by rule has sure places
     * for. With nobody to ask, the page keeps all they wrote: by its form "a raffle: first prize a bike" is a shift plan, and a page that lost it is worse.
     */
    const apartAlone = async () => {
      if (anyKind || barred?.unsure || !ruleKind(kind, request)) return
      const certain = byRule({ ...design, words: withoutOpening(design.words).words }, kind, family)
      if (!saysMore(design.words, textsIn(certain, family).map(({ text }) => text))) return
      // (a sign's is on its way already)
      const answer = await (second?.whole ?? ask('apart', askApart({ design: whole, kind, maxTokens: APART_TOKENS })))
      setApart(answer ? readApart(answer) ?? [] : [])
    }
    if (!content) {
      const filling = change ? null : askFill({ family, design: whole, kind, offered, now: today, maxTokens: FILL_TOKENS })
      const writing = change ? null : ask('fill', filling)
      // (a sign, "... and who sells: sat Ivy, sun Otto": the one who writes the page overlooks it at times, and the short question alone finds it.
      // It is put at the same moment and nobody waits for it: one that is late or fails is left, and the page is made as without it)
      if (writing && !anyKind && isSign(kind, request)) second = besideWriter((enough) => ask('apart', askApart({ design: whole, kind, maxTokens: APART_TOKENS }), 'idea', enough))
      let answer = await writing
      // (an answer that does not say what the page is of is asked for once more: what they told of two things must not be mixed by us)
      // (and so is one that has no headline and does not say what the page is for)
      // (the second one counts only when it says more: a worse one never takes the place of a better first one)
      // (and one that is made of the slate's notes when they pointed at what they had just told)
      const says = (one) => { const read = readFill(one); return (names(request, read) ? 4 : 0) + (passesBy(request, read) ? 0 : 2) + (family === 'event' && headless(read) ? 0 : 1) }
      if (later && answer && says(answer) < 7) { const second = await ask('fill', filling); if (second && says(second) > says(answer)) answer = second }
      unheaded = later && family === 'event' && Boolean(answer) && headless(readFill(answer))
      // (a change came with its words: the agent that was asked for it wrote them)
      const read = change ? { content: mended(base.content, family, change.parts.map((one) => (family === 'event' && one.part === 'price' && typeof one.text === 'string' ? { ...one, text: pricedAs(one.text, design.words) } : one))), choices: [], lang } : answer ? readAnswer(readFill(answer), family) : null
      // (what they keep off, by the agent that understands it. A change has no such answer: a line with that very thing in it, and their words for it, let it on)
      if (read) {
        const named = change ? { mayPrint: change.parts.flatMap(({ text }) => wasHeld.concat(barred?.values.map(({ value }) => value) ?? []).filter((thing) => standsIn(thing, text)).map((thing) => ({ thing, said: toldIn(request).at(-1) }))) } : readFill(answer)
        barred = heldFor(request, named, wasHeld)
        if (!later) { const { pasted } = design; design = owedOf(); if (pasted) design.pasted = true }
      }
      if (later) {
        // which of their messages it is made of is known from here on, and everything below holds the page to those alone
        if (read) {
          request = about(request, read.about, today); asked = ownLook(request); pictured = askedPicture(request)
          const again = served.again?.(request)
          if (again?.family === family && again.page.said === served.page.said) ({ kind, own, offered, photo } = again)
          whole = wholly(); design = owedOf()
          if (unheaded) design.unheaded = true
        }
        drawing = picture()
      }
      if (read) {
        choices = read.choices; toUs = read.toUs ?? null
        // (a board, a list of costs, a plan for the helpers: no word of it is owed to the page, and no line of the page speaks of it)
        const ownIn = (one) => ['day', 'time', 'place', 'address', 'price'].map((part) => one[part]).filter((text) => typeof text === 'string'), its = await second?.here(), marked = change ? null : readFill(answer)?.another
        let overlooked = Boolean(second) && !takenApart(request.words, marked).gone.length
        const gone = change ? [] : setApart((overlooked && its && readApart(its)) || marked, textsIn(read.content, family).map(({ text }) => text), ownIn(read.content))
        if (its) overlooked = false
        // (a bilingual poster has words of both)
        // (a page in another language than theirs has no word of theirs to be held to: only when they asked for one, never because we took theirs
        // for another. "Clases de guitarra, 20 €" may look French to us, and what the agent makes up in Spanish is made up all the same)
        const theirs = `${whole.words}\n${(whole.turns ?? []).join('\n')}`, foreign = asksFor(read.lang, theirs) || TWO_LANGUAGES.test(whole.words)
        if (LANGS.includes(read.lang)) lang = read.lang
        abroad = foreign
        const contextNow = () => ({ design: standsNow(whole), owed: standsNow(design, { agent: true }), foreign, lang: (lang === 'en' && !surelyEnglish(theirs)) || isBeyond(lang) ? 'any' : lang, kind: kind.name, change: Boolean(change) })
        let ctx = contextNow()
        content = unprinted(read.content)
        // ("it": the words over the facts are in the language of the page, or are not there)
        if (isBeyond(read.lang)) content = { ...content, tongue: read.lang }
        const withoutOther = (gone) => {
          if (!gone.length) return
          const its = withoutIts(content, family, gone, `${request.words}\n${request.known ?? ''}`)
          if (its.off.length) log.push({ step: 'idea', name: 'of another thing', problems: its.off.map(({ part, text }) => `${part}: ${text}`).slice(0, 8) })
          content = its.content
          // (the agent had it on the page and among the other thing's words: when in doubt the reply names it)
          overlong.push(...bothWays(its.off, gone, notYet ?? []))
          if (its.off.some(({ part }) => part === 'title') && !content.title) { const { title } = byRule({ ...design, words: withoutOpening(design.words).words }, kind, family); if (title) content.title = title }
        }
        withoutOther(gone)
        // (the short question's answer came behind the writer's, while another call of the page was on its way: it counts all the same, and nobody waited)
        const nowFound = async () => {
          const its = overlooked && await second.here()
          if (!its) return
          overlooked = false
          const gone = setApart(readApart(its) ?? [], textsIn(content, family).map(({ text }) => text), ownIn(content))
          if (!gone.length) return
          withoutOther(gone); ctx = contextNow()
          nowhere = nowhere?.filter((text) => !gone.some((one) => plain(one).includes(plain(text)) || plain(text).includes(plain(one))))
        }
        // ("not on May 9 but on May 16": only the day that counts now)
        if (!change && typeof content.day === 'string') content.day = onceOnly(withLimit(newOf(content.day), design.words), design)
        // (what an agent leaves off when it is asked for it once more, while their words correct something or the page has another day or price for
        // it: it read that they took it back. "Not friday, i'll tell you the day later" has no new day)
        const declined = new Set()
        const wordsOf = (one) => textsIn(one, family).map(({ text }) => text)
        let found = held(checkContent(content, family, ctx), wordsOf(content))
        // ("in 2 Farben" is told to whoever makes the page: nobody is asked to print it)
        const wanted = found.missing.filter(({ drawn }) => !drawn)
        if (found.bad.length || wanted.length) {
          log.push({ step: 'idea', name: 'check', problems: [...found.bad.map(({ part, why }) => `${part}: ${why}`), ...found.missing.map(({ said }) => `missing: ${said}`)].slice(0, 8) })
          const second = await ask('mend', askMend({ design: whole, content, ...found, missing: wanted, held: barred, maxTokens: MEND_TOKENS })), parts = second && readMend(second)
          if (parts) { const next = mended(content, family, parts), then = held(checkContent(next, family, ctx), wordsOf(next)); if (then.bad.length + then.missing.length <= found.bad.length + found.missing.length) { for (const { said } of then.missing) if (found.missing.some((one) => one.said === said)) declined.add(plain(said)); content = next; found = then } }
          // still wrong: it leaves, and a stand-in takes its place. Still missing: their own words, where such a thing goes
          if (found.bad.length && change) { refused = found.bad.map(({ text }) => text); content = mended(content, family, found.bad.map(({ part }) => ({ part, text: before.get(part) ?? '' }))) }
          else if (found.bad.length) { lost = family === 'week' && found.bad.some(({ part }) => /^days\.\d+\.items\.\d+\.time$/.test(part)); log.push({ step: 'idea', name: 'taken off', problems: found.bad.map(({ part, why }) => `${part}: ${why}`).slice(0, 8) }); overlong.push(...found.bad.filter((bad) => tooLong(bad) && !strangers(bad.text, whole).length).map(({ text }) => text)); content = without(content, found.bad, family); found = checkContent(content, family, ctx); content = without(content, found.bad, family) }
        }
        await nowFound()
        // what tells something they never said, sentence by sentence. One nobody could check leaves as well: a short page is no fault
        const open = openLines(content, family, whole).filter(({ part, text }) => !change || !before.get(part)?.includes(text))
        // (a day, an hour or a place that may be of something else they told: the same call says whose it is)
        const comes = !change && (family === 'invite' || (family === 'event' && content.occasion === 'day')) && !isSought(whole), every = change ? [] : openFacts(content, family, whole), astray = []
        // (what has been is no day to come to, and two matters' days in one place are of neither: nobody has to be asked)
        const over = every.filter(({ text }) => comes && isOver(text, design.words, today)), mixed = every.filter((one) => !over.includes(one) && isMixed(one.text, design.words)), facts = every.filter((one) => !over.includes(one) && !mixed.includes(one)).map((one, i) => ({ ...one, n: i + 1 }))
        // ("We moved on May 1" is no day to come: it goes back to its own sentence, where every fact without a place goes)
        if (!change && typeof content.day === 'string' && isNews(content.day, design.words)) content = without(content, [{ part: 'day' }], family)
        if (mixed.length) { log.push({ step: 'idea', name: 'of two matters', problems: mixed.map(({ key, text }) => `${key}: ${text}`) }); content = without(content, mixed, family) }
        if (over.length) { log.push({ step: 'idea', name: 'has been', problems: over.map(({ key, text }) => `${key}: ${text}`) }); content = without(content, over, family); astray.push(...over) }
        // (a page made of their words alone has no sentence to judge: it is read when words of theirs in a row are nowhere on it)
        const page = change ? [] : textsIn(content, family).map(({ text }) => text)
        if (open.length || facts.length || (!change && unheaded) || (!change && mayLack(design, page.join('\n'), toUs && remarksIn(toUs, page.join('\n'), design, lang), content))) {
          const second = askCheck({ design: whole, kind, lines: open, facts, page, held: barred, maxTokens: CHECK_TOKENS })
          let answer = await ask('check', second)
          // (no answer is asked for once more: without one, everything written for them leaves)
          if (!readChecked(answer)) answer = await ask('check', second)
          if (answer && !change) nowhere = leftBeside(readNowhere(readChecked(answer), whole.words, page.join('\n')), barred)
          const whose = readFacts(answer && { facts: readChecked(answer)?.facts }, facts, whole)
          // (the page itself gives that day another name than its headline, "Auction" under "Toy sale": it is asked, not printed)
          if (answer && comes) { const page = [content.line, ...(content.what ?? []).map((one) => one?.text), ...(content.notes ?? []).map((one) => one?.text)].filter((one) => typeof one === 'string'), title = typeof content.title === 'string' ? content.title : ''; whose.open.push(...facts.filter((one) => ![...whose.other, ...whose.open].some(({ n }) => n === one.n) && ofNamed(one.text, design.words, page, title))) }
          // (their one street, and nobody can say it is another's: it stays)
          if (answer && !content.place) whose.open = whose.open.filter(({ key }) => key !== 'address')
          if (whose.other.length + whose.open.length) {
            log.push({ step: 'idea', name: 'whose it is', problems: [...whose.other.map(({ key, text }) => `${key} of something else: ${text}`), ...whose.open.map(({ key, text }) => `${key} not sure: ${text}`)] })
            content = without(content, [...whose.other, ...whose.open], family)
            astray.push(...whose.other, ...whose.open)
            // (a street beside a place that stands is no second question)
            doubt = whose.open.map((one) => (one.key === 'address' ? { ...one, key: 'place' } : one)).find(({ key }) => !content[key]) ?? null
          }
          const told = readCheck(answer && { lines: readChecked(answer)?.lines }, open)
          if (told.length) {
            log.push({ step: 'idea', name: answer ? 'not theirs' : 'not checked', problems: told.map(({ part, text, says }) => `${part}: ${text}${says ? ` (${says})` : ''}`).slice(0, 12) })
            if (change) { refused.push(...told.map(({ text }) => text)); content = mended(content, family, [...new Set(told.map(({ part }) => part))].map((part) => ({ part, text: before.get(part) ?? textsIn(withoutLines(content, told, family), family).find((one) => one.part === part)?.text ?? '' }))) } else content = withoutLines(content, told, family)
          }
        }
        await nowFound()
        // (what is left of that other matter leaves with its day: "Come and rehearse" on the page of the play)
        // (the mended day once more)
        if (!change && typeof content.day === 'string') content.day = onceOnly(withLimit(newOf(content.day), design.words), design)
        const others = astray.filter((one) => one.of !== 'open')
        for (const { key } of others) if (!content[key === 'address' ? 'place' : key]) truly.add(key === 'address' ? 'place' : key)
        if (comes) for (const key of overIn(design.words, today)) if (!content[key]) truly.add(key)
        const words = others.flatMap(({ text, from }) => strays(standing(from) || among(text, design.words), design.words)), rest = words.length ? textsIn(content, family).filter(({ part, text }) => /^(?:title|line|act|lead)$|^(?:what|notes)\.\d+\.text$/.test(part) && strayed(text, words)) : []
        // (and so does a headline or a call that is about what they only told beside it: "Come to the planning meeting")
        if (comes) { const side = besides(design.words, [content.day, content.time, content.place, content.address, content.title].map((one) => (typeof one === 'string' ? one : ''))); if (side.length) rest.push(...textsIn(content, family).filter(({ part, text }) => /^(?:title|act|lead)$/.test(part) && strayed(text, side) && !rest.some((one) => one.part === part))) }
        if (rest.length) { log.push({ step: 'idea', name: 'of the other matter', problems: rest.map(({ part, text }) => `${part}: ${text}`).slice(0, 8) }); content = without(content, rest, family) }
        // ("Mondays and Wednesdays", "6pm and 7pm": each day keeps its own hour)
        if (!change && ['event', 'invite'].includes(family)) { const each = eachItsHour(content, design.words); if (each !== content) { content = each; weekly = true } }
        // (whose page it is stays on it: "a flyer for our church. The food pantry is open Tuesdays")
        if (family === 'event' && !change && !content.host) Object.assign(content, hostOf(design, kind, textsIn(content, family).map(({ text }) => text).join('\n')))
        // (what is of something else is named to them in its own words and never set on the page by us; the unclear one is asked about)
        const on = plain(textsIn(content, family).map(({ text }) => text).join('\n')), named = astray.filter((one) => plain(one.text) !== plain(doubt?.text) && !on.includes(plain(one.text))).map(({ text }) => among(text, design.words))
        const off = change || !['event', 'invite'].includes(family) ? [] : seasonsOff(design.words, on).map((said) => ({ said, why: 'a season of theirs' }))
        several = daysToCome(design.words, today) > 1 && [...mixed, ...astray].some(({ key }) => key === 'day')
        const missing = change ? [] : [...checkContent(content, family, ctx).missing, ...off].filter(({ said }) => !astray.some(({ text }) => plain(text).includes(plain(said)))), onPage = textsIn(content, family).map(({ text }) => text), beside = (one) => isReplaced(one.said, design.words, onPage, among(one.said, design.words)) || (declined.has(plain(one.said)) && (mayBeTakenBack(among(one.said, design.words), design.words) || anotherOf(one.said, onPage))) || astray.some(({ text }) => plain(one.said).includes(plain(text)))
        const placed = placedIn(content, family, missing.filter((one) => !beside(one)).map((one) => ({ ...one, said: one.whole || one.told ? one.said : among(one.said, design.words) })).filter((one, i, all) => all.findIndex(({ said }) => said === one.said) === i), forStreets())
        if (missing.length) content = placed.content
        lost ||= family === 'week' && missing.some(({ said }) => HOUR.test(said))
        if (missing.length || named.length) { apart = [...named, ...missing.filter((one) => ((one.told || one.drawn) && placed.left.includes(one.said)) || beside(one)).map(({ said }) => said)]; left = [...new Set([...apart, ...placed.left])] }
        // (an open day that their own words may tell is asked about here too, never one that is known to be another's)
        if (comes && !doubt) {
          const title = String(content.title ?? '')
          doubt = inDoubt(design.words, { day: content.day || WHEN_IS.test(title) || truly.has('day'), time: content.time || TIME_IS.test(`${title}\n${content.day ?? ''}`) || truly.has('time') }, today)
          if (doubt) doubt.stands = true
        }
      } else {
        // no agent, or no answer to use: their own words by rule, without what belongs to another thing
        await apartAlone()
        by = 'rule'
        design.ruled = true
        // (only what is certain has a place of its own; the rest of what they wrote stands as they wrote it, and one question asks for a day that may be another's)
        // ("$8. Forget the price": neither of them is printed, and the reply names what was left off)
        const { design: theirs, off } = ruledOff(design)
        apart = off
        // (what they greet and who asks is no line: "Hello! Could you make a flyer for our food drive?" is a flyer for the food drive)
        const { words, from: host, name } = withoutOpening(theirs.words), plainly = words === theirs.words ? theirs : { ...theirs, words }, aside = (text) => !offThePage(text, theirs).text.trim()
        byRules = words
        // ("Menu for Chez Lou": the paper's own name is no fact; "Kids menu" says whose it is)
        papers = ['event', 'invite', 'card', 'post', 'cover'].includes(family) ? [] : [String(kind.id).replace(/-/g, ' '), ...Object.values(kind.words ?? {}).flat().filter((one) => !one.includes(' '))]
        const certain = byRule(plainly, kind, family)
        // (door.mjs: what we have not measured is not made at all, and goes the way it goes without us)
        if (!anyKind && (barred?.unsure || !ruleMakes({ kind, words: request.words, title: certain.title ?? certain.who, lang: served.lang, design: request }))) {
          ended = true
          await drawing // (no call of it goes on, and none is paid for, behind a run that has ended)
          return { state: 'none', reason: 'failed', spent: budget.spent, log }
        }
        const said = (page) => textsIn(page, family).map(({ text }) => text)
        if (family === 'event' || family === 'invite') { doubt = inDoubt(theirs.words, certain, today); if (doubt) doubt.stands = true; if (!isSought(whole)) truly = overIn(theirs.words, today) }
        const own = withOwn(certain, ownSentences(words, said(certain), aside), family), missing = leftOut([...said(own.content), ...own.left, ' '], plainly).map((one) => ({ ...one, said: one.whole || one.told ? one.said : among(one.said, theirs.words) })).filter((one, i, all) => all.findIndex(({ said: other }) => other === one.said) === i)
        const placed = placedIn(own.content, family, missing.filter((one) => !(doubt && plain(one.said) === plain(doubt.text))), forStreets())
        content = placed.content
        // (a card says whom it is for to us, and names what is not on it by itself)
        // ("the concert at 7pm bring chairs, Saturday": what stands behind the hour is told as well, and so is any sentence no word of which is on the page)
        const held = [...said(content), ...own.left, ...placed.left], behind = [...host, toldBehind(words, held)].filter(Boolean), nowhere = nowhereOn(words, [...held, ...behind], papers), more = [...behind, ...(family === 'card' ? [] : nowhere.print)].filter((one) => !aside(one)), late = more.length ? withOwn(content, more, family) : { content, left: [] }
        content = late.content
        const on = new Set(tokensOf(said(content).join(' ')))
        left = [...new Set([...off, ...own.left, ...placed.left, ...late.left, ...(name && !tokensOf(name).every((word) => on.has(word)) ? [name] : []), ...own.loose.filter((text) => tokensOf(text).some((word) => word.length > 3 && !on.has(word)))])].filter((text) => !/^\p{L}+$/u.test(text) || !namesPaper(text)) // ("Plakat" is the paper itself)
      }
      // (an hour of theirs that could not be put in its place: a plan without it is no plan to give, and no gray word stands for it)
      if (family === 'week' && !change && lost) return notOurs('an hour of theirs has no place')
      // (what stood on the page before a change stays letter for letter: they may have typed it)
      content = polished(content, family, { design, kind, lang, keep: new Set(before.values()) })
      if (by !== 'pasted') content = heldTo(content, family, { design, lang, keep: new Set(before.values()) })
      // (and once more, now that the page is as it will be: what stands nowhere is named)
      if (byRules) left = [...new Set([...left, ...nowhereOn(byRules, [...textsIn(content, family).map(({ text }) => text), ...left], papers).gone.filter((one) => offThePage(one, design).text.trim())])]
      // (and last of all, whoever wrote it and from whatever picture it was read: the page has none of what they keep off)
      content = unprinted(content)
      // (a number, an e-mail or a street that still stands there while a sentence of theirs may ask to keep it off: one question about that value. On a
      // change only what they say now is asked about: the page as it stood was settled)
      const stood = await mayStand({ texts: textsIn(content, family).map(({ text }) => text), messages: toldIn(request), from: change ? toldIn(request).length - 1 : 0, held: barred, ask: async (about) => {
        const answer = await ask('may', askMay({ ...about, maxTokens: MAY_TOKENS }))
        return answer ? readMay(answer, about.values) : null
      } })
      unsure = stood.unsure
      if (stood.off.length || unsure.length) log.push({ step: 'idea', name: 'may it stand', problems: [`${stood.off.length} off, ${unsure.length} without an answer`] })
      if (stood.off.length) {
        barred = stood.held
        content = heldOff(content, family, { values: stood.off }, '').content
        taken.push(...stood.off.map(({ value }) => value))
      }
      // (the agent may have left out by itself what they want off, and named it nowhere: the reply says that it is not there)
      if (!change) quiet = leftOutQuietly({ on: `${whole.words}\n${whole.known ?? ''}`, messages: toldIn(request), held: barred })
      left = withoutHeld(left)
      await deps.remember?.({ content, lang, by, left, ...(notYet && { notYet }), ...(barred?.values.length && { held: barred.values.map(({ value }) => value) }) })
    } else if (!design.ready?.record) content = unprinted(content)

    // ---- the pages
    await progress('draw')
    const made = await drawing
    stopped()
    if (made) { const { key, ...drawn } = made; design.pictured = whole.pictured = { ...pictured, thing: key, drawn } }
    // (from: the page it was made of. record: only when it is that page itself that changes)
    const record = base?.record, from = record ?? design.ready?.record, order = from ? [{ template: offered[0], scene: from.scene }] : orderOf(showing(offered, design.pictured), choices, matchOf(design, thingNamed(content.thing)).sure >= LIKELY), theirs = from ? from.theme : themeOf(asked, lum), at = from ? new Date(from.now) : today
    // (a page opened from the gallery: what nobody has said yet goes on saying what goes there, and is no fault of the page)
    // (a list of a few lines hangs on a wall or lies on a counter: its lines are as large as the page has room for)
    const lines = (content.sections ?? []).reduce((n, { items }) => n + (items?.length ?? 0), 0), big = from ? from.big === true : wantsBig(asked) || (family === 'list' && lines > 0 && lines <= 10)
    // (whether they asked for large letters is kept with the page: a later price must not make them small. A page from before that was large only when asked)
    const large = from ? from.large ?? from.big === true : wantsBig(asked)
    // (what they pasted, and a page made of another, are held to by what is said of them; a page of our own words owes them every fact)
    // (no agent answered: their own words by rule are a page all the same, and what found no place on it is named)
    const strict = plainly && !from && by === 'agent'
    let unfit = 0
    const want = from ? 1 : count, spare = [], given = [], ready = [], example = from?.example === true
    // (plainly: without the background they asked for, on a template that cannot have it)
    const ground = from ? null : groundAsked(asked), noGround = ground && themeOf(asked, lum, { ground: false })
    // (a template without a scene to call its colors: another of its themes for another request, never the same red page for everybody)
    const themed = new Map(from ? [] : order.map(({ template }) => [template.id, themeFor(template, design)]))
    // (the photo is what this page has to say: its place asks for it. A page that had a drawing there keeps it when its words change)
    const waits = photoSaysIt(whole) && !example && !change?.record.prints.some(({ slot, a }) => slot === 'picture' && a) ? placeSays(whole, lang) : null
    async function build({ template: facts, scene, look = from?.look ?? null, plainly = false }, page = design.page) {
      const template = (await facts.load()).default, size = sizeFor(facts, page)
      let best = null
      for (const lean of design.only ? ['only'] : [0, 1, 2, 3, ...(family === 'event' || family === 'invite' ? [4, 5] : [])]) {
        const filled = complete(content, { design, kind, family, lang, now: at, lean: lean === 'only' ? 0 : lean, spots: facts.spots, first: !from, oneprice: from?.content?.oneprice === true }), whole = { ...(example ? exampled(filled, { content, family, kind, lean, spots: facts.spots, again: true }) : filled), scene, photo, ...(!photo && !waits && !from && { noPhoto: true }) }, bare = lean === 'only' ? noSamples(whole) : whole
        const colors = look?.theme ?? template.scenes?.[scene]?.theme ?? (from ? from.themed : themed.get(facts.id)) ?? null, base = template.themes[colors] ?? Object.values(template.themes)[0]
        const own = plainly ? noGround : theirs?.dark ? darkened(base, theirs, lum) : theirs
        const loud = family === 'list' && (from ? from.large === true : wantsBig(asked)), laidAs = (large) => (big, prices) => fill(template, bare, { size, big, prices, large, ...((own || colors) && { theme: { ...base, ...own } }), ...(look?.pair && { pair: look.pair }), ...(record && { keep: record.arrangement }) }), laid = laidAs(loud)
        // (as big as there is room for)
        const made = big ? largest(laid, { oneprice: bare.oneprice === true, list: family === 'list', asked: family !== 'list' || large || wantsBig(asked), ...(family === 'list' && (large || wantsBig(asked)) && { usual: laidAs(false) }), ...(change && family === 'list' && { was: record.prints.filter(({ id }) => /_name$/.test(id)).map(({ s }) => Number(s.fontSize)).filter(Number.isFinite) }) }) : laid(1), sheets = []
        for (const [i, sheet] of made.pages.entries()) {
          sheet.notes = withPlace(sheet.notes, waits, made.c, made.page)
          const notes = opsOf(sheet.notes, made.page, { name: sheet.side ?? (made.pages.length > 1 ? `Page ${i + 1}` : kind.name) })
          let bareAt = null
          try { bareAt = await deps.pixels(await (await deps.picture(notes, made.page))({ width: 612, hide: sheet.notes.filter((note) => note.words).map(({ id }) => id) })) } catch (error) { log.push({ step: 'draw', name: 'picture', failed: String(error?.code ?? error?.message).slice(0, 60) }) }
          stopped()
          paled(sheet, notes, made, bareAt)
          sheets.push({ sheet, notes, faults: [...(sheet.over ? ['too much for it'] : []), ...(!photo && !waits && !from && sheet.notes.some((note) => note.empty) ? ['an empty place for a photo nobody spoke of'] : []), ...(ground && !plainly && i === 0 && !lies(bareAt, made.page, { ...base, ...own }.paper) ? [OTHER_GROUND] : []), ...checkOf(sheet, made.c, made.page, bareAt, { kind: family === 'voucher' ? null : kind.name, ask: design.turns?.[0] ?? design.words, form: bare.form || bare.begun, theirs: bare.theirs, family, list: bare.sampleList === true })], field: bareAt && emptyField(bareAt, sheet.notes.filter((note) => note.words), made.page) })
        }
        const faults = [...sheets.flatMap((one) => one.faults), ...(from || pictureOn(sheets.flatMap(({ notes }) => notes), design.pictured) ? [] : [NO_PICTURE])].filter((fault) => !(example && /samples/.test(fault))), one = { facts, scene, look, content: bare, made, sheets, faults, lean, plainly, theme: own ?? null }
        if (!best || faults.length < best.faults.length) best = one
        if (!faults.length || !faults.some((fault) => /samples|too much|small/.test(fault))) break
      }
      return best
    }
    const recordOf = (one, ops, page) => ({ template: one.facts.id, scene: one.scene, ...(one.look && { look: one.look }), ...(!one.look?.theme && (from ? from.themed : themed.get(one.facts.id)) && { themed: from ? from.themed : themed.get(one.facts.id) }), ...(big && { big, large }), content: one.content, lang, by, ...(barred?.values.length && { held: barred.values.map(({ value }) => value) }), ...(design.pictured && { pictured: design.pictured }), kind: kind.id, family, theme: one.theme, photo: photo === true, page: { ...page }, arrangement: one.sheets.map(({ sheet }) => sheet.name), prints: printOf(ops), now: at.toISOString(), words: from ? `${from.words}\n${design.words}` : design.kept ?? design.words, ...(example && { example }) })
    /** The other sizes they asked for with it, laid out from the same words by the same template: [{ label, notes, ready }]. */
    async function alsoOf(one) {
      const out = []
      for (const { label, page } of from ? [] : alsoIn(design)) {
        const built = await build({ template: one.facts, scene: one.scene, look: one.look, plainly: one.plainly }, page), notes = joined(built.sheets)
        if (built.faults.length) log.push({ step: 'draw', name: `${one.facts.id} ${label}`, problems: built.faults.slice(0, 5) })
        out.push({ label, notes, ready: recordOf(built, notes, page) })
      }
      return out
    }
    async function give(one) {
      const texts = textsIn(one.content, family, { samples: true }), samples = texts.filter(({ sample }) => sample), words = one.sheets.flatMap(({ sheet }) => sheet.notes.filter((note) => note.words))
      // what they gave has to be on this very page: a layout that leaves a part out is not given
      shown += 1
      const wrote = by !== 'bare' && texts.some(({ sample, text, spec }) => !sample && spec[2] === 'write' && strangers(text, whole).length > 0)
      // (what a crowded page has no room for is named, never dropped in silence)
      const remarks = toUs && remarksIn(toUs, words.map(({ text }) => text).join('\n'), design, lang)
      const laidOut = new Set(texts.map(({ text }) => text)), read = [...laidOut].map(plain), stands = (text) => laidOut.has(text) || ((own) => read.some((other) => other.includes(own)))(plain(text))
      const cut = textsIn(content, family).filter(({ part, text }) => !part.endsWith('thing') && !(family === 'voucher' && ['title', 'until'].includes(part)) && !stands(text) && !strangers(text, whole).length).map(({ text }) => text).concat(change ? [] : missingOn(one, content, family, whole, 20)).concat(nowhere, overlong, change || abroad ? [] : lostOf(design, words.map(({ text }) => text.replace(/\s+/g, ' ')).join('\n'), remarks, lang, content).filter((said) => !/\d/.test(said) || !isReplaced(said, design.words, words.map(({ text }) => text), said)))
      const ops = joined(one.sheets, design.ready?.mate), newly = change ? texts.filter(({ text, sample }) => !sample && ![...before.values()].includes(text)).map(({ text }) => text.replace(/\s+/g, ' ').trim()) : []
      const operations = change ? changesOf({ record, nodes: change.nodes, pageId: change.pageId, ops, gone: base.gone, said: newly, texts: texts.map(({ text }) => text) }) : null
      if (operations && !operations.length) { shown -= 1; same = true; return }
      const also = await alsoOf(one)
      // (what the agent could not write is said once, not with every size and look of the same words)
      const wishes = change ? null : design.ready && by !== 'pasted' ? (teamLogo ? { logo: true, left: [] } : null) : undone(asked, { asksLarge, on: texts.map(({ text }) => text).join('\n'), paper: ops[0].style?.backgroundColor ?? null, ground: !one.plainly && !one.faults.includes(OTHER_GROUND), big, photo, facts: one.facts, border: borderOf(ops), drawn: drawnOn(ops), chosen: by === 'agent' })
      const logo = await teamLogo?.([ops, ...also.map(({ notes }) => notes)]), put = logo?.pages[0], sizes = also.map((one, i) => ({ ...one, notes: logo?.pages[i + 1] ?? one.notes, without: Boolean(logo) && !logo.pages[i + 1] }))
      const team = logo && { name: logo.name, on: Boolean(put), without: sizes.filter((one) => one.without).map(({ label }) => label) }
      // (what is asked comes last, so that a yes answers it)
      const noPicture = change || !pictured || (design.pictured.thing && pictureOn(ops, design.pictured)) ? null : pictured.what
      // (a picture that could not be drawn is not paid with the page that lacks it)
      pictureStood ||= noPicture === null
      pictureCost.ours(!pictureStood)
      // (first of all what may be true of their own plate alone; of a change, what stood there before is theirs)
      const say = [safetyDoubt(texts.filter(({ sample }) => !sample).map(({ text }) => text), `${whole.words}\n${whole.known ?? ''}`, lang), replyOf({ noPicture, wishes: team ? { left: [], ...wishes, logo: false, team } : wishes, told: change ? [heldSaid(barred, lang, { taken: wishNow() ? barred?.values.map(({ value }) => value) : taken , page: texts.map(({ text }) => text).join('\n') }), design.maybeMore && one.sheets.length < 2 ? moreSaid(lang) : ''].filter(Boolean).join(' ') || null : [unheaded ? guessedSaid(one.content.title, lang) : '', design.told, design.ready?.record ? '' : heldSaid(barred, lang, { on: `${whole.words}\n${whole.known ?? ''}`, taken , page: texts.map(({ text }) => text).join('\n') }), notThereSaid(quiet, lang, texts.map(({ text }) => text).join('\n')), putRight(design.put, lang), keptSaid(design.unsure, lang), apartSaid([...design.apart ?? [], ...notOn(design.over ?? [], texts.map(({ text }) => text).join('\n'))], lang), design.maybeMore && one.sheets.length < 2 ? moreSaid(lang) : ''].filter(Boolean).join(' ') || null, also: also.map(({ label }) => label), samples: change ? [] : samples, unsaid: change ? [] : (one.content.unsaid ?? []).filter(({ part, said }) => part !== doubt?.key && (!said || truly.has(part))), which: !change && !doubt && !weekly && (several ? !one.content.day && !samples.some(({ part }) => part === 'day') && !(truly.has('day') && (one.content.unsaid ?? []).some(({ part }) => part === 'day')) : !truly.has('day') && (one.content.unsaid ?? []).some(({ part, said }) => part === 'day' && said) && daysToCome(design.words, today) > 1), doubt: change || (doubt?.stands && kind.id !== 'sale-flyer' && ![...samples, ...(one.content.unsaid ?? [])].some(({ part }) => part === doubt.key)) ? null : doubt && { ...doubt, said: textsIn(one.content, family).some(({ text }) => plain(text).includes(plain(doubt.text))) }, byHand: change ? [] : one.content.byHand ?? [], wrote: wrote && !change, by: change || (by === 'pasted' ? left.length + cut.length : design.ready) ? 'agent' : by, kind, family, own, lang, refused, asksPhoto: waits && !change ? { of: photoOf(whole) } : null, frame: !change && (photo || waits) && ops.some(({ style }) => style.design?.slot === 'picture'), drawn: ops.some(({ style }) => style.design?.slot === 'picture' && style.artwork) && !one.sheets.some(({ sheet }) => sheet.notes.some((note) => note.empty)) }), unsureSaid(unsure, lang, texts.map(({ text }) => text).join('\n'))].filter(Boolean).join(' ')
      // (named once, and never when a line that was laid out says it: "Sound check 4 pm" stands there as "Sound check starts at 4 pm")
      const there = words.map(({ text }) => new Set(tokensOf(plain(text)))), holds = (words, text) => { const own = tokensOf(plain(text)); return own.length > 0 && own.every((word) => words.has(word)) }, off = withoutHeld([...new Set([...left, ...cut])]).filter((text, i, all) => !(big && onlyBig(text, (word) => there.some((words) => words.has(word)))) && !onlyOpens(text, design) && owedIn(text, remarks).trim() && !piecesOf(text).every((piece) => there.some((words) => holds(words, piece)) || spread(piece, words.map((one) => one.text).join('\n'), content.title)) && !all.some((other, j) => other !== text && j !== i && other.length > text.length && holds(new Set(tokensOf(plain(other))), text)))
      // (a word about allergies or safety is named whatever it was read as, a wish, a remark or something to keep off: of a change, what they say now)
      const named = withSafety(off, words.filter(({ sample }) => !sample).map(({ text }) => text), change ? toldIn(request).at(-1) : [whole.words, ...(whole.its ?? [])].join('\n'), { gone: Boolean(change || barred?.values.length) })
      await deps.publish?.({ n: shown, stage: 'take', take: { name: one.facts.name }, notes: put || ops, ...(operations && { change: { operations, nodes: shownWith(change.nodes, operations, change.pageId), pageId: change.pageId } }), words: words.map(({ text, sample }) => ({ text, by: 'them', ...(sample && { sample }) })), idea: { idea: one.facts.id }, left: besideBills(named).slice(0, design.pasted ? 20 : 5), lang, say, ...(notYet && { notYet }),
        ...(also.length && { also: sizes.map(({ without: _without, ...size }) => size) }),
        ready: { ...(design.ready?.mate && { mate: design.ready.mate }), ...recordOf(one, ops, design.page), ...(record && { before: { content: record.content, arrangement: record.arrangement, prints: record.prints } }) } })
    }
    // one more than are shown is laid out where there is one, and what came out best is shown first (choose.mjs, rankOf)
    for (const one of order.slice(0, Math.max(TRIES, want))) {
      if (ready.length >= (from ? want : want + 1) || (ready.length && until - now() < (ready.length < want ? 6000 : 12_000))) break
      const built = await build(one).catch((error) => { if (error instanceof Stopped) throw error; log.push({ step: 'draw', name: one.template.id, failed: String(error?.message).slice(0, 120) }); return null })
      if (!built) continue
      const off = missingOn(built, content, family, whole), owed = strict ? [...owedOn(wordsOn(built), design, (list) => withoutHeld(list).filter((said) => !isForUs(said, family)), [...apart, ...(doubt ? [doubt.text] : [])]), unreadable(built, { family, big: wantsBig(asked) })].filter(Boolean) : []
      if (owed.length) { log.push({ step: 'draw', name: one.template.id, unfit: owed.slice(0, 5) }); unfit += 1; continue }
      if (off.length) built.faults.push(...off.map((said) => `not on the page: ${said}`))
      log.push({ step: 'draw', name: one.template.id, ...(built.faults.length && { problems: built.faults.slice(0, 5) }) })
      if (built.faults.length) spare.push(built); else ready.push({ one, built })
    }
    for (const { one, built } of (from ? ready : rankOf(ready)).slice(0, want)) { if (shown && until - now() < 2500) break; await give(built); given.push(one) }
    // fewer than three that fit: the ones that do in other type and other colors, never one that does not fit ("our photo" has one frame)
    if (!from && given.length && shown < want) for (const one of looksOf(given, theirs, themed)) {
      if (shown >= want || until - now() < 4000) break
      const built = await build(one).catch((error) => { if (error instanceof Stopped) throw error; return null })
      if (built && !built.faults.length && !missingOn(built, content, family, whole).length) await give(built)
    }
    // (a template that cannot have their background keeps its own, and the reply says so: three to choose from, all the same)
    if (ground) for (const { facts, scene, faults } of [...spare]) {
      if (shown >= want || until - now() < 4000) break
      if (!faults.some((fault) => fault === OTHER_GROUND || /contrast/.test(fault))) continue
      const built = await build({ template: facts, scene, plainly: true }).catch((error) => { if (error instanceof Stopped) throw error; return null })
      if (built && !built.faults.length && !missingOn(built, content, family, whole).length) await give(built); else if (built) spare.push(built)
    }
    // nothing without a fault: the one with the fewest, never nothing
    if (!shown && spare.length) await give(spare.sort((a, b) => Number(b.plainly) - Number(a.plainly) || a.faults.length - b.faults.length)[0])
    // (a change that changes nothing is said, and costs them nothing)
    if (!shown && same) return { state: 'question', question: change && design.maybeMore && !refused.length ? moreSaid(lang) : notDone(refused, lang), spent: budget.spent, log }
    return { state: shown ? 'made' : 'none', spent: budget.spent, log, ...(!shown && { reason: unfit ? 'unfit' : 'failed' }) }
  } catch (error) {
    if (!(error instanceof Stopped)) throw error
    return { state: shown ? 'made' : 'none', stopped: true, spent: budget.spent, log }
  } finally { second?.end() }
}

/** The color of the border a page is drawn with, or null, and what its drawings say they show (for wishes.mjs undone). */
export const borderOf = (ops) => /#[0-9a-f]{6}/i.exec(ops.find(({ ids }) => ids?.[0] === 'border')?.style.artwork?.svg ?? '')?.[0] ?? null
export const drawnOn = (ops) => ops.map(({ style }) => /<title>([^<]*)/.exec(style?.artwork?.svg ?? '')?.[1] ?? '').join('\n')
/** The same templates in their other type and their other colors, one of each in turn: [{ template, scene, look: { theme, pair } }]. */
export function looksOf(given, theirs = null, themed = new Map()) {
  const each = given.map(({ template, scene }) => {
    const own = template.scenes?.[scene]?.theme ?? themed.get(template.id) ?? template.themes?.[0], themes = theirs ? [null] : (template.themes ?? []).filter((name) => name !== own), pairs = template.pairs ?? []
    // (another color with the other type first: two that differ in one thing alone look like a mistake)
    const looks = themes.map((theme, i) => ({ ...(theme && { theme }), ...(pairs.length > 1 && i % 2 === 0 && { pair: pairs[1] }) })).filter((look) => Object.keys(look).length)
    return looks.map((look) => ({ template, scene, look }))
  })
  return Array.from({ length: Math.max(0, ...each.map((all) => all.length)) }, (_, i) => each.flatMap((all) => all[i] ?? [])).flat()
}
/** What stands on its pages in their words or ours, stand-ins left out. */
const wordsOn = ({ sheets }) => { const notes = sheets.flatMap(({ sheet }) => sheet.notes.filter((note) => note.words)), said = notes.filter((note) => !note.sample); return [...said.map(({ text }) => text.replace(/\s+/g, ' ').trim()), inARow(said)] }
/** Facts of theirs that the content has and this layout does not show. */
function missingOn({ sheets, content: filled }, content, family, design, most = 4) {
  const on = plain(inARow(sheets.flatMap(({ sheet }) => sheet.notes.filter((note) => note.words)))).replace(/\s+/g, ' ')
  return textsIn(content, family).filter(({ text, part }) => !on.includes(plain(text).replace(/\s+/g, ' ')) && !strangers(text, design).length && !/^stories\./.test(part) && textsIn(filled, family).some((one) => one.text === text)).map(({ text }) => (most > 4 ? text : text.slice(0, 60))).slice(0, most)
}
const noSamples = (content) => JSON.parse(JSON.stringify(content, (_, value) => (value && typeof value === 'object' && value.sample ? null : value)), (_, value) => (Array.isArray(value) ? value.filter((one) => one && Object.values(one).some((each) => each !== null && typeof each !== 'object')) : value))
/**
 * The pages of one design as one list of operations: the second beside the first, under ids of their own, more than three in rows of two.
 * mate: { set, index, name } of the design this is another size of; its facts stay one with it (api/common/design/act.mjs).
 */
export function joined(sheets, mate = null) {
  const inRow = sheets.length > 3 ? 2 : 3
  if (mate) for (const [i, { notes: [page] }] of sheets.entries()) page.style.page = { ...page.style.page, set: mate.set, index: mate.index + i, ...(i === 0 && { name: mate.name }) }
  return sheets.flatMap(({ notes }, i) => {
    const page = notes[0], id = i ? `page${i + 1}` : page.ids[0], x = (i % inRow) * (page.width + Math.round(page.width * 0.08)), y = Math.floor(i / inRow) * (page.height + Math.round(page.width * 0.08))
    const name = (old) => (old === page.ids[0] ? id : i ? `${id}-${old}` : old)
    return i === 0 ? notes : notes.map((note) => ({ ...note, ids: note.ids.map(name), x: note.x + x, y: note.y + y, style: { ...note.style, groupId: `${id}-group`, ...(note.style.design && { design: { ...note.style.design, page: id } }) } }))
  })
}
