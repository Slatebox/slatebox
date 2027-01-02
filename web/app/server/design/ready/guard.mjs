// The agent's words for a template, held to what the person said. Two sorts of parts (lib/families.mjs): one that is a fact (a day, a
// place, a phone, whose page it is) holds their words and nothing else; one that is written for them ("two good places to be: on
// the hill, or at the bottom of it") may be new, and holds no number, date, price, offer, contact or name they did not give. What a
// first answer gets wrong goes back once (ask.mjs askMend); what is still wrong becomes a stand-in or leaves, never a guess.
//
//   readAnswer(answer, family)          the parts of an answer, tidy: { content, choices, lang }
//   checkContent(content, family, ctx)  { bad: [{ part, text, why }], missing: [{ said, why }] }
//   mended(content, family, parts)      the content with the parts of a second answer in place
//   without(content, bad)               the content with those parts empty
//   placedIn(content, family, missing)  the content with what is missing set where such a thing goes, in their own words, and what found no place
//
// ctx: { design (designContext), foreign: they asked for another language than they wrote in }. Pure.
import { isDelivery } from './bills.mjs'
import { isHeading, reasonOf } from './award.mjs'
import { exactIn } from '../../exec/design-words.mjs'
import { besideClaims, safetyMadeUp } from '../safety.mjs'
import { stillOwed } from '../asides.mjs'
import { clauseOf, isBareNumber, numbersWithWords, onlyWhen, saysAlready, standsAlone, standsAsOwn, standsBehind, streetsOn, withItsWords } from '../number-words.mjs'
import { DATED, STOP } from './marks.mjs'
import { mayBeTakenBack } from './taken-back.mjs'
import { daysMeant, designFaults, monthsIn, nearWeekday, weekdaysIn } from '../given.mjs'
import { countsOther, daysAt, tongueSaid } from '../when-said.mjs'
import { datesLeftOut, daysLeftOut, noticesLeftOut, turnedRound, wordsLeftOut } from '../facts.mjs'
import { namesIn, strangers, tokensOf } from '../words.mjs'
import { PAGE_ID } from '../../exec/design-draft.mjs'
import { designNamed } from '../../../imports/api/common/design/request.mjs'
import { heldIn, offPage, standsIn } from '../../../imports/api/common/design/held-back.mjs'
import { KEPT_SO, WISH } from '../../../imports/api/common/design/held-words.mjs'
import { dayOf, daysSaid, hourOf, hoursApart, numbersSaid, saysByHand, wholeSaid } from './said.mjs'
import { THINGS } from '../things/index.mjs'
import { thingsIn } from '../things/pick.mjs'
import { FACT_KINDS } from './samples.mjs'
import { told, wants } from './box.mjs'
import { FAMILIES } from './lib/families.mjs'
import { LIST } from './kinds-list.mjs'
import { plain } from './kinds.mjs'
import { STREET, namesPaper } from './sure.mjs'
import { WHERE } from './gathered.mjs'
import { costsAll } from './one-price.mjs'

const tidy = (text) => (typeof text === 'string' ? text.normalize('NFC').replace(/[^\S\n]+/g, ' ').replace(/ ?\n+ ?/g, ' ').replace(/ ?— ?/g, ', ').trim() : '')
const isText = (spec) => Array.isArray(spec)
// what code writes itself is never read from an answer
const written = (spec) => spec[2] !== 'code'

/** One group of parts from an answer, unknown fields and empty texts gone. */
function readParts(parts, value) {
  const out = {}
  for (const [key, spec] of Object.entries(parts)) {
    const given = value?.[key]
    if (isText(spec)) { if (written(spec) && tidy(given)) out[key] = tidy(given) } else if (spec.most) {
      const list = (Array.isArray(given) ? given : []).slice(0, spec.most).map((one) => readParts(spec.of, typeof one === 'string' && 'text' in spec.of ? { text: one } : one)).filter((one) => Object.keys(one).length)
      out[key] = list
    } else out[key] = readParts(spec.of, given)
  }
  // the box beside the lead: what each fact is about, one of ours
  if ('facts' in out) out.facts = out.facts.map((fact, i) => ({ ...fact, about: FACT_KINDS.includes(value?.facts?.[i]?.about) ? value.facts[i].about : 'what' })).filter(({ value: text }) => text)
  return out
}
const KIN = "(?:son|daughter|grandson|granddaughter|husband|wife|nephew|niece)(?:s|'s|’s|s'|s’)?", THEIR_OWN = new RegExp(`^(?:(?:my|our) (?:${KIN}|(?:kid|child|children|boy|girl|mom|mum|dad|brother|sister|friend|partner)(?:s|'s|’s|s'|s’)?)|${KIN}) (?!(?:and|of|&) )`, 'iu')
export function readAnswer(answer, family) {
  if (!answer || typeof answer !== 'object') return null
  const content = readParts(FAMILIES[family].parts, answer.words ?? answer), thing = tidy(answer.thing)
  for (const key of ['jobs', 'school']) if (content[key]) content[key] = content[key].filter((one) => one.title || one.what || one.at)
  if (content.stories) content.stories = content.stories.filter(({ title, body }) => title && body)
  if (content.sections) content.sections = content.sections.filter(({ items }) => items?.length)
  // ("our third grade class" is whose page it is, said by one of them. Our Lady of Grace keeps her name)
  // ("my son's swim team" is how they know it and no name of it: it is asked for. "My son's Little League" has one)
  for (const part of ['from', 'host']) if (typeof content[part] === 'string') { const known = THEIR_OWN.exec(content[part])?.[0]; if (known) { content[part] = content[part].slice(known.length); if (!/^\p{Lu}/u.test(content[part])) { delete content[part]; continue } } content[part] = content[part].replace(/^(?:[Oo]ur|[Mm]y) (?=\p{Ll})/u, '').replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()) }
  if (thing) content.thing = thing
  if (['day', 'always', 'news'].includes(answer.occasion)) content.occasion = answer.occasion
  const examples = examplesOf(answer.examples, family)
  if (examples) content.examples = examples
  return { content, about: { about: answer.about, takesFrom: answer.takesFrom, noLonger: answer.noLonger, matter: answer.matter }, toUs: Array.isArray(answer.onlyToUs) ? answer.onlyToUs.map(tidy).filter(Boolean) : null, lang: tidy(answer.lang).toLowerCase().slice(0, 2) || 'en', choices: (Array.isArray(answer.choices) ? answer.choices : []).map((one) => ({ template: tidy(one?.template), scene: tidy(one?.scene) })).filter(({ template }) => template).slice(0, 6) }
}

// Examples to type over (complete.mjs sets them, and only where a person named nothing at all): plain names, no figure and nobody's name.
const example = (text, most) => { const one = tidy(text).replace(/[.:]$/, ''); return one && one.length <= most && !/[\d$€£@<>{}[\]]|https?:/.test(one) && !TITLE.test(one) ? one : null }
function examplesOf(given, family) {
  if (family !== 'list') return null
  const groups = (Array.isArray(given) ? given : []).slice(0, 2).map((group) => ({ name: example(group?.name, 24), items: [...new Set((Array.isArray(group?.items) ? group.items : []).map((one) => example(one, 38)).filter(Boolean))].slice(0, 4) })).filter(({ items }) => items.length > 1)
  return groups.length ? groups : null
}

/** Every text of a content with its place: [{ part: 'stories.0.title', text, spec }]. */
export function textsIn(content, family, { samples = false } = {}) {
  const out = [], walk = (parts, value, at) => {
    for (const [key, spec] of Object.entries(parts)) {
      const here = at ? `${at}.${key}` : key, given = value?.[key]
      if (isText(spec)) { const text = given && typeof given === 'object' ? (samples ? given.text : null) : given; if (typeof text === 'string' && text) out.push({ part: here, text, spec, ...(given?.sample && { sample: true, asks: given.asks }) }) } else if (spec.most) (given ?? []).forEach((one, i) => walk(spec.of, one, `${here}.${i}`))
      else walk(spec.of, given, here)
    }
  }
  walk(FAMILIES[family].parts, content, '')
  return out
}

// ---- what a written part may not say ------------------------------------------------------------------------------------------

