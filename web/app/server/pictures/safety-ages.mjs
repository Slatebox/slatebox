// Whether a title, a label, a tag or the short text for a picture says that somebody in it is under 18 (pure). One reading for all
// of them: the text is made into numbers, words and breaks first ("3½", "three and a half", "VI" after "aged", "ae. 7", "(1880)"),
// and then every number under 18 is looked at where it stands. In the place of an age it is one, wherever in the text that is:
// "at five", "aged V", "5 years", "five-year-old", "when 5", "sweet sixteen", "6 ans", "in her ninth year". It is none only where
// the words around it say what else it is: a time ("at seven o'clock"), a count ("two men"), a number of a thing ("no. 7"), a length
// of time ("two years before the mast"), or something that happens at an hour ("tea at five"). What cannot be told is an age, as a
// picture held for nothing costs less than one that should have been held.
import { foldWords } from './words.mjs'

const set = (list) => new Set(list.trim().split(/\s+/))
const zip = (list, from = 1, step = 1) => Object.fromEntries(list.trim().split(/\s+/).map((word, i) => [word, from + i * step]))

// ── Words that are numbers ──────────────────────────────────────────────────────────────────────────────────────────────────
const UNITS = zip('one two three four five six seven eight nine')
const TEENS = zip('ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen', 10)
const TENS = zip('twenty thirty forty fifty sixty seventy eighty ninety', 20, 10)
const TIMES = { score: 20, hundred: 100, hundreds: 100, thousand: 1000, thousands: 1000, million: 1e6, millions: 1e6 }
const NTH = { ...zip('first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth'), ...zip('twentieth thirtieth fortieth fiftieth sixtieth seventieth eightieth ninetieth hundredth', 20, 10) }
// French, German, Italian, Spanish, Portuguese and Dutch: numbers only beside a word for years, months, weeks or days in one of them
const ELSEWHERE = {
  ...zip('un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize'), ...zip('ein zwei drei vier funf sechs sieben acht neun zehn elf zwolf dreizehn vierzehn funfzehn sechzehn siebzehn'),
  ...zip('uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette'), ...zip('una dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete'),
  ...zip('um dois tres quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete'), ...zip('een twee drie vier vijf zes zeven acht negen tien elf twaalf dertien veertien vijftien zestien zeventien'),
  eine: 1, einem: 1, einen: 1, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, cent: 100, cien: 100, ciento: 100, cem: 100, cento: 100,
}
const roman = (word) => {
  if (!/^(?=.)(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/.test(word)) return 0
  const worth = { i: 1, v: 5, x: 10, l: 50, c: 100 }
  return [...word].reduce((sum, letter, i) => sum + (worth[letter] < (worth[word[i + 1]] || 0) ? -1 : 1) * worth[letter], 0)
}

// ── Words that make an age of a number, and words that make it something else ────────────────────────────────────────────────
const YEARS = set('year years yr yrs')
const YEARS_ELSEWHERE = set('ans an annee annees jahr jahre jahren jahrig jahrige jahriger jahriges anno anni annos annorum annis ano anos jaar jaren jarig jarige aar')
const SHORT = set('hour hours hr hrs day days week weeks wk wks month months mo mos fortnight')
const SHORT_ELSEWHERE = set('heure heures jour jours semaine semaines mois stunde stunden tag tage tagen woche wochen monat monate monaten ore giorno giorni settimana settimane mese mesi hora horas dia dias semana semanas mes meses uur uren dag dagen weken maand maanden')
const OLD = set('old olds young alt alte alter altes oud')
const AGE = set('age aged ages aet aeta aetas aetatissuae aetat aetatis aetate ae agee agees edad eta idade leeftijd alter')
const ERA = set('stone iron bronze ice golden gilded silver copper middle new space jazz machine modern atomic steam dark heroic old')
const ABOUT = set('about around circa ca c approximately approx nearly almost only just barely perhaps probably not yet still')
const SAID = set('about around circa ca c approximately approx nearly almost only just between under over barely perhaps probably possibly of de von di d suae svae sue sve sua anno the from at some is was in no not yet still')
const FEW = set('a an few several some')
const AT = set('at when turning turns turned becoming becomes')
const NEAR = set('nearly almost barely just only now still yet')
const IS = set('is was am are were be being')
const WHO = set('he she who i they we')
const LETTERS = set('m w d')
const STOP = set('a an the of in on at by to for from with and or as is was are were his her their its who when while near after before under over into')
const NUMBERED = set('no nos number numbers num nr plate plates pl fig figs figure vol volume page pages p pp folio folios fol f part parts pt series set state version sheet leaf book chapter chap ch act scene lot room gallery studio apartment apt suite group type study copy edition panel frame case box album item cat catalog inv route highway pier platform track gate hole opus op symphony sonata composition variation drypoint x')
NUMBERED.add('catalogue')
const TIME = set('clock oclock am pm noon midnight past sharp minute minutes')
const MEASURE = set('x mile miles fathom fathoms foot feet ft inch inches cm mm meter meters metre metres m km knots degree degrees percent per cent cents dollars pounds francs shillings pence guineas times')
const MONTHS = set('january february march april may june july august september october november december jan feb mar apr jun jul aug sept sep oct nov dec')
const MONTH_OR_NAME = set('april may june august jan')
const STREET = set('street st avenue ave road rd rue lane place square drive boulevard court terrace row quai via platz strasse mews')
const ONE_OF = set('another time end side point corner edge hand place glance go with of')
const MANY = set('men women people figures feet geese sheep fish oxen mice deer')
const NOT_MANY = set('christmas thomas douglas nicholas lucas jonas elias judas silas texas kansas arkansas years months weeks days hours plays sits stands holds wears looks reads sleeps smiles poses sings dances rides learns goes has rests leans walks runs kneels lies eats drinks writes draws paints feeds carries waits dreams thinks watches gets takes makes comes becomes turns james charles frances agnes dolores mercedes hans hercules wales athens brussels naples yes always sometimes afterwards towards perhaps')
const LARGE = set('large small big little old young tall long great white black red blue green wooden round open other different')
// a length of time, by the word after it or before it (and not "Anna at 5 Years after Reynolds")
const LASTS = set('ago before later since hence apart away until till war wars plan plans journey voyage march race siege reign rule service labor captivity imprisonment anniversary notice leave apres avant plus nach spater vor lang krieg dopo fa prima despues antes guerra guerre')
const WITHIN = set('after for in within during past last next first every each these those from')
const BEGINS = set('after from a an the of in on at as to among under around with')
// what is on at an hour, or stands for years: with nobody named before the number, "House on Fifth Avenue at Ten" is a time
const THINGS = set('avenue street road lane square boulevard house houses home cottage barn station harbor port pier dock bridge canal market town city village church cathedral tower garden park beach river lake sea coast mountain mountains landscape view train tram ferry clock sunset sunrise dusk morning noon afternoon evening night twilight tea supper dinner lunch breakfast curtain rush hour traffic snow rain fog mist storm tide weather exterior interior ruins building buildings factory school museum')
const LINKS = set('the a an of in on by near from and to over along old new north south east west main')

const SHORTENED = set('yr yrs mo mos wk wks hr hrs y o ae aet aetat no nos pl fig figs vol pp fol pt ch cat inv op nr ca approx st mr mrs dr sr jr')
const COMPACT = /\b(aged?|aet|sweet|at|turns|turned)(?=\d)/g
const NUMBER_WORDS = [...Object.keys(UNITS), ...Object.keys(TEENS).slice(0, 8)].join('|')
const RUN_ON = new RegExp(`(?<![\\p{L}])(${NUMBER_WORDS})(?=(?:years?|yrs?|months?|weeks?|days?|yo)(?:olds?)?(?![\\p{L}]))`, 'gu')
const TOKEN = /\d{1,2}([./-])\d{1,2}\1\d{2,4}(?!\d)|\d+:\d+|\p{L}+\d[\p{L}\d]*|\d+|\uE000|\p{L}+|[-\u2010\u2011]|[\u2013\u2014]|['\u2019\u02bc]|[&#]|[^\s\p{L}\d]/gu

// A text as numbers {n}, ordinals {nth}, halves {half}, words {w} and breaks {stop}. `tied`: joined to the next one by a hyphen;
// `owns`: "years'"; `abroad`: a number word that is one only beside a foreign word for years.
function read(text) {
  const plain = String(text ?? '').replace(/[Ææ]/g, 'ae').replace(/[Åå]/g, 'aa').replace(/ß/g, 'ss')
    .replace(/[¼½¾⅓⅔⅛⅜⅝⅞]|(?<![\d/])[1-3]\/[2-4](?![\d/])/g, ' \uE000 ')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/(?<![\d.])(\d{1,3})\.\d+(?![\d.])/g, '$1') // "1,000" is one number, "3.5" is three
    .replace(/\by\s?[./]\s?o\b/g, 'yo').replace(COMPACT, '$1 ').replace(RUN_ON, '$1 ')
    .replace(/((?:year|month|week|day|hour|yr)s?)(olds?)(?!\p{L})/gu, '$1 $2')
  const parts = []
  let end = -1
  for (const match of plain.matchAll(TOKEN)) {
    const [said] = match
    const last = parts.at(-1)
    const touches = match.index === end
    end = match.index + said.length
    if (/^\d+$/.test(said)) {
      const n = Number(said)
      if (last?.year && last.tied && n < 100) { last.tied = false; continue } // "1888-90"
      // a year is no age, unless it is counted: "1000 years old"
      if (said.length === 4 && n >= 1000 && n <= 2100 && !/^[\s-]*(?:years?|yrs?|months?|mos?|weeks?|wks?|days?|hours?|mois)\b/.test(plain.slice(end, end + 12))) parts.push({ stop: true, year: true })
      else parts.push({ n, digits: true })
    } else if (/^\d/.test(said)) parts.push(said.includes(':') ? { n: 99, clock: true } : { stop: true, year: true })
    else if (said === '\uE000') parts.push({ half: true })
    else if (/^[-\u2010\u2011\u2013\u2014]$/.test(said)) {
      const next = plain[end]
      if (said !== '\u2014' && last && touches && next && !/\s/.test(next) && (said !== '\u2013' || last.digits || last.year)) last.tied = true
      else if (!(touches && /^-? (?:and|or|to)\b/.test(plain.slice(end, end + 4)))) parts.push({ stop: true }) // "five- or six-year-old"
    } else if (/^['\u2019\u02bc]$/.test(said)) { if (last?.w && touches) last.owns = true; else if (!touches) parts.push({ stop: true }) } else if (said === '&') parts.push({ w: 'and' })
    else if (said === '#') parts.push({ w: 'no' })
    else if (said === '.') { if (!(last?.w && (last.w.length === 1 || SHORTENED.has(last.w)))) parts.push({ stop: true }) } else if (/^\p{L}/u.test(said)) {
      if (touches && last?.n !== undefined && last.digits && /^(?:st|nd|rd|th|e|eme|er)$/.test(said)) { parts[parts.length - 1] = { nth: last.n }; continue }
      if (said === 's' && touches && last?.owns) continue
      parts.push({ w: said })
    } else parts.push({ stop: true })
  }
  return numbers(parts)
}

// "forty five" is one number, and so are "a hundred and five", "two and a half", "vingt-cinq" and "nineteen twelve".
function numbers(parts) {
  const out = []
  const value = (part) => part?.n ?? (part?.w ? UNITS[part.w] ?? TEENS[part.w] ?? TENS[part.w] : undefined)
  const abroad = (part) => (part?.w ? ELSEWHERE[part.w] ?? UNITS[part.w] : undefined)
  const has = (table, word) => word !== undefined && Object.hasOwn(table, word)
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (part.clock || (part.n === undefined && part.w === undefined)) { out.push(part); continue }
    let n = has(UNITS, part.w) || has(TEENS, part.w) || has(TENS, part.w) || part.n !== undefined ? value(part) : undefined
    let at = i
    if (n === undefined && has(TIMES, part.w)) { n = TIMES[part.w]; at = i } else if (n === undefined && has(NTH, part.w)) { out.push({ nth: NTH[part.w], tied: part.tied }); continue }
    if (n !== undefined) {
      for (;;) {
        const next = parts[at + 1]
        const small = part.digits ? undefined : value(next?.w ? next : undefined)
        if (next?.w && has(TIMES, next.w)) { n = (n || 1) * TIMES[next.w]; at++; continue }
        if (small !== undefined && n >= 20 && n % 10 === 0 && (n < 100 ? small < 10 : small < n)) { n += small; at++; continue }
        if (small !== undefined && !next.n && n >= 13 && n <= 19 && small >= 10) { n = n * 100 + small; at++; continue } // the year
        if (next?.w && has(NTH, next.w) && n >= 20 && n % 10 === 0 && NTH[next.w] < 10) { out.push({ nth: n + NTH[next.w], tied: next.tied }); n = undefined; at++; break }
        const after = value(parts[at + 2]?.w ? parts[at + 2] : undefined)
        if (next?.w === 'and' && n >= 100 && after !== undefined && after < 100) { n += after; at += 2; continue }
        break
      }
      if (n === undefined) { i = at; continue }
      // the half after it: "3½", "2 1/2", "two and a half", "five and three quarters"
      let next = at + 1
      if (parts[next]?.w === 'and') next++
      if (parts[next]?.w === 'a' || (parts[next]?.w && value(parts[next]) < 4 && /^quarters?$/.test(parts[next + 1]?.w))) next++
      if (parts[next]?.half || /^(?:half|quarters?)$/.test(parts[next]?.w ?? '')) {
        // "three quarter" is less than one
        if (next === at + 1 && /^quarters?$/.test(parts[next].w ?? '')) { out.push({ half: true }); i = next; continue }
        at = next
      }
      out.push({ n, digits: part.digits, word: part.w, tied: parts[at].tied })
      i = at
      continue
    }
    if (has(ELSEWHERE, part.w)) {
      n = ELSEWHERE[part.w]
      for (;;) {
        const joint = /^(?:et|y|e|und|en)$/.test(parts[at + 1]?.w ?? '') ? 2 : 1
        const next = abroad(parts[at + joint])
        if (next === 20 && n === 4 && joint === 1) { n = 80; at++ } else if (next !== undefined && n >= 20 && next < 20) { n += next; at += joint } else break
      }
      if (at > i) { out.push({ n, abroad: true }); i = at } else out.push({ n, abroad: true, w: part.w, owns: part.owns, tied: part.tied })
      continue
    }
    out.push(/^(?:half|quarter)$/.test(part.w) ? { half: true } : part)
  }
  return out
}

const plural = (word) => MANY.has(word) || /(?<!speci)men$/.test(word) || (/[^su]s$/.test(word) && !word.endsWith('is') && word.length > 3 && !NOT_MANY.has(word))

/** 'baby' for an age in hours, days, weeks or months, 'child' for one under 18, else null. `portrait`: the record is a
 *  portrait. `names`: first names; beside one of them a number on its own is an age ("Anna, 5"). */
export function ageIn(text, { portrait = false, names } = {}) {
  if (!text) return null
  const t = read(text)
  const word = (i) => (t[i]?.w && !t[i].stop ? t[i].w : '')
  const ends = (i) => !t[i] || t[i].stop === true
  // how far from the start nobody is named, and where the first word stands
  let known = 0
  while (known < t.length && (t[known].w === undefined || THINGS.has(t[known].w) || LINKS.has(t[known].w))) known++
  const thing = t.findIndex((part) => THINGS.has(part.w))
  let start = 0
  while (start < t.length && (t[start].stop || /^(?:the|a|an)$/.test(t[start].w ?? ''))) start++
  const ofThings = (i) => known >= i && thing >= 0 && thing < i

  // the number at i, where one may be read there
  const number = (i, letters = false) => {
    const part = t[i]
    if (!part) return undefined
    if (part.n !== undefined && !part.abroad) return part.n
    if (part.abroad && (unit(i + 1)?.abroad || letters)) return part.n
    if (letters && part.w) return roman(part.w) || undefined
    return undefined
  }
  function unit(i) {
    const said = word(i)
    if (!said) return null
    if (YEARS.has(said)) return { years: true, one: said === 'year' }
    if (YEARS_ELSEWHERE.has(said)) return { years: true, abroad: true }
    if (SHORT.has(said)) return { one: /^(?:hour|day|week|month)$/.test(said) }
    return SHORT_ELSEWHERE.has(said) ? { abroad: true } : null
  }
  const old = (i) => OLD.has(word(i)) || (/^(?:of|d|de|di)$/.test(word(i)) && AGE.has(word(i + 1)))
  // "two men", "two lineage masters", "five little dogs"
  const counts = (i, far) => {
    for (let j = i + 1, left = far ? 4 : LARGE.has(word(i + 1)) ? 2 : 1; left > 0; j++, left--) {
      const said = word(j)
      if (!said || STOP.has(said) || said.endsWith('ing')) return false
      if (plural(said)) return true
    }
    return false
  }
  const timed = (i) => {
    const next = word(i + 1)
    if (TIME.has(next) || MEASURE.has(next) || (next === 'o' && word(i + 2) === 'clock') || (/^[ap]$/.test(next) && word(i + 2) === 'm')) return true
    if (next === 'in' && /^(?:morning|afternoon|evening)$/.test(word(i + 3))) return true
    if (next === 'at' && word(i + 2) === 'night') return true
    if (MONTHS.has(next)) return true
    const n = t[i + 1]?.n
    if (n >= 10 && n < 60 && !t[i + 1].abroad && t[i].n <= 12) return true // "six thirty"
    for (let j = i + 1; j <= i + 4 && word(j) && !STOP.has(word(j)); j++) if (STREET.has(word(j))) return true
    return false
  }
  // "two-handled": a hyphen to a word that is no unit makes one word of them
  const joined = (i) => t[i].tied === true && Boolean(word(i + 1)) && !unit(i + 1) && !STOP.has(word(i + 1))
  const other = (i, far = false) => timed(i) || counts(i, far) || joined(i) || (t[i].word === 'one' && ONE_OF.has(word(i + 1)))
  const under = (n) => n > 0 && n < 18
  // "5 years" with no "old" after it, at i
  const spell = (i, kind) => {
    const after = i + 2
    if (t[i + 1].owns || LASTS.has(word(after)) || WITHIN.has(word(i - 1))) return true
    if (word(after) === 'of') return true
    // "Twelve Hours in Yoshiwara", "Twelve Months in the South"
    if (/^(?:in|by)$/.test(word(after)) && (word(i + 1) === 'hours' || (t[i].n === 12 && !t[i].digits && word(i + 1) === 'months'))) return true
    // "Seven Years in Tibet", "Six Days"
    if (i <= start && (kind.years ? BEGINS.has(word(after)) : !t[i].digits || BEGINS.has(word(after)))) return true
    if (ofThings(i) || (kind.one && t[i].n !== 1 && !ends(after))) return true
    if (kind.years) return false
    // "The Twelve Months", "Seven Days"
    return word(i - 1) === 'the' || (!ends(i - 1) && [7, 12, 24].includes(t[i].n))
  }

  let name // where the first of the names stands
  const named = (i) => portrait || (name !== undefined && ends(i - 1) && ends(i + 1))
  let found = null
  const child = () => { found = 'child' }
  for (let i = 0; i < t.length; i++) {
    const part = t[i]
    const said = word(i)
    const before = word(i - 1)

    // "5 years", "five-year-old", "a few days old", "six ans"
    const kind = unit(i + 1)
    const n = number(i) ?? (kind && (old(i + 2) || (kind.years && (kind.abroad || ends(i - 1)))) ? number(i, true) : undefined)
    if (kind && (n !== undefined || part.half || FEW.has(said))) {
      // "Anna, a few months"; and "a few days" alone say nothing
      const few = FEW.has(said) && !kind.years && i > 1 && ends(FEW.has(before) ? i - 2 : i - 1) && ends(i + 2)
      if (old(i + 2) || few || (!FEW.has(said) && !spell(i, kind))) {
        if (!kind.years || part.half) return 'baby'
        // "5- to 20-year-olds"
        const from = /^(?:and|or|to)$/.test(before) ? number(i - 2) : t[i - 1]?.tied ? number(i - 1) : undefined
        if (n === undefined || under(n) || under(from)) child()
      }
      if (kind.years && n !== undefined) {
        // "62 years, 3 months and 5 days" are 62 years
        let j = i + 2
        for (;;) {
          let k = j
          while (t[k]?.stop || word(k) === 'and') k++
          const more = unit(k + 1)
          if (t[k]?.n === undefined || !more || more.years) break
          j = k + 2
        }
        i = j - 1
        continue
      }
    }
    if (part.half && FEW.has(word(i + 1)) && unit(i + 2) && old(i + 3)) return 'baby'
    // "Month-Old Anna", "just hours old"; and not "Market Day, Old Town"
    if ((/^(?:weeks?|months?|fortnight|days|hours|minutes)$/.test(said) || (said === 'day' && part.tied)) && OLD.has(word(i + 1)) && t[i - 1]?.n === undefined) return 'baby'
    if (part.n !== undefined && word(i + 1) === 'yo' && !/^yos?$/.test(word(i + 2)) && under(part.n)) child()
    // "7 y", "6m old"
    if (part.n !== undefined && word(i + 1) === 'y' && (ends(i + 2) || old(i + 2)) && under(part.n)) child()
    if (part.n !== undefined && LETTERS.has(word(i + 1)) && old(i + 2)) return 'baby'

    // "aged about V", "at the age of five", "ages 3 and 5", "aetatis suae 12", "aged a few weeks"
    if (AGE.has(said) && !ERA.has(before) && !(said === 'alter' && before !== 'im')) {
      let j = i + 1
      for (let left = 6; left > 0 && (t[j]?.stop || SAID.has(word(j))); left--) j++
      if (FEW.has(word(j)) && FEW.has(word(j + 1))) j++
      if (FEW.has(word(j)) && unit(j + 1) && !unit(j + 1).years) return 'baby'
      if (FEW.has(word(j)) && t[j + 1]?.half) j++
      for (let many = 0; many < 8; many++) {
        const years = number(j, true)
        const of = unit(j + 1)
        if (years === undefined && !t[j]?.half) break
        if (of && !of.years) return 'baby'
        if (t[j].half && years === undefined) { if (of?.years || (FEW.has(word(j + 1)) && unit(j + 2)?.years)) return 'baby'; break }
        if (under(years) && !(many > 0 && counts(j, false))) child()
        const next = of ? j + 2 : j + 1
        if (/^(?:and|or|to)$/.test(word(next)) && !(of && unit(next + 2) && !unit(next + 2).years)) j = next + 1
        else if (t[j].tied && t[j + 1]?.n !== undefined) j++
        else break
      }
    }

    // "Anna at five", "when 5", "turning six", "when she was six"
    const verb = IS.has(said) && before !== ''
    if (AT.has(said) || NEAR.has(said) || verb) {
      let j = i + 1
      if (said === 'when' && WHO.has(word(j)) && IS.has(word(j + 1))) j += 2
      const only = !AT.has(said)
      for (let left = 4; left > 0 && ABOUT.has(word(j)); left--) j++
      if (FEW.has(word(j)) && FEW.has(word(j + 1))) j++
      if (AT.has(said) && FEW.has(word(j)) && /^(?:days?|weeks?|months?)$/.test(word(j + 1)) && !t[j + 1].owns && !LASTS.has(word(j + 2))) return 'baby'
      const years = number(j) ?? (said === 'at' && word(j).length > 1 ? roman(word(j)) || undefined : undefined)
      const of = unit(j + 1)
      if (years !== undefined && of) {
        if (!t[j + 1].owns && !LASTS.has(word(j + 2)) && !(said === 'at' && ofThings(i))) {
          if (!of.years) { if (!only || ends(j + 2) || old(j + 2)) return 'baby' } else if (under(years) && (!only || ends(j + 2))) child()
        }
      } else if (under(years) && !other(j) && !(said === 'at' && ofThings(i)) && !/^(?:are|were|meet)$/.test(word(j + 1))) {
        if (!only) child()
        else if ((ends(j + 1) || (verb && /^(?:and|when|here|now|in|at)$/.test(word(j + 1)))) && t[j].word !== 'one' && before !== 'of' && !ofThings(i)) child()
      }
    }

    // "Sweet Sixteen", "in her ninth year", "in the 12th year of her age", "Third Birthday", "a first grader"
    if (said === 'sweet' && under(number(i + 1, true)) && !counts(i + 1, false)) child()
    if (/^quinceaneras?$/.test(said)) child()
    if (part.nth > 0 && part.nth < 18) {
      const next = word(i + 1)
      if (/^(?:birthday|birthdays|grader|graders|grade)$/.test(next)) child()
      if (next === 'year' && ((ends(i - 1) && ends(i + 2) && i > 0) || (before && /^(?:his|her|their)$/.test(before) && !/^(?:as|at|of|in)$/.test(word(i + 2)))
        || (word(i + 2) === 'of' && (word(i + 3) === 'age' || (/^(?:his|her|their)$/.test(word(i + 3)) && /^(?:age|life)$/.test(word(i + 4))))))) child()
    }
    if (/^lebensjahr/.test(said) && (t[i - 1]?.nth ?? t[i - 1]?.n ?? t[i - 2]?.n) < 18) child()
    // "anni XII", "annorum 12", "annos natus 9"
    if (/^ann(?:i|orum|os|is)$/.test(said) && t[i - 1]?.n === undefined) {
      const j = /^nat(?:us|a)$/.test(word(i + 1)) ? i + 2 : i + 1
      if (under(number(j, true) ?? (t[j]?.abroad ? t[j].n : undefined))) child()
    }

    // in a portrait, any number that is nothing else: "Portrait of Anna, 5", "Portrait of Anna Five"
    if (names && name === undefined && names.has(said) && !/^(?:st|saint|san|santa)$/.test(before)) name = i
    if (named(i) && found === null && under(part.n) && !part.abroad && !kind && !other(i, true)) {
      const alone = ends(i - 1) && ends(i + 1)
      const day = MONTHS.has(before) && (!MONTH_OR_NAME.has(before) || t[i + 1]?.year || t[i + 2]?.year)
      const listed = NUMBERED.has(before) || (t[i - 1]?.n !== undefined && NUMBERED.has(word(i - 2))) || (word(i + 1) === 'of' && t[i + 2]?.n !== undefined) || (before === 'of' && t[i - 2]?.n !== undefined)
      if (!day && !listed && !/^(?:the|these|those|all|both|by|with|in|into)$/.test(before) && !(part.word === 'one' && !(alone && i > 0)) && !(NUMBERED.has(word(i - 2)) && before === 'and')) child()
    }
  }
  return found
}

// ── "Little Anna" ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const NAMED_FOR = set('street st avenue road lane falls lake river creek bridge house hotel island isle bay cape mountain peak valley harbor square church bush tree flower garden')
const BESIDE = set('miss master mister lord lady orphan blind sweet dear lame poor brave princess prince saint')
/** Whether a text calls somebody little by first name: "Little Anna", "Little Miss Anna", and not "Little Charlotte Street". */
export const littleNamed = (text, names) => {
  const said = foldWords(text).split(' ')
  return said.some((word, i) => {
    if (!/^(?:little|petite?|kleine|piccol[oa]|pequen[oa])$/.test(word)) return false
    const at = BESIDE.has(said[i + 1]) ? i + 2 : i + 1
    return names.has(said[at]) && !NAMED_FOR.has(said[at + 1])
  })
}
