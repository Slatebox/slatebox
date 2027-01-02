// Teach before you test (owner 2026-12-08, standing rule): every scored question comes AFTER the stops that teach what
// it asks. The EU AI Act course asked learners to place the Act's dates on a timeline at stop 13 of 48 when only one of
// those dates had been shown ("how am I supposed to know this?"): the lesson held every date in its facts, but the
// slate never drew them, and the answer was only told after the question, in its explanation.
//
// Two halves, both pure (no Meteor, no database):
//   keyFactsByExhibit(script, path)  what each exhibit's room draws under "Key facts" (course-compile.mjs roomCell):
//       the exhibit's own keyFacts (the words the author or the builder wrote to teach a question), then every fact of
//       its lesson that a question or a step rests on (factIdsOf) and the room does not already say word for word.
//       Each fact is drawn once, in the first room of its lesson.
//   teachBeforeTest(compiled, { script, path })  the deterministic gate (course-quality.mjs 'teach-before-test', and
//       scripts/learn-library-courses.test.mjs over every built-in course): reads the compiled tour stop by stop and
//       fails a graded question when something it needs was not visible at an earlier stop:
//         - every fact it names (factIdsOf: its own factId and each chip's, piece's or card's), word for word, or the
//           fact's taughtAs phrase;
//         - the question's own taughtAs phrases (a public course's questions name the words of the exhibit that taught
//           them: course builders have no fact list); a question that names neither needs most of its answer's words
//           (ANSWER_SHOWN) shown before it;
//         - every date or number its answer is: a timeline chip's month and year (or year), an estimate's number (in
//           digits or words; derive: true marks an estimate worked out from what was taught, such as 27 x 27, which
//           needs only its facts), and any number inside a choice answer or a match target the prompt does not give.
//       What a learner has seen before a stop: the words drawn for each earlier stop (its notes; never a graded
//       question's board), and what each earlier ungraded step released once answered (a prediction's or an
//       estimate's reveal, a practice timeline's true spots, a practice tree's or flow's places).
//       Never ask what was not covered (owner 2026-12-13, standing rule, which replaces "a prediction is the one way to ask
//       before teaching"): every step with a right answer is held to the same gate, graded or not. A guess, an estimate, a
//       practice timeline, tree or flow, and a ranking with an answer must come after what teaches it too; its own reveal
//       never counts for itself. Only a poll, a spectrum, a reflection or a ranking with no answer may come first.
//       course-coverage.mjs holds the library courses to the same rule on explicit coverage data (covers and needs).
import { noteId } from './course-layout.mjs'

