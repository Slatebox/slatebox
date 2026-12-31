// What a good typesetter puts right without asking, once the words are held to what the person said (guard.mjs): "saturday january 30"
// gets its capitals, a name stands whole and once, and a line that only says the title again goes. Nothing is added to what they
// gave and nothing of it is changed but the size of a letter. Pure.
import { offThePage } from '../asides.mjs'
import { plainMarks } from '../lines.mjs'
import { putRight } from '../spelling.mjs'
import { WHOSE, sorted } from './box.mjs'
import { daysIn } from '../../../imports/api/common/make/days.mjs'
import { put, textsIn } from './guard.mjs'
import { askFirst, plain } from './kinds.mjs'
import { subjectOf } from './complete.mjs'
import { saysOf } from './sure.mjs'
import { strangers, tokensOf } from '../words.mjs'

const PAPER = /newsletter|bolet[ií]n|boletim|rundbrief/i
/** "the January tournament" as a headline: without its "the", and with a capital. */
const headed = (text) => { const own = text.replace(/^(?:the|a|an) /i, ''); return own[0].toUpperCase() + own.slice(1) }
const up = (word) => word[0].toUpperCase() + word.slice(1).toLowerCase()
const DAY = /(?<![\p{L}\d@./-])(?:mon|tues|wednes|thurs|fri|satur|sun)days?(?![\p{L}\d@/-])/gu, MONTH = /(?<![\p{L}\d@./-])(?:january|february|april|june|july|august|september|october|november|december)(?![\p{L}\d@/-])/gu
// ("may" and "march", "sat" and "sun" are words, too: they are a month beside a number, a day beside a number or another day, never "the sun, May 9")
const BESIDE = /(?<![\p{L}\d@./-])(?:(?:may|march|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)(?=\.? \d)|(?<=\d(?:st|nd|rd|th)? )(?:may|march|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)(?![\p{L}\d@/-]))/gu
const SHORT = '(?:mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)', DAYS = new RegExp(`(?<![\\p{L}\\d@./-])${SHORT}\\.?(?:(?:,| and| to| &| or| -|-|–)? ?${SHORT}\\.?)+(?![\\p{L}\\d@/-])|(?<![\\p{L}\\d@./-])(?<!(?<!\\p{L})(?:the|a|we|they|i|he|she|you|who|cat|dog) )${SHORT}(?=\\.?,? (?:\\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))`, 'giu')
/** The days and months with their capitals. */
export const dated = (text) => String(text).replace(DAY, up).replace(MONTH, up).replace(DAYS, (days) => days.replace(new RegExp(`(?<!\\p{L})${SHORT}(?!\\p{L})`, 'gu'), up)).replace(BESIDE, up).replace(TONGUE, up)
// a language and a people have a capital in English ("bilingual spanish"); "polish" and "turkey" are words, too, and stay
const TONGUE = /(?<![\p{L}\d@./-])(?:english|spanish|french|german|italian|portuguese|russian|ukrainian|chinese|mandarin|cantonese|japanese|korean|vietnamese|tagalog|arabic|hebrew|hindi|urdu|punjabi|bengali|somali|swahili|haitian|greek|dutch|swedish|norwegian|danish|finnish|mexican|american|irish|indian|thai)(?![\p{L}\d@/-])/gu
// "114 birch st" and "st marks hall" are names, however fast they were typed. What a place is by itself stays small ("the community center")
const KIND_OF_STREET = '(?:street|st|avenue|ave|road|rd|lane|ln|drive|dr|boulevard|blvd|court|ct|place|pl|square|sq|terrace|parkway|pkwy|highway|hwy|circle|way)', ROAD = new RegExp(`(?<![\\p{L}\\d#-])(\\d{1,5}[a-z]? )((?:(?:n|s|e|w|north|south|east|west)\\.? )?(?:[\\p{L}\\d'’.]+ ){1,3}?${KIND_OF_STREET})(?![\\p{L}\\d])`, 'giu')
const PLACE_OF = /^((?:at |the )?)((?:[\p{L}'’.]+ ){1,3}(?:hall|park|lodge|church|chapel|school|elementary|academy|library|theater|theatre|cafe|bakery|brewery|tavern|inn|hotel|farm|gardens?|beach|lake|center|centre|room|pavilion|museum|gym|club|barn))$/iu
const COMMON = new Set('community city town village main local public school church parish front back our my your his her their senior youth community’s art arts new old big small first second third upper lower north south east west conference dining living class sports recreation rec health day daycare visitor visitors student fellowship event events town’s in on by near next to and of the a an every this that upstairs downstairs open private family country swim yacht golf tennis soccer dog state national convention'.split(' '))
const titled = (words) => words.replace(/(?<![\p{L}'’])\p{Ll}/gu, (letter) => letter.toUpperCase())
export const placed = (text) => { const street = String(text).replace(ROAD, (said, number, name) => (/(?<!\p{L})(?:the|on|in|of|to|and|at|by)(?!\p{L})/iu.test(name) ? said : number + titled(name))), [, the, name] = PLACE_OF.exec(street) ?? []; return name && name === name.toLowerCase() && !name.split(' ').slice(0, -1).some((word) => COMMON.has(word)) ? the + titled(name) : street }
/** A line that stands by itself begins with a capital; an address on the web and a name written small stay as they are. */
// ("pta" is PTA)
const INITIALS = /^(?:pta|pto|hoa|ymca|ywca|vfw|bbq|diy|mlk|nyc|usa)(?![\p{L}\d'’@/_-]|\.\p{L})/u
export const begun = (text) => (INITIALS.test(text) ? text.replace(INITIALS, (word) => word.toUpperCase()) : /^\p{Ll}[\p{Ll}'’-]*(?:[,.:;!?]?(?:\s|$))/u.test(text) ? text[0].toUpperCase() + text.slice(1) : text)
// an hour stands under its day ("half past four"), what a dish is made of beside its name
const INSIDE = /(?:^|\.)time$|\.(?:more|price)$/, WHERE = /^(?:place|address|reach|facts\.\d+\.value)$/

// Ours is American spelling ("neighbors"); a word they wrote themselves stays theirs, and with one of theirs spelled the British way all do.
const BRITISH = [[/\b(neighb|fav|col|hon|hum|flav|harb|lab|rum|sav|vig|arm|od|behavi|splend|endeav|cand|val)our/gi, '$1or'], [/\b(cent|theat|met|lit|fib)re(s?)\b/gi, '$1er$2'], [/\b(organ|real|recogn|apolog|personal|memor|critic|energ|harmon|symbol|priorit)is(e[sdr]?|ing|ation)\b/gi, '$1iz$2'], [/\b(travel|cancel|label|model|jewel|counsel|marvel)l(ed|ing|er|ers|ous)\b/gi, '$1$2'], [/\bcos(y|ier|iest|iness)\b/gi, 'coz$1'], [/\bprogramme(s?)\b/gi, 'program$1'], [/\bjewellery\b/gi, 'jewelry'], [/\bgrey(s?)\b/gi, 'gray$1'], [/\b(p)yjamas\b/gi, '$1ajamas']]
const isBritish = (text) => BRITISH.some(([form]) => { form.lastIndex = 0; return form.test(text) })
export const american = (text, theirs) => (isBritish(theirs) ? text : BRITISH.reduce((all, [form, to]) => all.replace(form, to), String(text)))

const LIGHT = new Set('with your this that from have will what when come here there them they their then than into just only more some very about before after again each every'.split(' '))
const stems = (text) => [...new Set((plain(text).match(/\p{L}{4,}/gu) ?? []).filter((word) => !LIGHT.has(word)).map((word) => word.replace(/(?:ing|ed|es|s)$/, '')))]
const textOf = (value) => (typeof value === 'string' ? value : '')

/** "Bartholomew and Alexandria" as they gave them: "Bartholomew Featherstonehaugh and Alexandria Papadimitriou-Vandenberg". */
function wholeNames(who, words) {
  return who.replace(/(?<!\p{L})\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)*/gu, (name) => {
    const at = new RegExp(`(?<!\\p{L})${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}((?: \\p{Lu}[\\p{L}'’-]+){1,2})(?=\\s*(?:and\\b|&|y\\b|e\\b|et\\b|und\\b|[,.;:\\n]|$))`, 'u').exec(words)
    return at ? name + at[1] : name
  })
}
const ONLY = /\b(?:no|not|only|free|without|sin|solo|gratis|sem|sans|kein|keine|nur|ohne)\b/
const JOIN = new Set('and to the of at on in or y e et und a al de del da do du von bis zum zur im am & -'.split(' '))
/** A fact of theirs with the small words that fell out of it, or null: only where all its words follow each other in what they wrote. */
export function asWritten(text, words) {
  const own = String(text).split(/\s+/).map((word) => plain(word).replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean), all = [...String(words).matchAll(/\S+/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, word: plain(m[0]).replace(/[^\p{L}\p{N}&-]/gu, ''), stop: /[.;!?]$/.test(m[0]) }))
  if (own.length < 2) return null
  for (let from = 0; from < all.length; from += 1) {
    if (all[from].word !== own[0]) continue
    let i = from + 1, k = 1, left = 0
    while (i < all.length && k < own.length && !all[i - 1].stop) { if (all[i].word === own[k]) k += 1; else if (JOIN.has(all[i].word) && left < 2) left += 1; else break; i += 1 }
    if (k === own.length && left) return String(words).slice(all[from].at, all[i - 1].end).replace(/[.,;:!?]+$/, '').replace(/\s+/g, ' ')
    if (k === own.length) return null
  }
  return null
}
// what a first line ends in when it waits for the event's name
const TO = /[\s,]+(?:(?:to|for|at)(?: (?:the|a|an|our|my|his|her|their))?|al?|a la|a su|ao|à|au|à la|para o|para a|zu[mr]?)$/i
const ASKS = new Set('send give a an me us please to by the call text write email message drop line'.split(' '))
const TRAVELS = /\b(?:bus|buses|shuttle|train|van|ferry|coach|carpool|leaves?|departs?|pick ?up|autobus|autocar|onibus|sale|zug|abfahrt)\b/
/** The clause they wrote with this hour in the middle of a note that has lost it, or null: only where something leaves or picks up. */
function clauseOf(time, note, words) {
  const clause = String(words).split(/[.;!?\n,](?=\s|$)/).map((one) => one.trim()).find((one) => one.includes(time)), key = plain(note)
  if (!clause || clause.length > 70 || note.includes(time) || !TRAVELS.test(plain(clause))) return null
  const [before, after] = clause.split(time).map((part) => plain(part).trim()), small = (text) => tokensOf(text).filter((word) => !JOIN.has(word) && word !== 'at')
  const [one, two] = [small(before), small(after)], own = small(key)
  return one.length && two.length && own.length === one.length + two.length && [...one, ...two].every((word) => own.includes(word)) ? clause : null
}
/** The whole clause when the "address" is only where the bus leaves from ("bus leaves 8:30 from the office"), or null. */
function leavesFrom(address, time, words) {
  const clause = String(words).split(/[.;!?\n,](?=\s|$)/).map((one) => one.trim()).find((one) => one.includes(time) && TRAVELS.test(plain(one)))
  const from = clause && clause.length <= 70 && /^(.*) (?:from|desde|depuis|ab|von|vom) (?:(?:the|our|el|la|le|der|dem) )?(.+)$/.exec(plain(clause))
  return from && TRAVELS.test(from[1]) && from[2] === plain(address).replace(/^(?:the|our|el|la|le|der|dem) /, '') ? clause : null
}
const WEDS = /\b(?:wedding|weds?|marry|marriage|boda|casamento|mariage|hochzeit)\b/

// what a newsletter may be called with nothing said: a name of our own ("Hillside parish news") would be somebody else's
const NEWS_IS = new Set('the our from this and with for in of on to around news newsletter notes letter letters bulletin gazette times post herald update updates monthly weekly quarterly parish church school class classroom club team community neighborhood neighbourhood neighbors family winter spring summer autumn fall together welcome good hello noticias boletin hoja carta iglesia parroquia escuela clase club equipo comunidad familia nuestra nuestro nuestras de la el los las del y en noticia noticias boletim igreja paroquia escola turma equipe comunidade nossa nosso nossas da do das dos e nouvelles lettre bulletin eglise paroisse ecole classe equipe communaute famille notre nos l du des et le les gemeinde gemeindebrief brief rundbrief blatt neues neuigkeiten von uns aus der die das und schule klasse klassenpost verein vereinspost vom'.split(' '))
/**
 * A text of theirs without what they said to us ("no gifts please she means it", asides.mjs) and with what is certain spelled right
 * ("my moms", spelling.mjs); one that was written for them stays.
 */
function forReaders(text, design) {
  if (strangers(text, design).length) return text
  const { text: left } = offThePage(text, design)
  return left && plainMarks(putRight(left, design).text, design).replace(/\s*\n\s*/g, ' ')
}

/** The day of the main story stands in the box beside it, not only among the dates (box.mjs sorts the rest). */
function boxed(out, { design, lang }) {
  Object.assign(out, sorted(out, { design, lang }))
  const dates = (out.dates ?? []).filter(({ day, month }) => textOf(day) && textOf(month)), own = stems(textOf(out.lead?.title)), first = dates.length === 1 ? dates[0] : dates.find(({ what }) => stems(textOf(what)).some((word) => own.includes(word)))
  if (!first) return
  if (!textOf(first.what) && own.length && !strangers(out.lead.title, design).length) first.what = out.lead.title
  // (a date of something else than the main story is no "when" of it)
  if (textOf(first.what) && !stems(textOf(first.what)).some((word) => stems(`${out.lead.title} ${textOf(out.lead.body)}`).includes(word))) return
  const day = lang === 'en' ? `${first.month} ${first.day}` : lang === 'es' || lang === 'pt' ? `${first.day} de ${first.month.toLowerCase()}` : lang === 'de' ? `${first.day}. ${first.month}` : `${first.day} ${first.month}`, when = (out.facts ?? []).find(({ about }) => about === 'when')
  if (!when) out.facts = [{ about: 'when', value: day }, ...out.facts ?? []].slice(0, 4)
  else if (textOf(when.value) && !plain(when.value).includes(plain(first.month).slice(0, 3)) && !/(?:mon|tues|wednes|thurs|fri|satur|sun)day/i.test(when.value)) when.value = `${day}, ${when.value[0].toLowerCase()}${when.value.slice(1)}`
}

const wordsIn = (text) => plain(text ?? '').match(/\p{L}+/gu) ?? [], FILLS = new Set('the an of to for and or is are be we us our you your it its on in at by with from this that el la los las un una de del en y es le les des du et est der die das ein eine und ist im am zum zur os as um uma do da em'.split(' '))
/** content (guard.mjs, checked) → the same, set right. keep: texts that stay as they are, letter for letter. */
export function polished(content, family, { design, kind = null, lang = 'en', keep = new Set() }) {
  if (design.only) return content
  const out = structuredClone(content)
  // examples stand only where they named nothing at all
  if (out.sections?.length) delete out.examples
  // (they said what kind of paper and not one thing that is in it: whatever was written of it is nothing they told)
  if (family === 'news' && !keep.size && askFirst(design.words)) Object.assign(out, { lead: {}, stories: [], facts: [], dates: [], ask: null })
  const stays = (text) => keep.has(text) || (design.quoted ?? []).some((one) => String(one?.said ?? one).includes(text))
  for (const { part, text } of textsIn(out, family)) {
    if (stays(text)) continue
    // ("DO NOT tell him" with only half of it set small reads as a slip)
    const own = forReaders(text, design).replace(/^(?:DO|DON'T|NO|WE|BE|IT|IF|PLEASE)(?= \p{Ll})/u, up)
    // (a part that was nothing else leaves; what is left of a list is made whole below)
    if (!own) { put(out, part, null); continue }
    const ours = lang === 'en' ? american(own, `${design.words}\n${design.known ?? ''}`) : own, inside = own[0] === text[0].toUpperCase() ? text[0] + ours.slice(1) : ours
    const next = INSIDE.test(part) ? (lang === 'en' ? dated(inside) : inside) : begun(lang === 'en' ? dated(WHERE.test(part) ? placed(ours) : ours) : ours)
    if (next !== text) put(out, part, next)
  }
  for (const list of ['what', 'notes']) if (Array.isArray(out[list])) out[list] = out[list].filter((one) => textOf(one?.text))
  // who a card is for stands once on its front
  if (family === 'card' && textOf(out.name) && plain(textOf(out.front)).includes(plain(out.name)) && !stays(out.name)) delete out.name
  if (family === 'invite' && textOf(out.who) && !stays(out.who)) {
    out.who = wholeNames(out.who, design.words)
    // "The wedding of" two people is their wedding day: their names are what is large
    if (WEDS.test(plain(textOf(out.lead))) && WEDS.test(plain(textOf(out.title))) && !strangers(out.who, design).length) { out.title = out.who; delete out.who }
  }
  if (family === 'news') {
    if (textOf(out.name) && !stays(out.name) && strangers(out.name, design, (word) => NEWS_IS.has(plain(word))).length) delete out.name
    // ("Our team needs a newsletter" is what they asked for)
    if (textOf(out.lead?.kicker) && !stays(out.lead.kicker) && PAPER.test(out.lead.kicker)) delete out.lead.kicker
    // (their own words for the main story stand over its headline when the headline leaves one out: "The January sledding tournament")
    const subject = kind && (design.turns ?? []).length ? subjectOf(design, kind) : '', title = stems(textOf(out.lead?.title))
    if (!keep.size) boxed(out, { design, lang })
    // (whose page it is is no subject, and a day has its own place in the box or the story)
    const more = title.length && subject.length > 3 && subject.length <= 40 && !WHOSE.test(subject) && !PAPER.test(subject) && !daysIn(subject).length && stems(subject).some((word) => title.includes(word)) && stems(subject).some((word) => !title.includes(word))
    if (more && !stays(out.lead.title) && title.every((word) => stems(subject).includes(word))) { out.lead = { ...out.lead, title: headed(subject) }; if (textOf(out.lead.kicker) && !stays(out.lead.kicker) && stems(out.lead.kicker).every((word) => stems(subject).includes(word))) delete out.lead.kicker }
    else if (more && !stays(out.lead.kicker)) out.lead = { ...out.lead, kicker: subject }
    // ("Field trip" over "Field trip to the mill", "Family news" under "Our Family News")
    else if (textOf(out.lead?.kicker) && !stays(out.lead.kicker) && !strangers(out.lead.kicker, { ...design, words: `${textOf(out.name)} ${textOf(out.lead.title)}`, known: '', turns: [], quoted: [], dates: [] }, (word) => /^(?:news|notes?|the|our|my|at|from|for)$/.test(plain(word))).length) delete out.lead.kicker
  }
  // "Free math tutoring" is what they said, and the first thing a reader looks for
  if (family === 'event' && textOf(out.title) && textOf(out.price) && !stays(out.title) && /^(?:free|gratis|kostenlos)$/i.test(out.price) && plain(design.words).includes(`${plain(out.price)} ${plain(out.title)}`)) { const at = plain(design.words).indexOf(plain(out.title)), small = design.words.includes(out.title[0].toLowerCase() + out.title.slice(1)); if (at >= 0) { out.title = `${up(out.price)} ${small ? out.title[0].toLowerCase() + out.title.slice(1) : out.title}`; delete out.price } }
  // ("Missing since: last seen Tuesday" says it twice)
  if (kind?.id === 'lost-pet-flyer' && lang === 'en') for (const part of ['day', 'place']) if (textOf(out[part]) && !stays(out[part])) out[part] = begun(out[part].replace(/^last seen (?:on )?(?=\p{L}|\d)/iu, ''))
  // (the title that says whose day it is needs no second line for the name: "Los 15 años de Renata")
  if (family === 'invite' && textOf(out.title) && textOf(out.who) && !stays(out.who) && out.title !== out.who && ` ${plain(out.title)} `.includes(` ${plain(out.who)} `)) delete out.who
  if (family === 'invite' && textOf(out.title) && !stays(out.title)) {
    // "Bartholomew Featherstonehaugh" over "And Alexandria Papadimitriou" are the two of them
    const other = /^(and|&|y|e|et|und) (\p{Lu}.*)$/iu.exec(textOf(out.line))
    if (other && /^\p{Lu}\S*(?: \p{Lu}\S*)*$/u.test(out.title) && !strangers(`${out.title} ${other[2]}`, design).length && plain(design.words).includes(plain(`${out.title} ${other[1]} ${other[2]}`))) { out.title = `${out.title} ${other[1].toLowerCase()} ${other[2]}`; delete out.line }
  }
  // "Save the date" stands once, and nobody is invited by it yet
  if (family === 'invite' && textOf(out.lead) && !stays(out.lead) && (plain(out.lead) === plain(textOf(out.title)) || kind?.id === 'save-the-date')) delete out.lead
  // "You are invited to the" over a name, with what it is below that, is a sentence broken off
  if (family === 'invite' && textOf(out.lead) && !stays(out.lead)) {
    const cut = out.lead.replace(TO, '').trim()
    if (cut !== out.lead && cut.split(' ').length > 1) out.lead = cut.replace(/(?<!\b(?:te|os|les|los|las|le|vos|lhes?|a todos) )\binvitamos$/i, 'les invitamos')
  }
  // "bus leaves 8:30 from the office": the hour is the bus's, and stays in its line
  if (textOf(out.time) && !stays(out.time)) for (const one of [...out.notes ?? [], ...out.what ?? []]) {
    const clause = textOf(one?.text) && !stays(one.text) && clauseOf(out.time, one.text, design.words)
    if (clause) { one.text = begun(lang === 'en' ? dated(clause) : clause); delete out.time; break }
  }
  // … and the office is not an address of the beach
  if (textOf(out.time) && textOf(out.place) && textOf(out.address) && !stays(out.time) && !stays(out.address)) {
    const clause = leavesFrom(out.address, out.time, design.words)
    if (clause) { delete out.address; if (TRAVELS.test(plain(out.time))) out.time = begun(clause); else { out.notes = [{ text: begun(clause) }, ...out.notes ?? []]; delete out.time } }
  }
  // "Send a text" beside "Text 555-0163"
  if (family === 'event' && textOf(out.act) && textOf(out.reach) && !stays(out.act) && strangers(out.act, design).length) { const own = tokensOf(out.act), said = tokensOf(out.reach); if (own.some((word) => said.includes(word)) && own.every((word) => said.includes(word) || ASKS.has(word))) delete out.act }
  // a "Call" by itself, and the number somewhere else on the page: "Call 555-0163"
  if (family === 'event' && textOf(out.act) && textOf(out.reach) && !stays(out.act) && !stays(out.reach) && /^[\d\s().+-]{7,20}$/.test(out.reach) && /^(?:call|text|call or text|llama|llame|ligue|appelez|anrufen)[:.!]?$/i.test(out.act.trim())) { out.reach = `${begun(out.act.trim().replace(/[:.!]$/, ''))} ${out.reach.trim()}`; delete out.act }
  // "at 7": a 7 by itself is no hour
  if (['event', 'invite'].includes(family) && lang === 'en' && /^\d{1,2}$/.test(textOf(out.time) ?? '') && !stays(out.time) && new RegExp(`\\bat ${out.time}\\b(?!:)`, 'i').test(design.words)) out.time = `At ${out.time}`
  // "Saturday Sunday Feb 6 and 7" as they wrote it: "Saturday and Sunday Feb 6 and 7"
  for (const part of ['day', 'time', 'place', 'address', 'price']) if (textOf(out[part]) && !stays(out[part])) { const own = asWritten(out[part], design.words); if (own) out[part] = lang === 'en' ? dated(own) : own }
  // "77 Quail Run Rd" with "Bend" over it is one address
  if (textOf(out.place) && textOf(out.address) && /^\d/.test(out.address) && !/\d/.test(out.place) && design.words.includes(`${out.address}, ${out.place}`) && out.address.length + out.place.length < 46) { out.place = `${out.address}, ${out.place}`; delete out.address }
  // ("dinner after maghrib" under "Eid dinner": a word of theirs that stands nowhere else on the page is no saying again)
  const alone = (text) => { const others = new Set(textsIn(out, family).filter((one) => one.text !== text).flatMap((one) => wordsIn(one.text))), theirs = new Set(wordsIn(design.words)); return wordsIn(text).some((word) => word.length > 1 && !FILLS.has(word) && theirs.has(word) && !others.has(word)) }
  // what the title says stands once: "Closed for inventory", then "Jan 11 and 12"
  if (textOf(out.title)) for (const [list, key] of [['facts', 'value'], ['what', 'text']]) if (family !== 'news' && Array.isArray(out[list])) {
    for (const one of out[list]) if (textOf(one[key]) && !stays(one[key]) && plain(one[key]).startsWith(`${plain(out.title)} `)) { const rest = one[key].slice(out.title.length).replace(/^[\s,:.–-]+(?:on |from |until (?=$))?/i, ''); if (/\d/.test(rest) && plain(one[key]).endsWith(plain(rest))) one[key] = begun(rest) }
    out[list] = out[list].filter((one) => !textOf(one[key]) || stays(one[key]) || /\d/.test(one[key]) || ONLY.test(plain(one[key])) || !stems(one[key]).length || !stems(one[key]).every((word) => stems(out.title).includes(word)) || (list === 'what' && alone(one[key])))
  }
  // "my daughter, she is 16" is said to us
  if (family === 'event' && lang === 'en') for (const one of out.what ?? []) { const age = /^(?:she|he)(?: is|'s|’s) (\d{1,2})$/i.exec(textOf(one.text)); if (age && !stays(one.text)) one.text = `${age[1]} years old` }
  // a line that says the title once more, or only names they already have
  if (textOf(out.line) && !stays(out.line) && !/\d/.test(out.line)) {
    const said = new Set(stems([out.title, out.lead, out.who, out.name, out.front, out.host].map(textOf).join(' '))), own = stems(out.line)
    if (own.length && own.filter((word) => said.has(word)).length >= own.length / 2 && !alone(out.line)) delete out.line
    // (what they said themselves stands further down: "Dinner and dancing after")
    else if (strangers(out.line, design).length && [...out.notes ?? [], ...out.what ?? []].some((one) => { const theirs = stems(textOf(one?.text)); return theirs.length > 1 && theirs.every((word) => own.includes(word)) })) delete out.line
  }
  // "Will you come sledding with us? Come and sled with us.": the same thing asked twice
  const heads = (part) => [...new Set((plain(part).match(/\p{L}{4,}/gu) ?? []).filter((word) => !LIGHT.has(word)).map((word) => word.slice(0, 4)))].sort().join(' ')
  const once = (text) => { const parts = text.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) ?? [text]; return parts.filter((part, i) => !i || /\d/.test(part) || !heads(part) || plain(design.words).includes(plain(part).replace(/[.!?]+$/, '').trim()) || !parts.slice(0, i).some((other) => heads(part) === heads(other))).join('').trim() }
  if (family === 'news') for (const one of [out.lead, ...out.stories ?? []]) if (textOf(one?.body) && !stays(one.body)) one.body = once(one.body)
  // "Science fair projects" under "Science fair"
  if (Array.isArray(out.what) && textOf(out.title)) {
    const title = stems(out.title)
    const again = ({ text }) => { const own = stems(text ?? ''); return title.length && !/\d/.test(text ?? '') && !saysOf(text).size && !stays(text) && own.length <= title.length + 1 && title.every((word) => own.includes(word)) && !alone(text) }
    // (one after the other: of two lines that hold the same word of theirs, one stays)
    for (const one of [...out.what]) if (again(one)) out.what = out.what.filter((other) => other !== one)
  }
  return out
}
