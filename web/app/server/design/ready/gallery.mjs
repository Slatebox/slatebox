// The finished pages to look through (README.md here): what each is, the parts it has for words, and one of them as notes, in words that
// were given for its parts, in a sentence, or in none, where every part says what goes there (example.mjs). No agent, nothing counted.
//
//   galleryRows({ family, words })        the templates, the likeliest first for some words
//   partsOf(family)                       [{ id, is, needed }]: what designs.start and designs.starters say of their parts
//   contentFrom(family, parts)            words by part, as an agent sends them → { content, unknown, half }
//   pageOf({ template, words, … })        the page: { notes, record, … } (its first note is the page itself, at 0 0)
//   putOn(made, { x, y, id })             that page at its place on a slate → { plans, open, record }
import { standing } from './taken-back.mjs'
import { resumeOf } from '../../../imports/api/common/make/resume.mjs'
import { loadContent } from 'slateboxjs/design'
import '../../../imports/api/common/design/fonts/offer-here.mjs'
import { designContext } from '../../exec/design-draft.mjs'
import { heldBack, unheld } from '../../../imports/api/common/design/held-back.mjs'
import { asidesOf } from '../asides.mjs'
import { designOf } from '../../../imports/api/common/design/request.mjs'
import { ALL_THERE, startersFit } from '../../../imports/api/common/make/starters.mjs'
import { inPlans, oneDesign, placed } from '../page.mjs'
import { printOf } from './again.mjs'
import { offer, scenesFor, sizeFor } from './choose.mjs'
import { byRule, complete } from './complete.mjs'
import { photoOf, photoSaysIt, placeSays, withPlace } from './photo.mjs'
import { sentencesOf } from './claims.mjs'
import { exampled } from './example.mjs'
import { tellsChange } from './door.mjs'
import { leftOut, mended, placedIn, specOf, textsIn, thingNamed } from './guard.mjs'
import { safetyDoubt, withSafety } from '../safety.mjs'
import { inUse } from './in-use.mjs'
import { TEMPLATES } from './index.mjs'
import { familyOf, kindById, kindFor, plain, unasked } from './kinds.mjs'
import { checkOf, opsOf, paled } from './lib/check.mjs'
import { FAMILIES } from './lib/families.mjs'
import { SIZES, fill } from './lib/fill.mjs'
import { inARow } from './lib/pour.mjs'
import { dotsKept } from './marks.mjs'
import { borderOf, drawnOn, joined, langOf } from './make.mjs'
import { logoFor } from './logo.mjs'
import { replyOf } from './reply.mjs'
import { teamLogoAsked, undone, unwished } from './wishes.mjs'

// the drawing a page shows until its words name one, for the templates that are nothing without it
const THING = { 'event/one-big-thing': 'megaphone', 'event/pattern-night': 'star', 'event/sale-window': 'bag', 'card/the-thing': 'balloons', 'invite/party-table': 'cake', 'invite/typed': 'bird', 'cover/book': 'leaves', 'event/lantern-night': 'note', 'list/diner': 'pan', 'post/shop-card': 'door' }
/** A family by the kinds designs.starters and designs.start know (server/actions/designs.mjs). */
export const FAMILY_OF = Object.freeze({ newsletter: 'news', flyer: 'event', poster: 'event', invitation: 'invite', post: 'post', story: 'post', menu: 'list', cover: 'cover', card: 'card', 'business-card': 'business', resume: 'resume', certificate: 'certificate' })
const SIZE_OF = { poster: 'poster', story: 'story' }
export const templateOf = (id) => TEMPLATES.find((one) => one.id === id) ?? null
export const isTemplate = (id) => Boolean(templateOf(id))

