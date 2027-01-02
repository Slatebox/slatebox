// From the words that are certain to a page with nothing empty on it: what a reader needs and nobody gave is a stand-in
// (samples.mjs), what may be missing leaves whole, and what code knows by itself (the month at the top, the labels) is written
// here. With no agent at all the words come from the request by rule. Pure.
import { asidesOf } from '../asides.mjs'
import { askFirst, familyOf, plain, quietAsk } from './kinds.mjs'
import { ABOUT, actLabel, factLabel, groupIn, headingsIn, inBrackets, labelsIn, sample } from './samples.mjs'
import { LIKELY, matchOf } from '../things/match.mjs'
import { AMOUNT, COMMA, ENDS, SPACED, STOP } from './marks.mjs'
import { byHand, saysByHand, signOf } from './said.mjs'
import { thingNamed } from './guard.mjs'
import { namesIn, strangers, tokensOf } from '../words.mjs'
import { askedThing, namedThing } from './choose.mjs'
import { exactIn } from '../../exec/design-words.mjs'
import { BLANK, awardOf, headingOf, isHeading, leadOf } from './award.mjs'
import { subjectIn, withoutOpening } from './opening.mjs'
import { POINTS, WHERE, matterFor, namesMatter } from './gathered.mjs'
import { daysIn } from '../../../imports/api/common/make/days.mjs'
import { TIME_IS, WHEN_IS, aboutIn, cardOf, issueIn, namesPaper, placeNamed, placeStands, saysOf, surely } from './sure.mjs'
import { isSought } from './photo.mjs'
import { MONEY, onePrice, setNameIn } from './one-price.mjs'

const given = (value) => typeof value === 'string' && value.length > 0
// lessons, a repair, a walk for somebody's dog: offered week after week, and nobody comes to it on a day
const WEEKLY = /\b(?:lessons?|tutor(?:ing|s)?|classes|coaching|services?|repairs?|cleaning|cleaner|walking|walker|sitting|sitter|grooming|shoveling|mowing|care|therapy|massage|for (?:hire|rent)|clases|taller mecanico|limpieza|reparacion\w*|servicios?|aulas?|limpeza|reparos?|servicos?|cours|menage|reparations?|services?|unterricht|nachhilfe|reinigung|reparatur\w*|kurse?)\b/
// (a yoga studio has a teacher and classes, and is no school)
const SCHOOL = /\b(?:schools?|pta|pto|kindergarten|escuela|colegio|escola|ecole|schule|kita)\b/, STUDIO = /\b(?:studio|gym|dojo|estudio|gimnasio|academia|salon|shop|store)\b/
const THERE = /\b(?:at|to|in) the (?!(?:music|beat|season|year|holidays?|spring|summer|fall|autumn|winter|new|morning|afternoon|evening|rescue|top|end)\b)[a-z]{3,}|\b(?:en|al|a la) (?:el |la )?(?:parque|museo|acuario|biblioteca|iglesia|playa|escuela|zoologico)\b|\b(?:au|a la|im|in den|ins|zum|no|ao) (?:parc|musee|plage|zoo|park|museum|parque|museu)\b/
/** Whether people come to it on a day: the agent's word for what kind of matter it is, unless theirs are plain. */
function comesTo(content, words, kind) {
  if (NO_DAY.has(kind.id)) return false
  if (['day', 'time'].some((part) => given(content[part]))) return true
  if (WEEKLY.test(words)) return false
  return content.occasion ? content.occasion === 'day' : true
}
// A birth, a move and a diploma are told; an hour, a place and an answer are asked for only where people are to come as well.
const TOLD = { 'birth-announcement': [], 'graduation-announcement': [], 'moving-announcement': [['place', 'reach']] }
const GATHERS = /\b(?:party|open house|reception|shower|ceremony|celebrat\w+|join us|come (?:by|to|and|see)|rsvp|reply|dinner|lunch|brunch|barbecue|bbq|cookout|housewarming|fiesta|festa|fete|reuni[ao]o?n?|cena|jantar|diner|feier|confirma\w*|einladung)\b/
const pick = (row, lang) => row[lang] ?? row.en
const shown = (text, asks = null) => ({ text, sample: true, asks })
const MAY_LEAVE = { event: ['line', 'act'], invite: ['line', 'lead'], post: ['line', 'act'], list: ['line'], cover: ['line'], business: ['line'], program: ['line'], week: ['line'], voucher: ['more'] }
// a template's own drawings go by names of their own: a mitten is its "mittens"
const ALIAS = { notes: ['note', 'piano', 'guitar', 'microphone', 'trumpet', 'drum'], pot: ['pan', 'bowl', 'plate', 'spoon', 'bread'], hands: ['heart'], books: ['book', 'books', 'shelf'], candle: ['candle', 'candles'], mittens: ['mitten', 'snowflake', 'coat', 'boot'], flag: ['flag', 'bunting', 'medal', 'trophy'] }
export const spotOf = (thing, spots) => (spots.includes(thing) ? thing : spots.find((name) => ALIAS[name]?.includes(thing)) ?? thing)
/** How many stand-ins a page may have at the most: a page of few words is not a form to fill in. */
const FEW = 4
/** Where a clapper board belongs: at a film, and on no stage. */
const FILMS = /\b(?:movies?|films?\w*|videos?|cinema|screenings?|pelicula\w*|cine)\b/

const storyThing = (story) => { const { thing, sure } = matchOf({ words: `${story.title}. ${story.body}` }, thingNamed(story.thing)); return sure >= LIKELY ? thing : 'heart' }

// ("Soup and salad" over soup and salad is no heading, and one part without its heading stands under the one before it: a short list
// goes without the headings that are ours, a longer one begins with what has none. A heading of theirs stays)
const headed = (sections, words) => {
  const own = sections.map((section) => { const name = given(section.name) ? plain(section.name) : ''; return name && section.items.length > 1 && section.items.every((one) => given(one.name) && name.includes(plain(one.name))) ? { ...section, name: null } : section })
  const bare = own.filter(({ name }) => !name), named = own.filter(({ name }) => name)
  if (!bare.length || !named.length) return own.length > 1 && !named.length ? [{ ...own[0], items: own.flatMap(({ items }) => items) }] : own
  const items = own.flatMap((section) => section.items)
  return items.length <= 8 && !named.some(({ name }) => ` ${words.replace(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${plain(given(name) ? name : '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `)) ? [{ ...own[0], name: null, items }] : [...bare, ...named]
}
const MONTH_ONLY = (text) => { const left = plain(text).split(' ').filter((word) => monthSaid(word) == null && !/^(?:in|this|next|coming|early|late|mid|\d{4})$/.test(word)); return !left.length && monthSaid(plain(text)) != null }

