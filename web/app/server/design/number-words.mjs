// A number that belongs to the words beside it, and says nothing without them: the number of a house ("8 rue du Port", "Gartenweg 3",
// "7 birch lane") and an age ("40 ans", "60. Geburtstag"). Read from what somebody wrote, with or without marks and capitals.

// (a capital is told from a small letter here, so each word of these lists is written for both)
const either = (words) => `(?:${words.split('|').map((word) => word.replace(/^\p{L}/u, (letter) => `[${letter}${letter.toUpperCase()}]`)).join('|')})`
const OF = `(?:(?:${either('de la|de los|de las|de|du|des|del|della|dello|dei|da|do|dos|das|la|le|les|san|santa|st|saint|sainte|dr')} {1,3}|${either('de l|l|d')}['’]){0,3})`
const NAME = "\\p{L}[\\p{L}'’-]*", MORE = `(?: {1,3}${OF}\\p{Lu}[\\p{L}'’-]*){0,3}`, ROAD = either('street|avenue|ave|road|rd|lane|ln|boulevard|blvd|terrace|parkway|highway')
const NOT_A_NAME = `(?:${ROAD}|${either('a|an|the|at|in|on|for|with|by|from|and|or|of|to|our|your|my|their|his|her|am|pm|h|hr|hrs|hour|hours|min|mins|minute|minutes|mile|miles|noon|till|until|uhr|people|guests|kids|adults')})(?!\\p{L})`
const KINDS = Object.freeze({
  street: [
    // ("8 rue du Port": small words, one name, and what goes on with a capital)
    `(?<![\\p{L}\\d.,:/-])(\\d{1,4})(?: ?(?:bis|ter|[a-d]))?,? {1,3}${either('rue|avenue|av.|boulevard|bd|bd.|allée|allee|chemin|impasse|quai|route|ruelle|sentier|faubourg').replaceAll('.', '\\.')} {1,3}${OF}${NAME}${MORE}`,
    `(?<![\\p{L}\\d.,:/-])(\\d{1,5})[a-d]? {1,3}(?:(?!${NOT_A_NAME})${NAME}\\.? {1,3}){1,3}${ROAD}(?![\\p{L}\\d])`,
    `(?<!\\p{L})(?:(?:\\p{Lu}\\p{L}{1,30}(?:-|(?<=e[rns]?) ))?\\p{L}{2,30}(?:weg|stra(?:ß|ss)e|str\\.|gasse|allee|platz|damm|ufer|straat|laan|plein)|\\p{Lu}[\\p{L}-]{1,30} (?:Stra(?:ß|ss)e|Str\\.|Weg|Gasse|Allee|Platz)) {1,3}(\\d{1,4})(?: ?[a-d](?!\\p{L}))?`,
    `(?<!\\p{L})(?:${either('calle|avenida|avda|avda.|paseo|rua|travessa|praça|praca').replaceAll('.', '\\.')}|Plaza|Viale|Piazza|Via|Corso|Vicolo) {1,3}${OF}${NAME}(?: {1,3}${OF}${NAME}){0,2},? {1,3}(?:n[.ºo°]* *)?(\\d{1,4})`,
  ],
  age: [
    `(?<![\\p{L}\\d.,:/-])(\\d{1,3}) {1,3}${either('ans|años|anos|anni|jahre|jahren|jaar|year old|years old')}(?!\\p{L})`,
    `(?<![\\p{L}\\d.,:/-])(\\d{1,3})(?:st|nd|rd|th|\\.|er|e|ème|eme|º|°|ª|a|o)? {1,3}(?:${either('birthday|birthdays|anniversaire|cumpleaños|compleanno|aniversário|verjaardag')}|[Gg]eburtstag\\p{L}*)(?!\\p{L})`,
  ],
})
const BEHIND = `(?![\\d:%€$£]|[.,]\\d| ?(?:${either('uhr|h|am|pm|euro|euros')}|[€$£])(?!\\p{L})| ?(?:-|–|bis|to|a|à|al|tot|t/m) ?\\d)`
const READ = Object.entries(KINDS).flatMap(([kind, all]) => all.map((one) => ({ kind, is: new RegExp(`${one}${BEHIND}`, 'gu') })))

const folded = (text) => String(text).toLowerCase().replaceAll('ß', 'ss').normalize('NFD').replace(/\p{M}/gu, '')
const KIND = new RegExp(`^(?:${ROAD}|${either('bis|ter|rue|avenue|av|boulevard|bd|allee|chemin|impasse|quai|route|ruelle|sentier|faubourg|calle|avenida|avda|plaza|paseo|rua|travessa|praca|viale|piazza|via|corso|vicolo|strasse|str|weg|gasse|platz|de|la|los|las|du|des|del|della|dello|dei|da|do|dos|das|le|les|san|santa|st|saint|sainte|dr|don|l|d|n|a|b|c')})$`, 'u')