// Counts are facts ("three altos", "forty sleds"); one and two are ordinary words.
const COUNTS = /(?<!\p{L})(?:three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|dozens?|half|double)(?!\p{L})/giu
const FIGURE = Object.fromEntries('three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ').map((word, i) => [word, i + 3]).concat('thirty forty fifty sixty seventy eighty ninety'.split(' ').map((word, i) => [word, (i + 3) * 10])))
// ("once" is eleven in Spanish and an ordinary word in English)
const COUNTS_ELSEWHERE = /(?<!\p{L})(?:tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|veinte|cien|quatro|sete|oito|nove|dez|vinte|cem|trois|quatre|cinq|sept|huit|neuf|dix|douze|vingt|cent|drei|vier|fünf|sechs|sieben|acht|neun|zehn|zwölf|zwanzig|hundert)(?!\p{L})/giu
// (lang 'any': nobody knows for sure which one it is, so all of them count, but for the word that is English besides)
const COUNTS_ANYWHERE = new RegExp(COUNTS_ELSEWHERE.source.replace('|once|', '|'), 'giu')
const elsewhere = (lang) => (lang === 'en' ? [] : [lang === 'any' ? COUNTS_ANYWHERE : COUNTS_ELSEWHERE])
// a day or an hour in words
const WHEN = /(?<!\p{L})(?:today|tonight|tomorrow|yesterday|noon|midnight|this (?:week|weekend|morning|afternoon|evening|month|year)|next (?:week|weekend|month|year)|last (?:week|weekend|month|year|night)|every (?:week|month|day|year)|weekly|monthly|daily|annual(?:ly)?|hoy|mañana por|esta (?:noche|semana)|hoje|amanhã|aujourd['’]hui|demain|ce soir|heute|morgen|gestern|jeden|jährlich)(?!\p{L})/giu
// what only they can offer, promise or ask for, in five languages
const OFFERS = /(?<!\p{L})(?:free(?! to| of)|for free|no charge|discounts?|coupons?|sales?|deals?|prizes?|troph(?:y|ies)|medals?|awards?|winners?|refunds?|guarantee\w*|warranty|parking|tickets?|admission|registration|register|sign[- ]?ups?|rsvp|deadline|donations?|raffle|refreshments?|snacks?|hot chocolate|cocoa|cookies|coffee and|lunch|dinner|breakfast|barbecue|childcare|all ages|ages|rain or shine|limited|drop[- ]?ins?|walk-ins?|walk ins|certified|licensed|insured|award-winning|organic|homemade|since|founded|established|years of|required|must be|gratis|gratuit\w*|kostenlos\w*|umsonst|descuento\w*|desconto\w*|remises?|rabatte?|premios?|prêmios?|gagnants?|preise|gewinn\w*|estacionamiento|estacionamento|parkplätze|entradas?|ingressos?|billets?|eintritt\w*|anmeldung\w*|inscripci\w+|inscriç\w+|inscription\w*)(?!\p{L})/giu
// somebody said something, or it has been
const QUOTED = /[“”«»„]|(?<!\p{L})(?:says|said|told us|dice|dijo|diz|disse|dit|sagt|sagte)(?!\p{L})/iu
// a name is a capital inside a sentence. In German every noun has one, so there only a title before a name is read
const TITLE = /(?<!\p{L})(?:Mr|Mrs|Ms|Miss|Dr|Pastor|Pastora|Father|Sister|Brother|Rev|Reverend|Deacon|Coach|Principal|Professor|Señora?|Don|Doña|Padre|Irmão|Irmã|Dona|Seu|Monsieur|Madame|Père|Herr|Frau|Pfarrer|Pfarrerin|Familie)\.? \p{Lu}\p{Ll}+/u
function newNames(text, design, lang, week = false) {
  const titled = TITLE.exec(text)?.[0]
  if (titled && strangers(titled.split(' ').at(-1), design).length) return [titled]
  if (lang === 'de') return []
  const words = text.split(/\s+/), capitals = words.filter((word, i) => /^["“(]?\p{Lu}/u.test(word) && (!i || strangers(word, design).length)).length
  // (a line in capitals or in Title Case tells nothing of names: every word of it that is not theirs and not ordinary is asked about)
  if (words.length > 3 && capitals > words.length * 0.6) return null
  const said = `${design.words}\n${design.known ?? ''}`, theirs = week ? daysSaid(said) : daysMeant(said)
  return words.slice(1).filter((word, i) => /^["“(]?\p{Lu}\p{Ll}/u.test(word) && !/[.!?:…]["”)]?$/.test(words[i])).map((word) => word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).filter((word) => !/^(?:I|I['’]\w+)$/.test(word) && strangers(word, design).length && !(weekdaysIn(word).size && [...weekdaysIn(word)].every((day) => theirs.has(day))))
}
// ("we won the league": they are the winners of it, and nothing is offered. "we won't" is no win)
const WON = /\bwon\b(?!'t)/
const root = (word) => plain(word).replace(/(?:ies|es|s|ing|ed)$/, '')
/** Why a text written for them can't stand, or null. */
export function writtenFault(text, { design, foreign = false, lang = 'en', may = () => false, title = false, week = false }) {
  const said = `${design.words}\n${design.known ?? ''}`, have = new Set(tokensOf(said)), roots = new Set(tokensOf(said).map(root))
  // ("Fifty years" is their "50th anniversary")
  const figures = new Set((said.match(/\d+/g) ?? []).map(Number)), theirs = (found) => tokensOf(found).every((word) => have.has(word) || roots.has(root(word)) || figures.has(FIGURE[word]) || (/^winners?$/.test(word) && WON.test(plain(said))))
  const numbers = (text.match(/\d+(?:[.,:]\d+)*/g) ?? []).filter((number) => !given(number, design) && !may(number))
  if (numbers.length) return `it says ${numbers.slice(0, 3).join(', ')}, which they never gave`
  const contacts = exactIn(text).found.filter(({ kind, said: one }) => kind !== 'price' && !plain(said).includes(plain(one)) && !plain(said).replace(/\D/g, '').includes(one.replace(/\D/g, '') || '-'))
  if (contacts.length) return `it gives a contact they never gave (${contacts[0].said})`
  // (short names and letters are days on the plan of a week alone: "Mar 5" is a month, "Sam" a boy and "Butte MT" a town)
  // ("Mon anniversaire" is no Monday: a short name of theirs is their own word, whatever it means)
  const named = week ? daysSaid(said, { whole: true }) : daysMeant(said), others = text.replace(/(?<!\p{L})(?:mon|tues?|wed|thur?s?|fri|sat)(?!\p{L})/giu, (word) => (have.has(word.toLowerCase()) ? '_' : word)), days = [...weekdaysIn(others)].filter((day) => !named.has(day) && !design.dates.some(({ weekday }) => weekday === day)), months = [...monthsIn(text)].filter((month) => !monthsIn(said).has(month) && !design.dates.some((date) => date.month === month) && !may(month))
  if (days.length || months.length) return `it names a ${days.length ? 'weekday' : 'month'} they never gave`
  if (!foreign) for (const [pattern, why] of [[COUNTS, 'a number'], ...elsewhere(lang).map((pattern) => [pattern, 'a number']), [WHEN, 'a time'], [OFFERS, 'something they never offered or asked for']]) {
    const found = [...text.matchAll(pattern)].map(([word]) => word).find((word) => !theirs(word))
    if (found) return `it says ${why} ("${found}")`
  }
  if (QUOTED.test(text) && !QUOTED.test(said)) return 'it quotes somebody they did not quote'
  // a newsletter's own name has its capitals: "The January Letter". A saint or a mountain in it is somebody's
  const names = title ? [...(TITLE.exec(text) ?? []).slice(0, 1), ...(/(?<!\p{L})(?:St|Saint|San|Santa|Mount|Mt|Lake|Fort|Our Lady)\.? \p{Lu}\p{L}+/u.exec(text) ?? [])].filter((name) => strangers(name, design).length) : newNames(text, design, lang, week)
  if (names === null) return 'write it as a sentence, with a capital only where a sentence has one'
  if (names.length && !foreign) return `it names ${names.slice(0, 2).join(' and ')}, whom or which they did not name`
  if (/https?:|<|>|\{|\}|\[|\]/.test(text)) return 'it holds marks that are no words'
  return null
}
const bare = (number) => String(number).replace(/[.,:]0+$/, '').replace(/\D/g, '')
/** Whether a number is theirs, in any way of writing it: "4:30-7pm" gives 4:30 too. */
function given(number, design) {
  const said = `${design.words}\n${design.known ?? ''}`, key = bare(number)
  return (said.match(/\d+(?:[.,:-]\d+)*/g) ?? []).some((one) => bare(one) === key || [...one.split('-'), ...one.split(/[-:]/)].some((part) => bare(part) === key)) || numbersSaid(said).has(Number(key)) || design.dates.some(({ year, month, day }) => [year, day, month + 1].map(String).includes(key))
}

// A fact is their words. Small words that join them are free, and so is what a day has besides: its weekday, its year.
const AROUND = new Set('open doors door from until till starts start begins ends corner between near next behind by free ask call text email with join us see you there o’clock uhr h ab bis desde hasta de das às'.split(' '))
export function factFault(text, { design, foreign = false, week = false }) {
  // (on the plan of a week a day of theirs is written out: "Montag" for "Mo", "Wednesday" inside "mon-fri", and "daily" is every one of them)
  const said = `${design.words}\n${design.known ?? ''}`, days = week ? daysSaid(said, { whole: true }) : null, theirDay = (word) => week && (word === 'feira' || days.has(dayOf(word)) || wholeSaid(word, said))
  const wrong = strangers(text, design, (word) => foreign || /^\d/.test(word) || theirDay(word) || (AROUND.has(word) && /\d/.test(text)))
  if (wrong.length) return `it holds words they never gave: ${wrong.slice(0, 4).join(', ')}. Only their own words go here; leave it empty if they gave none`
  return writtenFault(text, { design, foreign: true, lang: 'de', week })
}

// What somebody's own work was, in their words with a little grammar around them ("I cared for" → "Cared for"): the same words in
// another ending, and small words that say nothing. A skill, a success or a trait they did not name is a word of ours, and goes back.
const GLUE = new Set(('i my me who that which while also as both each every across including during where when than through over under after before into then was were been have has had it its this their our we '
  + 'work worked working que como donde cuando mi mis me su sus mas tambien fue era soy trabajo trabaje meu minha meus minhas onde tambem foi sou trabalho trabalhei quand comme mon ma mes je suis dans chez avec aussi sur ich als bei mit war bin meine mein sowie auch seit habe').split(' '))
// what asks somebody for something says it with these
const ASKING = new Set('please need needs help let know tell send write email call text reply get touch looking want to at or by if you can would could soon por favor necesitamos ayuda avisa escribe llama precisamos ajuda avise escreva ligue besoin aide merci ecrire appeler bitte brauchen hilfe schreibt ruft meldet'.split(' '))
export function nearFault(text, { design, foreign = false, lang = 'en', asks = false }) {
  const roots = new Set(tokensOf(`${design.words}\n${design.known ?? ''}`).filter((word) => word.length > 3).map(root)), same = (word) => word.length > 3 && (roots.has(root(word)) || [...roots].some((one) => one.length > 4 && root(word).length > 4 && (one.startsWith(root(word)) || root(word).startsWith(one)) && Math.abs(one.length - root(word).length) <= 3))
  const wrong = strangers(text, design, (word) => foreign || GLUE.has(plain(word)) || (asks && ASKING.has(plain(word))) || same(plain(word)))
  if (wrong.length) return `it says of them what they never said: ${wrong.slice(0, 4).join(', ')}. Use only what they told, in their words; leave it empty if they told nothing`
  return writtenFault(text, { design, foreign: true, lang: 'de' }) ?? (foreign ? null : countFault(text, design, lang))
}
/** A number in words that is not theirs, or null. */
function countFault(text, design, lang) { const have = new Set(tokensOf(`${design.words}\n${design.known ?? ''}`)); const found = [...text.matchAll(COUNTS), ...elsewhere(lang).flatMap((pattern) => [...text.matchAll(pattern)])].map(([word]) => word).find((word) => !tokensOf(word).every((one) => have.has(one))); return found ? `it says a number ("${found}")` : null }

// ---- the parts and the page ---------------------------------------------------------------------------------------------------

const nodesOf = (texts, page) => [{ options: { id: PAGE_ID, text: '', x: 0, y: 0, xPos: 0, yPos: 0, width: page.width, height: page.height } }, ...texts.map((text, i) => ({ options: { id: `w${i}`, text, x: 10, y: 10, xPos: 10, yPos: 10, width: 10, height: 10 } }))]
const spelledOut = (text) => String(text).replace(/(?<![\d./-])(\d{1,2}(?::\d\d)?) ?[-–—] ?(\d{1,2}(?::\d\d)?)(?![\d/-]|\.\d)/g, '$1 to $2')
const HANGS = /(?<!\p{L})(?:h[aä]ng(?:t|en|s|ing)?|aush[aä]ngen|goes up|(?:will |to )?(?:be )?(?:put|taped|pinned|posted) up|cuelga|colgar|colgad[oa]|pegad[oa]|affich[eé]e?|accroch\p{L}+)(?!\p{L})[^.!?\n]*/giu
const SIZE = /^(?:(?:16|9|4|3|1|5|2):(?:16|9|4|3|1|5|2)|\d{3,4} ?[x×] ?\d{3,4}(?: ?px)?|\d{1,2}(?:\.\d)? ?[x×] ?\d{1,2}(?:\.\d)?(?: ?(?:in|inch|inches|cm))?|A[3-6])(?:,? (?:portrait|landscape|format|ratio))?$/i
// ("Sat 9-2, closed Sun", "pas le lundi": the day alone would say that they are open)
const SHUT = /(?<!\p{L})(?<!(?:why|pourquoi|warum|waarom|perché|por qué|por que) )(?:closed|shut|not|except|cerrado|excepto|salvo|menos|no(?= (?:el|los) )|fechado|exceto|não|fermé|pas|sauf|geschlossen|nicht|außer|gesloten|niet|behalve|chiuso|tranne)(?: (?:on|el|los|aos?|le|am))?((?:(?:,| and| &| y| e| et| und)? \p{L}{3,}\.?)+)/giu
const shutOn = (day, words) => { for (const [all, days] of words.matchAll(SHUT)) { const named = days.match(/\p{L}{3,}/gu), stop = named.findIndex((one) => !weekdaysIn(`every ${one}`).size && !/^(?:and|und)$/i.test(one)), own = stop < 0 ? named : named.slice(0, stop); if (own.some((one) => weekdaysIn(`every ${one}`).has([...weekdaysIn(day)][0]))) return all.slice(0, all.lastIndexOf(own.at(-1)) + own.at(-1).length) } return null }
/** What they gave that is on no part of the page: [{ said, why }]. texts: what stands on it. */
export function leftOut(texts, design) {
  if (design.only || !texts.length) return []
  const page = texts.join('\n'), out = [], add = (said, why, how = null, street = null) => { if (said && !out.some((one) => plain(one.said) === plain(said))) out.push({ said: String(said).replace(/\s+/g, ' ').trim().slice(0, 90), why, ...(how && { [how]: true }), ...(street && { street }) }) }
  const belongs = numbersWithWords(design.words), counts = countsIn(design.words).filter(({ at }) => !belongs.some((one) => at >= one.at && at < one.at + one.said.length))
  // (a street is owed in the clause it stands in. before: what they wrote in front of the only one there is, by which placedIn knows whether it is the page's)
  const streets = belongs.filter(({ kind }) => kind === 'street'), only = new Set(streets.map(({ said }) => plain(said))).size === 1
  const owesStreet = (one) => {
    const around = aroundNumber(one.number, design.words, one.digits), own = clauseOf(one.number, design.words, one.digits) ?? one.said, alone = plain(own) === plain(one.said), whole = !alone && around?.includes(one.said) && !/\d/.test(around.replace(one.said, ''))
    // ("Town Hall, 7 birch lane for tickets": behind a mark it is the page's only where it ends at one too)
    const before = String(design.words).slice(0, one.at), parted = /[,;:!?()\n.–—-]\s*$/.test(before), ends = /^\s*(?:$|[,;!?)\n.])/.test(String(design.words).slice(one.at + one.said.length))
    // (the pieces before it, each with its label: "Tickets: the bakery". "tickets at the bakery, 7 birch lane" is named with the piece before the street)
    const pieces = alone ? piecesBefore(before) : [], last = pieces.at(-1)?.text, full = last ? `${last}${last.endsWith(':') ? '' : ','} ${own}` : own
    add(whole ? around : full.length > 88 ? `${last.split(/\s+/).slice(-6).join(' ')}, ${own}` : full, 'a number of theirs', whole ? 'whole' : 'told', { said: one.said, before: only && (ends || !parted) ? before : '', alone: alone && ends, pieces, only })
  }
  const faults = designFaults(nodesOf(texts.map(spelledOut), design.page), { ...design, id: 'menu', words: spelledOut(design.words), colors: [], avoid: [], own: texts.map(spelledOut) })
  const phones = exactIn(design.words).found.filter(({ kind }) => kind === 'phone').map(({ said }) => said)
  for (const fault of faults) {
    const numbers = /^it leaves out ([\d, ]+), which/.exec(fault)?.[1]
    for (const number of numbers?.split(', ') ?? []) if (!onlyCounts(number, design.words)) {
      const ownStreets = streets.filter((one) => one.number === number)
      if (ownStreets.length) {
        ownStreets.forEach(owesStreet)
        for (const clause of clausesOf(number, design.words)) if (!ownStreets.some(({ said }) => clause.includes(said))) add(clause, 'a number of theirs', 'told')
        continue
      }
      // ("4 evenings: March 3, March 10", "30th birthday june 5 at 6 pm our place": it is a line of its own, and the numbers beside it are none of it)
      const around = aroundNumber(number, design.words), its = [...belongs.filter((one) => standsAlone(one, design.words)), ...counts.filter(({ alone }) => alone)].find((one) => one.number === number)?.said, alone = its && around && /\d/.test(around.replace(its, '')) ? its : null
      // (what nobody can cut out without turning it is named in the reply by its whole clause: "Kinder unter 6 frei" is no "6 frei")
      const sure = alone ?? (around ? null : withItsWords(number, design.words) ?? its)
      if (sure) add(sure, 'a number of theirs', 'whole')
      else if (around && isDirection(around)) add(around, 'a number of theirs', 'drawn')
      else if (around) add(around, 'a number of theirs')
      // ("Ana 06 12 34 56 78": its first digits are no number of their own)
      else if (!phones.some((phone) => new RegExp(`(?<!\\d)${number}(?!\\d)`).test(phone))) for (const clause of clausesOf(number, design.words)) add(clause, 'a number of theirs', 'told')
    }
    if (/^these exact words are missing/.test(fault)) for (const [, line] of fault.matchAll(/"([^"]*)"/g)) add(line, 'words they asked for exactly')
  }
  const numbers = new Set(page.match(/\d+/g) ?? []), stands = (number) => numbers.has(number) || numbersSaid(page).has(Number(number))
  // (the "8" of "8 rue du Port" stands in "18 h", and the street is not there for it)
  const named = belongs.length ? streetsOn(page) : null
  for (const one of belongs) if (one.kind === 'street' && !(stands(one.number) && named(one.said))) owesStreet(one)
  // ("4 evenings" over dates of the 14th and the 24th: how many there are stands nowhere)
  for (const { said, number, at, alone } of counts) if (!stands(number) && !onlyCounts(number, design.words) && !out.some((one) => one.said.includes(said))) add(alone ? said : clauseOf(number, design.words, at) ?? said, 'a number of theirs', alone ? 'whole' : 'told')
  for (const { said, kind } of exactIn(design.words).found) if (kind !== 'price' && !plain(page).includes(plain(said)) && !(kind === 'phone' && page.replace(/\D/g, '').includes(said.replace(/\D/g, '')))) add(said, `a ${kind} of theirs`)
  for (const { said, at } of pricesOff(page, design.words)) add(aroundNumber(said, design.words, at) ?? said, 'a price of theirs')
  for (const day of daysLeftOut(texts, design.words, design.dates)) add(shutOn(day, design.words) ?? dayAsSaid(day, design.words) ?? day, 'a day of theirs')
  // (what may be a day, "pizzas mié", and a day before another number, "yard sale sat 12 Oak St", is owed as the word they wrote: no day is made of it, and no line is cut out of their sentence)
  const here = daysMeant(page)
  for (const one of daysAt(design.words)) if ((one.is === 'maybe' || countsOther(design.words, one)) && !here.has(one.day)) add(one.word, 'a word of theirs')
  for (const date of datesLeftOut(texts, design.words, design.dates)) if (!out.some(({ said }) => said.includes(date))) add(date, 'a day of theirs')
  for (const notice of noticesLeftOut(texts, design.words)) add(notice, 'something a reader must know')
  for (const word of wordsLeftOut(texts, design.words)) add(word, 'something they said')
  // ("Charlottes Web" is on the page as "Charlotte's Web")
  const bare = plain(page).replace(/['’]/g, '')
  const on = new Set(tokensOf(page)), colors = new Set([...design.colors, ...design.avoid].flatMap(({ said }) => tokensOf(said)))
  // (names beside each other are one: "The Quiet Orchard")
  // ("it hangs in the Stallgasse" is said to whoever hangs it; "Speisekarte" is what they asked for)
  const hung = (name) => [...String(design.words).matchAll(HANGS)].some(([clause]) => clause.includes(name)), what = (name) => LIST.some(([, label, , said]) => plain(label) === plain(name) || Object.values(said ?? {}).flat().some((one) => plain(one) === plain(name)))
  const off = [...new Set([...namesTitled(design.words), ...namesIn(design.words), ...linedUp(design.words)])].filter((name, i, all) => !ONLY_TITLE.test(name) && !all.slice(0, i).some((other) => other.endsWith(` ${name}`)) && !hung(name) && !what(name)).filter((name) => !tokensOf(name).every((token) => on.has(token) || colors.has(token)) && !(name.length > 3 && bare.includes(plain(name))) && !(/^(?:euros?|dollars?|pounds?)$/i.test(name) && /[€$£]/.test(page)))
  for (const name of off.reduce((all, one) => (all.length && design.words.includes(`${all.at(-1)} ${one}`) ? [...all.slice(0, -1), `${all.at(-1)} ${one}`] : [...all, one]), [])) add(TITLED_ONE.test(name) ? name : opened(name, design.words, on), 'a name of theirs')
  // (a day in that sentence stays a day of theirs, which is set on the page: only the name is named then)
  for (const { name, said } of namesDoing(design.words)) if (!tokensOf(name).every((token) => on.has(token)) && !out.some((one) => one.said.includes(name))) add(said, 'a name of theirs')
  // ("questions to Ana, 555-0148": whose number it is goes where the number goes)
  for (const one of out.filter(({ why }) => why === 'a name of theirs')) for (const reach of out.filter(({ said }) => exactIn(said).found.some(({ kind }) => kind === 'phone' || kind === 'email'))) {
    const from = design.words.indexOf(one.said), to = design.words.indexOf(reach.said, from)
    if (from >= 0 && to > from && /^(?:[,:]? ?(?:at|on|al?|en el|unter|au|no)? ?|,? \(?)$/i.test(design.words.slice(from + one.said.length, to))) { reach.said = design.words.slice(from, to + reach.said.length); out.splice(out.indexOf(one), 1); break }
  }
  // (what they said to us is on no page, and nobody asks for it back: "she means it", "for my brother", asides.mjs)
  // one thing once: "555-0142" inside "call Rosa 555-0142" (a clause that is only named in the reply takes nothing off the page)
  // (the size of the page is no word for it: "16:9", "1080x1350", "A4")
  return out.filter(({ said }) => !SIZE.test(said)).flatMap((one) => { const rest = stillOwed(one.said, texts, design); return rest ? [{ ...one, said: rest }] : [] }).filter((one, i, rest) => !rest.some((other, j) => i !== j && (!other.told || one.told) && (plain(other.said).includes(plain(one.said)) || (isBareNumber(one.said) && other.said.replace(/\D/g, '').includes(one.said.replace(/\D/g, '')))) && other.said.length > one.said.length))
}
// ("a talk by Dr. Okafor": the full stop ends no sentence. "12 Cedar Dr. Call ..." is a street)
const TITLES = '(?:Dr|Dra|Prof|Mr|Mrs|Ms|St|Sr|Sra|Srta|Hr|Fr|Mme|Mlle|Pfr|Rev)', ONLY_TITLE = new RegExp(`^${TITLES}$`, 'u'), TITLED_ONE = new RegExp(`^${TITLES}\\. `, 'u')
const TITLED = new RegExp(`(?<![\\p{L}\\p{N}])(?:${TITLES}\\. )+\\p{Lu}[\\p{L}'’-]+(?: \\p{Lu}[\\p{L}'’-]+)?`, 'gu'), STREET_BEFORE = /\d\p{L}? (?:\p{L}+\.? ){1,3}$/u
const namesTitled = (words) => [...String(words).matchAll(TITLED)].filter(({ index }) => !STREET_BEFORE.test(String(words).slice(0, index))).map(([name]) => (weekdaysIn(name).size ? name.split(' ').slice(0, 2).join(' ') : name))
// ("Priya teaches it": who does what there. "Mom will print it" and "Nadia likes green" are said to us)
const DOES = '(?:teaches|plays|sings|hosts|leads|speaks|reads|performs|cooks|bakes|coaches|judges|guides|presents|talks|dances|unterrichtet|spielt|singt|leitet|liest|spricht|kocht|moderiert|tanzt|da(?= (?:las?|los|el|un[ao]?s?|clases?|cursos?|taller(?:es)?)(?![\\p{L}]))|imparte|enseña|toca|canta|dirige|habla|presenta|lee|cocina|baila|dá|ensina|fala|apresenta|lê|cozinha|dança|donne|enseigne|joue|chante|anime|parle|présente|lit|cuisine|danse)'
const NOBODY = /^(?:Everyone|Everybody|Someone|Somebody|Anyone|Anybody|Nobody|She|Who|That|This|What|One|Each|Kids|Children|Jeder|Jemand|Niemand|Alle|Sie|Wer|Das|Todos|Todo|Alguien|Alguém|Nadie|Ninguém|Ella|Ela|Ele|Quien|Quem|Cada|Chacun|Quelqu|Personne|Elle|Qui|Cela)$/u
const DOING = new RegExp(`(?:^|[.!?\\n]\\s*)((\\p{Lu}[\\p{L}'’-]+(?: \\p{Lu}[\\p{L}'’-]+)?) ${DOES}(?![\\p{L}\\p{N}])[^.!?\\n]*)`, 'gu')
const namesDoing = (words) => [...String(words).matchAll(DOING)].map(([, said, name]) => ({ name, said: said.trim().length > 60 || /\d/.test(said) || weekdaysIn(said).size ? name : said.trim() })).filter(({ name }) => !NOBODY.test(name.split(' ')[0]) && !OURS_AT_HOME.test(name))
// ("Mom reads to the kids": who that is, a reader of the page cannot know)
const OURS_AT_HOME = /^(?:Mom|Mum|Mommy|Mama|Mamá|Mamãe|Maman|Mutti|Dad|Daddy|Papa|Papá|Papai|Vati|Grandma|Grandpa|Oma|Opa|Abuela|Abuelo|Vovó|Vovô|Mamie|Papi|Thanks|Thank|Please|Gracias|Obrigad[oa]|Merci|Danke|Bitte)$/u
// what a page is made of, in the languages read here: "with 3 photos", "in 2 Farben", "50 copies" is said to the one who draws it
const DRAWN = /^(?:photos?|photographs?|pictures?|images?|drawings?|illustrations?|icons?|colou?rs?|lines?|columns?|rows?|pages?|sides?|sizes?|copies|versions?|ideas?|options?|drafts?|variants?|variations?|fonts?|inch(?:es)?|pixels?|px|cm|mm|fotos?|bildern?|farben?|zeilen?|spalten?|seiten?|exemplaren?|versionen|varianten?|ideen|entwurfen?|vorschlagen?|linien|grossen|couleurs?|lignes?|colonnes?|tailles?|exemplaires?|idees?|propositions?|dessins?|imagen(?:es|s)|colores|lineas|columnas|paginas?|tamanos|copias|versiones|opciones|dibujos|cores|linhas|colunas|tamanhos|versoes|ideias|opcoes|desenhos|immagini|colori|righe|colonne|pagine|dimensioni|copie|versioni|idee|disegni|kleuren|regels|kolommen|versies|afbeeldingen|tekeningen|pouces|pulgadas|polegadas|pollici|zoll)$/
/** Whether a clause may only say how the page is to be made: "in 2 Farben", "avec 2 couleurs seulement", "50 copies", "4 versions of a poster". It is named in the reply then, and never set. */
const TO_DRAW = /^(?:please |bitte )?(?:draw|sketch|zeichne|male|dessine[zr]?|dibuja|desenhe|disegna|make (?:the|all) (?:numbers?|letters?|words?|text|title|heading)) /
const isDirection = (clause) => { if (TO_DRAW.test(plain(clause))) return true; const [, word] = /^(?:.{0,60}?(?<!\p{L})(?:flyer|poster|plakat|affiche|cartel|cartaz|locandina|volantino|flugblatt|folleto|panfleto|sign) )?(?:(?:in|with|mit|avec|en|con|com|met|only|nur) )?\d{1,3} (\p{L}+)(?: (?:and|und|y|e|et|en|ed) \d{1,3} \p{L}+){0,3}(?: (?:only|seulement|solo|solamente|nur|apenas|alleen|please|bitte))?$/iu.exec(String(clause).trim()) ?? []; const [, made] = /(?<!\d)\d{1,3} (\p{L}+) (?:of|for|von|für|de|del|para|pour|di|per|van|voor|da|do) (?:\p{L}+ ){0,3}?(?:flyers?|posters?|plakate?s?|affiches?|cartel(?:es)?|cartaz(?:es)?|locandin[ae]|volantin[oi]|invitations?|einladung(?:en)?|signs?|menus?)(?!\p{L})/iu.exec(String(clause)) ?? []; return [word, made].some((one) => one && DRAWN.test(plain(one))) }
/** The clauses a number stands in, one for each place of it. */
const clausesOf = (number, words) => [...new Set([...String(words).replace(/[^\S\n]/g, ' ').matchAll(new RegExp(`(?<![\\p{L}\\d.,:/-])${String(number).replace(/\D/g, '[^\\d\\n]')}(?!\\d|[.,:]\\d)`, 'gu'))].slice(0, 4).map(({ index }) => clauseOf(number, words, index)).filter(Boolean))]
/**
 * How many there are of something, as they wrote it: "4 evenings", "12 places". No hour, no day, no price, no age, and nothing the page is
 * made of. alone: it is a piece of its own between two marks, so it says the same wherever it stands ("no more than 6 people" does not).
 */
const countsIn = (words) => [...String(words).matchAll(/(?<![\p{L}\d.,:/#$€£-])(\d{1,2}) (\p{Ll}[\p{L}'’-]{2,})(?![\p{L}\d])/gu)].map(({ 0: said, 1: number, 2: word, index }) => ({ said, number, at: index, word: plain(word), alone: /(?:^|[,;:.!?(\n–—])\s*$/.test(String(words).slice(Math.max(0, index - 4), index)) && /^\s*(?:$|[,;:.!?)\n])/.test(String(words).slice(index + said.length, index + said.length + 4)) }))
  .filter(({ word }) => !DRAWN.test(word) && !AROUND.has(word) && !GLUE.has(word) && !ASKING.has(word) && !monthsIn(word).size && !/^(?:mars|may|mar|uhr|uur|ore|horas?|heures?|euros?|dollars?|pounds?|francs?|franken|cents?|zloty|kronen|noon|minutes?|minuten|minutos?|minuti|hours?|stunden?|percent|prozent)$/.test(word) && !weekdaysIn(word).size)
// (the "1." before the first of some names is no number of theirs. "7. Klasse", "1. Preis" and "4. bis 9. Juni" are)
function onlyCounts(number, words) {
  const lines = String(words).split('\n').map((line) => line.trim()), counted = lines.filter((line) => /^\d{1,2}[.)]\s/.test(line)), names = counted.map((line) => LINED.exec(line)?.[1].split(' ')[0])
  const list = counted.length > 1 && counted.every((line, i) => Number.parseInt(line, 10) === i + 1 && names[i]) && new Set(names).size === names.length
  return list && lines.every((line) => !new RegExp(`(?<!\\d)${number}(?!\\d)`).test(counted.includes(line) ? line.replace(/^\d+/, '') : line))
}
// (names one to a line: "Priya", "Marco", "Imani")
const LINED = /^(?:[-•*]\s*|\d{1,2}[.)]\s+)?(\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){0,2})[,;.]?$/u
function linedUp(words) {
  const lines = String(words).split('\n').map((one) => LINED.exec(one.trim())?.[1] ?? null)
  return lines.filter((one, i) => one && (lines[i - 1] || lines[i + 1]) && !weekdaysIn(one).size && !OURS_AT_HOME.test(one))
}
/** A name with the word that opens its line, which a capital alone does not tell for a name: "Street Elementary" is "Maple Street Elementary". */
function opened(name, words, on) {
  const line = String(words).split(/\n|[.!?:]\s/).map((one) => one.trim()).find((one) => one.split(' ').slice(1).join(' ').startsWith(name)), first = line?.split(' ')[0] ?? ''
  return /^\p{Lu}[\p{L}'’-]{2,}$/u.test(first) && !namesPaper(line) && !WHERE.test(first) && !weekdaysIn(first).size && !on.has(tokensOf(first)[0]) ? `${first} ${name}` : name
}
const PRICE = /[$€£]\s?(\d[\d.,]*\d|\d)(?!\d)|(?<![\d.,])(\d[\d.,]*\d|\d)\s?[€£]/gu
const worth = (amount) => amount.replace(/[.,]00$/, '').replace(/[.,]/g, '')
const pricesOf = (text) => [...String(text).matchAll(PRICE)].map((match) => ({ said: match[0].trim(), at: match.index, worth: worth(match[1] ?? match[2]) }))
/** A price they say later, with what it is of when they say so: "tickets are $4 now" is "Tickets $4". */
export function pricedAs(text, words) {
  const [one, more] = pricesOf(words), what = one && !more && plain(text) === plain(one.said) ? /(?:^|[.,;!?]\s*|(?<!\p{L})(?:the|our|and)\s+)(\p{L}[\p{L}'’-]*(?: \p{L}[\p{L}'’-]*)?) (?:is|are|costs?)(?: now)? $/iu.exec(String(words).slice(0, one.at))?.[1] : null
  return what && !/^(?:(?:the|our|new|its|it|that|this|and) ?)*(?:price|cost|fee|it|its|that|this|they|entry|admission)?$/i.test(what) ? `${what.replace(/^(?:the|our) /i, '').replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())} ${text}` : text
}
/** The prices of theirs that a page does not have: [{ said, at }]. "5th & Main" is no $5, and once a page marks its prices, every one of them has its mark. */
function pricesOff(page, words) {
  const on = pricesOf(page)
  const bare = on.length ? [] : [...page.matchAll(/(?<![\d.,:#–-])(\d[\d.,]*\d|\d)(?![\d:]|[.,–-]\d|\s?(?:st|nd|rd|th|[ap]\.?m|uhr|h)(?!\p{L}))/giu)].map(([, amount]) => worth(amount))
  return pricesOf(String(words).replace(/\s+/g, ' ')).filter((one) => !on.some((other) => other.worth === one.worth) && !bare.includes(one.worth))
}
const MARKED = new RegExp(`(?:[!?;:,]|${STOP})(?=\\s)`, 'giu'), MARKED_END = new RegExp(`(?:[!?;,]|${STOP})(?=\\s|$)`, 'iu')
/** The words they wrote around a number, from one mark to the next, when they are short enough to stand by themselves. start: where it stands, when that is known. */
function aroundNumber(number, words, start) {
  // (hundreds of digits in a row, or with only marks between them, are no number of a page: the words around them are nothing to say either)
  if (String(number).length > 200) return null
  // (one line of a list is no part of the next; every run of spaces stays one character, so that `start` holds)
  const said = String(words).replace(/\s+/g, (gap) => (gap.includes('\n') ? '\n' : ' ')), at = start ?? new RegExp(`(?<!\\d)${[...String(number)].join('[\\s().,:/–—-]{0,3}')}(?!\\d)`).exec(said)?.index
  if (at === undefined) return null
  const tail = said.slice(at).split('\n')[0], from = Math.max(0, said.lastIndexOf('\n', at) + 1, ...[...said.slice(0, at).matchAll(MARKED)].map((mark) => mark.index + 1)), end = MARKED_END.exec(tail), text = said.slice(from, at + (end ? end.index : tail.length)).trim().replace(/^(?:and|or|y|et|und|e)\s+/i, '')
  // ("office party flyer dec 18 6pm rooftop": what they asked for is no part of what is on it)
  const after = /^.*?\b(?:flyer|poster|invitation|post|story|menu|newsletter|card|sign|volante|cartel|invitaci[oó]n|convite|cartaz|affiche|einladung|plakat)\b(?: (?:for|about|para|pour|für))?\s+(.+)$/iu.exec(text)?.[1] ?? text, own = after.replace(/\D/g, '').includes(String(number).replace(/\D/g, '')) ? after : text
  // (a long sentence gives the day itself, never its bare number: "am 12. Juni 2027 um 14 Uhr")
  return own.length <= 80 ? own : [...said.matchAll(new RegExp(`(?<![\\p{L}\\d])${DATED}`, 'giu'))].find((one) => at >= one.index && at < one.index + one[0].length)?.[0] ?? null
}
const ENGLISH_DAY = /^(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|mon|tues?|wed|thur?s?|fri|sat|sun)$/i, IS_SHUT = /(?<!\p{L})(?:ruhetag|geschlossen|zu|cerrado|cerramos|fechado|fechamos|fermé|ferme)(?!\p{L})/iu
/** A short name with its row of days ("lun-ven"), or with the date or the hour behind it ("mer. 12 mai", "So, 20 Uhr"). */
const shortAsSaid = (text, { index, word }) => { const row = [...text.matchAll(/(?<!\p{L})\p{L}{2,}\.? ?(?:a|à|al|até|bis|e|et|und|y|en|t\/m|tot|-|–|,|&|\+|\/) ?\p{L}{2,}\.?(?!\p{L})/giu)].find((one) => index >= one.index && index < one.index + one[0].length && daysAt(one[0]).length > 1); return row?.[0] ?? `${word}${/^(?:\.|,)? ?\d{1,2}(?:\.? \p{L}+)?/u.exec(text.slice(index + word.length))?.[0] ?? ''}` }
/** A missing day as they wrote it, when that is not in English: "lunes a viernes", and "Montag Ruhetag" whole, since it says they are closed. */
function dayAsSaid(day, words) {
  const text = String(words), index = [...weekdaysIn(day)][0], short = daysAt(text).find((one) => one.is === 'day' && one.day === index), own = [...text.matchAll(/\p{L}+(?:-feira)?/gu)].find(([word]) => !ENGLISH_DAY.test(word) && nearWeekday(word.toLowerCase()) === null && weekdaysIn(word).has(index))
  if (!own) return short && (!ENGLISH_DAY.test(short.word) || ![null, 'en'].includes(tongueSaid(text))) ? shortAsSaid(text, short) : null
  const clause = text.split(new RegExp(`[!?;\\n,()]|${STOP}`, 'iu')).map((one) => one.trim()).find((one) => one.includes(own[0]) && one.length <= 50 && IS_SHUT.test(one))
  const range = [...text.matchAll(/(?<!\p{L})(\p{L}+(?:-feira)?) ?(?:a|al|à|au|até|bis|-|–) ?(\p{L}+(?:-feira)?)(?!\p{L})/giu)].find((one) => own.index >= one.index && own.index < one.index + one[0].length && weekdaysIn(one[1]).size && weekdaysIn(one[2]).size)
  return clause ?? range?.[0] ?? own[0]
}

/**
 * Whether a fact of theirs is told to us about a plan or a voucher, and stands nowhere on it: how hours are written ("24h times"), that something
 * is filled in by hand, how many are printed ("50 vouchers for the shop").
 */
const COPIES = /^\D{0,24}?\b\d+ (?:\p{L}+ ){0,2}?(?:vouchers?|certificates?|cards?|coupons?|copies|gutscheine?|vales?|bons?|cartes?|tarjetas?|cartoes|copias|exemplaires?|stuck|schedules?|timetables?|plane)(?!\p{L})\D*$/u
export const isForUs = (said, family) => ['week', 'voucher'].includes(family) && (saysByHand(said) || COPIES.test(plain(said)) || (family === 'week' && /\b(?:24|12)[- ]?(?:h|hours?|hrs?|stunden|horas|heures)\b(?:[ -]?(?:times?|clock|format|style|notation|please|bitte|por favor|zeiten|uhrzeit\w*|formato))*[ .!]*$/i.test(said) && !/\d[:.]\d\d/.test(said)))
const ONE_LINE = /^sections\..*\.(?:name|more|price)$|^(?:jobs|school)\.\d+\.(?:title|what|at|when)$/ // (two jobs in one place, or the same work in two places, are no mistake)
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const NEVER = /^(?:lorem|untitled|title|headline|subtitle|body|text here|your text|placeholder|example)\b/i
const THIS_ISSUE = /^(?:(?:in )?this (?:month|issue)|este mes|este mês|ce mois-ci|diesen monat|en este número|nesta edição|dans ce numéro|in dieser ausgabe)$/i
const TOO_LONG = 'letters long and has room for'
/** Whether a line was refused for its length alone. */
export const tooLong = ({ why }) => why.includes(TOO_LONG)
export function checkContent(content, family, given) {
  const ctx = { ...given, week: family === 'week' }
  // (which drawing stands over a story is no word on the page: "medal" there promises nobody one)
  const bad = [], texts = textsIn(content, family).filter(({ part }) => !/(?:^|\.)thing$/.test(part)), kind = plain(ctx.kind ?? '')
  for (const { part, text, spec: [most, , otherwise, near] } of texts) {
    const own = plain(text), fail = (why) => bad.push({ part, text, why }), said = `${ctx.design.words}\n${ctx.design.known ?? ''}`, claim = safetyMadeUp(text, said)
    if (NEVER.test(text)) fail('it is no text for the page')
    else if (claim) fail(claim)
    // ("a flyer for Glitter, our new dance night, with glitter": a name of theirs that is the same word stays)
    else if (!plain(ctx.owed?.words ?? '').includes(own) && ctx.design.wishes?.some((said) => own.replace(/^(?:(?:with|in|on|and|an?|our|the|con|en|un|una|com|em|um|uma|avec|sur|une?|mit|auf|einem?r?) )+/, '') === plain(said).replace(/^(?:our|the|an?) /, ''))) fail('it says how the page is to look: that is no text for it')
    // (over a newsletter's main story "This month" is no fact of theirs: the page says at its top which month it is of)
    else if (part === 'lead.kicker' && THIS_ISSUE.test(text)) continue
    else if (family === 'certificate' && part === 'title' && isHeading(text)) continue
    // (and "Gift certificate" is what stands on one)
    else if (family === 'voucher' && part === 'title' && (own === kind || own === 'gift voucher')) continue
    // ("Save the date" is what such a card says)
    else if (own === 'save the date') continue
    else if (kind && (own === kind || own === `a ${kind}` || own === `the ${kind}`)) fail(`it says what the page is ("${text}"), not what it is about`)
    else if (own.length > 14 && plain(ctx.design.turns?.[0] ?? ctx.design.words).replace(/^(?:make|create|i need|we need|please) /, '') === own) fail('it repeats their request; say what the page is about')
    else if (text.length > most * 1.3 + 4) fail(`it is ${text.length} ${TOO_LONG} ${most}`)
    else {
      // (a claim about allergies they wrote is theirs in any form: "Nut-free" has a "free" they never offered)
      const rest = besideClaims(text, said)
      const why = !rest ? null : otherwise === 'write' ? (strangers(rest, ctx.design).length ? writtenFault(rest, { ...ctx, title: part === 'name' && family === 'news' && text.split(' ').length <= 5 }) : null) : near ? nearFault(family === 'certificate' ? reasonOf(rest) : rest, { ...ctx, asks: part === 'ask' }) : factFault(rest, ctx)
      if (why) fail(why)
    }
  }
  const good = texts.filter(({ part }) => !bad.some((one) => one.part === part)).map(({ text }) => text)
  // a price beside another dish, a "no" that is gone: the part that says it, else the page
  // (a dish and its price are one line to a reader)
  const lines = family === 'list' ? (content.sections ?? []).flatMap((section, i) => section.items.map((item, j) => ({ part: `sections.${i}.items.${j}.price`, text: [item.name, item.more, item.price].filter((one) => typeof one === 'string').join(' ') }))) : []
  // (a job, where it was and its years are one line too)
  if (family === 'resume') for (const [key, first] of [['jobs', 'title'], ['school', 'what']]) for (const [i, one] of (content[key] ?? []).entries()) lines.push({ part: `${key}.${i}.when`, text: [one[first], one.at, one.when].filter((text) => typeof text === 'string').join(' ') })
  // ("8.15" on the plan of a week is an hour, never what something costs: hoursApart looks at those)
  const clock = family === 'week' ? new Set(texts.filter(({ part }) => /^days\./.test(part)).map(({ text }) => text)) : null
  const apart = new Set(texts.filter(({ part }) => ONE_LINE.test(part)).map(({ text }) => text)), pieces = lines.length ? [...good.filter((text) => !apart.has(text)), ...lines.map(({ text }) => text)] : clock ? good.filter((text) => !clock.has(text)) : good
  for (const fault of turnedRound(pieces, `${ctx.design.words}\n${ctx.design.known ?? ''}`)) {
    const quoted = /^"([^"]*)"/.exec(fault)?.[1], at = [...lines, ...texts].find(({ text }) => quoted && text.startsWith(quoted.replace(/…$/, '')))
    // ("14 Mill Street" as they wrote it has its number where it belongs, whatever stands before it: "I teach pottery at 14 Mill Street")
    if (at && /^(?:address|place)$/.test(at.part) && STREET.test(at.text) && plain(ctx.design.words).includes(plain(at.text))) continue
    // ("the price is $30", said to a page that has other prices too: they just said which one it is)
    if (at?.part === 'price' && ctx.change && / stands apart from /.test(fault) && pricesOf(ctx.design.words).length === 1) continue
    // ("menú del día: sopa, trucha, flan, 14 €. Pan 1 €": the one price of all of it stands under the name, apart from every dish)
    if (family === 'list' && at?.part === 'line' && / stands apart from /.test(fault) && !(content.sections ?? []).some((section) => section.items.some(({ price }) => typeof price === 'string' && price)) && costsAll(at.text, ctx.design.turns?.[0] ?? ctx.design.words)) continue
    // ("10-2" beside "$8 cars, $12 trucks", "13.30" beside "$3": an hour in the place for the hour is no price)
    if (/^(?:time|day)$/.test(at?.part) && / stands apart from /.test(fault) && !pricesOf(at.text).length) continue
    // ("cookies $2 each, no change that to $3 each": which words a corrected value belongs to can't be told from where it stands)
    const moved = / puts (\S+) in the wrong place/.exec(fault)?.[1]
    if (moved && mayBeTakenBack(moved, ctx.design.words)) continue
    if (at && !bad.some((one) => one.part === at.part)) bad.push({ part: at.part, text: at.text, why: fault })
  }
  // (a time that stands at another day than theirs)
  if (family === 'week') for (const one of hoursApart(content, ctx.design.words)) if (!bad.some(({ part }) => part === one.part)) bad.push(one)
  // the same sentence twice
  const seen = new Set()
  // (a school is whose fair it is and where it is: their own words may stand twice)
  for (const { part, text, spec } of texts) { const own = plain(text); if (own.length < 14 || spec[2] !== 'write' || (family === 'resume' && ONE_LINE.test(part))) continue; if (seen.has(own) && !bad.some((one) => one.part === part)) bad.push({ part, text, why: 'the page says this twice' }); seen.add(own) }
  // ("24h times please" is how the hours are written, and no hour)
  // ("4pm" stands on a page that says 16:00, and 16:00 on one that says 4 pm)
  const alike = family !== 'week' ? [] : (content.days ?? []).flatMap(({ items }) => items ?? []).map(({ time }) => hourOf(time?.text ?? time)).filter((at) => at !== null).map((at) => { const hour = Math.floor(at / 60), rest = at % 60 ? `:${String(at % 60).padStart(2, '0')}` : ''; return `${hour}:${String(at % 60).padStart(2, '0')} ${hour}${rest} ${hour % 12 || 12}${rest} ${hour < 12 ? 'am' : 'pm'}` })
  const missing = leftOut([...good, ...alike], ctx.owed ?? ctx.design).filter(({ said }) => !isForUs(said, family))
  // (a day inside "mon-fri", or of "every weekday", that has no place in the week)
  if (family === 'week' && content.days?.length) {
    const on = new Set(content.days.flatMap(({ day }) => [...daysSaid(day, { whole: true })])), open = String(ctx.design.words).replace(/\b(?:closed|except|not on|no \p{L}+ on|cerrado|fechado|ferm[eé]|geschlossen|außer)\b[^,.;\n]*/giu, ' ')
    for (const day of daysSaid(open, { whole: true })) if (!on.has(day) && !missing.some(({ said }) => dayOf(said) === day)) missing.push({ said: WEEKDAY[day], why: 'a day of theirs' })
  }
  return { bad, missing }
}

// ---- putting right ---------------------------------------------------------------------------------------------------------------

const at = (path) => path.split('.').map((key) => (/^\d+$/.test(key) ? Number(key) : key))
/** A text set at its place, or taken from it with null. */
export function put(content, path, text) {
  const keys = at(path), last = keys.pop()
  let here = content
  for (const [i, key] of keys.entries()) { if (here[key] === undefined || here[key] === null) { if (text === null) return; here[key] = typeof (keys[i + 1] ?? last) === 'number' ? [] : {} } here = here[key] }
  if (text === null) delete here[last]; else here[last] = text
}
/** The specification of a part by its path, or null when the family has no such part. */
export function specOf(family, path) {
  // (a list is counted: "stories.title" is no part, "stories.0.title" is)
  let parts = FAMILIES[family].parts, spec = null, counts = false
  for (const key of at(path)) { if (typeof key === 'number') { if (!counts || key >= spec.most) return null; parts = spec.of; counts = false; continue } spec = !counts && parts && Object.hasOwn(parts, key) ? parts[key] : null; if (!spec) return null; parts = spec.of; counts = Boolean(spec.most) }
  return isText(spec) ? spec : null
}
const whole = (content, family) => {
  // a story without its words, a dish without its name: gone with what was wrong in it
  // (a date with a part missing waits for the rest of it: complete.mjs has "00" for its day)
  const lists = Object.entries(FAMILIES[family].parts).filter(([, spec]) => spec.most)
  // (a job or a school with nothing said of it any more is gone: it would come back as a sample)
  const empty = (one) => !['title', 'what', 'at', 'when'].some((key) => one[key]) && !one.did?.length
  const trim = (of, list) => (list ?? []).filter(Boolean).map((one) => { const next = { ...one }; for (const [key, spec] of Object.entries(of)) if (spec.most) next[key] = trim(spec.of, one[key]); return next }).filter((one) => ('day' in of ? Object.keys(of).some((key) => one[key]) : Object.entries(of).every(([key, spec]) => (spec.most ? spec.alone || one[key].length : spec[1] !== 'must' || spec[2] === 'code' || key === 'thing' || one[key]))))
  return { ...content, ...Object.fromEntries(lists.map(([key, spec]) => [key, trim(spec.of, content[key]).filter((one) => !['jobs', 'school'].includes(key) || !empty(one))])) }
}
export function mended(content, family, parts) {
  const out = structuredClone(content)
  for (const { part, text } of Array.isArray(parts) ? parts : []) if (typeof part === 'string' && /^[a-z0-9.]{1,40}$/i.test(part) && specOf(family, part)?.[2] !== 'code' && specOf(family, part)) put(out, part, tidy(text) || null)
  if (out.facts) out.facts = out.facts.filter(Boolean).map((fact) => ({ about: 'what', ...fact }))
  return whole(out, family)
}
/** The content without what they asked to keep off (common/design/held-back.mjs): the thing alone, never the line it stood in. before: the parts that stood there already, which stay. → { content, taken } */
export function heldOff(content, family, held, known = '', before = null) {
  const bad = held ? textsIn(content, family).filter(({ part, text }) => before?.get(part) !== text && heldIn(text, held, known).length) : []
  if (!bad.length) return { content, taken: [] }
  const out = structuredClone(content)
  const taken = []
  for (const { part, text } of bad) {
    const had = heldIn(text, held, known), off = offPage(text, held, known)
    // (a title is not lost to a thing in words: the page would have none)
    const left = !off && part === 'title' && had.every(({ sort }) => sort === 'words') ? text : off, stays = heldIn(left, held, known)
    if (left !== text) put(out, part, left || null)
    taken.push(...had.map(({ value }) => value).filter((value) => !stays.some((one) => one.value === value)))
  }
  return { content: whole(out, family), taken }
}
/** The page without the lines that say where the bill, a delivery or the prints go (bills.mjs). before: what stood there before a change. */
export function offBills(content, family, bills, before = null) {
  if (!bills.length) return content
  const out = structuredClone(content), held = { wishes: [], values: bills.flatMap(({ values }) => values) }
  const spaced = (said) => said.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')
  for (const { part, text } of textsIn(content, family)) if (before?.get(part) !== text) {
    // (the label with all that stands behind it, to the end of its sentence)
    const left = bills.reduce((rest, { said, label }) => rest.replace(new RegExp(`[\\s,;·|–—-]*${spaced(said)}`, 'giu'), '').replace(new RegExp(`(?<!\\p{L})${spaced(label.replace(/\s*:$/, ''))}(?!\\p{L})\\s*:?[^;!?\\n]*`, 'giu'), ''), text).trim()
    if (left !== text.trim()) put(out, part, /[\p{L}\p{N}]/u.test(left) ? left : null)
  }
  return heldOff(whole(out, family), family, held.values.length ? held : null, '', before).content
}
export function without(content, bad, family) {
  const out = structuredClone(content)
  for (const { part } of bad) put(out, part, null)
  return whole(out, family)
}

const sentence = (text) => { const one = text.trim(); return `${one[0].toUpperCase()}${one.slice(1)}${/[.!?]$/.test(one) ? '' : '.'}` }
const line = (text) => { const one = text.trim(); return one[0].toUpperCase() + one.slice(1) }
/** What people go to another door for, in six languages. "Entrada gratis" and "entrée libre" say what it costs. */
const DOORS = 'parking|car park|tickets?|entrance|after[- ]?party|parkplätze?|parken|eintrittskarten|karten|vorverkauf|eingang|billets?|stationnement|entr[ée]e(?! (?:libre|gratuite?))|boletos?|aparcamiento|estacionamiento|entradas?(?! (?:libre|gratis|gratuita|livre|franca))|ingressos?(?! (?:libero|gratuito))|bilhetes?|estacionamento|bigliett[oi]|parcheggio', HANDS = 'drop[- ]?offs?|abgabe|dépôt|entrega|consegna'
const SERVICE = new RegExp(`(?<!\\p{L})(?:${DOORS}|${HANDS})(?!\\p{L})`, 'iu')
// Labels that speak to the guests ("Tickets:", "For questions:", "Send your photos to:"). Behind any other one in a list ("attn:", "key with:") nobody can
// tell for whom it is: the street stands, and the words are named.
const TO_GUESTS = new RegExp(`^(?:(?:for|any|all|more|free|advance|the|für|alle|freie|para|por|las?|los|as|os|más|mais|pour|les?|toutes?|per|i|gli) )*(?:(?:${DOORS})(?!\\p{L})(?!.* (?:to|for|an|für|à|pour|a|para|per)$)|(?:questions?|contacts?|infos?|information|sign[- ]?ups?|registration|register|bookings?|reservations?|rsvp|lost and found|meeting point|fragen|kontakt|anmeldung(?:en)?|reservierung(?:en)?|treffpunkt|renseignements|inscriptions?|réservations?|rendez-vous|preguntas|contacto|información|inscripci(?:ón|ones)|reservas?|perguntas|dúvidas|contato|informaç(?:ão|ões)|inscriç(?:ão|ões)|domande|contatt[oi]|informazioni|iscrizion[ei]|prenotazion[ei])(?!\\p{L}))|(?<!\\p{L})(?:your|eure?n?|deine?n?|ihre?n?|vos|votre|tus?|sus?|vuestr[oa]s?|suas?|seus?|vostr[eioa])(?!\\p{L})`, 'iu')
// ("drop off with Ann Lee", "consegna presso Anna Conti": the same without a colon)
const handsToName = (text) => { const found = new RegExp(`(?<!\\p{L})(?:${HANDS})(?!\\p{L})`, 'iu').exec(text); return Boolean(found) && /(?<!\p{L})\p{Lu}/u.test(text.slice(found.index + found[0].length)) }
/** What stands before a street, piece by piece: [{ text, end }]. The dot of "Mrs." and "M. Petit" ends none, that of "4 p.m." does. */
const piecesBefore = (before) => {
  const marks = [...before.matchAll(/[,;!?()\n]|(?<!(?<![\p{L}.])(?:mrs?|ms|m|dra?|st|sra?|mme|mlle|sig|prof|fr|hr))\.(?=\s)/giu)].map(({ index }) => index), starts = [0, ...marks.map((at) => at + 1)]
  return starts.map((from, i) => ({ text: before.slice(from, marks[i]).trim(), end: marks[i] ?? before.length })).filter(({ text }) => text)
}
/**
 * What is missing, in the words they wrote, where such a thing goes. → { content, left } left: what the reply says is not on it.
 * forUs: what they only say to us ("please use blue"), by the agent and by asides.mjs. off: what they may want on no page.
 */
export function placedIn(content, family, missing, { forUs = [], off = [] } = {}) {
  const standing = new Set(textsIn(content, family).flatMap(({ text }) => text.match(/\d+/g) ?? [])), daysOn = new Set(textsIn(content, family).flatMap(({ text }) => [...weekdaysIn(text)]))
  const out = structuredClone(content), left = [], kindOf = (said) => (exactIn(said).found.some(({ kind }) => kind !== 'price') ? 'reach' : 'line')
  // With no place on the page a street stands there by itself, and the words before it are named where the page has not got them: they may be for us.
  // Where those words say that it is of something else, they stand there with it: behind a label ("Tickets: the bakery, 12 Mill Lane") and where they
  // name what people go elsewhere for ("Free parking, 12 Mill Lane").
  const ownWords = (key) => (typeof out[key] === 'string' ? out[key] : ''), toUs = (text) => forUs.some((one) => plain(one) === plain(text) || (/\s/.test(text) && plain(one).includes(plain(text))))
  function placeOf(street) {
    const ends = street.pieces.slice(), labelled = (text) => /^[^:]*\p{L}[^:\d]*:(?!\/\/)/u.test(text)
    // (what is only said to us is no word of the page: the street stands as it would without it)
    while (ends.length && !labelled(ends.at(-1).text) && toUs(ends.at(-1).text)) ends.pop()
    const last = ends.at(-1), opens = ends.length === 1 && (namesPaper(last.text.split(':')[0]) || designNamed(last.text)), piece = opens ? last.text.replace(/^[^:]*:\s*/, '') : last?.text ?? '', before = street.before.slice(0, last?.end ?? 0)
    if (!piece || (opens && !labelled(piece))) return { piece, own: true }
    // ("deliver to: Fire Station" in a list may be for the guests or for us: the street stands, and these words are named. In a sentence of its own it
    // stands as they wrote it)
    const listed = /,\s*$/.test(street.before.slice(0, last.end - last.text.length)), says = piece.split(':')[0].trim()
    if (isDelivery(piece) && !toUs(piece)) return listed ? { piece, own: true } : { piece, clause: `${piece}${piece.endsWith(':') ? '' : ','} ${street.said}` }
    if (listed && !toUs(piece) && (labelled(piece) ? ![TO_GUESTS, WISH, KEPT_SO].some((said) => said.test(says)) : handsToName(piece))) return { piece, own: true }
    // ("keep this off the poster: Joe Park": a label that speaks to us is no label of the page)
    if (labelled(piece)) return toUs(piece) || [WISH, KEPT_SO].some((said) => said.test(says)) ? { piece } : { piece, clause: `${piece}${piece.endsWith(':') ? '' : ','} ${street.said}` }
    const its = ['title', 'who', 'name', 'role', 'company', ...(family === 'business' ? ['host'] : [])].some((key) => standsAsOwn(ownWords(key), before))
    if (!its && SERVICE.test(piece)) return { piece, clause: `${piece}, ${street.said}` }
    const said = its || onlyWhen(piece, ['price', 'day', 'time'].map(ownWords)) || saysAlready(textsIn(out, family).map(({ text }) => text), piece, ['host', 'who'].map(ownWords).filter(Boolean))
    return { piece, own: true, unsaid: said ? null : piece.length > 88 ? piece.split(/\s+/).slice(-6).join(' ') : piece }
  }
  const whole = []
  for (const one of missing) {
    if (whole.some((clause) => clause.includes(plain(one.said)))) continue
    const { why, drawn, street } = one, shy = Boolean(street) && off.some((value) => standsIn(value, street.said) || standsIn(street.said, value)), placeless = !shy && street?.alone && !ownWords('place').trim()
    const { piece = '', own = false, clause = null, unsaid = null } = placeless ? placeOf(street) : {}, said = own ? street.said : clause ?? one.said, onlyNamed = shy || (one.told && !own && !clause)
    const text = line(said), room = (key, most) => (out[key]?.length ?? 0) + text.length + 2 <= most, joins = (key, most) => { if (typeof out[key] === 'object' || !out[key]) { out[key] = text; return true } if (!room(key, most)) return false; out[key] = /[.!?…]$/.test(out[key]) ? `${out[key]} ${sentence(said)}` : `${out[key]}, ${said.trim()}`; return true }
    const list = (key, most, item) => { out[key] ??= []; if (out[key].length >= most) return false; out[key].push(item); return true }
    const contact = kindOf(said) === 'reach', name = why === 'a name of theirs'
    // (a day, an hour: when it is)
    const about = weekdaysIn(said).size || monthsIn(said).size || /\d ?(?:[ap]\.?m|uhr|h)\b|\d:\d\d/i.test(said) ? 'when' : 'what'
    // a name by itself says nothing on a page; it is named to them instead
    // (half of what they wrote stands there already: the piece around the number that is missing would say it twice)
    const again = !placeless && about === 'when' && (said.match(/\d+/g) ?? []).some((number) => standing.has(number)) && [...weekdaysIn(said)].every((day) => daysOn.has(day))
    // ("chez nous 8 rue du Port" is where it is. "billets en vente 8 rue du Port" is not, and its street alone would send people to the wrong door)
    const here = street && typeof out.address !== 'string' && specOf(family, 'address') && !shy && !placeless && standsBehind(out.place, street.before)
    // (and a number with no word beside it says nothing to anybody, in no language: it is named to them)
    // ("Free coffee" stands there already: its street goes with it, and it is not said twice)
    const grown = clause && ['what', 'notes', 'offers', 'facts'].flatMap((part) => (Array.isArray(out[part]) ? out[part] : [])).find((item) => plain(item.text ?? item.value ?? '') === plain(piece)), key = grown && (typeof grown.text === 'string' ? 'text' : 'value')
    const ok = here ? Boolean(out.address = street.said) : grown && text.length <= ({ business: 34, post: 40, news: 48 }[family] ?? 66) ? Boolean(grown[key] = text) : clause && typeof out.line === 'string' && plain(out.line) === plain(piece) && text.length <= specOf(family, 'line')?.[0] ? Boolean(out.line = text) : name || again || onlyNamed || drawn || isBareNumber(said) ? false : family === 'news' ? (contact ? joins(out.reach && typeof out.reach === 'string' ? 'reach2' : 'reach', 70) : (about === 'when' && text.length <= 48 && !(out.facts ?? []).some((one) => one.about === 'when') && list('facts', 4, { about, value: text })) || (wants(said) && !out.ask && said.length <= 110 && Boolean(out.ask = told(said))) || lead(out, told(said)))
      : family === 'event' ? (contact ? joins('reach', 74) : text.length <= 66 && list('what', 10, { text }))
        : family === 'invite' ? (contact ? joins('rsvp', 90) : text.length <= 70 && list('notes', 3, { text }))
          : family === 'post' ? (contact && typeof out.act === 'string' && out.act.length + text.length <= 44 && !exactIn(out.act).found.length ? Boolean(out.act = `${out.act.replace(/[.!:]+$/, '')}: ${said.trim()}`) : text.length <= 46 && list('facts', 3, { value: text }))
            : family === 'list' ? (contact ? joins('reach', 70) : joins('notes', 100))
              : family === 'cover' ? joins('line', 120)
                : family === 'card' ? (() => { if (/^(?:my|our|mis?|nuestr[oa]s?|meus?|minhas?|nossos?|mon|ma|mes|nos|notre|meine?r?n?|unsere?n?) /i.test(said)) return false; const next = `${out.inside && typeof out.inside === 'string' ? `${out.inside} ` : ''}${sentence(said)}`; if (next.length > 260) return false; out.inside = next; return true })()
                  : family === 'business' ? (contact ? reachBy(out, said, joins) : text.length <= 34 && list('offers', 4, { text }))
                    : family === 'resume' ? (contact ? reachBy(out, said, joins) : text.length <= 124 && list('more', 6, { text }))
                      : family === 'certificate' ? (about === 'when' && typeof out.day !== 'string' && text.length <= 32 ? Boolean(out.day = text) : joins('more', 100)) : false
    if (!ok) left.push(one.said)
    else if (clause) whole.push(plain(clause))
    else if (unsaid) left.push(unsaid)
  }
  return { content: out, left }
}
/** A phone, an email or a site of theirs in its own place, else in the one that is still free. */
function reachBy(out, said, joins) {
  const { kind, said: own } = exactIn(said).found.find((one) => one.kind !== 'price'), key = kind === 'phone' ? 'phone' : kind === 'email' ? 'email' : 'web' in out || !('jobs' in out) ? 'web' : 'link'
  if (typeof out[key] !== 'string') { out[key] = own; return true }
  return 'jobs' in out ? joins('link', 56) : joins('also', 40)
}
const lead = (out, text) => { out.lead ??= {}; if (!out.lead.body || typeof out.lead.body !== 'string') { out.lead.body = sentence(text); return true } if (out.lead.body.length + text.length > 620) return false; out.lead.body = `${out.lead.body} ${sentence(text)}`; return true }

/** The drawn thing a name says, or null. */
export const thingNamed = (name) => (String(name ?? '').toLowerCase() in THINGS ? name.toLowerCase() : thingsIn(name ?? '')[0]?.key ?? null)
