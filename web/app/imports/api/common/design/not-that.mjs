// "Its X, not Y", whatever stands before it: "omg its 7 not 5", "mom says its larch road not larch street", "she spells it norah not
// nora". What is printed is X and nothing else, so X has to begin where that is certain: behind the last "its", at the number that
// answers a number, at the word that is nearly the one it takes the place of, or where the line itself has the same words. Where none
// of these holds, no rule changes the page: the sentence goes to the agent whole. English, by rule, no model. Pure.
//
//   thisNotThat(text, page)  → null: no such sentence, or one that begins with X as it is (heard.mjs and say.mjs read it)
//     { as: 'its 7 not 5' }     the same without what stood before it
//     { agent: true }           where X begins is not certain
//   leftOver(text, page, found) → whether a change by rule would leave a word of X out: one value takes the place of one, or it is the agent's
//   talked(text, printed)    → whether words that are to be printed have some of what stood before X in them
import { bareOf } from './heard.mjs'
import { wordAt, wordsOf, kindOf } from './pages.mjs'

const NOT = /^(?<a>[^"“”]{1,140}?),? (?:and |but )?(?:not|instead of|rather than) (?<b>[^"“”]{1,80})$/iu
const plain = (word) => String(word).toLowerCase().replace(/[’‘`´]/g, "'").replace(/^&$/, 'and').replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%€]+$/gu, '')
const split = (text) => String(text).split(/\s+/).filter(Boolean).map((text_) => ({ text: text_, is: plain(text_) }))
const set = (words) => new Set(words.split(' '))

// a number, a time, a day, a price: what answers another of its kind
const COUNTED = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight|free'
const DAY = '(?:sun|mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat)|(?:sun|mon|tues|wednes|thurs|fri|satur)days?'
const MONTH = 'jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december'
const VALUE = new RegExp(`^(?:[$€£]?\\d[\\d.,:/-]*(?:[$€£%]|st|nd|rd|th|am|pm|a\\.m|p\\.m|h|k)?|${COUNTED}|${DAY}|${MONTH})$`, 'i')
// what stands beside a number and says what it counts, or joins two of them
const UNIT = set("am pm a.m p.m to til till thru through until and - – % off percent dollars bucks euros pounds cents each a an per person head piece pp ticket at the door oclock o'clock sharp in morning afternoon evening night years year old hours hour minutes min people of now apt")
const isValue = (word) => VALUE.test(word)

const ITS = /^(?:its|it's|that's|thats|this's)$/, BE = /^(?:is|are|was|were|be|being)$/
// words around what they mean, and never part of it
const LIGHT = set('actually really just now like probably definitely supposed meant to be so well um uh maybe')
const LEANS = set('at on in for from by with')
const OWN = set('my our your his her their')
const WHO = /^(?:i|we|you|he|she|they|it|who)(?:'(?:s|m|re|ve|d|ll))?$|^(?:shes|hes|theyre|were|im|ive|youre|weve)$/
const SAYS = set('says say said saying thinks think thought wants want told tells asked asks insists swears wrote write writes put puts typed spelled spelt spells calls called agreed decided changed moved heard means mean meant knows know hopes')
// they tell what the page has wrong, not how it should be: "you wrote 7 not 5", "why does it say 20 not 25"
const COMPLAINT = /^(?:(?:but|and|so|wait|hey|um+|hmm+|omg|ugh|no|oh) )*(?:(?:why|how come|how|did|does|do|is|was|who|where|what)(?!\p{L})|(?:you|u|it|this|that|the (?:page|flyer|poster|card|invite|invitation|design|post|menu|sign))(?:'ve|'s)? (?:has |have |had |still |just |now )*(?:says?|said|wrote|put|typed|has|have|got|printed|made|shows?|reads?|used)(?!\p{L}))/iu
const CRY = /^(?:o+h*m+g+|u+g+h+|l+o+l+|l+m+a+o+|a+r*g*h+|a+w+|o+u+c+h+|e+k+|e+w+|y+i+k+e+s+|y+o+|d+a+n+g+|d+a+m+n*|c+r+a+p+|s+h+i*t+|s+r+y+|s+o+r+y+|n+o+|n+o+p+e+|n+a+h+|y+e+s+|y+e+a+h*|y+e+p+|w+a+i+t+|o+o+p+s+|w+h*o+o+p+s+|h+e+y+|w+t+f+|j+k|g+o+s+h|g+e+z+|g+e+e+z+|m+y* ?g+o+d+|w+r+o+n+g+|m+i+s+t+a+k+e+|o+h+|a+h+|e+r+m*|u+h+m*|h+m+)$/
// they tell what is to be done, or whose line it is, in words a rule reads
const TELLS = set('ask call text email phone ring reply rsvp bring make say write put change use set call')

const AS_IT_IS = /^(?:(?:its|it's|it(?: is)?|that's|thats)(?: (?:at|on))?|(?:(?:the|her|his|their|our|my) )?(?:first |last )?(?:date|day|time|name|title|address|place|party|show|class|event|ceremony|wedding|reception|dinner|lunch|doors|music|cake)(?:'s)?(?: (?:is|are|starts?|begins?|ends?|opens?|should be))?(?: (?:at|on))?|(?:make|change|set|have|move|put) (?:it|this|the \p{L}+)(?: to)?|(?:(?:it|we|we're) )?(?:starts?|starting|begins?|ends?|opens?|closes?|finish(?:es)?|do|say)(?: (?:at|on))?|call|text|phone|ring|to|from|at|on)$/u

const same = (a, b) => a !== undefined && b !== undefined && a.replace(/'/g, '') === b.replace(/'/g, '')
const joined = (tokens) => tokens.map(({ text }) => text).join(' ')
const nearlySame = (a, b) => {
  const x = a.replace(/[^\p{L}]/gu, ''), y = b.replace(/[^\p{L}]/gu, '')
  if (x.length < 3 || y.length < 3 || x[0] !== y[0]) return false
  let row = [...Array(y.length + 1).keys()]
  for (let i = 1; i <= x.length; i += 1) { const next = [i]; for (let j = 1; j <= y.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); row = next }
  return row[y.length] <= Math.max(1, Math.floor(y.length / 3))
}

/** What stands before X in "… X not Y", and X: { lead, x, y } as tokens, x null when nobody can tell where it begins. */
function parted(words, page) {
  const { a, b } = NOT.exec(words)?.groups ?? {}
  if (!a || /(?<!\p{L})not(?!\p{L})/iu.test(a)) return null
  const said = split(a), y = split(b), texts = (page?.parts ?? []).filter((o) => kindOf(o) === 'words').map(wordsOf).filter(Boolean)
  const lines = texts.map((text) => split(text).map(({ is }) => is)).filter((line, i) => wordAt(texts[i], b) >= 0 || line.some((_, k) => y.every((word, n) => same(line[k + n], word.is)))), beside = new Set(lines.flat()), all = new Set(texts.flatMap((text) => split(text).map(({ is }) => is)))
  const from = (i) => {
    let at = i
    // ("its actually 7", "it's really for teens", "in town hall" for "Union Hall", "her 75th" for "70th")
    while (at < said.length - 1 && LIGHT.has(said[at].is)) at += 1
    const lean = at < said.length - 1 && LEANS.has(said[at].is) && !LEANS.has(y[0].is) ? at + 1 : at
    return { lead: said.slice(0, i), x: said.slice(lean), y, dropped: lean !== i }
  }
  // a value for a value: from the first of the values it ends with
  if (y.some(({ is }) => isValue(is))) {
    let start = said.length
    while (start && (isValue(said[start - 1].is) || UNIT.has(said[start - 1].is) || y.some(({ is }) => is === said[start - 1].is) || beside.has(said[start - 1].is))) start -= 1
    const worded = (is) => y.some((word) => word.is === is && !UNIT.has(is))
    while (start < said.length && !(isValue(said[start].is) || worded(said[start].is))) start += 1
    const number = ({ is }) => isValue(is), digits = (is) => is.replace(/^\D+|(?<=\d)\D+$/g, '')
    // (nothing of the kind on it: there is nothing to change)
    if (!lines.length && !y.filter(number).every(({ is }) => [...all].some((on) => (/\d/.test(is) ? digits(on).split(/[:.]0?0$/)[0] === digits(is).split(/[:.]0?0$/)[0] : on.startsWith(is.slice(0, 3)))))) return null
    while (start && said.slice(start).some(number) && /^(?:up|to|about|around|over|under|almost|nearly|every|each|both)$/.test(said[start - 1].is) && !(said[start - 1].is === 'to' && said[start - 2]?.is !== 'up')) start -= 1
    // "half past 6"
    if (start > 1 && /^(?:past|to)$/.test(said[start - 1].is) && /^(?:half|quarter)$/.test(said[start - 2].is)) start -= 2
    if (start && said[start - 1].is === 'the' && /^\d+(?:st|nd|rd|th)$/.test(said[start]?.is ?? '')) start -= 1
    if (said.slice(start).some(number)) {
      // "its 90 elm street apt 2", "555-0142 ext 4": another value before other words, or a Y with words of its own, and the last
      // number is only the end of X. All of it is behind the "its", or nobody can tell
      const mark = Math.max(...said.map((word, i) => (i < start && (ITS.test(word.is) || (i && BE.test(word.is))) ? i : -1))), gap = said.slice(mark + 1, start)
      const whole = gap.some(number) || (mark >= 0 && gap.some(({ is }) => !LIGHT.has(is) && !LEANS.has(is)) && y.some(({ is }) => !isValue(is) && !UNIT.has(is) && !LEANS.has(is)))
      // ("its the show at 7 not 5": a word in between that nobody can place)
      const odd = !whole && mark >= 0 && ITS.test(said[mark].is) && gap.some(({ is }) => !LIGHT.has(is) && !LEANS.has(is) && !OWN.has(is) && !/^(?:the|an?)$/.test(is) && !BE.test(is) && !beside.has(is))
      if (!whole && !odd) return { ...from(start), value: true, said, beside }
      return odd || mark < 0 ? { lead: null, x: null, y, said, lines, all, unsure: true } : { ...from(mark + 1), its: mark, said }
    }
  }
  for (let i = said.length - 2; i >= 0; i -= 1) {
    // ("the venue changed its name to Grand Hall": its own, and nothing is said to be)
    if (i && ITS.test(said[i].is) && said.slice(i + 1).some(({ is }) => /^(?:to|that|it|but)$/.test(is) || WHO.test(is) || BE.test(is))) return { lead: null, x: null, y, said, lines, all, unsure: true }
    if (ITS.test(said[i].is) || (said[i].is === 'it' && BE.test(said[i + 1].is) && said[i + 2])) return { ...from(i + (said[i].is === 'it' ? 2 : 1)), its: i, said }
    if (BE.test(said[i].is) && i) return { ...from(i + 1), be: i, said }
  }
  return { lead: null, x: null, y, said, lines, all }
}

/** Without an "its": whether X is all of it, or begins behind who does it, or where it is nearly Y. → { x } or null. */
function begins({ said, y, lines, all, unsure }) {
  if (unsure) return null
  const is = said.map((word) => word.is), last = y.length
  if (is[0] === 'no' && y[0].is === 'no') return { x: said }
  if (is.some((word) => CRY.test(word))) { const rest = said.filter((word) => !CRY.test(word.is)); return rest.length === said.length || !rest.length ? null : begins({ said: rest, y, lines, all }) }
  // "norah not nora", with anything before it
  const tail = said.slice(-last)
  if (said.length > last && !tail.every((word, i) => word.is === y[i].is) && tail.every((word, i) => word.is === y[i].is || nearlySame(word.is, y[i].is))) return { x: tail }
  const says = is.some((word) => SAYS.has(word))
  // "she plays cello", "we do backgammon": who, what they do, and then it
  if (WHO.test(is[0])) {
    let at = 1
    while (at < said.length && (LIGHT.has(is[at]) || BE.test(is[at]) || /^(?:will|also)$/.test(is[at]))) at += 1
    // ("we do sell glass": the do says nothing of what it is)
    const helps = /^(?:do|does|have|has|had|did)$/.test(is[at] ?? '')
    at += 1
    while (at < said.length && (/^(?:it|them|the|an?)$/.test(is[at]) || LEANS.has(is[at]))) at += 1
    const x = said.slice(at)
    while (x.length > 1 && LIGHT.has(x.at(-1).is)) x.pop()
    return !says && x.length && !(helps && x.length > 1) && !LIGHT.has(x[0].is) && x.length <= Math.max(2, last) && !x.some((word) => /^(?:to|it|and|but|that)$/.test(word.is) || WHO.test(word.is)) ? { x } : null
  }
  if (says || is.slice(1).some((word) => WHO.test(word))) return null
  const all_ = { x: said }
  if (said.length === 1 || /^\p{Lu}/u.test(said[0].text) && said.every((word) => !/^\p{Ll}/u.test(word.text) || LEANS.has(word.is))) return all_
  if (LEANS.has(is[0]) || OWN.has(is[0]) || /^(?:the|an?|no)$/.test(is[0]) || TELLS.has(is[0])) return all_
  if (same(is[0], y[0].is) || [...all].some((word) => same(word, is[0]))) return all_
  if (said.length === last && is.at(-1) === y.at(-1).is) return all_
  // the words behind Y on its line: "summer coats 40% off not winter coats", "clay for beginners not pottery"
  const behind = (line, i) => { for (let n = said.length - 1; n > 0; n -= 1) if (said.length - n <= last && is.slice(-n).every((word, k) => same(word, line[i + last + k]))) return true; return false }
  if (lines.some((line) => line.some((_, i) => y.every((word, k) => same(line[i + k], word.is)) && behind(line, i)))) return all_
  // ("jazz evening not piano", of "An evening of piano": it is asked which of the two they mean)
  return said.length === 2 && lines.some((line) => line.includes(is[1])) ? all_ : null
}

export function thisNotThat(text, page) {
  // ("*glenda not gloria": the star says it is put right, and is no letter of it)
  const typed = bareOf(text), words = typed.replace(/^\*\s*(?=\S)/, '')
  return read(words, page) ?? (words !== typed && NOT.test(words) ? { as: words } : null)
}
function read(words, page) {
  if (!page || words.length > 160) return null
  const parts = parted(words, page)
  if (!parts) return null
  if (COMPLAINT.test(words.replace(/[’‘]/g, "'"))) return { agent: true }
  const { said, y } = parts, y_ = joined(y)
  // "its glenda, thats her name, not gloria", "Glenda with a G", "my mums not moms": more is said than what is to be printed
  // ("its 25 and kids are 10 not 20": the 25 is of X as well)
  const first = parts.lead?.findIndex(({ is }) => ITS.test(is)) ?? -1
  if ((first >= 0 && parts.lead.slice(first).some(({ is }) => NUMBER(is))) || said.filter(({ is }) => ITS.test(is)).length > 1 || /(?<!\p{L})with an? \p{L}$/iu.test(joined(said)) || (parts.x?.length > 1 && /^(?:my|our)$/.test(parts.x[0].is) && parts.x.some(({ is }) => /\d/.test(is)) && !y.some(({ is }) => OWN.has(is)))) return { agent: true }
  if (parts.x) {
    if (!parts.x.length) return { agent: true }
    // ("its free not 12": the price, never the number of a house)
    if (parts.x.length === 1 && parts.x[0].is === 'free' && y.length === 1 && /\d/.test(y[0].is)) return { as: 'its free' }
    const lead = parts.lead.map(({ is }) => is), before = lead.join(' '), x = joined(parts.x), to = x.replace(/(\d(?: ?[ap]\.?m\.?)?) (?:til+|thru|through) (?=\d|noon|midnight)/giu, '$1 to ')
    // ("5" of "5 pm", and "6 till late" or "6 for dinner, 9 for cake" in its place: "till late pm" is no line)
    const other = parts.x.some(({ is }) => !isValue(is) && !UNIT.has(is) && !LEANS.has(is) && !/^(?:half|quarter|past)$/.test(is))
    if (other && y.length === 1 && /^\d[\d:.]*$/.test(y[0].is) && (page.parts ?? []).some((o) => kindOf(o) === 'words' && new RegExp(`(?<![\\d:.])${y[0].is.replace(/\./g, '\\.')} ?[ap]\\.?m(?!\\p{L})`, 'iu').test(wordsOf(o)))) return { agent: true }
    // it begins with X as the rules read it: "its 7", "the time is 7", "her name is Glenda"; or the line of Y has those words: "boots 30% off"
    // ("thursdays 6 to 9" for the "Tuesdays" of "Tuesdays, 7 to 10": the line would have two times)
    const timed = (is) => /\d/.test(is) && !/(?:st|nd|rd|th)$/.test(is)
    if (y.every(({ is }) => isValue(is) && !timed(is)) && parts.x.some(({ is }) => timed(is)) && (page.parts ?? []).some((o) => kindOf(o) === 'words' && wordAt(wordsOf(o), y_) >= 0 && split(wordsOf(o)).some(({ is }) => timed(is)))) return { agent: true }
    if (to === x && !parts.dropped && (!before || (AS_IT_IS.test(before) && !lead.includes('address')) || (parts.value && lead.every((is) => parts.beside.has(is))))) return null
    return { as: `its ${to} not ${y_}` }
  }
  const found = begins(parts)
  if (!found) return { agent: true }
  return found.x === said || found.x.length === said.length ? null : { as: `its ${joined(found.x)} not ${y_}` }
}

// what orders or counts beside a value: "first friday", "next saturday", "every other week", "plus tax"
const NUMBER = (is) => (/\d/.test(is) || new RegExp(`^(?:${COUNTED})$`).test(is)), WEEKDAY = new RegExp(`^(?:${DAY})$`)
/** Whether X is more than one value for one value: a second number or day that Y has none for. */
const several = (x, y) => [({ is }) => NUMBER(is), ({ is }) => WEEKDAY.test(is)].some((kind) => { const many = x.filter(kind).length; return many > 1 && many > y.filter(kind).length }) || (x.some(({ is }) => NUMBER(is)) && !y.some(({ is }) => NUMBER(is)) && y.every(({ is }) => isValue(is)) && !(x.length === 1))

/** Whether the change a rule read ({ input }) leaves a word of X out, or X has more in it than one value for one. The whole sentence is the agent's then. */
export function leftOver(text, page, { input }) {
  const parts = parted(bareOf(text).replace(/^\*\s*/, ''), page), x = parts && (parts.x ?? begins(parts)?.x)
  if (!x) return false
  if (several(x, parts.y)) return true
  // ("gifts are ok not no gifts": what they speak of is in what goes)
  if (parts.be !== undefined && parts.lead.some(({ is }) => parts.y.some((word) => same(word.is, is)) && !/^(?:the|an?)$/.test(is))) return true
  const on = (page.parts ?? []).filter((o) => kindOf(o) === 'words').flatMap((o) => split(wordsOf(o))), to = [input.to, ...Object.values(input.facts ?? {}).flatMap((fact) => [fact, fact?.text])].flatMap((words) => (typeof words === 'string' ? split(words) : [])), has = (list, is) => list.some((word) => same(bare(word.is), bare(is)) || word.is.split(/[-–/]/).includes(is)), bare = (is) => (/\d/.test(is) ? is.replace(/^[$€£]|[$€£%]$/g, '') : is)
  const small = (is) => LIGHT.has(is) || LEANS.has(is) || BE.test(is) || SAYS.has(is) || /^(?:the|an?|of|and|&|til+|thru|)$/.test(is)
  if (/^I do not see /.test(input.told?.say ?? '') && parts.y.every(({ is }) => has(on, is))) return true
  if (input.told) return /already\.$/.test(input.told.say ?? '') && x.some(({ is }) => !small(is) && !isValue(is) && !has(on, is))
  return x.some(({ is }) => !small(is) && !has(to, is) && !has(on, is) && !(input.facts && (isValue(is) || UNIT.has(is) || /^(?:half|quarter|past)$/.test(is))))
}

/** Whether what is to be printed has words in it that stood before X, or the "not" itself, or says again what its line says beside Y. */
export function talked(text, printed, page) {
  const parts = page ? parted(bareOf(text), page) : null
  if (!parts) return false
  const out = split(printed).map(({ is }) => is), on = new Set((page.parts ?? []).filter((o) => kindOf(o) === 'words').flatMap((o) => split(wordsOf(o)).map(({ is }) => is)))
  if (out.includes('not') && !on.has('not')) return true
  const x = parts.x ?? begins(parts)?.x ?? [], before = (parts.lead ?? parts.said.slice(0, parts.said.length - x.length)).map(({ is }) => is)
  return before.some((is) => out.includes(is) && !on.has(is) && !x.some((word) => word.is === is) && !/^(?:at|on|the|an?)$/.test(is))
}
/** Whether a line would say something twice with `to` in the place of `from`: "Winter everything 40% off 40% off". */
export function twice(line, from, to) {
  const at = wordAt(line, from), rest = at < 0 ? [] : split(`${line.slice(0, at)} ${line.slice(at + from.length)}`).map(({ is }) => is), had = split(from).map(({ is }) => is)
  return split(to).some(({ is }) => (is.length > 3 || /\d/.test(is)) && rest.includes(is) && !had.includes(is))
}