// what may be a day, an hour or a place in the request: without any of it nobody said one
const MAY_SAY = { day: /\d|day|week|month|night|tomorrow|morning|evening|afternoon/i, time: /\d ?(?:[ap]\.?m|to|-|–|:|o'?clock)|\d{1,2}(?=\s*(?:[.,;]|$))|\b(?:at|from|until|till) \d|noon|midnight|morning|evening|afternoon|night|sun(?:rise|set|down)|dawn|dusk|after|before/i, place: /\b(?:at|in|on|near|by|outside|behind|room|street|where|place)\b|\d+ \p{Lu}/iu }

/**
 * content (guard.mjs, checked) → what fill() takes, whole. known: { design, kind, family, lang, now }.
 * lean: 0 all the stand-ins the family asks for, 1 the ones it can't do without, 2 none that can leave, 3 without the lines a
 * writer adds to a page that already has enough to say, 4 and 5 with fewer of its short lines (the reply says which are not on it).
 */
export function complete(all, { design, kind, family, lang, now, lean = 0, spots = [], first = true, oneprice = false }) {
  const content = lean > 2 && MAY_LEAVE[family] ? Object.fromEntries(Object.entries(all).filter(([key, text]) => !MAY_LEAVE[family].includes(key) || (lean === 3 && typeof text === 'string' && !strangers(text, design).length)).map(([key, value]) => [key, lean > 3 && Array.isArray(value) ? value.slice(0, lean > 4 ? 3 : 6) : value])) : all
  const words = plain(`${design.words}\n${design.known ?? ''}`), found = groupIn(words), group = found !== 'school' || SCHOOL.test(words) ? found : STUDIO.test(words) ? 'shop' : family === 'news' || /\bteachers?\b/.test(words) ? found : null, s = (name, more) => sample(name, lang, { group, ...more })
  // (nothing sure is no picture: a page that needs none is better than one with a wrong one)
  // (the name of whoever a certificate is for is no thing: Daisy Moon gets no flower for it. And who reads best gets a book)
  const awarded = family === 'certificate' && given(content.who) ? { ...design, words: String(design.words).split(content.who).join(' ') } : design
  const match = matchOf(awarded, thingNamed(content.thing)), drawn = match.sure >= LIKELY ? match.thing : family === 'certificate' && READS.test(words) ? 'book' : null, thing = drawn === 'tree' && /\b(?:christmas|xmas|navidad|natal|noel|weihnacht\w*)\b/.test(words) ? 'pine' : drawn === 'clapper' && !FILMS.test(words) ? 'ticket' : drawn
  const over = content.tongue ?? lang, base = { labels: labelsIn(over), lang, thing, quiet: quietAsk(design), photo: false }
  const out = { ...base, ...content, thing }
  if (family === 'news') {
    // (a month nobody named as the issue's is none: "June 3" is the meeting's, and today's calendar is not theirs)
    out.issue = given(content.issue) ? content.issue : issueIn(design.words) ?? s('issue')
    out.from = given(content.from) ? content.from : s('host')
    // (a PTA writes for the whole school, a teacher for one class)
    out.name ??= NEWS[group === 'school' && !/\b(?:class\w*|grade|kindergarten|teacher|clase|turma|classe|klasse|kita)\b/.test(words) ? 'schoolwide' : group]?.[lang] ?? NEWS.any[lang] ?? NEWS.any.en
    out.lead = { kicker: null, title: subjectOf(design, kind), ...content.lead }
    // (they said what kind of paper and not one thing that is in it: every story says what goes there, never news of ours)
    const bare = askFirst(design.words) && !given(content.lead?.title), others = pick(OTHERS, lang)
    if (bare) out.lead.title = s('headline')
    if (!given(out.lead.body)) out.lead.body = { text: pick(ABOUT, lang), sample: true, asks: pick(STORY, lang) }
    const known = [content.reach2, content.reach].filter(given).flatMap((text) => exactIn(text).found).find((one) => one.kind === 'email' || one.kind === 'phone')
    const facts = (content.facts ?? []).map(({ about, value }) => ({ about, label: factLabel(about, over), value }))
    const asks = facts.find(({ about }) => about === 'ask' || about === 'join')
    // (whom to write to stands in the band already: not in the box and at the foot as well)
    const banded = Boolean(known && given(content.ask) && content.ask.includes(known.said))
    // ("Volunteers" under "Sign up" says who and not where)
    if (known && asks && !banded && given(asks.value) && asks.value.length <= 24 && !/[\d@]/.test(asks.value)) asks.value = `${asks.value}: ${known.said}`
    else if (known && facts.length && facts.length < 4 && !asks && !banded) facts.push({ about: 'ask', label: factLabel('ask', over), value: known.said })
    // (the box asks for a day and a place only where people come to it on a day. A roof that was mended has no box at all)
    // (the day that stands in the story is no day to ask for)
    const comes = comesTo(content, words, kind), told = [...new Set(daysIn([out.lead.title, out.lead.body].filter(given).join('. ')).map(({ said }) => said))], day = told.length === 1 ? told[0] : null
    // ("Field trip to the aquarium" says where)
    const there = given(out.lead.title) && THERE.test(plain(out.lead.title))
    // ("January" beside "January sledding" says no day yet: that is still to come)
    const month = facts.findIndex(({ about, value }) => about === 'when' && given(value) && MONTH_ONLY(value) && plain(out.lead.title && given(out.lead.title) ? out.lead.title : '').includes(plain(value).split(' ').find((word) => monthSaid(word) != null) ?? '\n'))
    if (comes && month >= 0) facts.splice(month, 1)
    if (comes) for (const about of there ? ['when'] : ['when', 'where']) if (!facts.some((one) => one.about === about) && (lean < 3 || (about === 'when' && day))) facts.push({ about, label: factLabel(about, over), value: about === 'when' && day ? day[0].toUpperCase() + day.slice(1) : s(about) })
    // (nobody comes, and the story says the day: a box for that one line says it twice)
    if (!comes && facts.length === 1 && facts[0].about === 'when' && told.length) facts.length = 0
    out.facts = facts.sort((a, b) => ORDER.indexOf(a.about) - ORDER.indexOf(b.about)).slice(0, 4)
    out.ask = given(content.ask) ? content.ask : null
    const waiting = bare && lean < 3 ? ['second', 'third'].map((name) => ({ title: s(name, { asks: others }), body: s('small', { asks: others }), thing: null })) : []
    out.sampleList = waiting.length > 0
    out.stories = content.stories?.length ? content.stories.map((story) => ({ ...story, thing: storyThing(story) })) : waiting.map((story) => ({ ...story, thing: 'heart' }))
    // (two pictures of one thing on a page say that nobody chose them)
    // (nor may two that have one drawing between them stand side by side, a coat and a mitten)
    const seen = new Set([thing]), shown = new Set(), other = ['heart', 'flowers', 'sprig', 'star', 'cup', 'leaves', 'book', 'basket', 'candle'].filter((one) => !out.stories.some((story) => story.thing === one))
    for (const story of out.stories) { story.spot = null; const taken = (one) => seen.has(one) || shown.has(spotOf(one, spots)); if (taken(story.thing)) { const at = other.findIndex((one) => !taken(one)); if (at >= 0) [story.thing] = other.splice(at, 1) } seen.add(story.thing); story.spot = spotOf(story.thing, spots); shown.add(story.spot) }
    // (a date the slate has only a part of so far, its day typed over "00", say: the rest of it waits as it did)
    out.dates = (content.dates ?? []).map((date) => ({ day: date.day ?? s('day0'), month: date.month ?? s('month0'), what: date.what ?? s('date') }))
    // (one day that stands in the box already is no list of dates, and nobody is asked for three)
    if (out.dates.length === 1 && facts.some(({ about, value }) => about === 'when' && given(value))) out.dates = []
    // ("Feb 20 to 22" in the box is not two days of a list)
    const span = facts.find(({ about }) => about === 'when')?.value
    if (given(span) && out.dates.length && new Set(out.dates.map(({ what }) => plain(given(what) ? what : ''))).size === 1 && out.dates.some(({ day }) => given(day)) && out.dates.every(({ day }) => !given(day) || new RegExp(`(?<!\\d)${Number.parseInt(day, 10)}(?!\\d)`).test(span))) out.dates = []
    // (one way to reach them is enough, and two are never asked for)
    out.reach = given(content.reach) ? content.reach : given(content.reach2) || known ? null : s('reach')
    out.reach2 = given(content.reach2) && !(banded && plain(content.reach2) === plain(known.said)) ? content.reach2 : null
    return out
  }
  if (family === 'list') {
    // (a dinner at home has no name of a place over it: the day they cook for is its name)
    const feast = given(content.host) ? null : feastOf(content, design, kind)
    if (feast === content.line) out.line = null
    out.host = given(content.host) ? content.host : feast ?? s('host', { group: ['church', 'school', 'club'].includes(group) ? group : 'shop' })
    const item = SERVICE.has(kind.id) ? 'service' : 'item'
    out.sections = headed((content.sections ?? []).map((section) => ({ ...section, items: section.items.map((one) => ({ ...one })) })), words)
    const priced = out.sections.length > 0
    // (nothing named at all: what such a place usually has, set lighter, for them to type over)
    // (only over a price of 0.00: that is what tells a dish of ours from one they kept, imports/api/common/design/samples.mjs)
    const free = /\bno prices?\b|sin precios|sem precos|sans prix|ohne preise/.test(words), examples = !priced && !free && content.examples?.length ? content.examples : null, cost = () => (free ? null : s('cost')), theirs = s(item).asks
    if (examples) out.sections = examples.slice(0, lean > 1 ? 1 : 2).map(({ name, items }) => ({ name: name && shown(name), items: items.slice(0, lean ? 3 : 4).map((text) => ({ name: shown(text, theirs), more: null, price: cost() })) }))
    else if (!priced) out.sections = ([[4, 3], [3, 2]][lean] ?? [3]).map((length) => ({ name: null, items: Array.from({ length }, () => ({ name: s(item), more: null, price: cost() })) }))
    out.sampleList = !priced
    // ("Menú del día ... 13 €": what was asked for, and the one price that counts, on one line under the name. Later it stands as they left it)
    out.oneprice = first ? priced && setPrice(out, design, given(content.host)) : oneprice && onePrice(out.line)
    out.reach = given(content.reach) ? content.reach : lean || priced ? null : s('reach')
    return out
  }
  if (family === 'business') {
    // whose it is, or what they do: a shop's card needs no person on it, and nobody is asked for a name twice
    // ("carte de visite" is the card's own name: bare.mjs)
    const trade = design.ready?.by === 'bare' ? null : tradeOf(design, kind), any = ['phone', 'email', 'web', 'address', 'also'].some((key) => given(content[key]))
    out.host = given(content.host) ? content.host : null
    out.role = given(content.role) ? content.role : out.host ? null : trade && !(given(content.who) && plain(trade).includes(plain(content.who))) ? trade : s('trade')
    out.who = given(content.who) ? content.who : out.host ? null : s('from')
    out.phone = given(content.phone) ? content.phone : any ? null : s('phone')
    out.email = given(content.email) ? content.email : any || lean ? null : s('email')
    for (const key of ['web', 'address', 'also', 'line']) out[key] ??= null
    out.offers = content.offers ?? []
    return out
  }
  if (family === 'certificate') {
    // (a line to sign on is always there and always empty; the date's line is empty until they say the day)
    const signs = (content.signs ?? []).filter((one) => given(one.name) || given(one.role)).slice(0, 2)
    out.title = given(content.title) ? content.title : headingOf(design.words, lang)
    // ("Certificate of beekeeping course": the course is what it is for, and completing it is what the paper is called)
    const course = lang === 'en' ? /^certificate (?:of|in|for) (?:an? |the )?(.+ (?:course|training|class|workshop|program|lessons))$/i.exec(out.title)?.[1] : null
    // (with a reason of its own beside it: only when that says the course once more)
    if (course && (!given(content.why) || plain(content.why).includes(plain(course)))) out.title = headingOf(design.words, lang)
    out.lead = leadOf(`${design.words} ${out.title}`, lang)
    out.blank = !given(content.who) && BLANK.test(design.words)
    out.who = given(content.who) ? content.who : out.blank ? null : inBrackets(s('who'))
    // ("Reader of the Month" says what for; "Certificate of Achievement" does not)
    out.why = given(content.why) ? content.why : course ? course[0].toUpperCase() + course.slice(1) : lean || out.blank || (given(content.title) && !isHeading(content.title) && plain(content.title).split(' ').length > 2) ? null : inBrackets(s('reason'))
    // (it is handed out on paper: what is ours stands in brackets, so that nobody takes it for a word of the page)
    out.host = given(content.host) ? content.host : lean > 1 ? null : inBrackets(s('host'))
    out.signs = signs.map(({ name, role }) => ({ name: name || null, role: role || null }))
    for (const key of ['more', 'day']) out[key] ??= null
    return out
  }
  if (family === 'program') {
    // (what is played, by whom and who takes part is theirs alone: with nothing named, four lines that say what goes there)
    const sections = (content.sections ?? []).map((one) => ({ ...one, items: (one.items ?? []).filter((item) => given(item.name)) })).filter((one) => one.items.length || given(one.name))
    out.title = given(content.title) ? content.title : shortTitle(design, kind)
    out.sections = sections.some((one) => one.items.length) ? sections : [{ name: null, items: (kind.id === 'event-agenda' ? ['slot1', 'slot2', 'slot3', 'slot4'].map((name) => ({ time: s('slotTime'), name: s(name) })) : ['piece1', 'piece2', 'piece3', 'piece4'].map((name) => ({ name: s(name) }))) }]
    for (const part of ['host', 'day', 'time', 'place']) out[part] = given(content[part]) ? content[part] : lean > 1 && part !== 'day' ? null : s(part)
    out.people = (content.people ?? []).filter((one) => given(one.names))
    for (const key of ['line', 'address', 'words', 'thanks', 'notes', 'reach']) out[key] ??= null
    return out
  }
  if (family === 'voucher') {
    // (what is written at the till is a line with its label: whom it is for, from whom, until when, its number. One made at home has no number)
    const home = !given(content.host) && (AT_HOME.test(words) || (given(content.from) && !SHOP.test(words)))
    // ("For the best mom" over it is whom it is for, and stands on that line; what it is worth is not its name as well)
    const whom = given(content.title) && !given(content.to) ? FOR_WHOM.exec(content.title)?.[1] : null, same = given(content.title) && given(content.worth) && plain(content.title).includes(plain(content.worth))
    // ("6 months" is how long, not until when: the line says so, and says it once)
    // ("expires after a year" and "caducan al año" say how long as well)
    const ends = given(content.until) ? content.until.replace(ENDS_BY, '') : null, until = ends ? (ends === content.until ? ends : ends.replace(/^(?:after|in|within|en|a los|tras|dentro de|em|ap[oó]s|nach|après|au bout d[e'’])\s*/iu, '').replace(/^(?:al|ao) (?=a[nñ]o\b|m[eê]s\b)/iu, (al) => (/^ao/i.test(al) ? 'um ' : 'un ')).replace(/^on /i, '')).replace(VALID, '').trim() || content.until : null, long = until && LASTS.test(plain(until))
    const own = { ...content, ...(whom && { to: begun(whom, MY_BEST) }), ...(until && { until: begun(until, THE_END) }) }, line = (id) => ({ id, label: id === 'until' && long ? out.labels.lasts : out.labels[id], value: given(own[id]) ? own[id] : null })
    out.title = given(content.title) && !whom && !same ? content.title : out.labels.voucher
    // (the amount they write in by hand is an empty line at its place, with the sign of their money)
    const pen = content.worth?.pen ? content.worth : byHand(words).worth ? { text: '', pen: true, sign: signOf(design.words), label: out.labels.amount } : null
    out.worth = given(content.worth) ? content.worth : pen ?? s('worth')
    if (out.worth.pen) out.byHand = [s('worth')]
    out.host = given(content.host) ? content.host : home || lean > 1 ? null : s('host')
    if (until) out.until = own.until
    if (whom) out.to = own.to
    out.lines = ['to', 'from', 'until', 'number'].filter((id) => given(own[id]) || ['to', 'from'].includes(id) || !home).map(line)
    // (until when it holds is a promise: the line stays open and the reply says so)
    if (!home && !given(content.until)) out.unsaid = [s('until')]
    // (that they write the amount in is said to us)
    for (const key of ['more', 'notes', 'reach']) out[key] = given(content[key]) && !saysByHand(content[key]) ? content[key] : null
    return out
  }
  if (family === 'week') {
    // (a day stands there because they named it; one they said is free says so. Nothing named yet: three days that say what goes there)
    // (what stands at an hour and has no name yet says so; so does a thing without its hour, where others have one or they said it is to come)
    const told = (content.days ?? []).filter((one) => given(one.day)), all = told.flatMap(({ items }) => items ?? []), hours = all.some(({ time }) => given(time)), names = all.some(({ name }) => given(name)), open = !names && hours && OPENING.test(words), hand = byHand(words), later = LATER.test(words) || hand.times || hand.all || all.some(({ time }) => time?.pen), late = hours || later, pen = { text: '', pen: true }
    const days = told.map((one) => ({ ...one, more: one.more ?? null, items: (one.items ?? []).filter((item) => given(item.name) || given(item.time)).map((item) => ({ ...item, name: given(item.name) ? item.name : open ? out.labels.open : s('group1'), time: given(item.time) ? item.time : later ? pen : late ? s('slotTime') : null })) }))
    // (days they named and nothing of what is on: the days stay, and each says what is still to come. One they said more of is as they said)
    if (days.length && !days.some(({ items }) => items.length)) for (const one of days) if (!given(one.more)) one.items = hand.all ? Array.from({ length: days.length > 4 ? 3 : 4 }, () => ({ time: null, name: { ...pen, full: true } })) : [{ time: later ? pen : s('slotTime'), name: s('group1') }]
    // (a week to print and fill in says nothing of ours, not even whose it is)
    const bare = hand.all && !names
    if (later && all.length) out.byHand = [s('time')]
    if (names && !late) out.unsaid = [s('slotTime')]
    // ("Blank week plan to fill in" is what they ask for, "Week plan" what stands over it)
    const filled = hand.all && given(content.title) ? content.title.replace(/^(?:blank|empty|leere[rsn]?|blanko)\s+/iu, '').replace(/\s+(?:zum (?:selbst )?(?:ausfüllen|eintragen)|to (?:fill|write) (?:in|on|out)|(?:para|a|à) (?:rellenar|completar|preencher|remplir|compléter)|en blanco|em branco|vierge|vac[ií]o|vazio)$/iu, '') : null
    out.title = filled ? filled[0].toUpperCase() + filled.slice(1) : given(content.title) ? content.title : shortTitle(design, kind)
    // (a week to fill in has its seven days, and lines)
    out.days = days.some((one) => one.items.length || given(one.more)) ? days : hand.all ? Array.from({ length: 7 }, (_, i) => { const day = new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(lang, { weekday: 'long', timeZone: 'UTC' }); return { day: day[0].toUpperCase() + day.slice(1), more: null, items: Array.from({ length: 3 }, () => ({ time: null, name: { ...pen, full: true } })) } }) : ['weekday1', 'weekday2', 'weekday3'].map((day, i) => ({ day: s(day), more: null, items: (i ? ['group1'] : ['group1', 'group2']).map((name) => ({ time: s('slotTime'), name: s(name) })) }))
    out.host = given(content.host) ? content.host : lean > 1 || bare ? null : s('host')
    for (const key of ['line', 'when', 'place', 'notes', 'reach']) out[key] ??= null
    return out
  }
  if (family === 'resume') {
    const jobs = content.jobs ?? [], school = content.school ?? [], skills = content.skills ?? [], trade = tradeOf(design, kind), any = given(content.phone) || given(content.email)
    // (a resume they pasted: what it does not say is not on the page, and no words of ours stand beside theirs. Only a name is asked for)
    const theirs = Boolean(design.pasted)
    if (theirs) Object.assign(out, { theirs: true, goesOn: GOES_ON[lang] ?? GOES_ON.en })
    out.headings = { ...headingsIn(lang), ...(theirs && content.headings) }
    out.name = given(content.name) ? content.name : s('from')
    out.role = given(content.role) ? content.role : jobs.length || theirs ? null : trade ?? s('trade')
    out.phone = given(content.phone) ? content.phone : any || theirs ? null : s('phone')
    out.email = given(content.email) ? content.email : any || theirs ? null : s('email')
    out.place = given(content.place) ? content.place : any || lean || theirs ? null : s('town')
    out.link ??= null
    // (nobody has told anything of their work yet: the page is a form, and says of each thing once what goes there)
    out.form = !theirs && !jobs.length && !school.length && !given(content.about) && !skills.length
    out.about = given(content.about) ? content.about : out.form && lean < 3 ? s('you') : null
    const row = (many, one) => Array.from({ length: many }, one)
    // (who has told a page of it already gets no stand-ins between their own words: it can be sent as it is)
    const told = theirs || (given(content.about) ? 2 : 0) + jobs.reduce((n, job) => n + 2 + (job.did?.length ?? 0), 0) + [school, skills, content.languages, content.more].reduce((n, some) => n + (some?.length ?? 0), 0) > 8
    // (two jobs and a language are a beginning: the page shows where the rest of it goes, and is held to be a form, check.mjs)
    out.begun = !out.form && !told && lean < 2
    if (out.begun && !lean) out.about ??= s('you')
    out.jobs = jobs.length ? jobs.map((job) => ({ title: job.title ?? (job.at || theirs ? null : s('job')), at: job.at ?? null, when: job.when ?? (lean < 2 && !theirs ? s('years') : null), did: job.did?.length ? job.did : out.begun && !lean && jobs.length < 4 ? [{ text: s('duty') }] : [] })) : (lean > 2 || theirs) && !out.form ? [] : row(out.form && !lean ? 2 : 1, () => ({ title: s('job'), at: s('employer'), when: s('years'), did: row(out.form ? 2 : 1, () => ({ text: s('duty') })) }))
    out.school = school.length ? school.map((one) => ({ what: one.what ?? null, at: one.at ?? null, when: one.when ?? null })) : (told || lean > 1) && !out.form ? [] : [{ what: s('degree'), at: s('school'), when: s('years') }]
    out.skills = skills.length ? skills : out.form ? row(lean > 1 ? 3 : 4, () => ({ text: s('skill') })) : told || lean ? [] : row(3, () => ({ text: s('skill') }))
    out.languages = content.languages ?? []
    out.more = content.more ?? []
    return out
  }
  // a page of few words: the stand-ins a reader misses most, four at most, never the title
  const want = { event: [['day', 'day'], ['place', 'place'], ['time', 'time'], ['reach', 'reach'], ['host', 'host']], invite: [...(PERSON.has(kind.id) || !given(out.title) ? [['who', 'who']] : []), ['day', 'day'], ['place', 'place'], ['time', 'time'], ['rsvp', 'rsvp']], post: [['host', 'host']], cover: [['who', 'presenter']], card: [['from', 'from']] }[family] ?? []
  const news = family === 'invite' && TOLD[kind.id] && !given(content.time) && !given(content.rsvp) && !GATHERS.test(words) ? TOLD[kind.id] : null
  if (news) want.splice(want.findIndex(([part]) => part === 'day'), Infinity, ...news)
  // what a flyer is about has a day only when people come to it
  const comes = family !== 'event' || (comesTo(content, words, kind) && !isSought(design))
  // (a saying for the wall is the saying: nobody comes to it, and nothing is asked for)
  const saying = family === 'event' && given(out.title) && (design.quoted ?? []).some((one) => plain(String(one?.said ?? one)) === plain(out.title)) && !['day', 'time', 'place', 'address', 'price', 'reach'].some((part) => given(out[part])) && !content.what?.length
  if (saying) { out.act = null; out.line = null }
  let count = 0, titled = false, saves = false
  if (family === 'event' && given(out.host) && out.host === out.place) out.host = null
  // ("77 Quail Run Rd, Bend" is the place when the place has no name)
  if (['event', 'invite'].includes(family) && given(out.address) && !given(out.place)) { out.place = out.address; out.address = null }
  if (family === 'invite') {
    saves = kind.id === 'save-the-date'
    if (!given(out.title)) out.title = saves ? SAVE[lang] ?? SAVE.en : given(out.who) && plain(subjectOf(design, kind)).includes(plain(out.who)) ? out.who : subjectOf(design, kind)
    // (the title that says who it is for needs no second line for it; a save-the-date has no hour yet and asks for no answer)
    if (out.title === out.who) out.who = null
    titled = namesIn(design.words).some((name) => out.title.includes(name))
  }
  // (two facts are a finished message: "Friday at 7, Hollis Hall" is a page to hang up, and a line of ours on it is one they have to take
  // off first. What a reader will miss is told beside it instead, `unsaid`)
  // (what there is and whose page it is count as well, but never by themselves: "coats 40% off, until Sunday" is a sale)
  const more = family === 'event' ? Number((content.what ?? []).some(({ text }) => text && !strangers(text, design).length)) + Number(given(content.host) && given(out.day)) : 0
  // ("This year's picnic will take place at Lakeview Park on June 6 at noon" stands on it: it asks for no day, no hour and no place)
  // ("Tell Mrs. Ortiz at the front desk by January 15" where a phone goes says it as well)
  const page = [out.title, out.line, TIME_IS.test(out.day) ? out.day : '', out.act, out.reach, out.rsvp, ...(content.what ?? []), ...(content.notes ?? [])].map((one) => (typeof one === 'string' ? one : one?.sample ? '' : one?.text ?? '')).join('\n'), says = saysOf(page)
  const told = { post: (content.facts ?? []).length + given(content.line) > 0, cover: given(out.host) || given(out.day), card: true }[family] ?? ['day', 'time', 'place', 'reach', 'price', 'rsvp'].filter((part) => given(out[part]) || (part !== 'reach' && says.has(part))).length + more > 1
  const unsaid = []
  for (const [part, name] of want) {
    if (given(out[part])) continue
    const needed = comes || !['day', 'time', 'place'].includes(part)
    // (whoever knows the day and the place can come: whose page it is and a phone are theirs to add, not a form to fill in)
    const enough = saying ? true : part === 'who' ? titled : saves && (part === 'time' || part === 'rsvp') ? true : part === 'host' ? given(out.reach) || (family === 'event' && given(out.place)) || kind.id === 'quote-post' : part === 'reach' ? comes && given(out.place) : part === 'time' && lean > 1
    out[part] = needed && !enough && !told && !says.has(part) && count < FEW - lean ? s(name) : null
    if (out[part]) count += 1
    else if ((told || says.has(part)) && needed && !enough && ['day', 'time', 'place'].includes(part)) unsaid.push({ ...s(name), part, said: says.has(part) || (part === 'place' && (placeNamed(design.words, page) || (design.ruled && placeStands(page)))), never: lang === 'en' && !MAY_SAY[part].test(design.words) })
  }
  if (unsaid.length) out.unsaid = unsaid
  // (who gives lessons is asked for a phone, never for a street)
  if (family === 'event' && !comes && out.reach?.sample) out.reach = s('phone')
  if (family === 'event') out.labels = { ...out.labels, act: actLabel(kind.id, over) }
  if (family === 'event' && given(out.price) && /\breward\b|recompensa|récompense|finderlohn|belohnung/i.test(out.price)) out.labels = { ...out.labels, price: REWARD[lang] ?? REWARD.en }
  // (a cat is missing since January 8, it does not take place on it)
  if (kind.id === 'lost-pet-flyer' && (isSought(design) || !design.words) && given(out.day) && !/since|desde|depuis|seit|found|encontr|trouv|gefunden/i.test(`${out.day} ${out.title ?? ''}`)) out.labels = { ...out.labels, day: SINCE[lang] ?? SINCE.en }
  // (where it was seen is no place to come to)
  if (kind.id === 'lost-pet-flyer') {
    if (given(out.place) && SEEN[lang] && /last seen|visto|vista|vue?\b|gesehen/.test(words)) out.labels = { ...out.labels, place: SEEN[lang] }
    const fur = FUR.find(([said]) => said.test(words)); if (fur) out.fur = fur[1]
  }
  // ("Day" over "Ends Sunday" reads as a slip)
  if (family === 'event' && given(out.day) && SPAN.test(out.day) && !Object.values(SINCE).includes(out.labels?.day)) out.labels = { ...out.labels, day: factLabel('when', over) }
  // ("evenings and weekends" with no day over it begins its own line)
  if (family === 'event' && given(out.time) && !out.day) out.time = out.time[0].toUpperCase() + out.time.slice(1)
  if (family === 'invite') { out.who ??= null; const asked = askedThing(design); if (asked) out.asked = asked }
  if (family === 'event') out.title ??= shortTitle(design, kind, [out.day, out.time].filter((one) => typeof one === 'string').join('\n'))
  if (family === 'post' || family === 'cover') out.title ??= subjectOf(design, kind)
  // (what a cover is about, where we have a drawing of it: bees)
  if (family === 'cover') { const named = namedThing(design, kind); if (named) { out.thing = named; out.asked = named } }
  if (family === 'card') { out.front ??= GREET[kind.id]?.[lang] ?? GREET[kind.id]?.en ?? GREET['greeting-card'][lang]; out.inside ??= WARM[lang] ?? WARM.en }
  // (under a saying stands who said it, or nothing)
  if (family === 'post' && kind.id === 'quote-post') { out.saying = true; if (given(out.line) && strangers(out.line, design).length) out.line = null }
  // ("a cover for my essay on ...": what it is stands under what it is about)
  if (family === 'cover' && !given(out.line)) { const report = /\b(?:book|lab|science|field|annual|quarterly|research|progress) report\b/.exec(words)?.[0]; if (report && !plain(out.title).includes(report)) out.line = report[0].toUpperCase() + report.slice(1) }
  if (family === 'post') out.facts = (content.facts ?? []).map((one) => ({ label: null, ...one }))
  for (const key of ['what', 'notes']) if (Array.isArray(content[key])) out[key] = content[key]
  if (family === 'event') { out.what ??= []; for (const key of ['line', 'act']) out[key] ??= null }
  if (family === 'invite') out.notes ??= []
  return out
}
const FEAST = /\b(?:anniversary|birthday|wedding|thanksgiving|christmas|easter|hanukkah|new year\w*|dinner party|baby shower|reunion|housewarming|aniversario|cumpleanos|boda|navidad|casamento|natal|anniversaire|mariage|noel|geburtstag|hochzeit|weihnacht\w*)\b/, BUSINESS = /\b(?:restaurant|cafe|bistro|truck|shop|bar|pub|diner|bakery|catering|hotel|venue|customers?|guests pay|restaurante|cafeteria|tienda|loja|imbiss)\b/
/** What a menu for a day of their own is called: "Our anniversary dinner", or null when it is a place that sells. */
function feastOf(content, design, kind) {
  const words = plain(design.words)
  if (kind.id !== 'menu' || !FEAST.test(words) || BUSINESS.test(words)) return null
  if (given(content.line) && content.line.length <= 34 && FEAST.test(plain(content.line))) return content.line
  const said = subjectOf(design, kind)
  return said.length <= 34 && FEAST.test(plain(said)) ? said : null
}
/** Under the name of a job that goes on over a page. */
const GOES_ON = { en: '(continued)', es: '(continuación)', pt: '(continuação)', fr: '(suite)', de: '(Fortsetzung)' }
const ORDER = ['when', 'where', 'price', 'bring', 'who', 'join', 'ask', 'what']
const SAVE = { en: 'Save the date', es: 'Reserva la fecha', pt: 'Reserve a data', fr: 'Réservez la date', de: 'Merkt euch den Tag', it: 'Segnatevi la data' }
const SPAN = /^(?:(?:missing|lost|open|on) )?(?:since|ends?|until|till|through|starts?|begins?|starting|from|every|hasta|desde|termina|empieza|cada|até|a partir|jusqu|dès|depuis|bis|ab|seit)\b/i
const SINCE = { en: 'Missing since', es: 'Desde', pt: 'Desde', fr: 'Depuis', de: 'Vermisst seit' }
const SEEN = { en: 'Last seen', es: 'Visto por última vez', pt: 'Visto pela última vez', fr: 'Vu pour la dernière fois', de: 'Zuletzt gesehen' }
// the coat an animal has by their words: a gray tabby is not drawn red
const FUR = [[/\b(?:gr[ae]y|silver|gris|cinza|grau\w*)\b/, '#8b919c'], [/\b(?:black|negr[oa]|pret[oa]|noire?|schwarz\w*)\b/, '#33353d'], [/\b(?:orange|ginger|naranja|laranja|roux|rousse|rot\w*)\b/, '#d97f33'], [/\b(?:brown|chocolate|marron|marrom|brun\w*|braun\w*)\b/, '#8a5a3b'], [/\b(?:golden|tan|blond\w*|dorad[oa]|beige|cream|yellow)\b/, '#d2a35c'], [/\b(?:white|blanc[oa]?|blanche|branc[oa]|wei(?:ss|ß)\w*)\b/, '#e9e4da']]
const REWARD = { en: 'Reward', es: 'Recompensa', pt: 'Recompensa', fr: 'Récompense', de: 'Belohnung' }
const SERVICE = new Set(['price-list'])
const NO_DAY = new Set(['service-flyer', 'hiring-flyer', 'lost-pet-flyer', 'sale-flyer', 'staff-notice', 'real-estate-flyer', 'campaign-flyer'])
const PERSON = new Set(['birthday-invitation', 'wedding-invitation', 'baby-shower-invitation', 'graduation-announcement', 'birth-announcement', 'save-the-date'])
const NEWS = {
  church: { en: 'Church News', es: 'Noticias de la iglesia', pt: 'Notícias da igreja', fr: 'Nouvelles de l’église', de: 'Gemeindebrief' }, school: { en: 'Class News', es: 'Noticias de clase', pt: 'Notícias da turma', fr: 'Nouvelles de la classe', de: 'Klassenpost' },
  schoolwide: { en: 'School News', es: 'Noticias de la escuela', pt: 'Notícias da escola', fr: 'Nouvelles de l’école', de: 'Schulpost' }, club: { en: 'Club News', es: 'Noticias del club', pt: 'Notícias do clube', fr: 'Nouvelles du club', de: 'Vereinspost' }, company: { en: 'Team News', es: 'Noticias del equipo', pt: 'Notícias da equipe', fr: 'Nouvelles de l’équipe', de: 'Neues vom Team' }, any: { en: 'Our News', es: 'Nuestras noticias', pt: 'Nossas notícias', fr: 'Nos nouvelles', de: 'Neues von uns' },
}
const STORY = { en: 'the main story', es: 'la noticia principal', pt: 'a notícia principal', fr: 'l’article principal', de: 'den Hauptartikel' }
const OTHERS = { en: 'the other stories', es: 'las otras noticias', pt: 'as outras notícias', fr: 'les autres articles', de: 'die anderen Artikel' }
const WARM = { en: 'Thinking of you today, and wishing you every good thing.', es: 'Hoy pienso en ti y te deseo todo lo bueno.', pt: 'Hoje penso em você e desejo tudo de bom.', fr: 'Je pense à toi aujourd’hui et te souhaite le meilleur.', de: 'Ich denke heute an dich und wünsche dir alles Gute.', it: 'Oggi ti penso e ti auguro ogni bene.' }
const GREET = {
  'birthday-card': { en: 'Happy birthday', es: 'Feliz cumpleaños', pt: 'Feliz aniversário', fr: 'Joyeux anniversaire', de: 'Alles Gute zum Geburtstag', it: 'Buon compleanno' }, 'thank-you-card': { en: 'Thank you', es: 'Gracias', pt: 'Obrigado', fr: 'Merci', de: 'Danke', it: 'Grazie' },
  'holiday-card': { en: 'Happy holidays', es: 'Felices fiestas', pt: 'Boas festas', fr: 'Joyeuses fêtes', de: 'Frohe Festtage', it: 'Buone feste' }, 'greeting-card': { en: 'Thinking of you', es: 'Pienso en ti', pt: 'Pensando em você', fr: 'Je pense à toi', de: 'Ich denk an dich', it: 'Ti penso' },
}

const MONTHS = [['january', 'enero', 'janeiro', 'janvier', 'januar'], ['february', 'febrero', 'fevereiro', 'fevrier', 'februar'], ['march', 'marzo', 'marco', 'mars', 'marz'], ['april', 'abril', 'avril'], ['mayo', 'maio'], ['june', 'junio', 'junho', 'juin', 'juni'], ['july', 'julio', 'julho', 'juillet', 'juli'], ['august', 'agosto', 'aout'], ['september', 'septiembre', 'setembro', 'septembre'], ['october', 'octubre', 'outubro', 'octobre', 'oktober'], ['november', 'noviembre', 'novembro', 'novembre'], ['december', 'diciembre', 'dezembro', 'decembre', 'dezember']]
/** The first month a request names by its name, or null. */
export const monthSaid = (words) => { const at = MONTHS.map((names, month) => ({ month, at: Math.min(...names.map((name) => { const found = words.search(new RegExp(`(?<!\\p{L})${name}(?!\\p{L})`, 'u')); return found < 0 ? Infinity : found })) })).sort((a, b) => a.at - b.at)[0]; return at.at === Infinity ? null : at.month }

// (nine words are a headline. A longer one ends in front of a small word with everything behind it, never inside a name or a date:
// "Everyone is invited to our open house", and the whole sentence stands on the page as well)
const JOINT = /^(?:at|in|on|by|for|from|with|and|but|or|to|of|until|before|after|en|para|con|y|em|com|e|à|dans|pour|avec|et|im|am|für|mit|und)$/i
function shortened(subject) {
  const words = subject.split(' '); if (words.length < 10) return subject
  const at = words.slice(0, 10).findLastIndex((word, i) => i > 1 && JOINT.test(word))
  return at < 0 ? subject : words.slice(0, at).join(' ').replace(/[\s,:;-]+$/, '')
}
const ENDS_AS = /\s+(?:(?:needs?|wants?) an? (?:flyer|poster|sign) (?:for|on)|(?:flyer|poster|sign) (?:for|on)|flyers?|posters?|leaflets?|handouts?|volantes?|folletos?|carteles?|cartel|cartaz(?:es)?|panfletos?|affiches?|flugbl[aä]tt(?:er)?|plakate?)$/iu
const NAMED_AS = /^(?:(?:please|can you|could you|help me|i need|we need|i want|we want|i'd like|make|create|design|draw|write|do|build|me|us|a|an|eine?n?|une?|una|uma?|the|my|our|some|another|new|nice|simple|quick) )*/i
const ABOUT_IT = '(?:for|about|announcing|para|sobre|pour|für|über)', PAPER = new RegExp(`^(?:invitations?|invites?|flyers?|posters?|signs?|leaflets?|handouts?|cards?|posts?|volantes?|folletos?|carteles?|cartel|cartaz(?:es)?|panfletos?|affiches?|tracts?|flugbl[aä]tt(?:er)?|plakate?|aush[aä]nge?)(?:\\s*:\\s*|\\s+(?=${ABOUT_IT} |(?:with|con|com|avec|mit) .{1,60}? ${ABOUT_IT} )(?:${ABOUT_IT}\\s+)?)`, 'iu'), LOOKS = new RegExp(`^(?:with|con|com|avec|mit) (?!${ABOUT_IT} ).{1,60}? ${ABOUT_IT} `, 'iu')
// ("my daughter's swim team" is a swim team)
// ("my church", "our third grade class" say whose page it is; "our school play" and "story time" are what it is about. A "time" is a team in Portuguese)
const onlyWhose = (text) => { const last = plain(text).split(' ').at(-1); return Boolean(groupIn(plain(text))) && (Boolean(groupIn(last)) && (last !== 'time' || /\b(?:do|o|um|nosso|meu|seu) time$/.test(plain(text)))) }
const OF_THEIRS = /^(?:my|our|the) (?:(?:sons?|daughters?|kids?|child(?:ren)?|boys?|girls?|husband|wife|mom|mum|dad|brother|sister|friend|partner)(?:'s|’s|s'|s’)? )/i
// ("bilingual poster english and spanish for flu shots": the languages are how it is written)
const TONGUE = '(?:english|spanish|french|german|portuguese|español|inglés|français|anglais|deutsch|englisch|inglês|espanhol)', BOTH = new RegExp(`(?<=(?:bilingual|biling[uü]e|flyer|poster|sign|invitation|leaflet)[^.;!?\\n]{0,24}?)(\\p{L}+),? (?:in )?(?:both )?${TONGUE} (?:and|y|e|et|und|&|/) ${TONGUE}(?= (?:for|about|para|pour|für|sobre)(?!\\p{L}))`, 'iu')
// (whole, with the day in its name: "First Friday Art Walk")
const matterSaid = (matter) => { const own = matter.replace(/^(?:my|our|the|an?|mi|nuestr[oa]|minha|nossa|notre|unsere?) (?=\S)/u, ''); return own[0].toUpperCase() + own.slice(1) }
const HANGS = new RegExp(`(?<!\\d)\\s+${WHERE.source.slice(1, -1)}(?=\\s+${WHERE.source.slice(1, -1)}(?!\\p{L})|\\s*(?:[,.;\\n]|$))`, 'giu')
/**
 * The words a headline is made of. Behind earlier messages "a flyer for the shop window" says where it hangs and "for the summer fair" what it
 * is for: only the agent that read them can tell, and it names the matter in their words (gathered.mjs). Without that it is what they told,
 * and the request when that was no more than a day and a place ("It is on June 5 in Elm Park").
 */
function titledBy(design) {
  if (!design.its?.length) return design
  // ("Bake sale on at 9 am": the day in it was put right later, and left its little word behind)
  const all = design.its.join('\n'), told = design.put?.length ? all.replace(HANGS, '') : all, request = design.gave?.source?.words ?? ''
  const subject = design.its.some(namesMatter) ? null : subjectIn(request)
  const words = subject && tokensOf(subject.slice(0, WHEN_IS.exec(subject)?.index)).some((word) => word.length > 3 && !POINTS.test(word)) ? request : told
  return { ...design, words, turns: [words], its: null }
}
/**
 * What a request is about, in its own words and short enough for a headline: with a second turn that turn ("the january sledding
 * tournament"), else what stands behind "for" or "about", else the name of nothing.
 */
export function subjectOf(asked, kind) {
  if (asked.its?.length && asked.matter) return matterSaid(asked.matter)
  const design = titledBy(asked)
  const family = familyOf(kind)?.family
  // ("Here's what I need: a flyer ...", "a flyer with this text: Bake sale": neither is what it is about)
  const turns = (design.turns ?? [design.words]).map((turn, i) => (i ? String(turn) : withoutOpening(turn).words).replace(/\s+/g, ' ').trim().replace(/^(?:here['’]s|here is) what (?:i|we) (?:need|want)\s*:\s*/i, '').replace(/ (?:with|from|using) (?:this|these|the following)(?: (?:text|words|notes?))?\s*:\s*(?:[-–—•*]\s+)?/i, ' for ').replace(BOTH, '$1').replace(/^(an? )?(?:bilingual|biling[uü]e) (?=\p{L}+ (?:for|about|para|pour|für|sobre)(?!\p{L}))/iu, '$1')).filter(Boolean)
  const names = Object.values(kind?.words ?? {}).flat().sort((a, b) => b.length - a.length), paper = String(kind?.id ?? '').replace(/-/g, ' ')
  const clean = (text) => text.split(ENDS)[0].replace(NAMED_AS, '').trim()
  // (their answer to a question is the subject itself, its "the" too)
  const answer = (text) => { const [first] = text.split(ENDS); return /^(?:the|our|my) /i.test(first) ? first.trim() : clean(text) }
  // (a quick answer to our own question, "One event", is no headline)
  const later = turns.length > 1 && !kind?.quick?.includes(turns.at(-1)) ? answer(turns.at(-1)) : ''
  let subject = later
  if (!subject) {
    let first = clean(turns[0] ?? '')
    const name = names.find((one) => plain(first).startsWith(plain(one)))
    // ("Now hiring lifeguards" names no paper: the first word belongs to what it says)
    if (name && !namesPaper(name) && familyOf(kind)?.family === 'event' && /^\s+(?!(?:for|about|to|of|para|sobre|de|por|pour|sur|für|über|zu[rm]?)\s)\p{L}/u.test(first.slice(name.length))) { /* whole */ }
    else if (name) first = first.slice(name.length).replace(/^s?\s*(?::\s*|(?:for|about|to|of|para|sobre|de|por|pour|sur|für|über|zu[rm]?)\s+)/i, '').trim()
    // ("a flyer for swim lessons" for a kind of another name, "with a dark background for our jazz night": the paper and its looks are no subject)
    else first = first.replace(PAPER, '')
    // ("a service flyer for my gutter cleaning", "a social post: our library ...")
    if (paper && new RegExp(`^${paper}[ :]`).test(plain(first))) first = first.slice(paper.length).replace(/^\s*(?::|(?:for|about|to|of)(?=\s))?\s*/i, '')
    first = first.replace(LOOKS, '')
    // ("a newsletter for my church. the january sledding tournament": whose it is comes first, and what it is about after it)
    const next = (turns[0] ?? '').split(ENDS)[1]?.trim()
    // ("Pop-up shop, Sat 9 to 5": a day is not what it is about)
    const when = /^(?:\d|(?:mon|tue|wed|thu|fri|sat|sun)(?:\p{L}*day|s|rs?)?(?!\p{L}))/iu.test(next ?? '') || WHEN_IS.exec(next ?? '')?.index === 0
    if (next && !when && !asidesOf({ ...design, words: design.words ?? turns.join('\n') }).some(({ said, sort }) => sort === 'taste' && plain(said) === plain(next)) && next.split(' ').length > 1 && first.replace(OF_THEIRS, '').split(' ').length < 4 && onlyWhose(first) && (family !== 'event' || namesPaper(clean(turns[0])))) {
      // ("we came second in the relay and need new shirts by May": the first thing they tell is the headline)
      const [told] = next.split(/ (?:and|but|so) /); first = /^(?:we|they|he|she|it) /i.test(next) && next.split(' ').length > 6 && told.split(' ').length > 2 ? told : next
    }
    const [whose, about] = first.split(/ (?:about|on|sobre|sur|über) (.+)/)
    if (about && !/^(?:\d|(?:mon|tues|wednes|thurs|fri|satur|sun)days?(?!\p{L}))/iu.test(about) && WHEN_IS.exec(about)?.index !== 0 && whose.split(' ').length < 4 && groupIn(plain(whose))) first = about
    // (whose child's team it is stays off the page; "my dad's retirement party" is his)
    const group = first.replace(OF_THEIRS, ''); if (group.split(' ').length < 4 && groupIn(plain(group))) first = group
    // ("I want a lighthouse picture on a flyer for our harbor walk": the picture was taken out in front of it)
    subject = first.replace(/^(?:for|about) (?=(?:my|our|the) )/i, '').replace(/^(?:my|our|the|a|an|mi|nuestr[oa]|minha|nossa|notre|unser[e]?)\s+/i, '')
  }
  // ("a report cover, Water use in 2026": the paper alone before the mark, and what it is about behind it)
  // ("Pop-up shop, Sat 9 to 5": no paper is named, so the first words are what it is about)
  if (!subject && !namesPaper(clean(turns[0] ?? ''))) subject = clean(turns[0] ?? '')
  if (!subject) subject = ((turns[0] ?? '').split(ENDS).slice(1).map((one) => one.trim()).find((one) => /\p{L}{3}/u.test(one) && one.length <= 60) ?? '').replace(/^(?:called|titled|named|with the title)\s+/i, '')
  // ("a staff notice, the break room is closed": the paper's own name says nothing, what comes after it does; "Sports tournament flyer" is the tournament)
  if (paper && !later && plain(subject) === paper) subject = (turns[0] ?? '').split(ENDS)[1]?.trim().replace(/^(?:the|a|an|our|my)\s+/i, '') || subject
  if (subject.split(' ').length > 1) subject = subject.replace(ENDS_AS, '')
  if (!subject) return kind?.name ?? 'Hello'
  const words = shortened(subject).replace(/\b(january|february|march|april|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g, (day) => day[0].toUpperCase() + day.slice(1))
  return words[0].toUpperCase() + words.slice(1)
}
/** What they do, as they named it with their request ("a business card for my dog walking service", "a resume for a nurse"), or null when that is a name or nothing. */
export function tradeOf(design, kind) {
  const subject = subjectOf({ turns: [String((design.turns ?? [design.words])[0] ?? '')] }, kind), words = subject.split(' ')
  if (!subject || subject === kind?.name || words.length > 6 || WHOSE.test(plain(subject)) || /\d|@/.test(subject)) return null
  // ("for Nadia Bell", "for Flour & Fern": a name, and it has its own place)
  if (words.length > 1 ? words.slice(1).some((word) => /^\p{Lu}/u.test(word)) : new RegExp(`(?<!^)\\b${words[0].replace(/[^\p{L}]/gu, '')}\\b`, 'u').test(String(design.words).slice(1))) return null
  return subject
}
const WHOSE = /^(?:me|myself|us|you|someone|somebody|him|her|them|work|(?:small |new |own )?(?:business|company|shop|store|office|job|friend|son|daughter|wife|husband|brother|sister|mom|dad)|mi|nosotros|mim|moi|mich|uns)$/
/** Their own clauses, by rule: a phone where a phone goes, a name with its capitals as a name, the rest as what they do. */
const CLAUSES = new RegExp(`${COMMA}|[;\\n]| [-–|] |(?<!\\.\\p{L})${STOP}\\s`, 'iu')
function clausesOf(design, kind, whose) {
  const out = {}, names = Object.values(kind.words).flat().map(plain).sort((a, b) => b.length - a.length)
  for (const turn of design.turns ?? [design.words]) for (const [i, part] of String(turn).split(CLAUSES).entries()) {
    let text = part.trim().replace(/[.!?]$/, '')
    if (!i) { text = text.replace(NAMED_AS, ''); const name = names.find((one) => plain(text).startsWith(one)); if (name) text = text.slice(name.length).replace(/^s?\s*(?:for|of|para|de|por|pour|für)?\s*(?:(?:my|our|the|an?|mi|nuestr[oa]|minha|nossa|meu|notre|mon|ma|unser[e]?|mein[e]?)\s+)?/i, '').trim() }
    if (!text || text.length > 60 || kind.quick?.includes(text)) continue
    // ("I'm Priya Shah and I need a resume")
    const me = /^(?:[Ii]['’]m|[Ii] am|[Mm]y name is|[Ss]oy|[Mm]e llamo|[Jj]e suis|[Ii]ch bin) (\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)+)/u.exec(text)?.[1]; if (me) { out[whose[0]] ??= me; continue }
    const found = exactIn(text).found.find((one) => one.kind !== 'price')
    if (found) { const key = found.kind === 'phone' ? 'phone' : found.kind === 'email' ? 'email' : 'web'; out[key] ??= found.said; continue }
    const words = text.split(/\s+/), capitals = words.filter((word) => /^\p{Lu}/u.test(word)).length
    if (words.length > 1 && words.length < 6 && capitals >= words.filter((word) => /^\p{L}{3}/u.test(word)).length) { if (/^\d|\d{2,}/.test(text)) continue; out[out[whose[0]] ? whose[1] : whose[0]] ??= text } else if (!/\d/.test(text) && text.length <= 44 && !WHOSE.test(plain(text)) && !namesPaper(text)) out.role ??= text[0].toUpperCase() + text.slice(1)
  }
  return out
}
const DISHES = new RegExp(`${COMMA}|[;\\n]|(?<!\\d):|:(?!\\d)| (?:and|y|e|et|und) (?=\\p{L}[^,;\\n]*\\d)`, 'u')
const DISH = new RegExp(`^\\s*(\\p{L}[^\\d]{1,36}?)\\s+((?:(?:[$€£]|R\\$|CHF|EUR|USD) ?)?${AMOUNT}|${SPACED}\\s?(?:[$€£]|CHF|EUR|USD))\\s*[.!]?\\s*$`, 'u')
/** What they named with a price beside it, as they wrote it: "fries 4, corn dog 5.50". One group without a name, or none. */
function dishesOf(design) {
  const items = String(design.words).split(DISHES).flatMap((part) => {
    const [, name, price] = DISH.exec(part) ?? []
    return !name || /\b(?:at|to|until|from|by|for|open|call|since|page|size|table|room|a las|bis|um|ab|até|às)$/i.test(name) || daysIn(part).length || /\b(?:menu|list|price list|board|carta|cardapio|lista|liste|karte|tafel|preisliste)\b/.test(plain(name)) ? [] : [{ name: name.trim(), price: price.trim() }]
  })
  return items.length > 1 ? [{ items }] : []
}
/** The words of a page by rule, for when no agent answers: the subject as its headline and every fact where it goes (guard.mjs placedIn). */
/** Their subject without the hour that stands beside it: "Open mic Thursday 8pm at The Blue Door" is "Open mic". */
function shortTitle(asked, kind, page = '') {
  if (asked.its?.length && asked.matter) return matterSaid(matterFor(asked.matter, page))
  const design = titledBy(asked)
  const lost = kind?.id === 'lost-pet-flyer' ? /\b(?:lost|missing|found) (?:dog|cat|puppy|kitten|bird|parrot|rabbit|bunny|tortoise|turtle|ferret|pet)\b/i.exec(design.words)?.[0] : null
  if (lost) return lost[0].toUpperCase() + lost.slice(1)
  // ("Make a poster. Our band plays ...": the paper's own name is no headline, the sentence that says what it is about is)
  const named = subjectOf(design, kind), title = named === (kind?.name ?? 'Hello') || (namesPaper(named) && !plain(named).replace(/^(?:a|an|the) /, '').includes(' ')) ? aboutIn(design.words) ?? named : named, from = Math.min(...[WHEN_IS, TIME_IS].map((one) => one.exec(title)?.index ?? title.length)), short = title.slice(0, from).replace(/[\s,:-]+(?:(?:is|are|will be|takes place)(?: (?:on|at|from|due|due by|due on))?|due|on|at|from|this|next|the|until|till|by|before|after|since|starting)?\s*$/i, '').replace(from < title.length ? /\s(?:a las?|às|um)\s*$/i : /$/, '').trim()
  // ("a garage sale sign, Saturday 9 to 3": a day is no headline, the sale is)
  // ("for The Mousetrap play", "for A Winter Dance": a name is as they wrote it. "A Bake Sale flyer" begins with no name)
  const all = String(design.words), own = short.length > 2 && ['The', 'A', 'An'].map((first) => `${first} ${short}`).find((name) => { const at = all.indexOf(name); return at >= 0 && (name.startsWith('The ') || !/(?:^|[.!?\n]\s*)$/.test(all.slice(0, at)) || /^\s*(?:[,.:;!?\n]|$)/.test(all.slice(at + name.length))) })
  if (own) return own
  return short.length > 2 ? short : kind?.id?.includes('-') && from === 0 ? kind.id.replace(/-(?:sign|flyer|poster|notice)$/, '').replace(/-/g, ' ').replace(/^./, (letter) => letter.toUpperCase()) : title
}
/** Whose page it is, by the name they gave it, when the headline is about something else: "a flyer for the Papyrus Cafe, open Friday". */
export function hostOf(design, kind, title) {
  const [first] = String((design.turns ?? [design.words])[0] ?? '').split(ENDS), name = /(?<!\p{L})(?:for|of|para|de|pour|für)\s+(?:the |our |my |el |la |o |a |le |das |die |den |unser\p{L}* )?((?:\p{Lu}[\p{L}'’&.-]*\s*){2,5})$/u.exec(first)?.[1]?.trim()
  // ("a flyer for our shop. We moved ...": whose page it is stays on it)
  const ours = / (?:for|of|para|de|pour|für) ((?:our|nuestr[oa]|noss[oa]|notre|unser\p{L}*) .+)$/iu.exec(first)?.[1], own = name && groupIn(plain(name)) ? name : ours && onlyWhose(ours) ? ours[0].toUpperCase() + ours.slice(1) : null
  return own && !plain(title).includes(plain(own).replace(/^(?:our|nuestr[oa]|noss[oa]|notre|unser\S*) /, '')) ? { host: own } : {}
}
// (behind its label a small word stays small: "Für die beste Mama", "Valid until the end of March")
const begun = (text, small) => (small.test(text) ? text : text[0].toUpperCase() + text.slice(1)), MY_BEST = /^(?:die|den|der|das|dem|meine?n?) /, THE_END = /^(?:the|el|la|le|der|die|das|dem|den|o|a) /
// A voucher from one person to another, made at home: it has no number and no date it ends on. Whoever says "for my nail salon" or "para mi peluqueria" has a shop
const KIN_OF = "(?:mom|mum|mommy|mother|dad|daddy|father|parents|grand(?:ma|pa|mother|father|parents|son|daughter)|husband|wife|partner|fiancee?|boyfriend|girlfriend|son|daughter|kids?|children|brother|sister|aunt|uncle|cousin|niece|nephew|godmother|godfather|friend|bestie|roommate|mama|papa|madre|padre|abuel[oa]s?|espos[oa]|marido|mujer|novi[oa]|hij[oa]s?|herman[oa]|ti[oa]|amig[oa]|mae|pai|avos?|namorad[oa]|filh[oa]s?|irma|irmao|mere|pere|parents|mari|femme|copine?|fils|fille|frere|soeur|grand-(?:mere|pere)|ami|amie|mutter|vater|oma|opa|eltern|mann|frau|freund|freundin|sohn|tochter|kinder|bruder|schwester)"
const AT_HOME = new RegExp(`\\b(?:homemade|home-made|babysit\\w*|chores?|(?:for|to|para|pour|fur|a) (?:my|our|mi|mis|minha|meu|meus|mon|ma|mes|meine?n?|unsere?n?) (?:[\\p{L}-]+ )?${KIN_OF}|(?:for|to|para|pour|fur) (?:mom|mum|dad|grandma|grandpa|mama|papa|oma|opa))(?![\\p{L}]|'s? (?:\\p{L}+ )?(?:salon|shop|store|studio|restaurant|cafe|bakery|gym|garage|business))`, 'u')
const SHOP = /\b(?:salon|salao|peluqueria|shop|store|laden|\w*laden|boutique|studio|restaurant\w*|cafe|bakery|gym|garage|business|customers?|clients?|kunden|clientes?|we sell|company|hotel|clinic|theat(?:er|re)|tienda|loja|magasin)\b/, FOR_WHOM = /^(?:for|to|für|para|pour) (.+)$/iu, VALID = /^(?:(?:is |it is )?(?:valid|good)(?: (?:until|till?|through|thru|for))?|v[aá]lid[oa](?: (?:hasta|at[eé]|por|durante))?|valable(?: (?:jusqu['’]au|jusqu['’]à|pendant))?|gültig(?: (?:bis|für))?|until|till?)(?!\p{L}) ?:? ?/iu, ENDS_BY = /^(?:they |it )?(?:caducan?|vencen?|expires?|expiran?|expirent|verfällt|verfallen)(?!\p{L})\s*/iu, LASTS = /^(?:\d+|an?|one|two|three|six|twelve|uno?|une?|um|uma|einen?|ein) ?(?:days?|weeks?|months?|years?|dias?|semanas?|mes(?:es)?|anos?|jours?|semaines?|mois|ans?|tage?|wochen?|monate?|jahre?)\b/
const OPENING = /\b(?:opening|open|hours|horarios? de (?:apertura|atencion|funcionamento|atendimento)|abierto|aberto|ouverture|ouvert|offnungszeiten|geoffnet|sprechzeiten)\b/, LATER = /\b(?:times?|hours?|horas?|horarios?|heures?|horaires?|uhrzeit(?:en)?|zeiten) (?:(?:is|are|still|to|will|follow|come|be|tba|tbd|later|not|a|por|zu|noch|werden|folgen|suivront|definir|confirmar)\b ?){1,5}|\btb[ad]\b/
/** A list whose dishes have no price of their own: its line says what it is called and what all of it costs. → whether it has one price */
function setPrice(out, design, named) {
  if (out.sections.some((section) => section.items.some((item) => given(item.price)))) return false
  if (!given(out.line) && onePrice(out.notes)) { out.line = out.notes; out.notes = null }
  const name = setNameIn(design.turns?.[0] ?? design.words), on = plain([out.host, out.line, out.notes, out.special, ...out.sections.map((section) => section.name)].filter(given).join(' '))
  // (without a price only under a place's own name: a dinner at home is called by its day)
  if (name && (named || onePrice(out.line)) && !on.includes(plain(name))) {
    const called = name[0].toUpperCase() + name.slice(1)
    // (what something beside it costs never stands behind the menu's name as if it were its price)
    if (given(out.line) && !onePrice(out.line) && MONEY.test(out.line)) { if (!given(out.notes)) { out.notes = out.line; out.line = called } }
    else { const line = given(out.line) ? `${called} · ${out.line}` : called; if ([...line].length <= 70) out.line = line }
  }
  return onePrice(out.line)
}
const READS = /\b(?:(?:best|top|star|super|great|strong|summer|avid|good) readers?|reader of the (?:week|month|year)|(?:mejor|gran) lectora?|(?:melhor|grande) leitora?|(?:meilleure?|grande?) lect(?:eur|rice)|(?:beste[rn]?|gute[rn]?) leser(?:in)?|lese(?:koenig|konig)(?:in)?)\b/
/** What a voucher is worth by their words alone, or null: never what is saved with it. */
function worthIn(words) {
  const at = MONEY.exec(words)
  if (!at || /\b(?:saves?|off|discount|over|spend|minimum|ahorra|descuento|desconto|remise|rabatt)\b[^.;\n]{0,12}$/iu.test(words.slice(0, at.index)) || /^\s*(?:off|discount|de descuento|de desconto|de remise|rabatt)\b/iu.test(words.slice(at.index + at[0].length))) return null
  return at[0].replace(/^(\d[\d.,]*)\s?bucks$/i, '$$$1').replace(/^(\d[\d.,]*)\s?quid$/i, '£$1')
}
export const byRule = (design, kind, family) => (family === 'voucher' ? { voucher: { ...hostOf(design, kind, ''), worth: worthIn(design.words) } } : family === 'certificate' ? { certificate: (({ blank: _blank, ...said }) => said)(awardOf(design)) } : family === 'program' ? { program: { title: shortTitle(design, kind), sections: [], people: [], ...hostOf(design, kind, shortTitle(design, kind)), ...surely(design.words) } } : family === 'week' ? { week: { title: shortTitle(design, kind), days: [], ...hostOf(design, kind, shortTitle(design, kind)), place: surely(design.words).place ?? null } } : { news: { lead: { title: subjectOf(design, kind) }, stories: [], dates: [], facts: [] }, event: { title: shortTitle(design, kind), what: [], ...hostOf(design, kind, shortTitle(design, kind)), ...surely(design.words) }, invite: { title: shortTitle(design, kind), notes: [], ...surely(design.words) }, post: { title: subjectOf(design, kind), facts: [] }, list: { sections: dishesOf(design) }, cover: { title: subjectOf(design, kind) }, card: cardOf(design.words), business: clausesOf(design, kind, ['who', 'host']), resume: { ...(({ who, host, web, ...rest }) => ({ ...rest, ...(who && { name: who }), ...(web && { link: web }) }))(clausesOf(design, kind, ['who', 'host'])), jobs: [], school: [], skills: [] } })[family]