/** What each size is called and measures: { id, name, w, h, unit, width, height }. */
const NAMES = { letter: 'Letter', a4: 'A4', booklet: 'Booklet', '5x7': '5 x 7', poster: 'Poster', half: 'Half letter', wide11: 'Letter, wide', a4wide: 'A4, wide', post: 'Post', square: 'Square post', story: 'Story', wide: 'Wide', 'business-card-us': 'Business card, US', 'business-card-eu': 'Business card, Europe', 'voucher-us': 'Voucher, a third of a Letter page', voucher: 'Voucher, 210 x 99 mm' }
export const sizeOf = (id) => { const { width, height, unit, w = width, h = height } = SIZES[id]; return { id, name: NAMES[id], w, h, unit, width: Math.round(width), height: Math.round(height) } }
const saidOf = ({ w, h, unit }) => (unit === 'px' ? `${w} x ${h} px` : unit === 'mm' ? (w === 210 ? 'A4' : w === 297 ? 'A4, wide' : `${w} x ${h} mm`) : `${w} x ${h} inches`)
const HEADS = ['name', 'title', 'lead.title', 'host', 'front', 'role']
const THERE = { letter: 'a4', wide11: 'a4wide', 'business-card-us': 'business-card-eu', 'voucher-us': 'voucher' }
const sizeFirst = (one, kind, paper = null) => { const first = one.sizes.includes(SIZE_OF[kind]) ? SIZE_OF[kind] : one.sizes[0]; return paper === 'a4' && one.sizes.includes(THERE[first]) ? THERE[first] : first }

// ---- the list --------------------------------------------------------------------------------------------------------------------

const contextOf = (kind, words, now, page) => { const design = designContext({ ...designOf('design'), kindId: kind.id }, words, null, now); return page ? { ...design, page: { ...design.page, ...page } } : design }
/** The kind a page is of: theirs where their words name one of this family, else the first the template is for. */
function kindOf(one, words) {
  const said = words && kindFor({ words, label: '' })
  return said && familyOf(said)?.family === one.family ? said : kindById(one.kinds.find((id) => familyOf(id)?.family === one.family))
}
export function galleryRows({ kind = null, words = '', now = new Date() } = {}) {
  // (a family is looked through as long as one of its kinds is made this way)
  const all = TEMPLATES.filter((one) => (!kind || one.family === FAMILY_OF[kind]) && FAMILIES[one.family].kinds.some(inUse))
  if (!words.trim() || !kind || !all.length) return all
  const own = kindFor({ words, label: kind }) ?? kindOf(all[0], words), at = familyOf(own)?.family === all[0]?.family ? own : kindOf(all[0], ''), design = contextOf(at, words, now)
  const first = offer(all, { family: all[0].family, kind: at, design: { ...design, page: sizeOf(sizeFirst(all[0], kind)) }, most: all.length }).map(({ id }) => id)
  return [...first.map(templateOf), ...all.filter(({ id }) => !first.includes(id))]
}

// ---- its parts -------------------------------------------------------------------------------------------------------------------