/** Every such number in a text with its words: [{ kind: 'street' | 'age', number, said, at, digits }]. digits: where the number itself stands. */
export function numbersWithWords(text) {
  const own = String(text ?? ''), out = []
  for (const { kind, is } of READ) for (const found of own.matchAll(is)) {
    const [said, number] = found, end = found.index + said.length
    if (out.some((one) => found.index < one.at + one.said.length && end > one.at)) continue
    out.push({ kind, number, said, at: found.index, digits: found.index + (/^\d/.test(said) ? 0 : said.lastIndexOf(number)) })
  }
  return out.sort((a, b) => a.at - b.at)
}
const lettersOf = (text) => folded(text).match(/[\p{L}\p{N}]+/gu) ?? []
/** A test for a page: whether the name of a street stands on it ("lilas" of "5 rue des Lilas"), whatever they or the page call its kind ("St", "Street"). */
export function streetsOn(page) {
  const on = lettersOf(page)
  return (street) => lettersOf(street).filter((word) => !/\d/.test(word) && !KIND.test(word)).every((word) => on.some((one) => one.includes(word)))
}
/** The numbers their words give a street by its name, whichever way it is said ("parking at number 20 on Oak Street"): none when they name no such street. */
export function numbersOfStreet(street, words) {
  const all = folded(words).match(/\d+|\p{L}+|[,;.!?\n]/gu) ?? [], name = lettersOf(street).filter((word) => !/\d/.test(word) && !KIND.test(word)), out = new Set()
  if (!name.length) return out
  const small = (word) => KIND.test(word) || /^(?:number|no|nr|nummer|numero|on|in|au|at|der|die|dem)$/.test(word), last = (word) => !word || /^[,;.!?\n]$/.test(word)
  for (let i = 0; i < all.length; i++) {
    if (all[i] !== name[0] || !name.every((word, n) => all.slice(i, i + name.length * 3).indexOf(word, n ? 1 : 0) >= 0)) continue
    for (let at = i - 1, steps = 0; at >= 0 && steps < 6 && !last(all[at]); at--, steps++) { if (/\d/.test(all[at])) { out.add(all[at]); break } if (!small(all[at])) break }
    let at = i + name.length
    while (at < all.length && at < i + name.length + 4 && !/\d/.test(all[at]) && (small(all[at]) || name.includes(all[at]) || all[at] === ',')) at++
    if (/\d/.test(all[at] ?? '') && !/^(?:uhr|h|am|pm|uur)$/.test(all[at + 1] ?? '')) out.add(all[at])
  }
  return out
}
const RANGE = /(?<!\d)(\d{1,3}) {0,2}(?:-|–|bis|to|a|à|ai|al|tot|t\/m|and|und|y|et|e|en) {0,2}$/iu
/** The other end of an age that is the end of a range, "6" of "de 6 à 10 ans": { number, at } or null. */
const beginning = (words, { kind, digits }) => { const from = Math.max(0, digits - 12), found = kind === 'age' ? RANGE.exec(String(words).slice(from, digits)) : null; return found && { number: found[1], at: from + found.index } }
/** The ages they wrote, both ends of "de 6 à 10 ans". */
export const agesIn = (words) => new Set(numbersWithWords(words).filter(({ kind }) => kind === 'age').flatMap((one) => [one.number, beginning(words, one)?.number ?? one.number]))
/** Where in a text the numbers stand that is(kind, number) says yes to, the other end of an age among them, from the last to the first. */
export const placesOf = (text, is) => numbersWithWords(text).filter(({ kind, number }) => is(kind, number)).flatMap((one) => [one.digits, beginning(text, one)?.at ?? one.digits]).filter((at, i, all) => all.indexOf(at) === i).sort((a, b) => b - a)
// ("35 years of Café Lou", "6 and up", "Kinder unter 6 frei" may well be an age)
const MAY_BE_AGE = /^(?:years?|yrs?|jahr\p{L}*|ans?|anos?|anni|jaar|jarige|old|and|und|et|ou|or|oder|bis|ate|hasta|fino|tot|free|frei|gratis|gratuit\p{L}*|kids?|children|kinder\p{L}*|enfants?|ninos?|criancas?|bambini|kinderen)$/u
/** Whether each place a number stands at in their words is an hour, a day, a price, a phone number or a count of something else there ("70th anniversary"). */
export function onlyOther(number, words) {
  const text = folded(words), all = [...text.matchAll(new RegExp(`(?<!\\d)${number}(?!\\d)`, 'g'))]
  return all.length > 0 && all.every(({ index }) => {
    const before = text.slice(Math.max(0, index - 12), index), after = text.slice(index + number.length, index + number.length + 30), [, word] = /^(?:st|nd|rd|th|[.ºª°]|ere?|eme|e)?[ -]{1,2}(\p{L}{2,})/u.exec(after) ?? []
    // ("ages 3-11")
    if (/(?:^|[^a-z])(?:ages?|aged|alter|edad(?:es)?|idades?|eta|leeftijd):? (?:\d{1,2} ?(?:-|–|to|a|bis) ?)?$/.test(text.slice(Math.max(0, index - 20), index))) return false
    if (word && !MAY_BE_AGE.test(word) && !TURNS.has(word)) return true
    return /^(?::\d| ?(?:uhr|uur|h|am|pm|a\.m|p\.m|euros?|dollars?|[€$£%])(?![a-z])|[ -]\d\d[ -]?\d\d)/.test(after) || /^\.? (?:de )?(?:jan|feb|mar|apr|avr|may|mai|mag|jun|jui|giu|jul|lug|aug|aou|ago|sep|set|oct|okt|out|ott|nov|dec|dez|dic)/.test(after) || /(?:[$€£] ?|\d[ :-]|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* )$/.test(before)
  })
}

