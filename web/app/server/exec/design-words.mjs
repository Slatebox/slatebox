// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What on a design can be compared with the person's words exactly: an email address, a web address, a phone number and a
// price with its currency. Nothing else is (no date, time, range, age, plain number or sum: those are the agent's to get
// right, ai-control/prompts/exec.mjs), and nothing here changes a word of a drawing.
//
//   exactCheck(design, drawn)   { missing, added, worked, replaced }: the ones in their last message that are nowhere on it,
//     the ones on it that they never gave, the prices on it the agent says it worked out for them (design.workedOut), and
//     the prices missing where one of those is on it instead
//
// The same one in another form is the same: "415.555.0100" and "(415) 555-0100", "4,50 €" and "€4.50". Pure.

const plain = (text) => String(text ?? '').normalize('NFKC').replace(/[‐‑–—]/g, '-').replace(/(?<=\d)’(?=\d{3})/g, "'").replace(/ ?[[(]at[)\]] ?/gi, '@').replace(/ ?[[(]dot[)\]] ?/gi, '.')
const digits = (said) => said.replace(/\(0\)|\D/g, '')

const EMAIL = /(?<![\p{L}\d.+_-])[\p{L}\d][\p{L}\d.+_-]*@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}/giu
// a name whose ending is also a word ("bring chairs.it starts at 7") is an address only with www, http or a path
const WEB = /(?<![\p{L}\d@._-]|@\n)(?:(?:https?:\/\/|www\.)[^\s<>"'“”]+|(?:[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?\.)+(?:\p{L}{2,}\/[^\s<>"'“”]+|(?:com|org|net|edu|gov|info|biz|co|io|app|dev|ai|tv|shop|store|uk|ca|au|nz|de|fr|es|nl|ch|pt|pl|dk|fi|ie|eu|mx|br|ar|cl)(?![\p{L}\d-]|\.\p{L})))/giu
const SIGN = '(?:[$€£¥₹₩₽₺₫₪₱₦]|(?<!\\p{L})(?:usd|eur|gbp|cad|aud|nzd|chf|jpy|inr|mxn|brl|sek|nok|dkk|pln|czk|zar)(?!\\p{L}))'
const amountOf = (thousands) => `\\d+(?:[${thousands}]\\d{3}(?!\\d))*(?:[.,](?:\\d{1,2}|-))?(?!\\d|[.,]\\d)(?:(?:k|m| million)(?!\\p{L}))?`
const PRICE = new RegExp(`(?<![\\d.,])\\d+[€£$]\\d\\d(?!\\d)|(?<![\\d.,])${amountOf(".,' ")}\\s?${SIGN}(?!\\d)|${SIGN}\\s?(?:${amountOf(".,'")}|\\.\\d\\d(?!\\d))`, 'giu')
const CLOCK = /\b\d{1,2}(?:[:.h]\d\d)?\s?(?:[ap]\.?m\b|uhr\b|h(?:rs?)?\b)|\b\d{1,2}[:h]\d\d\b/gi
const PHONE = /(?<![\p{L}\d#]|\d[.,:-])(?:\+ ?)?\(?\d+(?:(?:\) ?|[ ./-]| - | ?\((?=\d+\)))\d+)*(?!\d)/gu
// a phone number without a day, a year or an hour that stands right beside it ("June 14, 2027 555-0100 9 to 5")
const number = (said) => said.replace(/(?:[ -]\d)+$|(?<=\d{3}[ .-]?\d{4})(?:[ -]\d{1,2}){1,2}$/, '').replace(/^(?:(?:[1-9]\d?|(?:19|20)\d\d)[ ./-]+)+(?=0|\(|\d{3})/, '')
// dates, years, times and round sums can be as long as one; so can a plain number, a book's or an order's
const OTHER = /^(?:\d{1,2}|(?:19|20)\d\d|[0-2]\d[0-5]\d|\d+00)$/
function isPhone(run) {
  const said = number(run), { length } = digits(said)
  return length >= 7 && length <= (/^[+0]/.test(said) ? 15 : 11) && (/^\+|^0\d([ ./-]?)\d\d(?:\1\d\d){3}$/.test(said) || (/^(?:\(|0|\d{3}\D|[2-9]\d\d[2-9]\d{6}$)/.test(said) && !said.match(/\d+/g).every((group) => OTHER.test(group)) && !/^\d{5}-\d{4}$/.test(said)))
}
/** An amount as a number: "1.200 €" and "$1,200" are 1200, "4€50" and "4,5" are 4.5, "4,- €" is 4, "£1.2m" is 1200000. */
const amount = (said) => {
  if (/^\d+$/.test(said)) return Number(said)
  const n = said.replace(/(\d)[€£$](?=\d)/, '$1.').replace(/[^\d.,]/g, '').replace(/[.,](?=\d{3}(?!\d))/g, '').replace(',', '.')
  return parseFloat(n) * (/\dk/i.test(said) ? 1e3 : /\d(?:m| million)(?!\p{L})/iu.test(said) ? 1e6 : 1)
}
const webKey = (said) => said.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/[/.,;:!?)\]*]+$/, '')

// each kind, what a text must have to hold one (quick to see), its pattern, and its key
const EXACT = [['email', /@/, EMAIL, (said) => said.toLowerCase()], ['web', /\.\p{L}|:\/\//u, WEB, webKey], ['price', /\d/, PRICE, amount], ['time', /\d/, CLOCK], ['phone', /\d/, PHONE, number, isPhone]]
/** What a text holds of the four, [{ kind, said, key }], and what is left of it without them. */
export function exactIn(text, kinds = EXACT) {
  const found = []
  const take = (left, [kind, sign, pattern, key, is = () => true]) => (!sign.test(left) ? left : left.replace(pattern, (said) => {
    if (!is(said)) return said
    if (key) found.push({ kind, said: said.trim().replace(/[.,;:!?]+$/, ''), key: key(said) })
    return '\n'
  }))
  return { rest: kinds.reduce(take, plain(text)), found }
}
// ("2 euros 50" is 2.50 as well as 2 and 50; "10k", "1.2m" and ".99" are 10000, 1200000 and 0.99)
const numbersIn = (text) => [...(text.replace(/(?<!\d)(\d+) ?(?:¢|[cp]\b|cents?\b|ct\b|centimes\b|c[eé]ntimos\b)/gi, (_, n) => `0.${n.padStart(2, '0')}`).replace(/(?<![\p{L}\d.,])(?=\.\d\d(?!\d))/gu, '0').match(/\d+(?:[.,]\d+)*(?:(?:k|m| million)(?!\p{L}))?/giu) ?? []).map(amount), ...Array.from(text.matchAll(/(?<![\d.,])(\d{1,3}) \p{L}{4,7}(?: \p{L}{1,3})? (\d\d)(?!\d)/gu), ([, whole, cents]) => Number(`${whole}.${cents}`))]

// A price said in words is given too, that one and no other: "a tenner" is 10, "two fifty" 2.50 (or 52, or 250) and
// "twelve ninety nine" 12.99. "Three" alone is one too ("kids three, adults eight"), but not where it plainly counts or
// tells the time: "all three", "three rounds", "back at three". A sum left open ("a few quid", "a pound off") may be any
// price, and so may one in another language.
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const WORTH = new Map([...ONES.map((word, n) => [word, n]), ...'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').map((word, n) => [word, n * 10 + 20]), ['half', 0.5], ['fiver', 5], ['tenner', 10], ['hundred', 100], ['thousand', 1000], ['grand', 1000], ['million', 1e6], ['quarter', 0.25], ['dime', 0.1], ['nickel', 0.05]])
const COIN = 'dollars?|bucks?|quid|pounds?|euros?|pesos?|francs?'
const NUMBER = `(?:${[...WORTH.keys()].join('|')})s?(?!\\p{L})`
const SAID = new RegExp(`(?<![\\p{L}\\d])(?:\\d+ )?${NUMBER}(?:[ -](?:(?:${COIN}|and|of|an?) ){0,3}${NUMBER})*|(?<!\\p{L})an? (?:${COIN}) (?:and )?${NUMBER}|(?<!\\p{L})an? (?=(?:${COIN})(?!\\p{L}))`, 'giu')
const OPEN = new RegExp(`(?<!\\d[\\s-]?|\\b[ie]n )\\b(?:${COIN}|franken|cinco|diez|quince|veinte|cien|cinq|dix|quinze|vingt|zehn|zwanzig|hundert|reais|rupees|kron[eo]r|złotych)\\b|fünf`, 'i')
const OFF = new RegExp(`(?<!\\d\\s?)(?:${COIN}|tenner|fiver) (?:off|less|more|extra|cheaper)(?!\\p{L})`, 'iu')
// what stands before or after a small number that counts something, or is an hour
const COUNTS = /(?<!\p{L})(?:all|any|every|these|those|the|last|first|next|other|top|ages?|aged|grades?|rooms?|tables?|numbers?|till|until|by|past|before|after|since|at)[ -]$/iu
const COUNTED = new RegExp(`^(?:-\\p{L}|,? or more|,? more| (?:of|am|pm|o.?clock|percent|people|men|women|children|course|day|night|hour|week|month|year|mile|piece|\\p{L}{3,}s)(?!\\p{L})(?! (?:${NUMBER}|${SIGN})))`, 'iu')
// the same for any number, where it is no price at all: "ages four to eight", "team of nine", "ten years", "doors open seven thirty"
const NO_PRICE = new RegExp(`(?<!\\p{L})(?:ages?|aged|grades?|platforms?|(?:at|to|from|by|near) gate|(?:team|group|party|crew|family) of|(?:ages?|aged|grades?) (?:\\d+|${NUMBER}) ?(?:-|to|and|through) ?)[ -]?$`, 'iu')
const NO_PRICE_AFTER = new RegExp(`^ (?:years?|stalls|booths|vendors|minutes?|hours?|days?|weeks?|months?|miles?|laps|rounds|bands|artists)(?!\\p{L})(?! (?:${NUMBER}|${SIGN}))`, 'iu')
const DOORS = /(?<!\p{L})(?:doors(?: open| at| open at)|(?:opens?|closes?)(?: at)?|until|till) $/iu
const COINS = new RegExp(`^[ -]?(?:${COIN})(?!\\p{L})`, 'iu')
const worth = (words) => {
  const [whole, part] = words.reduce(([all, now], n) => (n >= 1000 ? [all + (now || 1) * n, 0] : n === 100 ? [all, (now || 1) * n] : [all, now + n]), [0, 0])
  return whole + part
}
const priceAlone = (before, after) => COINS.test(after) || (!COUNTS.test(before) && !COUNTED.test(after)) || (/(?<!\p{L})at $/iu.test(before) && /^ (?:each|apiece|an?|per)(?!\p{L})/iu.test(after))
const THOUSANDS = new RegExp(`(?<!\\p{L})(${NUMBER}) k(?!\\p{L})`, 'giu')
/** Whether a number said in words (`run`, between `before` and `after`) is plainly an age, a count or an hour. */
function noPrice(words, before, after) {
  if (COINS.test(after)) return false
  if (words.length === 1) return NO_PRICE.test(before) || (words[0] === 0.5 ? /^ price(?!\p{L})/iu : NO_PRICE_AFTER).test(after)
  return words.length === 2 && words[0] <= 12 && [15, 30, 45].includes(words[1]) && DOORS.test(before)
}
/** Whether a price is said in words in a text: price => boolean. */
function wordedIn(text) {
  const prices = new Set()
  const add = (n) => { prices.add(Math.round(n * 100)); if (n < 100) prices.add(Math.round(n)) }
  // "ten k"
  const left = text.replace(THOUSANDS, '$1 thousand').replace(SAID, (run, at, all) => {
    const words = (run.toLowerCase().match(/\d+|\p{L}+/gu) ?? []).map((word, i) => (/\d/.test(word) ? Number(word) : i === 0 && /^an?$/.test(word) ? 1 : WORTH.get(word) ?? WORTH.get(word.replace(/s$/, '')))).filter((n) => n !== undefined)
    const before = all.slice(Math.max(0, at - 40), at), after = all.slice(at + run.length, at + run.length + 40)
    if (!words.length) add(1)
    else if (!noPrice(words, before, after) && (words.length > 1 || words[0] === 5 || words[0] > 9 || (words[0] < 1 && words[0] !== 0.5) || priceAlone(before, after))) for (const [i, n] of [...words.entries()].slice(0, 12)) {
      const [first, rest] = [worth(words.slice(0, i)), worth(words.slice(i))]
      for (const each of [n, rest, ...(i && rest < 100 ? [first, first + rest / 100, first * 100 + rest] : [])]) add(each)
    }
    return run.endsWith(' ') ? '1 ' : '1'
  })
  return OPEN.test(left) || OFF.test(text) ? () => true : (price) => prices.has(Math.round(price * 100))
}

const once = (make) => { let made; return () => (made ??= make()) }
// how often a price is among some, to the cent
const tally = (prices) => {
  const times = new Map()
  for (const price of prices) { const cents = Math.round(price * 100); times.set(cents, (times.get(cents) ?? 0) + 1) }
  return (price) => [-1, 0, 1].reduce((sum, off) => sum + (times.get(Math.round(price * 100) + off) ?? 0), 0)
}
/** A text to look things up in, read once however many are, in parts: a slate can say megabytes. */
const reading = (text) => (text.match(/[^]{1,100000}(?:[^\n]{0,20000}\n|\S*)/g) ?? []).map((part) => once(() => {
  const all = plain(part), { found, rest } = exactIn(part, EXACT.slice(0, 3)), keys = (of) => found.filter(({ kind }) => kind === of).map(({ key }) => key)
  return { low: once(() => all.toLowerCase()), digits: once(() => digits(all)), ends: once(() => new Set(all.match(/(?<!\d)\d{3,4}(?!\d)/g))), worded: wordedIn(all), email: keys('email'), web: keys('web'), priced: tally(keys('price')), plainly: tally(numbersIn(rest)) }
}))

/** Whether a phone number is in a text: with or without its country code or the 0 in front, or by its end ("555-0100 or 0101"). */
function dialed(phone, parts) {
  const n = digits(phone).replace(/^0+/, ''), has = (run) => parts.some((part) => part().digits().includes(run))
  return (/^(?:\+|00)/.test(phone) ? [0, 1, 2, 3] : [0]).some((code) => has(n.slice(code))) || [3, 4].some((end) => parts.some((part) => part().ends().has(n.slice(-end))) && has(n.slice(0, -end)))
}
// A price may have lost its sign ("Soup 4"), so a number does too, unless the other text (the one it came from) has that number
// for something else ("8 to 2, coffee $2" drawn as "8 to 2")
function priced(parts, other, key) {
  const plainly = (text) => text.reduce((sum, part) => sum + part().plainly(key), 0)
  return parts.some((part) => part().priced(key)) || plainly(parts) > plainly(other)
}
/** Whether a text holds one of the four, in any form. "facebook.com/thefox" may be there as "Facebook: thefox". */
function holds(parts, other, { kind, key }) {
  if (kind === 'phone') return dialed(key, parts)
  if (kind === 'price') return key === 0 || parts.some((part) => part().worded(key)) || priced(parts, other, key)
  return parts.some((part) => part()[kind].some((each) => each === key || each.startsWith(`${key}/`)) || (kind === 'web' && key.includes('/') && part().low().includes(key.split('/').pop())))
}
// "ana at example dot com"
const spelled = (text) => text.replace(/\s*\b(?:dot|punto|point|punkt)\b\s*(?=\p{L}{2,}\b)/giu, '.').replace(/(?:\s*\b(?:at|arroba)\b\s*|\s@\s)(?=[\p{L}\d-]+\.\p{L})/giu, '@')

// their words, the same with addresses spelled out, and with all that was known
const read = new WeakMap()
const givenIn = (design) => read.get(design) ?? read.set(design, [design.words, spelled(design.words), `${design.words}\n${design.known}`].map(reading)).get(design)
/** Reads them ahead, a part at a time: a long slate does not hold the server. */
export async function readGiven(design) {
  for (const part of givenIn(design)[2]) await new Promise((go) => { part(); setImmediate(go) })
}

export function exactCheck(design, drawn) {
  const given = givenIn(design), [words, , all] = given, on = reading(drawn), isPrice = ({ kind }) => kind === 'price'
  // an address may run over two lines of the drawing
  const joined = reading(drawn.replace(/(?<=[@./-])\n\s*|\n\s*(?=[@./])/g, ''))
  const worked = [design.workedOut ?? []].flat().flatMap((text) => {
    const { found, rest } = exactIn(text), prices = found.filter(isPrice)
    return prices.length ? prices : numbersIn(rest).map((key) => ({ said: String(text).trim(), key }))
  }).filter(({ key }) => priced(on, words, key) && !priced(all, on, key))
  // one they gave before and name again may be the one they want gone ("not $5, $8")
  const gone = exactIn(design.before).found
  const lacks = exactIn(design.turns.at(-1)).found.filter((item) => ![on, joined].some((text) => holds(text, words, item)) && !gone.some(({ kind, key }) => kind === item.kind && key === item.key))
  const added = exactIn(drawn).found.filter((item) => !given.some((text) => holds(text, on, item)) && !(isPrice(item) && worked.some(({ key }) => Math.abs(key - item.key) < 0.011)))
  const replaced = worked.length ? lacks.filter(isPrice) : [], missing = lacks.filter((item) => !replaced.includes(item))
  return Object.fromEntries(Object.entries({ missing, added, worked, replaced }).map(([name, items]) => [name, [...new Set(items.map(({ said }) => said))]]))
}