const IS = {
  name: { news: 'the name of the newsletter', card: 'who the card is for', resume: 'whose resume it is' }, from: { news: 'who the newsletter is from', card: 'who signs the card' }, 'lead.kicker': 'a word or two over the main story', 'lead.title': 'the headline of the main story', 'lead.body': 'the main story, in a few sentences',
  'facts.value': 'a fact in the box: when, where, whom to ask', 'stories.title': 'the headline of another story', 'stories.body': 'that story, in two or three sentences', 'stories.thing': 'one word for its small drawing: mug, bell, heart', 'dates.day': 'the day of a date to remember: 14', 'dates.month': 'its month', 'dates.what': 'what is on that day',
  ask: 'what is asked of the reader: volunteers, an answer by a day', reach: 'an address, a phone number or a website', reach2: 'one more way to reach them', host: { business: 'the name of the business', any: 'whose page it is' }, title: 'the largest words on the page', line: { business: 'one line for the back: what the work is', any: 'one line under the title' }, day: { certificate: 'the date on it, only one they gave: without it the line stays empty for a pen', any: 'the day' }, time: 'the time', place: { resume: 'the town they live in', any: 'the place' }, address: { business: 'the address', any: 'its address' }, price: 'what it costs', 'what.text': 'one thing people will find there', act: 'what to do next',
  lead: 'the first line: “Join us for”', who: { invite: 'who it is for', cover: 'who is presenting', business: 'the person whose card it is', certificate: 'the name of whoever it is for' }, rsvp: 'how to answer, and by when', 'notes.text': 'one thing guests should know', 'sections.name': 'the name of a group', 'sections.items.name': 'a dish or a service', 'sections.items.more': 'what is in it', 'sections.items.price': 'its price', special: 'today’s special', notes: 'a line at the foot', front: 'the words on the front', inside: 'the words inside',
  role: 'what they do, in their own words', phone: 'a phone number', email: 'an email address', web: 'a website', also: 'one more way to reach them', 'offers.text': 'one of their services, in two or three words', about: 'two or three sentences about them, only what they told', link: 'a website or a profile',
  'jobs.title': 'the title of a job, the newest first', 'jobs.at': 'the employer and the town', 'jobs.when': 'the years', 'jobs.did.text': 'one thing they did there', 'school.what': 'a degree or a training', 'school.at': 'the school and its town', 'school.when': 'its years', 'skills.text': 'one skill', 'languages.text': 'one language', 'more.text': 'a license, a course, a prize or volunteer work',
  why: 'what it is for, in a sentence or two, only what they told', more: 'what else belongs on it: the hours, the class, a number', 'signs.name': 'who signs it: the name under a line that stays empty for the signature', 'signs.role': 'what that person is: Principal, Head of training',
}
/** Every part a family has for words. A list is named by its first place, and says how many there are. */
export function partsOf(family) {
  const walk = (parts, at, key, of) => Object.entries(parts).flatMap(([name, spec]) => {
    const id = at ? `${at}.${name}` : name, plainKey = key ? `${key}.${name}` : name
    if (Array.isArray(spec)) {
      if (spec[2] === 'code') return []
      const is = IS[plainKey], says = typeof is === 'object' ? is[family] ?? is.any : is
      return [{ id, is: `${says}${of ? ` (${of}, up to ${spec[0]} letters)` : ` (up to ${spec[0]} letters)`}`, needed: spec[1] === 'must' && !of && !CAN_WAIT.has(`${family}.${id}`) }]
    }
    return spec.most ? walk(spec.of, `${id}.0`, plainKey, `${of ? `${of}, ` : ''}${id}.0 to ${id}.${spec.most - 1}`) : walk(spec.of, id, plainKey, of)
  })
  return [...walk(FAMILIES[family].parts, '', '', ''), ...(family === 'list' ? [{ id: 'dishes', is: 'a list of dishes or services with their prices: ["Tomato soup 7", "Bread 3"], in place of sections', needed: false }] : [])]
}
// (either of them will do, and neither is worth making one up for)
const CAN_WAIT = new Set(['business.phone', 'resume.phone', 'resume.email'])
const tidy = (text) => String(text).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()
/** How many lines a list of single texts takes ("what", "skills", "jobs.0.did"), or 0 when it is no such list. */
function listOf(family, id) {
  let parts = FAMILIES[family].parts, spec = null
  for (const key of id.split('.')) { if (/^\d+$/.test(key)) { if (!spec?.most || Number(key) >= spec.most) return 0; parts = spec.of; continue } spec = parts && Object.hasOwn(parts, key) ? parts[key] : null; if (!spec) return 0; parts = spec.of }
  return spec?.most && !/\d$/.test(id) && spec.of.text ? spec.most : 0
}
/** parts: { "title": "Open day", "what": ["Clay", "Tea"], "stories.0.title": "…" } → the content they make, and what could not be read. */
export function contentFrom(family, parts = {}) {
  const list = [], unknown = []
  for (const [id, value] of Object.entries(parts)) {
    const lines = (Array.isArray(value) ? value : [value]).map(tidy).filter(Boolean), only = listOf(family, id)
    if (id === 'dishes' && family === 'list') (Array.isArray(value) ? lines : tidy(value).split(/\s*(?:(?<!\d),|,(?!\d)|;)\s*/)).forEach((dish, i) => { const [, name, price] = /^(.+?)\s+(\S*\d\S*)$/u.exec(dish) ?? [null, dish, '']; list.push({ part: `sections.0.items.${i}.name`, text: name }, ...(price ? [{ part: `sections.0.items.${i}.price`, text: price }] : [])) })
    else if (only) lines.slice(0, only).forEach((text, i) => list.push({ part: `${id}.${i}.text`, text }))
    else if (specOf(family, id) && specOf(family, id)[2] !== 'code' && !Array.isArray(value)) { if (lines.length) list.push({ part: id, text: lines[0] }) } else unknown.push(id)
  }
  const content = list.length ? mended({}, family, list) : {}
  // (a story without its text, a date without its day: it can't stand on a page by half)
  const kept = new Set(textsIn(content, family).map(({ part, text }) => `${part.replace(/\.\d+/g, '')} ${text}`)), half = list.filter(({ part, text }) => !kept.has(`${part.replace(/\.\d+/g, '')} ${text.normalize('NFC').replace(/ ?— ?/g, ', ')}`)).map(({ part }) => part)
  return { content, unknown, half }
}

