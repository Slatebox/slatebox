// A change said in German or Spanish, in the words say.mjs reads: "mach es grün" → "make it green", "hazlo en A4" → "make it A4",
// "ändere das Datum auf 9. Oktober" → "change the date to October 9". Colors, the size of the paper, and the date. A closed reading:
// every word of the sentence has to be known here, or it is null and the agent reads the sentence itself. Pure.
import { datesAsked } from './request.mjs'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const table = (list) => list.map(([source, english]) => [new RegExp(`^(?:${source})$`, 'iu'), english])
const find = (rows, words) => rows.find(([is]) => is.test(words))?.[1] ?? null

const COLORS = table([
  ['rot(?:e[nrs]?)?|roj[oa]', 'red'], ['blau(?:e[nrs]?)?|azul', 'blue'], ['grün(?:e[nrs]?)?|gruen|verde', 'green'], ['gelb(?:e[nrs]?)?|amarill[oa]', 'yellow'], ['schwarz(?:e[nrs]?)?|negr[oa]', 'black'],
  ['wei(?:ß|ss)(?:e[nrs]?)?|blanc[oa]', 'white'], ['orange|naranja', 'orange'], ['rosa|pink|rosad[oa]', 'pink'], ['lila|violett|morad[oa]|violeta', 'purple'], ['braun(?:e[nrs]?)?|marr[óo]n|café', 'brown'],
  ['grau(?:e[nrs]?)?|gris', 'gray'], ['gold(?:en|gelb)?|dorad[oa]', 'gold'], ['silber(?:n)?|platead[oa]', 'silver'], ['beige|crema?|creme', 'cream'], ['türkis|turquesa', 'turquoise'], ['marineblau|azul marino', 'navy'],
  ['(?:dunkel|tief)blau|azul oscuro', 'dark blue'], ['hellblau|himmelblau|azul claro|celeste', 'light blue'], ['dunkelgrün|verde oscuro', 'dark green'], ['hellgrün|verde claro', 'mint'], ['weinrot|dunkelrot|granate|burdeos|rojo oscuro', 'burgundy'],
])
// (the one they name, when several stand there: "das Plakat" is the poster)
const PAGES = table([
  ['es|das|das ganze|alles|todo|esto', 'it'], ['die seite|das (?:bild|design|blatt)|la p[áa]gina|el dise[ñn]o', 'this page'], ['das (?:plakat|poster)|den aushang|el (?:cartel|p[óo]ster)', 'the poster'], ['den (?:flyer|flugzettel)|el (?:volante|folleto)', 'the flyer'],
  ['die einladung|la invitaci[óo]n', 'the invitation'], ['die speisekarte|el men[úu]', 'the menu'], ['die karte|la tarjeta', 'the card'], ['die (?:geschichte|story)|la historia', 'the story'],
])
const PAGE = '(?<page>es|das(?: (?:ganze|bild|design|blatt|plakat|poster))?|die (?:seite|einladung|speisekarte|karte|geschichte|story)|den (?:flyer|flugzettel|aushang)|alles|todo|esto|la (?:p[áa]gina|invitaci[óo]n|tarjeta|historia)|el (?:dise[ñn]o|cartel|p[óo]ster|volante|folleto|men[úu]))'
const THINGS = table([['die überschrift|den titel|die headline|el t[íi]tulo|el titular|el encabezado', 'the headline'], ['das datum|la fecha', 'the date'], ['die uhrzeit|la hora', 'the time'], ['den hintergrund|el fondo', 'the background'], ['den ort|die adresse|la direcci[óo]n|el lugar', 'the address']])
const THING = '(?:die überschrift|den titel|die headline|das datum|die uhrzeit|den hintergrund|den ort|die adresse|el t[íi]tulo|el titular|el encabezado|la fecha|la hora|el fondo|la direcci[óo]n|el lugar)'
const MAKE = '(?:mache?|färbe?|gestalte|setze?|stelle?|haz|pon|pinta|colorea|cambia)', MAKE_IT = '(?:hazlo|hazla|ponlo|ponla|p[íi]ntalo|p[íi]ntala|c[áa]mbialo|c[áa]mbiala)'
const PAPER = '(?:din[- ]?)?(?:a[0-6]|b[45])|letter|carta|quadratisch|quadrat|cuadrad[oa]|\\d{1,3}(?:[.,]\\d{1,2})? ?(?:x|×|mal|por) ?\\d{1,3}(?:[.,]\\d{1,2})? ?(?:cm|mm|zoll|pulgadas|px)'
const whole = (source) => new RegExp(`^(?:${source})$`, 'iu')
const COLORED = whole(`(?:${MAKE} (?:(?<thing>${THING})|${PAGE})|${MAKE_IT})(?: (?:in|en|de|a|de color|color))? (?<list>[\\p{L} ,]+)|(?:in|en) (?<alone>[\\p{L} ,]+)`)
const SIZED = whole(`(?:${MAKE} ${PAGE}|${MAKE_IT})(?: (?:in|auf|als|zu|en|a|de|como))?(?: (?:größe|format|tama[ñn]o|formato))? (?<size>${PAPER})|(?:in|auf|en)(?: (?:größe|format|tama[ñn]o|formato))? (?<alone>${PAPER})`)
const DATED = whole('(?:(?:änder[en]?|ändre|setze?|stelle?|verschiebe?) das datum (?:auf|in|zu)(?: den)?|das datum ist(?: jetzt)? der|(?:cambia|pon|mueve|pasa) la fecha (?:al?|por|en|para)(?: el)?|la fecha (?:es|ahora es)(?: ahora)? el) (?<date>.{4,40})')