/** The interactive step kinds a learner is scored on: an era check's questions, and a one-question check. */
export const GRADED_STOP_KINDS = Object.freeze(['eraCheck', 'check'])
/** The ungraded step kinds that still hold a right answer: the gate holds them to teach before you test too. */
export const ANSWER_STEP_KINDS = Object.freeze(['predict', 'estimate', 'timeline', 'tree', 'pipeline'])
/** Whether an ungraded step asks something with a right answer (a ranking only when it carries one). */
export const asksAnswer = (step) => Boolean(step) && (ANSWER_STEP_KINDS.includes(step.kind) || (step.kind === 'rank' && Array.isArray(step.answer)))
export const MONTH_NAMES = Object.freeze(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'])
const NUMBER_WORDS = Object.freeze(['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'])
const TENS = Object.freeze({ 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety', 100: 'hundred' })

const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const list = (value) => (Array.isArray(value) ? value : [])
const text = (value) => (typeof value === 'string' ? value.trim() : '')
/** Words as compared: lower case, one kind of quote and dash, one space, no zero-width space, no closing period. */
export const teachText = (value) => String(value ?? '').toLowerCase()
  .replace(/[\u2018\u2019]/g, '\'').replace(/[\u201C\u201D]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\u200B/g, '')
  .replace(/\s+/g, ' ').trim().replace(/[.;:]+$/, '')
const phrases = (value) => (Array.isArray(value) ? value : [value]).map(text).filter(Boolean)

/**
 * Every fact id a step or question rests on: its own factId (and factIds), and each chip's, piece's, card's or match
 * pair's. A match whose pairs rest on different facts names each pair's (2026-12-10 learner replays: a match carrying
 * one factId let the gate and the room skip the facts behind its other pairs, so "git status" or SPF vs DKIM was
 * scored but never taught).
 */
export function factIdsOf(item) {
  return [item?.factId, ...list(item?.factIds), ...list(item?.chips).map((c) => c?.factId), ...list(item?.pieces).map((p) => p?.factId), ...list(item?.cards).map((c) => c?.factId), ...list(item?.pairs).map((p) => p?.factId)].filter(Boolean)
}

/** A check's questions with the other questions a later attempt may ask in their place (alternates, optional). */
const withOthers = (questions) => list(questions).flatMap((q) => [q, ...list(q?.alternates)])

/** Every fact of the course's lessons by id: { fact, lessonId }. */
export function lessonFacts(path = []) {
  const out = new Map()
  for (const step of list(path)) for (const fact of list(step?.facts)) if (fact?.id && !out.has(fact.id)) out.set(fact.id, { fact, lessonId: step.stepId })
  return out
}

/** The questions of a check step: the script's own, else its path step's. */
const checkQuestionsOf = (step, checks) => (Array.isArray(step?.questions) ? step.questions : checks.get(step?.pathStepId)?.questions || [])
/** A one-question check's question: its own, else the one its questionRef names. */
const oneQuestionOf = (step, checks) => step?.question || checks.get(step?.questionRef?.stepId)?.questions?.[step?.questionRef?.index] || null

/** The fact ids a graded question rests on: every check's questions (the path's and the script's) and one-question checks. */
export function testedFactIds(script, path = []) {
  const ids = new Set()
  for (const step of list(path)) if (step?.kind === 'check') for (const q of withOthers(step.questions)) factIdsOf(q).forEach((id) => ids.add(id))
  for (const step of list(script?.steps)) {
    if (step?.kind === 'check' && plain(step.question)) [...factIdsOf(step.question), ...factIdsOf(step)].forEach((id) => ids.add(id))
    if (step?.kind === 'eraCheck') for (const q of withOthers(step.questions)) factIdsOf(q).forEach((id) => ids.add(id))
  }
  return ids
}

/** Whether a step is ungraded and tells its truth once answered (a prediction, an estimate or a practice timeline). */
const reveals = (step) => Boolean(step) && !GRADED_STOP_KINDS.includes(step.kind) && Boolean(text(step.reveal) || ['timeline', 'tree', 'pipeline'].includes(step.kind))
/** The ungraded steps whose facts a room draws too (a practice station asks them: it is practice, not a blind guess). */
const PRACTICE_KINDS = Object.freeze(['predict', 'estimate', 'timeline', 'tree', 'pipeline'])
/** The words an exhibit's room already says (its story, quote and before and after). */
const exhibitWords = (x) => teachText([x.when, x.title, x.short, x.whatChanged, x.whyItMattered, x.quote?.text, x.beforeAfter?.before, x.beforeAfter?.after].filter(Boolean).join(' \n '))

/**
 * What each exhibit's room draws under "Key facts": its own keyFacts, then the tested facts of its lesson the room does
 * not already say, each fact once (the first room of its lesson). → Map(exhibitId → [text])
 */
export function keyFactsByExhibit(script, path = []) {
  const out = new Map()
  const lessons = new Map(list(path).filter((s) => s?.kind === 'read').map((s) => [s.stepId, s]))
  const tested = testedFactIds(script, path)
  // a practice station's facts are drawn too: a practice timeline asking 2012 and 2014 that no room showed is the
  // owner's complaint again, ungraded or not
  list(script?.steps).filter((x) => PRACTICE_KINDS.includes(x?.kind)).forEach((x) => factIdsOf(x).forEach((id) => tested.add(id)))
  const drawn = new Set()
  // a fact a guess asked about before its room is never drawn: a course is one slate, so its room would put the answer
  // on the slate before the guess (the gate then counts it taught only if the guess's reveal says it: revealedFactIds)
  const guessed = new Set()
  for (const x of list(script?.steps)) {
    if (reveals(x)) factIdsOf(x).forEach((id) => guessed.add(id))
    if (x?.kind !== 'exhibit') continue
    const said = exhibitWords(x)
    const lines = []
    for (const line of phrases(x.keyFacts)) if (!lines.includes(line)) lines.push(line)
    for (const fact of list(lessons.get(x.pathStepId)?.facts)) {
      if (!fact?.id || drawn.has(fact.id) || !tested.has(fact.id) || guessed.has(fact.id)) continue
      drawn.add(fact.id)
      const words = text(fact.text)
      if (!words || said.includes(teachText(words)) || lines.some((line) => teachText(line).includes(teachText(words)))) continue
      lines.push(words)
    }
    if (lines.length) out.set(x.id, lines)
  }
  return out
}

// ---- the tokens an answer is -------------------------------------------------------------------------------------------

/** A month on a month axis (whole months from year 0: ym) as "July 2024". */
export const monthLabel = (at) => `${MONTH_NAMES[((at % 12) + 12) % 12]} ${Math.floor(at / 12)}`
/** The ways a page may write a month: "July 2024", "Jul 2024", "2024-07", and a day in it ("November 30, 2022"). */
const monthVariants = (at) => {
  const y = Math.floor(at / 12), m = ((at % 12) + 12) % 12
  const days = Array.from({ length: 31 }, (_, d) => `${MONTH_NAMES[m]} ${d + 1}, ${y}`)
  return [`${MONTH_NAMES[m]} ${y}`, `${MONTH_NAMES[m].slice(0, 3)} ${y}`, `${y}-${String(m + 1).padStart(2, '0')}`, ...days]
}
/**
 * A whole number in words, as people write it: "twenty-one", "three hundred sixty-three" (and "three hundred and
 * sixty-three", "twenty one"), up to 999,999. → [ways] ([] past that or for a fraction)
 */
export function numberWords(n) {
  const value = Number(n)
  if (!Number.isInteger(value) || value < 0 || value > 999999) return []
  const below100 = (v) => {
    if (v <= 20) return [NUMBER_WORDS[v]]
    const tens = v < 30 ? 'twenty' : TENS[v - (v % 10)]
    return v % 10 ? [`${tens}-${NUMBER_WORDS[v % 10]}`, `${tens} ${NUMBER_WORDS[v % 10]}`] : [tens]
  }
  const below1000 = (v) => {
    if (v < 100) return below100(v)
    const head = `${NUMBER_WORDS[Math.floor(v / 100)]} hundred`
    const rest = v % 100
    return rest ? below100(rest).flatMap((r) => [`${head} ${r}`, `${head} and ${r}`]) : [head]
  }
  if (value < 1000) return below1000(value)
  const thousands = below1000(Math.floor(value / 1000)).map((t) => `${t} thousand`)
  const rest = value % 1000
  return rest ? thousands.flatMap((t) => below1000(rest).flatMap((r) => [`${t} ${r}`, ...(rest < 100 ? [`${t} and ${r}`] : [])])) : thousands
}
/** A half, a quarter or three quarters as people write them after a whole number: "and a half", "½", " 1/2". */
const FRACTIONS = Object.freeze({ 0.5: { words: ['and a half', 'and one half'], marks: ['½', ' 1/2'] }, 0.25: { words: ['and a quarter', 'and one quarter'], marks: ['¼', ' 1/4'] }, 0.75: { words: ['and three quarters', 'and three-quarters'], marks: ['¾', ' 3/4'] } })
/** A lone fraction as people write it (never the bare word "half": "the second half" teaches no number). */
const LONE_FRACTIONS = Object.freeze({ 0.5: ['one half', '½', '1/2'], 0.25: ['one quarter', '¼', '1/4'], 0.75: ['three quarters', 'three-quarters', '¾', '3/4'] })
/** The ways a page may write a number: as given, with thousands commas, in words (and a half), and as people round it. */
export function numberVariants(n) {
  const value = Number(n)
  if (!Number.isFinite(value)) return [String(n)]
  const out = new Set([String(n), String(value), value.toLocaleString('en-US', { maximumFractionDigits: 6 })])
  for (const way of numberWords(value)) out.add(way)
  if (TENS[value]) out.add(TENS[value])
  // "two and a half hours" for 2.5, "1 1/2" or "1½" for 1.5, "one half" for 0.5 (2026-12-13 TEST walk C: the builder's
  // own key fact said "two and a half hours" and the gate still asked for 2.5)
  const whole = Math.trunc(value)
  const part = Math.round(Math.abs(value - whole) * 100) / 100
  if (value > 0 && FRACTIONS[part]) {
    if (whole === 0) LONE_FRACTIONS[part].forEach((way) => out.add(way))
    else {
      for (const head of [String(whole), ...numberWords(whole)]) for (const tail of FRACTIONS[part].words) { out.add(`${head} ${tail}`); out.add(`${head}-${tail.replace(/ /g, '-')}`) }
      for (const mark of FRACTIONS[part].marks) out.add(`${whole}${mark}`)
    }
  }
  // a big number as people write it: "175 billion", "1.2 billion", "124 million", "124M"
  const big = (unit, word, letter) => {
    if (Math.abs(value) < unit) return
    const short = Math.round((value / unit) * 10) / 10
    out.add(`${short} ${word}`)
    out.add(`${short}${letter}`)
    out.add(`${Math.round(value / unit)} ${word}`)
    out.add(`${Math.round(value / unit)}${letter}`)
  }
  big(1e9, 'billion', 'b')
  big(1e6, 'million', 'm')
  // a round number of thousands as people write it: "32K names", "32 thousand"
  if (Number.isInteger(value) && value >= 1000 && value < 1e6 && value % 1000 === 0) { out.add(`${value / 1000}k`); out.add(`${value / 1000} thousand`) }
  return [...out]
}
const NUMBER = /(?<![\w.,])\d[\d,]*(?:\.\d+)?/g
/** The numbers written in a string ("12 July 2024" → ['12', '2024']). */
export const numbersIn = (value) => [...String(value ?? '').matchAll(NUMBER)].map((m) => m[0].replace(/,(?=\d{3}\b)/g, ''))
/**
 * The units a page may write right after a number ("363ft", "2.5h", "40min", "16th"): the number still counts as
 * written. Never a plain letter that makes a name ("39A" is a launch pad, not 39) and never "s" ("1960s" is a decade).
 */
export const NUMBER_UNITS = Object.freeze(['km', 'cm', 'mm', 'm', 'kg', 'mg', 'lb', 'lbs', 'oz', 'ft', 'mi', 'mph', 'kph', 'kmh', 'h', 'hr', 'hrs', 'min', 'mins', 'sec', 'secs', 'ms', 'gb', 'mb', 'kb', 'tb', 'ghz', 'mhz', 'hz', 'kw', 'kwh', 'mw', 'gw', 'x', 'st', 'nd', 'rd', 'th', 'k', 'b', 'bn'])
const UNIT_AFTER = `(?:${[...NUMBER_UNITS].sort((a, b) => b.length - a.length).join('|')})?`
/** A capital letter after a number that may mean thousand, million or billion ("$2B"). */
const BIG_LETTERS = Object.freeze({ K: 1e3, M: 1e6, B: 1e9 })
/**
 * The numbers written in a string, each with the word it is part of when letters are glued to it that are not a unit
 * ("Pad 39A" → { n: '39', word: '39A' }; "363ft" and "2.5" → no word). → [{ n, word? }]
 */
export function numberWordsIn(value) {
  const str = String(value ?? '')
  return [...str.matchAll(NUMBER)].map((m) => {
    const n = m[0].replace(/,(?=\d{3}\b)/g, '')
    const glued = (/^[A-Za-z]+/.exec(str.slice(m.index + m[0].length)) || [''])[0]
    // one capital letter is a name too ("Pad 39B", "LC-39B"), even when its small letter is a unit: "2.5h" is hours,
    // "39B" is a pad. A capital K, M or B may still mean thousand, million or billion ("$2B"): those ways count as well
    if (/^[A-Z]$/.test(glued)) return { n, word: `${n}${glued}`, ...(BIG_LETTERS[glued] && { scale: BIG_LETTERS[glued] }) }
    return glued && !NUMBER_UNITS.includes(glued.toLowerCase()) ? { n, word: `${n}${glued}` } : { n }
  })
}
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const SPELLED = `(?:${[...NUMBER_WORDS, ...Object.values(TENS), 'thousand', 'million', 'billion'].join('|')})`
/**
 * What may not follow a number for it to count as written: the rest of a longer number. "three hundred" is not taught
 * by "three hundred sixty-three", "two" or "2" not by "two and a half" or "2 1/2" (2026-12-13 review: the spelled-out
 * hundreds and fractions would otherwise have taught 300 wherever a page said 363).
 */
const notLonger = (t) => [
  '(?![\\s-]+and[\\s-]+(?:a|one|three)[\\s-]+(?:half|quarters?)\\b)',
  /\d$/.test(t) && '(?!\\s*(?:\\d+\\/\\d|[½¼¾]))',
  /[a-z]$/.test(t) && /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)$/.test(t) && `(?![\\s-]+${SPELLED}\\b)`,
  /(?:hundred|thousand)$/.test(t) && `(?!\\s+and\\s+${SPELLED}\\b)`,
].filter(Boolean).join('')
/** Whether `seen` (teachText) holds `token` as a whole word or number (a number with a unit written right after it too). */
const holds = (seen, token) => {
  const t = teachText(token)
  if (!t) return true
  const unit = /\d$/.test(t) ? UNIT_AFTER : ''
  const end = `(?![\\w]|[.,]\\d)${notLonger(t)}`
  // and never the bottom of a fraction ("1/2" teaches no 2)
  const start = /^\d/.test(t) ? '(?<![\\w]|\\d\\/)' : '(?<![\\w])'
  return new RegExp(`${start}${escape(t).replace(/,/g, ',?')}${unit}${end}`).test(seen) || (/^\d{4,}$/.test(t) && new RegExp(`${start}${Number(t).toLocaleString('en-US')}${unit}${end}`).test(seen))
}
/** Whether `seen` (teachText) holds an answer token in any of its ways (exported for the gate's own tests). */
export const tokenTaught = (seen, token) => list(token?.any).some((way) => holds(teachText(seen), way)) || (token?.near !== undefined && taughtNear(teachText(seen), token.near))

/**
 * The dates and numbers a graded question's answer is, each with the ways it may be written. A number the prompt
 * already gives is not asked of the learner. → [{ label, any: [variants] }]
 */
export function answerTokens(q) {
  const out = []
  // worked out from what was taught (27 x 27, ln 65, a deadline one month on): its facts are what it needs
  if (q?.derive === true) return out
  const prompt = teachText(q?.prompt)
  // a number glued to letters that are not a unit is a name ("Pad 39A"): that word is what must be taught, never 39 alone
  const fromWords = (label, value) => {
    for (const { n, word, scale } of numberWordsIn(value)) {
      if (word) { if (!holds(prompt, word.toLowerCase())) out.push({ label: `${label}: ${word}`, any: [word.toLowerCase(), `${n}-${word.slice(n.length).toLowerCase()}`, ...(scale ? numberVariants(Math.round(Number(n) * scale)) : [])] }) }
      else if (!holds(prompt, n)) out.push({ label: `${label}: ${n}`, any: numberVariants(n) })
    }
  }
  switch (q?.type) {
    case 'place':
      for (const chip of list(q.chips)) {
        if (!Number.isFinite(chip?.at)) continue
        const any = q.unit === 'month' ? monthVariants(chip.at) : [String(chip.at)]
        // a date the prompt gives ("A customer asks in March 2026") is not asked of the learner
        if (!any.some((way) => holds(prompt, way))) out.push({ label: `${chip.label}: ${q.unit === 'month' ? monthLabel(chip.at) : chip.at}`, any })
      }
      break
    case 'estimate':
      if (Number.isFinite(q.answer)) {
        const percent = q.unit === 'percent' || q.format === 'percent'
        // a fall in percent is written as the size of the fall ("an 18% drop")
        const any = percent && q.answer < 0 ? [...numberVariants(q.answer), ...numberVariants(-q.answer)] : numberVariants(q.answer)
        out.push({ label: `the answer ${q.answer}${percent ? '%' : ''}`, any, near: q.answer })
      }
      break
    case 'single': fromWords('the answer', q.answer); break
    case 'multi': for (const a of list(q.answer)) fromWords('an answer', a); break
    case 'match': for (const pair of list(q.pairs)) fromWords(text(pair?.item) || 'a match', pair?.target); break
    default: break
  }
  return out
}

/** Whether a number taught before rounds to an estimate's answer at the answer's own precision (1.4697 → 1.47). */
function taughtNear(seen, answer) {
  const places = (String(answer).split('.')[1] || '').length
  if (!places) return false
  const f = 10 ** places
  return numbersIn(seen).some((n) => Math.round(Number(n) * f) / f === Number(answer))
}

// ---- a question's answer, in words (for a question that names no fact and no taught words) --------------------------

const TEACH_STOP = new Set('the a an of to and or in on for is are be it its that this with by as at from can was were has have had what which who when how many much did does do each these those there their they them'.split(' '))
/** The content words of a text (lower case, three letters or more, no common words), each once. */
export const teachWords = (value) => [...new Set(String(value || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w.length > 2 && !TEACH_STOP.has(w)))]
/**
 * A word cut to its stem, lightly ("launched", "launches", "launching" → "launch"; "rockets" → "rocket"; "stories" →
 * "story"): so a question's answer counts as shown when the page says it in another form of the same word. Numbers,
 * and words of four letters or fewer, stay as they are.
 */
export function teachStem(word) {
  const w = String(word || '')
  if (w.length <= 4 || /\d/.test(w)) return w
  if (w.endsWith('ies') && w.length > 5) return `${w.slice(0, -3)}y`
  if (w.endsWith('ing') && w.length > 6) return w.slice(0, -3).replace(/(.)\1$/, '$1')
  if (w.endsWith('ed') && w.length > 5) return w.slice(0, -2).replace(/(.)\1$/, '$1')
  if (/(?:ches|shes|sses|xes|zes)$/.test(w)) return w.slice(0, -2)
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) return w.slice(0, -1)
  return w
}
/** The stems of a text's content words (teachWords, then teachStem), each once. */
export const teachStems = (value) => [...new Set(teachWords(value).map(teachStem))]
/** What a question's answer is, in words: the right choice(s), a true statement, the moments, items, cards or pieces. */
export function answerWords(q) {
  switch (q?.type) {
    case 'single': return String(q.answer || '')
    case 'multi': return list(q.answer).join(' ')
    case 'truefalse': return q.answer === true ? String(q.prompt || '') : ''
    case 'place': return list(q.chips).map((c) => c.label).join(' ')
    case 'rank': case 'order': return list(q.items).join(' ')
    case 'tree': return list(q.cards).map((c) => c.label).join(' ')
    case 'slot': return list(q.pieces).filter((p) => p.slot).map((p) => p.label).join(' ')
    case 'match': return list(q.pairs).map((p) => `${p.item} ${p.target}`).join(' ')
    default: return ''
  }
}
/** The least share of a question's answer words that must have been shown before it, when it names nothing taught. */
export const ANSWER_SHOWN = 0.5
/** The fewest content words a question's taughtAs needs to stand for its teaching on its own (else ANSWER_SHOWN applies too). */
export const TAUGHT_AS_WORDS = 3

// ---- what a learner has seen ---------------------------------------------------------------------------------------------

/** What an ungraded interactive step shows once it is answered: its reveal and the truth it draws. */
function releasedWords(step) {
  const out = [step.reveal, step.explain, step.question?.explain]
  if (step.kind === 'predict' && Number.isInteger(step.answer)) out.push(step.choices?.[step.answer])
  else if (step.kind === 'predict' && typeof step.answer === 'string') out.push(step.answer)
  if (step.kind === 'timeline') for (const c of list(step.chips)) out.push(`${c.label} ${step.unit === 'month' && Number.isFinite(c.at) ? monthLabel(c.at) : c.at}`)
  if (step.kind === 'estimate' && step.answer !== undefined) out.push(String(step.answer))
  if (step.kind === 'tree') for (const c of list(step.cards)) out.push(`${c.label}: ${list(step.parents).find((p) => p.id === c.under)?.label || ''}`)
  if (step.kind === 'pipeline') for (const s of list(step.slots)) out.push(`${list(step.pieces).find((p) => p.slot === s.id)?.label || ''} ${s.caption || ''}`)
  if (step.kind === 'rank' && Array.isArray(step.answer)) out.push(step.answer.join(' '))
  return out.filter((w) => typeof w === 'string' && w.trim())
}

/** The least share of a fact's content words an ungraded step's released words must hold for it to teach that fact. */
export const REVEAL_SHARE = 0.6
/**
 * The facts an ungraded step teaches once answered: those it names whose words its reveal actually says (most of their
 * content words, REVEAL_SHARE), not every fact id it carries (2026-12-10: a guess whose reveal named only the sign-in
 * counted the whole "sign-in, software update, app request" fact as taught, so the room never drew it). A fact the
 * course does not hold (a public course has no fact list) is trusted by its id.
 */
export function revealedFactIds(step, facts = new Map()) {
  if (!reveals(step)) return []
  const said = new Set(teachWords(releasedWords(step).join(' ')))
  return [...new Set(factIdsOf(step))].filter((id) => {
    const fact = facts.get(id)?.fact
    if (!fact) return true
    const words = teachWords(fact.text)
    return !words.length || words.filter((w) => said.has(w)).length / words.length >= REVEAL_SHARE
  })
}

/**
 * The words visible at each stop of the tour, graded stops left empty. → [string] (one per stop, teachText)
 */
export function visibleByStop(compiled, { script, path = [] } = {}) {
  const facts = lessonFacts(path)
  const tour = list(compiled?.tour?.steps)
  const steps = new Map(list(script?.steps).map((s) => [s.id, s]))
  const base = (id) => String(id).split('~')[0]
  const first = new Map()
  tour.forEach((stop, i) => { const b = base(stop.id); if (b && !first.has(b)) first.set(b, i) })
  const graded = (i) => GRADED_STOP_KINDS.includes(tour[i]?.kind)
  const words = tour.map(() => [])
  // a note's stop: the step its id is made from (noteId: '<stepId>__<part>', a long step id cut to a fingerprint)
  const heads = new Map()
  const stopOf = (id) => {
    const k = id.indexOf('__')
    if (k < 0) return null
    const head = id.slice(0, k)
    if (first.has(head)) return first.get(head)
    if (!heads.has(head)) {
      const part = id.slice(k + 2)
      let found = null
      for (const [b, i] of first) if (b.length > head.length - 8 && noteId(b, part) === id) { found = i; break }
      heads.set(head, found)
    }
    return heads.get(head)
  }
  for (const slate of list(compiled?.slates)) {
    for (const node of list(slate.nodes)) {
      if (typeof node?.text !== 'string' || !node.text.trim()) continue
      const i = stopOf(String(node.id))
      if (i === null || i === undefined || graded(i)) continue
      words[i].push(node.text)
    }
  }
  const revealed = tour.map(() => [])
  tour.forEach((stop, i) => {
    const step = steps.get(base(stop.id))
    if (!step || graded(i) || base(stop.id) !== stop.id) return
    words[i].push(...releasedWords(step))
    // a guess's reveal states the fact it names (its reveal is that fact, sourced): it teaches it from then on
    revealed[i].push(...revealedFactIds(step, facts))
  })
  return Object.assign(words.map((w) => teachText(w.join(' \n '))), { revealed })
}

/**
 * An ungraded answer step as the question it asks, in the shape the gate reads (answerTokens, answerWords): a guess's
 * right choice, an estimate's number, a timeline's chips, a tree's cards, a flow's placed pieces, a ranking's order.
 */
export function stepQuestion(step) {
  const own = { prompt: step.prompt || step.title || '', factId: step.factId, ...(Array.isArray(step.factIds) && { factIds: step.factIds }), ...(step.taughtAs && { taughtAs: step.taughtAs }), ...(step.derive === true && { derive: true }) }
  switch (step.kind) {
    case 'predict': return { ...own, type: 'single', answer: Number.isInteger(step.answer) ? step.choices?.[step.answer] : step.answer }
    case 'estimate': return { ...own, type: 'estimate', answer: step.answer, unit: step.unit, format: step.format }
    case 'timeline': return { ...own, type: 'place', chips: list(step.chips), unit: step.unit }
    case 'tree': return { ...own, type: 'tree', cards: list(step.cards) }
    case 'pipeline': return { ...own, type: 'slot', pieces: list(step.pieces) }
    case 'rank': return { ...own, type: 'rank', items: list(step.answer) }
    default: return null
  }
}

/** The questions at each stop that asks one (graded, or ungraded with an answer): [{ i, stop, step, guess, questions: [{ q, index }] }]. */
function gradedStops(compiled, { script, path }) {
  const tour = list(compiled?.tour?.steps)
  const steps = new Map(list(script?.steps).map((s) => [s.id, s]))
  const checks = new Map(list(path).filter((s) => s?.kind === 'check').map((s) => [s.stepId, s]))
  const ids = new Set(tour.map((t) => t.id))
  const out = []
  tour.forEach((stop, i) => {
    const [b, qn] = String(stop.id).split('~')
    const step = steps.get(b)
    if (!step) return
    // a guess, an estimate or a practice board with an answer asks too: its reveal comes after it, never before it
    if (!GRADED_STOP_KINDS.includes(stop.kind)) {
      const q = b === stop.id && asksAnswer(step) ? stepQuestion(step) : null
      if (q) out.push({ i, stop, step, guess: true, questions: [{ q, index: 0 }] })
      return
    }
    if (step.kind === 'check') {
      const q = oneQuestionOf(step, checks)
      if (q) out.push({ i, stop, step, questions: [{ q: { ...q, factId: q.factId || step.factId }, index: 0 }] })
      return
    }
    const questions = checkQuestionsOf(step, checks)
    // a check group stops at each question ('<id>', '<id>~q2', ...); a one-board check asks them all at its one stop
    const grouped = ids.has(`${b}~q2`)
    const at = qn ? Number(qn.slice(1)) - 1 : 0
    const picked = grouped || questions.length <= 1 ? [{ q: questions[at], index: at }] : questions.map((q, index) => ({ q, index }))
    // the other questions of a place are held to the gate as the first one is: a later attempt asks them
    out.push({ i, stop, step, questions: picked.filter((p) => plain(p.q)).flatMap((p) => withOthers([p.q]).map((q) => ({ ...p, q }))) })
  })
  return out
}

/**
 * The gate. → { checked: number of questions asked (graded, and ungraded with an answer), problems: [{ stop (1-based),
 * stopId, stepId, question (0-based), prompt, missing: [{ kind: 'fact'|'phrase'|'token'|'unnamed', id?, text }],
 * guess?: the step kind, when an ungraded step asks it }] }
 */
export function teachBeforeTest(compiled, { script, path = [] } = {}) {
  const facts = lessonFacts(path)
  const seen = visibleByStop(compiled, { script, path })
  const revealedBy = (i) => new Set(seen.revealed.slice(0, i).flat())
  const problems = []
  let checked = 0
  for (const { i, stop, step, guess, questions } of gradedStops(compiled, { script, path })) {
    const before = seen.slice(0, i).join(' \n ')
    const revealed = revealedBy(i)
    for (const { q, index } of questions) {
      checked += 1
      const missing = []
      const ids = [...new Set(factIdsOf(q))]
      for (const id of ids) {
        const known = facts.get(id)?.fact
        if (!known) continue
        const ways = [known.text, ...phrases(known.taughtAs)].map(teachText).filter(Boolean)
        if (!revealed.has(id) && !ways.some((way) => before.includes(way))) missing.push({ kind: 'fact', id, text: text(known.text) })
      }
      const own = phrases(q.taughtAs)
      for (const phrase of own) if (!before.includes(teachText(phrase))) missing.push({ kind: 'phrase', text: phrase })
      // a question that names nothing taught (an older public course's), or names only a scrap of words (fewer than
      // TAUGHT_AS_WORDS content words: "the Act" is on every slate, so it proves nothing): most of its answer's words
      // were shown before it
      if (!ids.some((id) => facts.has(id)) && !own.some((phrase) => teachWords(phrase).length >= TAUGHT_AS_WORDS)) {
        const target = teachStems(answerWords(q))
        const shown = new Set(teachStems(before))
        if (target.length && target.filter((w) => shown.has(w)).length / target.length < ANSWER_SHOWN) missing.push({ kind: 'unnamed', text: `its answer ("${answerWords(q).slice(0, 80)}")` })
      }
      for (const token of answerTokens(q)) if (!tokenTaught(before, token)) missing.push({ kind: 'token', text: token.label })
      if (missing.length) problems.push({ stop: i + 1, stopId: stop.id, stepId: step.id, question: index, prompt: text(q.prompt), missing, ...(guess && { guess: step.kind }) })
    }
  }
  return { checked, problems }
}

/** How a problem line names an ungraded step that asks before it teaches. */
const GUESS_WORDS = Object.freeze({ predict: 'a guess', estimate: 'an estimate', timeline: 'a practice timeline', tree: 'a practice tree', pipeline: 'a practice flow', rank: 'a ranking with an answer' })
/** A problem as one plain line: "stop 13, "In which month…": July 2024 for Published in the Official Journal". */
export function teachProblemLine(p) {
  const what = p.missing.map((m) => (m.kind === 'fact' ? `the fact "${m.text.slice(0, 90)}"` : m.kind === 'phrase' ? `"${m.text.slice(0, 90)}"` : m.kind === 'token' ? m.text : m.text)).join('; ')
  const kind = p.guess ? `, ${GUESS_WORDS[p.guess] || 'a guess'}` : ''
  return `stop ${p.stop} (${p.stepId}${p.question ? ` question ${p.question + 1}` : ''}${kind}), "${p.prompt.slice(0, 80)}": ${what} not taught before it`
}