/** Without the parts of their sentence that only say how it should look ("big letters"), as they stand on no page made for them either (asides.mjs). */
function plainly(design) {
  const words = asidesOf(design).filter(({ sort }) => sort === 'taste').reduce((text, { said }) => text.replace(new RegExp(`(^|[.,;:!?()\\n—]|\\s[-–])[ \\t]*${said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s*(?:[.,;:!?()\\n—]|\\s[-–]\\s|$))`, 'u'), (all, mark) => (/[,;—–-]/.test(mark) ? '' : mark)), design.words)
  return words === design.words ? design : { ...design, words, ...(design.turns && { turns: [words] }) }
}

/** A sentence read by the reader the drawn starters have (make/starters.mjs), as this family's parts; a newsletter and a cover take their subject and every fact by rule. */
const READ_AS = { event: 'flyer', invite: 'invitation', post: 'post', list: 'menu', card: 'card' }
function readOf(words, { design, kind, family, now }) {
  const ruled = byRule(design, kind, family)
  const by = family === 'cover' && /,?\s+by\s+(\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*){0,3})\s*\.?$/u.exec(words)
  if (by) Object.assign(ruled, { who: by[1], title: ruled.title.replace(by[0], '').replace(/,$/, '') })
  if (['business', 'resume', 'certificate'].includes(family)) return placedIn(ruled, family, leftOut(textsIn(ruled, family).map((one) => one.text), design))
  if (!READ_AS[family]) return placedIn(ruled, family, leftOut([ruled.title ?? ruled.lead?.title ?? '', ruled.who].filter(Boolean), design))
  // (that reader takes "with our logo" out as a wish. The wishes are out already, so a logo that is left is one of theirs: "a mug with our logo")
  const { parts: said, day } = JSON.parse(JSON.stringify(startersFit(READ_AS[family], dotsKept(words).replace(/logo(?!\p{L})/giu, '$&\u2060'), now).said).replaceAll('\u2060', '')), most = (part, text) => (text && text.length <= (specOf(family, part)?.[0] ?? 0) ? text : null), out = {}
  const put = (part, text) => { if (most(part, text)) out[part] = tidy(text) }, title = most('title' in FAMILIES[family].parts ? 'title' : 'front', said.title), lines = String(said.about ?? '').split(/(?<=[.!?])\s+/).map((line) => line.replace(/\.$/, '')).filter(Boolean)
  // ("Yoga class moved from 5 pm to 6 pm": two hours that are no span, and which of them counts is said by that sentence alone. It stands whole, and nothing beside it is called the day or the hour)
  const change = ['event', 'invite'].includes(family) && tellsChange(words)
  const when = () => { if (!change) { put('day', day?.said ?? said.day); put('time', said.time) } put('place', said.place) }
  if (family === 'event') { put('title', title ?? ruled.title); when(); put('reach', said.reply ?? said.phone); if (lines.length === 1) put('line', lines[0]); else out.what = lines.filter((line) => line.length <= 66).map((text) => ({ text })) }
  if (family === 'invite') {
    // "Wren and Otis are getting married": the names are the large words, and the rest stands under them
    const whole = title ?? ruled.title, capital = "\\p{Lu}[\\p{L}'’-]*(?:(?: und)? \\p{Lu}[\\p{L}'’-]*){0,2}"
    // ("5. Geburtstag von Emil, …, Kletterhalle Nord" and "40. Geburtstag, Jonas, …, Hafenbar": whose day it is, never the hall)
    const theirs = new RegExp(`geburtstag (?:von|für) (${capital})$`, 'u').exec(whole.replace(/G(?=eburtstag)/g, 'g'))?.[1] ?? (!said.to && lines.length === 2 && /geburtstag$/iu.test(whole) && new RegExp(`^${capital}$`, 'u').test(lines[0]) ? lines.shift() : null)
    if (theirs) said.to = theirs
    else if (/\p{L}s \d{1,3}\. geburtstag|geburtstag von /iu.test(whole) && !whole.includes(said.to)) delete said.to
    const rest = said.to && whole.includes(said.to) ? whole.replace(said.to, '').replace(/\s+(?:for|of|with|para|de|pour|für|von)\s*$/i, '').replace(/^['’]s\s+/, '').trim() : null
    if (said.to && rest !== '') put('who', said.to)
    put('title', rest || whole); when(); put('rsvp', said.reply)
    if (lines.length === 1) put('line', lines[0])
  }
  if (family === 'post') { put('title', title ?? ruled.title); if (lines.length) put('line', lines.join('. ')) }
  if (family === 'list') { put('host', said.name ?? said.title); put('reach', said.reply ?? said.phone); if (said.dishes?.length) out.sections = [{ items: said.dishes.map(({ name, price }) => ({ name, ...(price && { price }) })) }] }
  if (family === 'card') { put('front', title); put('name', said.to); put('from', said.from) }
  if (change) return changed({ ...out, title: out.title ?? title ?? ruled.title }, family, words)
  // (what the reader did not place goes where a page of this kind has room for it, or is named)
  return placedIn(out, family, leftOut(textsIn(out, family).map((one) => one.text), design))
}

/** A page that tells of a change: every sentence of theirs as they wrote it, the first one large, and what has no room named. */
function changed({ place, title }, family, words) {
  // (from the headline on: "Flyer: the concert has moved" begins with the concert)
  const from = title ? words.toLowerCase().indexOf(title.toLowerCase()) : -1, colon = /:\s+(?=[^.!?\n:]*$)/.exec(words.slice(0, Math.max(from, 0))), at = colon ? colon.index + colon[0].length : from, before = tidy(words.slice(0, Math.max(at, 0)))
  const [first, ...rest] = sentencesOf(words.slice(Math.max(at, 0))).flatMap((line) => line.split(/,\s+|;\s*|\n+/)).map((line) => tidy(line).replace(/[.]$/, '')).filter(Boolean), room = (part) => specOf(family, part)?.[0] ?? 0
  const own = first && first.length <= room('title') ? first[0].toUpperCase() + first.slice(1) : null, lines = (own ? rest : [first, ...rest]).filter((line) => line && plain(line) !== plain(place ?? ''))
  const what = family === 'event' ? lines.filter((line) => line.length <= 66) : [], line = lines.find((one) => !what.includes(one) && one.length <= room('line')), on = [...what, line]
  return { content: { title: own ?? title, ...(place && { place }), ...(line && { line }), ...(what.length && { what: what.map((text) => ({ text })) }) }, left: [...(unasked(before.replace(/:$/, '')).match(/\p{L}{4,}/u) ? [before] : []), ...lines.filter((one) => !on.includes(one))] }
}

// words that tie a sentence together and say nothing by themselves
const TIES = new Set('with from that this these those have has had will would where when what which there they them their your ours mine about into then than also just very some each every need want would please make making create design called named para como avec pour nous notre votre dans unser unsere unserer unserem eine einen einem einer eines nuestra nuestro sobre desde hasta donde cuando nossa nosso onde quando fuer sind wird werden nicht oder'.split(' '))
// ("an award for", "signed by": how a certificate is asked for, and what its lines are)
const AWARDED = new Set('award awarded certificate certificates diploma signed signature sign signs name names line lines empty blank leave given presented date dated'.split(' '))
/** What they wrote that is neither on the page (on) nor named already: the pieces of their sentences, as they wrote them. */
function unsaid(words, on, named, also = null) {
  const has = plain([on, ...named].join(' ')), out = []
  for (const piece of words.split(/\n+|[.!?;,](?=\s|$)|[，。！？；、]/u).map(tidy).filter(Boolean)) {
    const said = unasked(piece).match(/[\p{L}\p{N}]+/gu)?.filter((word) => word.length > 3 && !TIES.has(word) && !also?.has(word)) ?? []
    // (a word may stand there in another ending)
    if (said.some((word) => !has.includes(word.slice(0, Math.max(4, word.length - 2))))) out.push(piece.length > 90 ? `${piece.slice(0, 89).trimEnd()}…` : piece)
  }
  return out
}

/** The words that can't stand at their part, however small they are set: [{ part, has, most }]. */
export function tooLong(family, parts = {}) {
  return Object.entries(parts).flatMap(([id, value]) => (Array.isArray(value) ? value : [value]).flatMap((text) => {
    const spec = id === 'dishes' ? null : specOf(family, id) ?? (Array.isArray(value) ? specOf(family, `${id}.0.text`) : null), has = tidy(text).length
    return spec && has > spec[0] * 1.3 + 4 ? [{ part: id, has, most: spec[0] }] : []
  }))
}

// ---- one of them, as notes ---------------------------------------------------------------------------------------------------------

/**
 * template: an id. words: a sentence with what goes on it, read by rule. parts: words by their part, over what the sentence says.
 * size: one of its own, else its first, on the paper of their place ('a4'). kind: what was asked for (FAMILY_OF), for its size.
 * logo: reads the logo in their team's brand kit (../team-logo.mjs), asked only when their words wish for it.
 * → { facts, kind, notes, page, record, samples: [what is still to say], left: [theirs that is not on it], say, faults, example }
 */
export async function pageOf({ template: id, words = '', content: given = {}, size = null, kind: asked = null, paper = null, now = new Date(), logo: readLogo = null }) {
  const facts = templateOf(id)
  if (!facts) return null
  const [{ default: template }] = await Promise.all([facts.load(), loadContent()])
  // (a sentence's words are words, as the words sent by part are: no tag of theirs stands on a page)
  const { family } = facts, typed = words.replace(/[<>]/g, '').trim(), held = heldBack({ messages: [typed] }), text = standing(unheld(typed, held)), kind = kindOf(facts, text), name = size && facts.sizes.includes(size) ? size : sizeFirst(facts, asked, paper), at = sizeOf(name), page = { width: at.width, height: at.height, said: saidOf(at) }
  // (words sent by their part are no sentence: a month in one of their stories is not the day of the page)
  const spoken = text || textsIn(given, family).map((one) => one.text).join('\n'), example = !spoken, request = example ? { words: '', turns: [], dates: [], colors: [], avoid: [], quoted: [], known: '', page } : { ...contextOf(kind, spoken, now, page), ...(!text && { dates: [], words: HEADS.map((part) => part.split('.').reduce((at, key) => at?.[key], given)).filter((one) => typeof one === 'string').join('. ') }) }
  // (a whole resume, pasted: read into its parts, in the language and under the headings it has)
  const pasted = family === 'resume' && text ? resumeOf(text) : null, lang = example ? 'en' : pasted?.lang ?? langOf(spoken) ?? 'en'
  // (what they wish of the look is no line of the page: it goes at its own place, and what this page does not do of it is named, as on one made for them)
  const wished = Boolean(text && !pasted), design = wished ? plainly(unwished(request)) : request
  if (pasted) design.pasted = true
  const read = pasted ? { content: pasted.content, left: pasted.left } : text ? readOf(design.words, { design, kind, family, now }) : { content: {}, left: [] }
  const content = { ...read.content, ...given, ...(read.content.lead && { lead: { ...read.content.lead, ...given.lead } }) }
  const scenes = scenesFor(facts, design), scene = scenes[0]?.name ?? null, photo = (facts.needs ?? []).includes('photo'), waits = !example && photoSaysIt(design) ? placeSays(design, lang) : null
  let best = null
  for (const lean of family === 'event' || family === 'invite' ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3]) {
    const filled = complete(content, { design, kind, family, lang, now, lean, spots: facts.spots }), whole = { ...(example ? exampled(filled, { content, family, kind, lean, spots: facts.spots }) : filled), scene, photo }
    if (!whole.thing && THING[id]) whole.thing = thingNamed(THING[id]) ?? THING[id]
    const made = fill(template, whole, { size: sizeFor(facts, page) ?? name })
    for (const sheet of made.pages) sheet.notes = withPlace(sheet.notes, waits, made.c, made.page)
    // (on a page nobody has said anything for, every word is a sample: that is no fault of it)
    const faults = made.pages.flatMap((sheet) => [...(sheet.over ? ['too much for it'] : []), ...checkOf(sheet, made.c, made.page, null, { kind: kind.name, form: whole.form, theirs: whole.theirs })]).filter((fault) => !(example && /samples/.test(fault)))
    if (!best || faults.length < best.faults.length) best = { whole, made, faults }
    if (!faults.length) break
  }
  const { whole, made, faults } = best, sheets = made.pages.map((sheet, i) => ({ sheet, notes: opsOf(sheet.notes, made.page, { name: sheet.side ?? (made.pages.length > 1 ? `Page ${i + 1}` : kind.name) }) }))
  // (words of theirs beside stand-ins of ours: ours are the lighter ones, whatever they stand on)
  if (!example && sheets.some(({ sheet }) => sheet.notes.some((note) => note.sample))) try {
    const { pictureOf, pixelsOf } = await import('../picture.mjs')
    for (const { sheet, notes: ops } of sheets) paled(sheet, ops, made, await pixelsOf(await (await pictureOf(ops, made.page))({ width: 612, hide: sheet.notes.filter((note) => note.words).map(({ id }) => id) })))
  } catch { /* the page stands without it */ }
  const notes = joined(sheets), texts = textsIn(whole, family, { samples: true }), on = plain(inARow(notes.map(({ text, style }) => ({ part: style.design?.part, text })))).replace(/\s+/g, ' '), samples = texts.filter((one) => one.sample)
  const missing = [...new Set([...read.left, ...textsIn(content, family).map((one) => one.text).filter((one) => !on.includes(plain(one).replace(/\s+/g, ' ')))])], pieces = design.only || pasted ? [] : unsaid(design.words, on, missing, family === 'certificate' ? AWARDED : null)
  // (a piece that holds one of the others says it for both)
  const left = withSafety([...missing.filter((one) => !pieces.some((piece) => plain(piece).includes(plain(one)))), ...pieces], notes.map(({ text }) => text).filter((one) => typeof one === 'string'), typed, { gone: Boolean(held?.values.length) }).slice(0, pasted ? undefined : 12)
  const frame = notes.some(({ style }) => style.design?.slot === 'picture' && !style.artwork)
  // (it keeps its own background, whatever they wished; another is one more sentence)
  const wishes = wished ? undone(request, { on: texts.map((one) => one.text).join('\n'), paper: notes[0].style?.backgroundColor ?? null, ground: false, photo, facts, border: borderOf(notes), drawn: drawnOn(notes) }) : null
  // (their team's own logo, when they asked for it and there is one)
  const logo = wishes?.logo && readLogo && teamLogoAsked(request) ? await logoFor(readLogo)([notes]) : null, put = logo?.pages[0]
  return {
    facts, kind, notes: put || notes, page: at, left, faults, example, samples: [...new Set(samples.map(({ asks }) => asks).filter(Boolean))],
    say: example ? `${EXAMPLE_SAYS}${frame ? ` ${FRAME_SAYS}` : ''}` : [safetyDoubt(texts.filter((one) => !one.sample).map((one) => one.text), typed, lang), replyOf({ wishes: logo ? { ...wishes, logo: false, team: { name: logo.name, on: Boolean(put) } } : wishes, samples, kind, family, lang, frame, asksPhoto: waits ? { of: photoOf(design) } : null })].filter(Boolean).join(' '),
    record: { template: id, scene, content: whole, lang, by: pasted ? 'pasted' : 'them', kind: kind.id, family, theme: null, photo, page: { ...page, x: 0, y: 0 }, arrangement: made.pages.map((sheet) => sheet.name), prints: printOf(notes), now: now.toISOString(), words: spoken, ...(example && { example: true }) },
  }
}
/** What is said of a page with their words on it: what has no place first; that all of them are there only when they are. */
export const toldOf = ({ say, left }) => [left.length ? `I had no room for: ${left.join('; ')}.` : '', say || (left.length ? '' : ALL_THERE)].filter(Boolean).join(' ')
export const EXAMPLE_SAYS = 'The words on it are samples: each says what goes there. Press one and type, or tell me what the page is for.'
const FRAME_SAYS = 'The empty frame is for your photo.'

/** A page at its place on a slate, as the plans that put it there. */
export function putOn({ facts, notes, record }, { x, y, id }) {
  const plans = inPlans(oneDesign(placed(notes, { x, y, id }))).map((operations) => ({ message: `Added ${facts.name}`, operations }))
  return { plans, open: id, pages: plans.flatMap(({ operations }) => operations).filter((op) => op.style?.page).map((op) => ({ id: op.ids[0], name: op.style.page.name })), record: { ...record, page: { ...record.page, x, y, id } } }
}
