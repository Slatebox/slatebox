// What a request says of days, hours and numbers, read as people write them: "mon-fri" is five days, "Mo und Do" is Montag and Donnerstag,
// "6-7:30" holds 7:30, "fifty dollars" is 50. The guard asks here whether a day or a number is theirs (guard.mjs); a plan of a week puts its
// hours in order by it. In five languages. Pure.
//
//   daysSaid(text, { whole })   the weekdays some words give, 0 is Sunday. whole: "daily" and "every weekday" name each of their days too
//   dayOf(word)                 the day a word is the name of, in full or short, or null
//   numbersSaid(text)           the numbers written in words, as figures: "a hundred and fifty" → 150
//   tellsAWeek(text)            whether some words are the plan of a week, whatever they call it
//   byHand(text)                what they will write in themselves: { worth, times, all }, each true or false
//   saysByHand(said)            whether some words of theirs only say so, which nobody prints
//   hourOf(time, half)          when a time begins, in minutes, or null. half: false on a page that counts to 24
//   countsTo24(times)           whether the times of a page do
//   hoursApart(content, text)   times of a week that stand at a day they gave for another: [{ part, text, why }]
import { letterDays, monthsIn, weekdaysIn } from '../given.mjs'

const plain = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[’‘`´]/g, "'").replace(/[‐‑–—]/g, '-')
// in full, and as they are cut short; each language by itself, because "mar" is a Tuesday in two of them and "do" is an English word
const FULL = {
  en: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], es: ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'],
  pt: ['domingo', 'segunda-feira', 'terca-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sabado'], fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  de: ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'],
}
const SHORT = {
  en: ['sun', 'mon', 'tue|tues', 'wed|weds', 'thu|thur|thurs', 'fri', 'sat'], es: ['dom', 'lun', 'mar', 'mie|mier', 'jue', 'vie', 'sab'], pt: ['dom', 'seg|segunda', 'ter|terca', 'qua|quarta', 'qui|quinta', 'sex|sexta', 'sab'],
  fr: ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'], de: ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa|sonnabend'],
}
const LANGS = Object.keys(FULL), table = (lists, lang) => new Map(lists[lang].flatMap((names, day) => names.split('|').map((name) => [name, day])))
const IN_FULL = Object.fromEntries(LANGS.map((lang) => [lang, table(FULL, lang)])), CUT = Object.fromEntries(LANGS.map((lang) => [lang, table(SHORT, lang)]))
const TO = '\\s*(?:-|to|thru|through|until|till?|a|ao?|ate|as|au|bis|hasta)\\s*(?:(?:el|la|o|le|den) )?'
const EACH_WORKDAY = /\b(?:weekdays?|workdays?|working days|school days|werktags|wochentags|(?:de )?lunes a viernes|entre semana|dias (?:de semana|uteis|laborables)|en semaine|jours ouvres)\b/, EACH_DAY = /\b(?:daily|every ?day|each day|all week|(?:7|seven) days(?: a week)?|todos los dias|a diario|diariamente|todos os dias|tous les jours|chaque jour|taglich|jeden tag)\b(?! (?:schedule|routine|plan|planner|chores?))/, EACH_END = /\b(?:weekends?|fin(?:es)? de semana|fi(?:m|ns) de semana|week-ends?|wochenenden?)\b/
const mixed = (a, b) => a.length === b.length && a.length > 5 && a[0] === b[0] && [...a].sort().join('') === [...b].sort().join('')

export function dayOf(word) {
  const one = plain(word).replace(/\.$/, '')
  for (const lists of [IN_FULL, CUT]) for (const lang of LANGS) { const day = lists[lang].get(one) ?? (one.length > 5 ? lists[lang].get(one.replace(/s$/, '')) : undefined); if (day !== undefined) return day }
  return null
}
export function daysSaid(text, { whole = false } = {}) {
  const raw = String(text ?? ''), words = plain(raw), out = new Set(weekdaysIn(raw)), all = (from, to) => { for (let i = from; ; i = (i + 1) % 7) { out.add(i); if (i === to) break } }
  for (const [word] of words.matchAll(/\p{L}+/gu)) if (FULL.en.some((day) => mixed(word, day))) out.add(FULL.en.findIndex((day) => mixed(word, day)))
  for (const lang of LANGS) {
    const names = new Map([...IN_FULL[lang], ...CUT[lang]]), any = [...names.keys()].sort((a, b) => b.length - a.length).join('|'), found = [...words.matchAll(new RegExp(`(?<![\\p{L}\\p{N}'])(${any})s?\\.?(?![\\p{L}'])`, 'gu'))]
    const day = (word) => names.get(word)
    for (const [, from, to] of words.matchAll(new RegExp(`(?<![\\p{L}\\p{N}'])(${any})s?\\.?${TO}(${any})s?(?![\\p{L}'])`, 'gu'))) all(day(from), day(to))
    // (cut short, a day is one beside another day, or before an hour; German ones begin with a capital. "do 5 laps" is no Donnerstag)
    const sure = found.filter((m) => IN_FULL[lang].has(m[1]) || lang !== 'de' || /^\p{Lu}\p{Ll}/u.test(raw.normalize('NFC').slice(m.index))), kinds = new Set(sure.map((m) => day(m[1])))
    // ("Mar 5", "5 mar" beside no other day is the month)
    const month = (m) => m[1] === 'mar' && kinds.size < 2 && (/^\s*\d{1,2}(?:st|nd|rd|th)?(?!\d)(?!\s*(?:[:.h-]\s*\d|uhr|h\b|am\b|pm\b))/.test(words.slice(m.index + m[0].length)) || /\d(?:\s+de)?\s+$/.test(words.slice(0, m.index)))
    for (const m of sure) if (month(m)) continue; else if (IN_FULL[lang].has(m[1]) || kinds.size > 1 || /^\s*(?:,|:|um|a las|as|à|at|from|von|ab)?\s*\d{1,2}(?:\s*(?:[:.h]|uhr|am|pm|-)|\s|$)/.test(words.slice(m.index + m[0].length))) out.add(day(m[1]))
  }
  // ("MWF 9am, TR 11am": the way a college writes them)
  for (const [run] of raw.matchAll(/(?<![\p{L}\p{N}])(?:M?T?W?R?F?)(?![\p{L}\p{N}-])/gu)) if (run.length > 1 && /[MTWF]/.test(run)) for (const letter of run) out.add({ M: 1, T: 2, W: 3, R: 4, F: 5 }[letter])
  for (const { days } of letterDays(raw)) for (const one of days) out.add(one)
  if (whole) { if (EACH_DAY.test(words)) all(0, 6); if (EACH_WORKDAY.test(words)) all(1, 5); if (EACH_END.test(words)) all(6, 0) }
  return out
}
/** Whether a word is a way to say all those days, and they said it in another way: "Weekdays" for "every weekday". */
export const wholeSaid = (word, text) => [EACH_WORKDAY, EACH_DAY, EACH_END].some((way) => way.test(plain(text)) && (way.test(plain(word)) || /^(?:every|each|day|days|all|week)$/.test(plain(word))))

// "plays fri 9pm and sat 10pm": one thing on two nights is told to whoever comes, and is no plan of a week
const A_NIGHT = /\b(?:plays?|playing|gigs?|bands?|concerts?|shows?|tour|party|parties|festival|performances?|premiere|live music|dj|conciertos?|concertos?|konzert\w*|auftritt\w*)\b/, NO_THING = /\b(?:and|to|till?|until|from|at|on|am|pm|noon|midnight|uhr|um|von|bis|und|y|e|a|las|de|et|h|as|das|desde|hasta)\b|[^\p{L}\s]|\d+/gu
function oneThing(text) {
  const words = plain(text), days = [...words.matchAll(/\p{L}+/gu)].filter(([word]) => dayOf(word) !== null && (word.length > 2 || /^(?:mo|di|mi|fr|sa|so)$/.test(word)))
  if (daysSaid(text, { whole: true }).size > 2) return false
  return A_NIGHT.test(words) || (days.length === 2 && !/\p{L}{3}/u.test(words.slice(days[0].index + days[0][0].length, days[1].index).replace(NO_THING, ' ')))
}
/** Whether some words tell what is on in a week, without a name for it: two days of the week or more, and an hour for them or the word for such a plan. A date makes it a list of dates. */
export const tellsAWeek = (text) => daysSaid(text, { whole: true }).size > 1 && !monthsIn(text).size && ((!oneThing(text) && byHand(text).times) || (/\b(?:schedules?|timetables?|horarios?|horaires?|emploi du temps|plan|wochenplan|stundenplan|opening|hours)\b/.test(plain(text)) || !oneThing(text)) && (plain(text).match(/(?<![\d.,$€£])\d{1,2}(?:[:.]\d{2}| ?(?:am|pm|uhr|h)\b|h\d{2}| ?- ?\d{1,2}(?!\d))/g) ?? []).length > 1 || /\b(?:schedules?|timetables?|horarios?|horaires?|emploi du temps|plan|wochenplan|stundenplan)\b/.test(plain(text)))
// ---- left empty on purpose
// "the amount gets written by hand", "dejar el importe en blanco", "Uhrzeiten tragen wir selbst ein": an empty line is what they ask for. No stand-in
const HAND = "(?:by hand|hand-?written|pencil\\w*|(?:write|writes|written|fill|filled|filling|put|add|pencil) (?:\\w+ ){0,3}?(?:in|later|ourselves|myself|afterwards?)|(?:i|we)(?:'ll| will) (?:write|fill|add)|fill-in|blank|(?:leave|left|keep|kept|stay|stays) (?:[\\w']+ ){0,4}(?:open|empty|free|out)|empty (?:line|space|field|box)\\w*|von hand|per hand|handschriftlich|blanko|(?:trag\\w*|schreib\\w*|full\\w*) (?:[\\w']+ ){0,4}(?:ein|rein|aus)|eintragen|eingetragen|ausfullen|ausgefullt|nachtragen|(?:frei|leer|offen) ?(?:lassen|gelassen|bleiben)|a mano|en blanco|rellen\\w*|a mao|em branco|preench\\w*|a la main|en blanc|vierges?|(?:a |sera |seront )?rempli\\w*|a completer|(?:room|space|line|place) (?:to|for) (?:write|writing|fill|filling|put)\\w*|(?:espacio|sitio|linea|espaco|linha|place|ligne|platz) (?:para|pour|zum|fur) (?:poner|escribir|anotar|escrever|colocar|ecrire|mettre|\\w*schreiben|\\w*tragen)|(?:with|in|by|con|a|com|mit|au|avec|de) (?:a |an |un |el |em |einem |dem |le )?(?:ink pen|ballpoint|pen|biro|marker|boligrafo|lapiz|rotulador|caneta|lapis|stylo|crayon|feutre|kuli|kugelschreiber|bleistift|stift))"
const AMOUNT = '(?:how much|cuanto|quanto|combien|wie ?viel|amounts?|values?|sums?|worth|prices?|betrag|wert|summe|importes?|valor|cantidad|montos?|montants?|valeur|somme|quantia)', HOURS = '(?:times?|hours?|uhrzeit(?:en)?|zeiten|horas?|horarios?|heures?|horaires?)'
const VOUCHER = '(?:one|ones|gift|voucher|certificate|card|coupon|gutschein\\w*|vales?|bons?|cheque|tarjeta|carte|cartao)', PLAN = '(?:one|ones|week\\w*|schedule|planner|plan|timetable|calendar|wochenplan\\w*|stundenplan\\w*|horario|planning|emploi|semanal|planificador|planejador)'
// "I don't know the times yet", "die Uhrzeiten stehen noch nicht fest": they come later, and are written in
const UNKNOWN = "(?:(?:do not|don't|dont|didn't|not|no|nicht|nao|ne|n'|aun|todavia|ainda|pas|noch)(?: [\\w']+){0,3} (?:know|sure|set|have|got|decided|fixed|se|sabemos|tenemos|tengo|sei|temos|connais|sais|avons|fest|weiss|wissen|haben|klar))"
const beside = (a, b, far = 40) => new RegExp(`\\b${a}\\b[^.;!?\\n]{0,${far}}?\\b${b}(?![\\w])|\\b${b}(?![\\w])[^.;!?\\n]{0,${far}}?\\b${a}\\b`)
const [WORTH_BY_HAND, TIMES_BY_HAND, TIMES_UNKNOWN] = [AMOUNT, HOURS].map((what) => new RegExp(`${beside(what, HAND).source}|\\b(?:write|fill|put|add|pencil) (?:\\w+ ){0,3}?${what} (?:\\w+ ){0,2}?(?:in|later|ourselves|myself|afterwards?)\\b`)).concat(beside(HOURS, UNKNOWN))
const BARE = (what) => new RegExp(`\\b(?:blank|empty|blanko|leere[rns]?|vierge|fill-in|fillable|printable blank) (?:\\w+ ){0,3}?${what}\\b|\\b${what}(?: \\w+){0,3}? (?:en blanco|em branco|vierges?|en blanc|vacio|vazio|zum (?:selbst )?(?:ausfullen|eintragen)|to (?:fill|write) (?:in|on|out)|(?:para|a|por) (?:rellenar|preencher|remplir|completar))\\b`)
const [BARE_VOUCHER, BARE_PLAN] = [BARE(VOUCHER), BARE(PLAN)]
// ("no blank space please" asks for the contrary; "customers choose the amount" is said of what is written in when it is bought)
const NOT_EMPTY = /\b(?:no|without|(?:do not|don't|never) leave)(?: any)? (?:\w+ ){0,3}?(?:blank|empty)(?: \w+)?/g, THEY_CHOOSE = /\b(?:customers?|buyers?|guests?|they|people|clientes?|clients?|kunden|kaufer) (?:\w+ )?(?:choose|pick|decide|set|eligen|escolhem|choisissent|wahlen|bestimmen) (?:\w+ ){0,2}?(?:amounts?|values?|importe|valor|montant|betrag|wert|how much)\b/
export function byHand(text) {
  const words = plain(text).replace(/[^\S\n]+/g, ' ').replace(NOT_EMPTY, ' ')
  return { worth: WORTH_BY_HAND.test(words) || THEY_CHOOSE.test(words) || BARE_VOUCHER.test(words), times: TIMES_BY_HAND.test(words) || TIMES_UNKNOWN.test(words), all: BARE_PLAN.test(words) }
}
/** Whether some words of theirs only say that something is filled in by hand: told to us, and never printed. */
export const saysByHand = (said) => { const words = plain(said).replace(/[^\S\n]+/g, ' '); return WORTH_BY_HAND.test(words) || TIMES_BY_HAND.test(words) || /^(?:(?:zum|to|para|a|por|for|the)? ?(?:selbst )?(?:ausfullen|eintragen|beschriften|fill in|fill out|rellenar|completar|preencher|remplir|completer)|leere[rsn]?|blank|empty|blanko|vacio|vazio|vierge)$/.test(words.trim()) }
/** The sign of the money they speak of without an amount: "in euros" → €, or null. */
export const signOf = (text) => { const words = plain(text); return /(?:R|A|C|US|NZ|S|MX)?\$|€|£|¥|₹|\bCHF\b/.exec(String(text ?? ''))?.[0] ?? (/\beuros?\b/.test(words) ? '€' : /\b(?:dollars?|bucks|dolares)\b/.test(words) ? '$' : /\b(?:pounds sterling|british pounds|quid)\b/.test(words) ? '£' : /\breais\b/.test(words) ? 'R$' : /\b(?:swiss francs|franken)\b/.test(words) ? 'CHF' : null) }

// ---- numbers and hours
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = ['', '', ...'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')]
export function numbersSaid(text) {
  const out = new Set(), words = plain(text).match(/\p{L}+|[^\p{L}\s]+/gu) ?? []
  let sum = null, last = null
  const end = () => { if (sum !== null) out.add(sum); sum = null; last = null }
  for (const word of [...words.filter((one) => one !== '-'), '.']) {
    const one = ONES.indexOf(word), ten = TENS.indexOf(word)
    if (ten > 1) { if (last !== null && last !== 'hundred') end(); sum = (sum ?? 0) + ten * 10; last = 'ten' }
    else if (one > 0) { if (last !== null && !(last === 'hundred' || (last === 'ten' && one < 10))) end(); sum = (sum ?? 0) + one; last = 'one' }
    else if (word === 'hundred') { sum = (sum ?? 1) * 100; last = 'hundred' }
    else if (word === 'thousand') { sum = (sum ?? 1) * 1000; last = 'hundred' }
    else if (!(word === 'and' && last === 'hundred')) end()
  }
  return out
}

const CLOCK = /(?<![\d.,])(\d{1,2})(?:\s?[:.h]\s?(\d{2}))?(?!\d)\s*(a\.?m\b|p\.?m\b|[ap]\b)?/giu
export const countsTo24 = (times) => times.some((time) => [...String(time ?? '').matchAll(CLOCK)].some((m) => (Number(m[1]) > 12 || /^0\d/.test(m[1])) && !m[3]) || /\b(?:uhr|h)\b|\dh/i.test(String(time ?? '')))
export function hourOf(time, half = true) {
  const [from, to] = [...String(time ?? '').matchAll(CLOCK)]
  if (!from) return null
  const at = Number(from[1]), minutes = Number(from[2] ?? 0), end = to && Number(to[1])
  if (at > 24 || minutes > 59) return null
  let late = from[3] ? /^p/i.test(from[3]) : null
  // ("5-6pm" begins at 5 pm, "11-1pm" in the morning and "9-12pm" too)
  if (late === null && to?.[3]) { const pm = /^p/i.test(to[3]); late = at % 12 < end % 12 || (at % 12 === end % 12 && minutes < Number(to[2] ?? 0)) ? pm : !pm }
  if (late === null) return (at + (half && at < 7 ? 12 : 0)) * 60 + minutes
  return ((at % 12) + (late ? 12 : 0)) * 60 + minutes
}

// ("4pm", "16:00" and a bare "4" beside them are one hour, however it is written)
const waysOf = (at) => { const [hour, rest] = String(at).split(':'); return at ? [at, `${Number(hour) % 12 || 12}:${rest}`, `${(Number(hour) % 12) + 12}:${rest}`] : [] }
const startOf = (time) => { const one = /(\d{1,2})(?:\s?[:.h]\s?(\d{2}))?/u.exec(String(time ?? '')); return one ? `${Number(one[1])}:${one[2] ?? '00'}` : null }
/** Times that stand at a day they gave for another. Only where their words leave no doubt: each half of a sentence has its own day and its own time. */
export function hoursApart(content, text) {
  // ("lun. et jeu. 17h30" is one half: two days that share an hour are never cut apart. A day cut short is one where the whole of their words says so)
  const known = daysSaid(text, { whole: true }), ends = (one) => dayOf(/(\p{L}+)\.?\s*$/u.exec(one)?.[1] ?? '') !== null, begins = (one) => dayOf(/^\s*(\p{L}+)/u.exec(one)?.[1] ?? '') !== null
  const halves = plain(text).split(/([,;\n]| (?:and|y|e|et|und) (?=[^,;\n]*\d))/).reduce((all, one, i, list) => { if (i % 2) return all; if (i && ends(all.at(-1)) && begins(one)) all[all.length - 1] += list[i - 1] + one; else all.push(one); return all }, [])
  const daysOf = (one) => new Set([...daysSaid(one, { whole: true }), ...[...one.matchAll(/\p{L}{3,}/gu)].map(([word]) => dayOf(word)).filter((day) => day !== null && known.has(day))])
  const parts = halves.map((one) => ({ off: /\b(?:closed|free|off|no \w+|cerrado|libre|fechado|livre|ferme|relache|repos|frei|geschlossen)\b/.test(one), days: daysOf(one), times: new Set([...one.matchAll(/(?<![\d.,])\d{1,2}(?:\s?[:.h]\s?\d{2})?(?!\d)/gu)].flatMap(([at]) => waysOf(startOf(at)))) })), bad = []
  if (parts.some(({ days, times, off }) => (times.size > 0) !== (days.size > 0) && !(off && !times.size) && (times.size || days.size))) return []
  for (const [i, day] of (content.days ?? []).entries()) {
    const [at] = daysSaid(day.day), own = parts.filter(({ days, times }) => days.has(at) && times.size)
    if (at === undefined || !own.length) continue
    for (const [k, item] of (day.items ?? []).entries()) {
      const time = startOf(item.time), there = time ? parts.filter(({ times }) => waysOf(time).some((one) => times.has(one))) : []
      if (there.length && !there.some(({ days }) => days.has(at))) bad.push({ part: `days.${i}.items.${k}.time`, text: item.time, why: `they gave this time for another day, not for ${day.day}` })
    }
  }
  return bad
}