// Words that turn what a number says: "no one under 21", "Kinder unter 6", "máximo 40". A piece cut out behind one of them says another thing.
const TURNS = new Set(('no not never none nobody except without unless only under over below above up from until till before after than least most max maximum min minimum about around within between older younger every each other another last first next '
  + 'kein keine keinen keiner keinem nicht nie niemand ohne ausser nur unter uber ab bis von vor nach hochstens mindestens maximal minimal mehr weniger als zwischen circa ca etwa rund je pro alle '
  + 'pas sans sauf moins plus jusqu jusque avant apres des maximum minimum entre environ partir seulement aucun '
  + 'sin salvo excepto menos mas menores mayores menor mayor hasta desde antes despues maximo minimo solo cada ningun '
  + 'nao sem exceto menos mais maiores ate depois apos so somente cada nenhum '
  + 'non senza tranne eccetto meno piu minori maggiori minore fino oltre prima dopo massimo tra fra dai dal sotto sopra sino ogni vietato '
  + 'geen niet zonder behalve onder boven vanaf tot na maximaal minimaal minstens hoogstens tussen alleen per').split(' '))
const TURNED_BEHIND = /^[\s,]*(?:(?:and|or|und|oder|et|ou|y|o|e|en|of) (?:up|over|under|older|younger|later|earlier|more|less|alter|spater|fruher|tard|tarde|tardi|junger|mehr|weniger|plus|moins|mas|menos|mais|piu|ouder|jonger|acima|abaixo)|(?:max|maximum|only|free|off|frei|gratis|gratuit|maximal|minimum|min)(?![a-z]))/
const clauseBefore = (text, at) => folded(text.slice(Math.max(0, at - 120), at)).split(/[,;:!?()\n]|\.(?=\s)/).at(-1).match(/[\p{L}]+|\d+/gu) ?? []
/** Whether the words from `at` to `end` say by themselves what they say in their sentence. reach: how many words before them can turn it. */
const saysItself = (text, at, end, reach) => !clauseBefore(text, at).slice(-reach).some((word) => TURNS.has(word)) && !TURNED_BEHIND.test(folded(text.slice(end, end + 30)))
const birthday = (text, { said, at }) => !/(?:ans|años|anos|anni|jahren?|jaar|old)$/iu.test(said) || /(?<!\p{L})(?:les|los|sus|mis|ses|mes|os|dos|i|gli|suoi|miei)\s+$/iu.test(text.slice(Math.max(0, at - 8), at))
/**
 * Whether a street is where the page's own place is: they wrote that place directly before it ("chez nous 5 rue des Lilas", "Town Hall, 7 birch
 * lane"). Anything between them may say that it is not ("town hall tickets at 7 birch lane"), and no list of such words would ever be whole.
 */
export function standsBehind(place, before) {
  const own = lettersOf(place ?? ''), all = lettersOf(before)
  return own.length > 0 && own.every((word, i) => all[all.length - own.length + i] === word)
}
/**
 * Whether what stands before a street is something of the page's own and nothing else: "Poster: garage sale, 48 Birch Street", "…, Fern & Fig, 210
 * Main Street". Behind a label or a verb it is of something else, though the page has the name too ("gifts: Ann Lee, 7 birch lane").
 */