/** Colors said one after another ("grün und gelb"), in English. Null when one of them is no color. */
function colorsIn(list) {
  const said = String(list).split(/ und | y | e |, ?/iu).map((one) => one.trim()).filter(Boolean), english = said.map((one) => find(COLORS, one))
  return english.length && english.length <= 3 && english.every(Boolean) ? english.join(' and ') : null
}
const paper = (said) => {
  const size = said.toLowerCase().replace(/^din[- ]?/, '')
  if (/^(?:quadrat|cuadrad)/.test(size)) return 'square'
  if (size === 'carta') return 'letter'
  return /^[ab]\d$/.test(size) ? size.toUpperCase() : size.replace(/(\d),(\d)/g, '$1.$2').replace(/ ?(?:×|mal|por|x) ?/, ' x ').replace(/zoll|pulgadas/, 'inches').replace(/(\d)(cm|mm|px|inches)$/, '$1 $2')
}

/**
 * The same request in English, or null. words: every word on the page it is said of, one string for each line, for a date that is
 * written there in German or Spanish: that one is changed for the date as they wrote it.
 */
export function inEnglish(said, { words = [], now = new Date() } = {}) {
  const text = String(said ?? '').normalize('NFC').trim().replace(/[.!]+$/, '').replace(/^(?:bitte|por favor),? /iu, '').replace(/,? (?:bitte|por favor)$/iu, '').replace(/\s+/g, ' ')
  if (!text || text.length > 120 || /["“”„«»?\n]/.test(text)) return null
  const size = SIZED.exec(text)?.groups
  const page = (groups) => (groups.page ? find(PAGES, groups.page) : 'it')
  if (size) return `make ${page(size)} ${paper(size.size ?? size.alone)}`
  const color = COLORED.exec(text)?.groups, list = color && colorsIn(color.list ?? color.alone)
  if (list) return `make ${color.thing ? find(THINGS, color.thing) : page(color)} ${list}`
  const { date } = DATED.exec(text)?.groups ?? {}, days = date ? datesAsked(date, now) : []
  // (the date is all of what is left: "9. Oktober um 18 Uhr" is more than a date)
  if (days.length !== 1 || days[0].said.replace(/\W+$/, '') !== date.trim().replace(/\W+$/, '')) return null
  const there = words.flatMap((line) => datesAsked(line, now).map((day) => ({ ...day, line }))), own = there.filter(({ said: was }) => !/^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(was) && !/(?:january|february|march|april|may|june|july|august|september|october|november|december)$/i.test(was))
  if (!own.length) return `change the date to ${MONTHS[days[0].month]} ${days[0].day}${/20\d\d/.test(date) ? `, ${days[0].year}` : ''}`
  // (a weekday beside it would be wrong then: the agent changes both)
  if (there.length !== 1 || /(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag|lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bado|domingo)/iu.test(own[0].line)) return null
  return `change “${own[0].said}” to “${date.trim()}”`
}
