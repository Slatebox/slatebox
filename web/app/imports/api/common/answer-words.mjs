// Whether a line gives away a note that a board still hides: it has that note's own words, and no note in sight says them. A
// short answer ("Paris", "5%") gives itself away in one word; of a longer note, the words everybody uses do not.
// Pure: used on the server (a kept talk, a file, a shared copy) and on the page (a talk that is playing).

// What holds a sentence together, in the languages slates are most often written in: never an answer by itself.
const LINKING = new Set(`a an the this that these those it its he him his she her hers they them their theirs we us our ours you your yours i me my mine
 is are was were be been being am do does did done has have had having will would shall should can could may might must and or but nor so yet if then than as at by for from in into of off on
 onto out over to up with about after before between through during under above not there here what which who whom whose when where why how just also too very all any each both some such only own same
 s t d ll re ve m
 el la los las un una unos unas y o de del al en con por para que es son era fue se su sus lo le les no si como más
 le la les un une des du de et ou est sont était dans sur avec pour par que qui ce cette ces il elle ils elles nous vous je tu ne pas plus au aux se sa son ses
 der die das ein eine einer eines einem einen und oder ist sind war waren im in am an auf mit für von zu zum zur den dem des es er sie wir ihr ich du nicht auch als wie
 o os as um uma e do da dos das em no na nos nas com por para que é são foi se seu sua não il lo gli uno e di del della dei in con per che è sono era si non
 de het een en of is zijn was in op met voor van te naar dat die niet
 и в во не на я он она они мы вы ты с со что это как а но или к по из у за от для о об был была было были есть ответ
 的 是 了 在 和 有 我 他 她 它 们 我们 他们 这 那 就 也 都 与 及 答案 は が を に の と で も です ます だ した`.split(/\s+/).filter(Boolean))

// Words that turn up in lines about anything.
const EVERYDAY = new Set(`able across actually add again against ago ahead almost alone along already always another answer anyone anything around ask asked away back bad based because become begin beginning behind believe below
 best better big bit board book bring build built business call called came card case cause change changes check choose clear close come comes coming common consider could course create day days decide deep different
 down draw early easy either else end ends enough even ever every everybody everyone everything example fact familiar far feel few final find first five follow found four free friend friends front full future gave get
 gets getting give given gives go goes going gone good got great group grow hand happen happened happens hard head hear help high hold home hope hour hours house however idea ideas important inside instead job keep kept
 key kind knew know known large last late later learn least leave left less let life light like line list little live long longer look looking looks lot made main make makes making many matter maybe mean means meet men
 mind minute minutes moment month months more morning most move much name near need needs never new next nice night nothing now number often old once one ones open order other others ourselves part parts past people perhaps
 person place plan play point points possible put question questions quick quickly quite ran read ready real really reason remember rest result results right room run said saw say says second see seen set several share short
 show shown shows side simple since slate small someone something sometimes soon start started starts step steps still stop story sure take taken takes talk team tell ten thank thanks thing things think third thought
 three time times today together told tomorrow took top toward true try turn turns two understand until upon use used using usually want wants way ways week weeks well went whole will within without woman women wonder word words
 work works world write wrong year years yes yesterday young zero idea note notes slide slides presentation deck chapter contents issue`.split(/\s+/).filter(Boolean))

/** Whether a word is one that everybody uses in lines about anything (lower case). */
export const isEverybodys = (word) => LINKING.has(word) || EVERYDAY.has(word)

// scripts written without spaces: their words are found by the platform's own dictionary
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]+/gu
let segmenter
const segments = (run) => {
  if (segmenter === undefined) segmenter = typeof Intl?.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null
  if (segmenter) return [...segmenter.segment(run)].filter((part) => part.isWordLike !== false).map((part) => part.segment)
  const letters = [...run]
  return letters.length < 3 ? [run] : letters.slice(1).map((letter, at) => letters[at] + letter)
}
const TOKEN = /(\d+(?:[.,:]\d+)*)(?:(\s?%|\s?per\s?cent(?!\p{L}))|(?:k|m|bn|b|x)(?![\p{L}\p{N}])|(?![\p{L}\p{N}]))|[\p{L}\p{N}\p{M}]+/giu

/** A line's words, as they are compared: lower case, a number by its digits (a single one with its %). A last word cut short with "…" ends in it. */
export function wordsOf(text) {
  const out = [], line = String(text ?? '').normalize('NFC').toLowerCase()
  for (const { 0: found, 1: digits, 2: percent, index } of line.matchAll(TOKEN)) {
    if (digits) {
      const plain = digits.replace(/,(?=\d{3}(?!\d))/g, '')
      out.push(`#${plain}${plain.length === 1 && percent ? '%' : ''}`)
      continue
    }
    let from = 0
    for (const run of found.matchAll(UNSPACED)) {
      if (run.index > from) out.push(found.slice(from, run.index))
      out.push(...segments(run[0]))
      from = run.index + run[0].length
    }
    if (from < found.length) out.push(found.slice(from) + (/^\s?(?:…|\.\.\.)/.test(line.slice(index + found.length)) && found.length > 3 ? '…' : ''))
  }
  return out
}

const SHORT = 6 // the words a note may have to count as an answer in short
const run3 = (words) => ` ${words.join(' ')} `

/**
 * → told(line): whether a line gives one of the hidden notes away.
 *   hidden: those notes' texts (plain); inSight: the texts of the notes people see. everyNumber: also a single digit out of a
 *   longer note (what a style drew large). named: only what names one of them: of a short one too, the words everybody uses and a
 *   small number say it only together ("Your first order"), not each alone.
 */
export function answersIn(hidden, inSight = [], { everyNumber = false, named = false } = {}) {
  const seen = new Set(), said = inSight.map((text) => { const words = wordsOf(text); words.forEach((word) => seen.add(word)); return run3(words) }).join('|')
  const own = new Set(), runs = new Set()
  for (const text of hidden) {
    const words = wordsOf(text), short = words.length <= SHORT
    for (const word of words) {
      if (seen.has(word) || LINKING.has(word)) continue
      if (named ? (word.startsWith('#') ? words.length === 1 || word.length > 3 : !EVERYDAY.has(word)) : word.startsWith('#') ? short || everyNumber || word.length > 2 : short || !EVERYDAY.has(word)) own.add(word)
    }
    // its words in a row: all of a very short one ("We won it"), else three of which one says something
    const rows = words.length <= 3 || (named && short) ? [words] : words.slice(2).map((_, at) => words.slice(at, at + 3)).filter((row) => row.some((word) => !LINKING.has(word)))
    for (const row of rows) if (row.length && !said.includes(run3(row))) runs.add(run3(row))
  }
  const cut = (word) => word.endsWith('…') && [...own].some((one) => one.startsWith(word.slice(0, -1)))
  return (line) => {
    if (!own.size && !runs.size) return false
    const words = wordsOf(line)
    if (words.some((word) => own.has(word) || cut(word))) return true
    const row = run3(words.map((word) => word.replace(/…$/, '')))
    return [...runs].some((run) => row.includes(run))
  }
}