export function standsAsOwn(own, before) {
  const bare = (text) => folded(text).replace(/\s+$/, '').replace(/[\s,;:.!?()–—-]+$/, ''), name = bare(own ?? '').trim(), all = bare(before)
  if (!name || name.includes(':') || !all.endsWith(name)) return false
  const lead = all.slice(0, all.length - name.length)
  return /^(?:[^,;:.!?()\n]*[^\p{L}\p{N}])?$/u.test(lead) || /^[^,;:.!?()\n]*:\s*$/.test(lead) || /[,;.!?)\n]\s*$/.test(lead)
}
/** Whether a page says a piece already, in whatever order: the words of it that are more than small ones. by: whose page it is, for "hosted by the Garden Club". */
export function saysAlready(page, piece, by = []) {
  const on = new Set(page.flatMap(lettersOf)), words = lettersOf(piece).filter((word) => word.length > 3)
  if (words.length && words.every((word) => on.has(word))) return true
  return by.some((name) => standsBehind(name, piece) && /^(?:by|von|par|por)$/.test(lettersOf(piece).slice(0, -lettersOf(name).length).filter((word) => !/^(?:the|der|dem|den|la|le|les|el|los|las|o|a|os|as)$/.test(word)).at(-1) ?? ''))
}
const WHEN_WORDS = new Set('at from on to till until and the um von bis ab am und der den le la les du de des a au et el las los y o os as das dos do e il lo i gli alle dalle dal al ore ora uhr h pm am'.split(' '))
/** Whether a piece says when it is or what it costs and nothing else: "May 9 from 8 am". "Tickets from 4 pm" says what begins then as well. */
export function onlyWhen(piece, own) {
  const on = new Set(own.flatMap(lettersOf)), words = lettersOf(piece)
  return words.some((word) => on.has(word)) && words.every((word) => on.has(word) || /^\d/.test(word) || WHEN_WORDS.has(word))
}
/** What can stand on a page by itself: a birthday. "12 ans" of "moins de 12 ans" can't, and of a street nobody knows what is there (standsBehind). */
export function standsAlone(unit, words) {
  const text = String(words), end = unit.at + unit.said.length
  return unit.kind === 'age' && birthday(text, unit) && !RANGE.test(text.slice(Math.max(0, unit.digits - 12), unit.digits)) && saysItself(text, unit.at, end, 4)
}
const spaced = (words) => String(words).replace(/[^\S\n]/g, ' ')
const ownNumber = (number) => `(?<![\\p{L}\\d.,:/-])${String(number).replace(/[^\d]/g, '[^\\d\\n]')}(?!\\d|[.,:]\\d)`
/** The number with what it is of, as they wrote it: its birthday, what begins at that hour. null where no such words surely stand by themselves. */
export function withItsWords(number, words) {
  const text = spaced(words), unit = numbersWithWords(text).find((one) => one.number === String(number))
  if (unit) return standsAlone(unit, text) ? unit.said : null
  // ("einer Übung um 14 Uhr": an hour says what begins then)
  const hour = new RegExp(`(?<!\\p{L})\\p{L}[\\p{L}'’-]{2,30} ${either('um|at|à|alle|às|om')} ${ownNumber(number)} ?${either('uhr|uur|am|pm|h')}(?!\\p{L})(?! ?(?:-|–|bis|to|à|tot) ?\\d)`, 'u').exec(text)
  return hour && saysItself(text, hour.index, hour.index + hour[0].length, 4) ? hour[0] : null
}
/** The words around a number, to name it by in the reply: up to six before it and five behind, never past a mark. */
export function clauseOf(number, words, start = null) {
  const text = spaced(words), at = start ?? new RegExp(ownNumber(number), 'u').exec(text)?.index
  if (at === undefined || at < 0) return null
  const digits = /^\d+/.exec(text.slice(at))?.[0] ?? String(number), cut = /[,;:!?()\n]|\.(?= |$)/u
  const before = text.slice(Math.max(0, at - 200), at).split(cut).at(-1).split(/ +/).filter(Boolean).slice(-6), behind = text.slice(at + digits.length, at + digits.length + 200).split(cut)[0].trimEnd().split(/(?<=\S)(?= )/).slice(0, 6)
  return `${before.join(' ')}${before.length ? ' ' : ''}${digits}${behind.join('')}`.trim()
}
/** Whether a line is a number and nothing else. */
export const isBareNumber = (text) => /^[^\p{L}\p{N}$€£¥%]*\d+(?:[.,]\d+)?[^\p{L}\p{N}$€£¥%]*$/u.test(String(text))
