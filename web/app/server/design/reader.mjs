// A line on a design speaks to whoever reads the design. What a person says about themself ("I teach older people to use
// their phones") is said to us, and with its "I" cut off it orders the reader about: "Teach older people to use their phones".
//
// The model writes such a line anew ("Phone lessons for older people"); code holds it to what was said. It passes when
//   every word is theirs, another ending of one of theirs, or stands for their verb on the list here (teach → lessons),
//   every person and thing of the sentence is still on the page, and the verb is, in one of its forms.
// So it can't gain a price, a place or a promise, and can't lose who or what it is for. One that fails is sent back once, and
// is left out the second time (words.mjs mendWords); the reply says which, and asks how it should read. A sentence kept whole
// ("We're closed Monday", "I fix bikes") speaks for itself and stays.
//
//   ownLines(design)               what they say about themself: [{ said, verb, things }]
//   cutShort(text, design)         the one of them a piece is, without its "I", or null
//   recast(text, design, page)     the words a piece may have beside theirs, or null: it isn't one of these written anew
//   halfSaid(text, design, page)   the one of them a piece turns into something else: "Phones for older people"
//   tellsOfUs(text, design)       whether a line says what they do: "Teaching older people to use their phones"
//   unsaid(page, design)           the ones that are nowhere on the page
//   toReader(texts, design)        "Her name is Gloria" → "Gloria"
//
// Pure.
import { DESIGN_LABELS } from '../../imports/api/common/design/request.mjs'
import { WORD, fold } from './spelling.mjs'

const set = (words) => new Set(words.trim().split(/\s+/))
// what a verb of theirs may be called on the page. Nothing here says how good, how much or for whom
const STANDS = Object.freeze({
  teach: 'lesson lessons class classes', coach: 'coaching', tutor: 'tutoring', train: 'training', fix: 'repair repairs', repair: 'repairs', sell: 'sale', need: 'needed wanted', want: 'wanted', seek: 'wanted', 'look for': 'wanted needed',
  clean: 'cleaning', walk: 'walking', sit: 'sitting', bake: 'baking', cook: 'cooking', paint: 'painting', cut: 'cutting cuts', groom: 'grooming', tune: 'tuning', translate: 'translation translations', photograph: 'photography', design: 'design', build: 'building', plan: 'planning', cater: 'catering', deliver: 'delivery', rent: 'rental rentals', install: 'installation', mow: 'mowing', sew: 'sewing', knit: 'knitting', restore: 'restoration', collect: 'collecting',
})
const VERB_OF = Object.freeze(Object.fromEntries([...Object.keys(STANDS)].flatMap((verb) => [[verb, verb], [`${verb}s`, verb], [`${verb}es`, verb], [`${verb}ing`, verb], [`${verb.replace(/e$/, '')}ing`, verb]])))
// carries no person, thing or fact: "to use their phones", "some people who need help with"
const LIGHT = set(`a an the and or to of for with in on at by from into as so that this these those it its them they their theirs his her hers our ours my mine your yours who which how what i we you he she me us
  use uses using get gets do does doing make makes is are am be been was were have has had having can will would could should just also really very some any own own please right now still about`)
// without its "we" these still say the same to a reader: "Open at 9", "Meet every Tuesday", "Love you, Mom"
const STAYS = set('open close opened closed start begin meet love miss thank wish hope look welcome celebrate sold made raised gave won built met got did found lost ran')
const TO_US = set('want need would like love think prefer hope guess mean know said say see have made make use used trust')
const JOB = new RegExp(`\\b(?:${DESIGN_LABELS.join('|')}|picture|photos?|pictures|images?|logo|colou?rs?|fonts?|something|anything|it|that|this|you|page|words?|text|headline|slate|look)\\b`, 'i')

const wordsIn = (text) => (String(text ?? '').replace(/[’‘`´]/g, "'").match(WORD) ?? []).map(fold)
const stem = (word) => word.replace(/'s?$/, '')
/** One of these is the other with a plain ending: phone, phones; box, boxes; party, parties. */
const form = (a, b) => {
  const [x, y] = [stem(a), stem(b)].sort((one, other) => one.length - other.length)
  return x === y || (x.length > 2 && (y === `${x}s` || y === `${x}es` || (x.endsWith('y') && y === `${x.slice(0, -1)}ies`)))
}
const verbForms = (verb) => { const root = verb.replace(/e$/, ''); return [verb, `${verb}s`, `${verb}es`, `${root}ing`, `${verb}ing`, `${verb}${verb.at(-1)}ing`] }

const SELF = /(?:^|[.!?;:,\n(–—]\s*|\s-\s|\b(?:and|but|so|because|since|that|saying|flyer|poster|sign|post|card|story|notice|ad|banner)\s+)((?:i|we|she|he|they)(?:'(?:m|re|s|ve|ll))?|my\s+\p{L}+|our\s+\p{L}+)\s+((?:(?:also|really|just|now|still|always|usually|currently|only)\s+)*)(\p{L}+(?:'\p{L}+)?)((?:\s+(?!(?:and|but|so)\s+(?:i|we|she|he|they)\b)[^\s.!?;:,\n()]+(?:\.\d+)?)*)/giu

const reading = new WeakMap()
export function ownLines(design) {
  if (reading.has(design)) return reading.get(design)
  const text = String(design.words ?? '').replace(/[’‘`´]/g, "'"), out = []
  SELF.lastIndex = 0
  for (let match = SELF.exec(text); match; match = SELF.exec(text)) {
    const [whole, subject, , said, rest] = match
    let verb = fold(said), after = wordsIn(rest)
    const who = fold(subject), family = /^(?:my|our)\s/.test(who)
    if (family && !/^(?:is|are|was|will|has|turns|loves|teaches|sells|needs|makes)$/.test(verb)) continue
    const start = verb
    // "we are looking for", "my mom is turning 70": the verb is behind its helper
    if (/^(?:am|are|is|was|will|can|do|have|has|been)$/.test(verb) && after.length && (/ing$/.test(after[0]) || /^(?:will|can|do)$/.test(verb))) { verb = after[0]; after = after.slice(1) }
    if (/^look(?:ing)?$/.test(verb) && after[0] === 'for') { verb = 'look for'; after = after.slice(1) }
    const plain = VERB_OF[verb] ?? verb.replace(/ing$/, '')
    if (TO_US.has(fold(said)) && JOB.test(rest)) continue
    const from = match.index + whole.indexOf(subject)
    out.push({ said: text.slice(from, match.index + whole.length).trim(), who, start, verb: plain, first: wordsIn(rest)[0] ?? null, things: after.filter((word) => !LIGHT.has(word)), family })
  }
  reading.set(design, out)
  return out
}

/** Lines and sentences of a piece, each as folded words. */
const sentences = (text) => String(text ?? '').split(/[.!?;]\s+|\n/).map(wordsIn).filter((words) => words.length)

export function cutShort(text, design) {
  const all = ownLines(design)
  if (!all.length) return null
  const typed = ` ${wordsIn(design.words).join(' ')} `
  // a break inside a piece is where its line ends, or where the next thing begins: only what is cut either way is
  const read = [...sentences(String(text).replace(/\n/g, ' ')), ...sentences(text).slice(0, 1)]
  for (const [one, two] of read) for (const line of all) {
    if (one !== line.start || !two || two !== line.first || STAYS.has(line.start) || (/(?:ed|ing)$/.test(line.start) && !['need', 'feed', 'bring', 'sing'].includes(line.start))) continue
    // "Bring a dish. We bring a dish too": theirs without a "we" as well
    if (typed.split(` ${one} ${two} `).length - 1 > all.filter((other) => other.start === one && other.first === two).length) continue
    return line
  }
  return null
}

/** "Teaching older people to use their phones", for "I teach …": what they do, and not yet what there is for the reader. */
export function tellsOfUs(text, design) {
  const [one, two] = wordsIn(text)
  return Boolean(two) && ownLines(design).some((line) => /^(?:i|we)\b/.test(line.who) && STANDS[line.verb] && two === line.first && /ing$/.test(one) && verbForms(line.verb).includes(one))
}

const shown = (line, words) => words.some((word) => [...verbForms(line.verb), ...(STANDS[line.verb] ?? '').split(' ')].includes(stem(word)) || STANDS[line.verb]?.split(' ').includes(word))
const covers = (line, words) => line.things.every((thing) => words.some((word) => form(word, thing)))

export function recast(text, design, page = [text]) {
  const here = wordsIn(text), all = page.flatMap(wordsIn)
  for (const line of ownLines(design)) {
    if (!line.things.length || !covers(line, all) || !shown(line, all)) continue
    const may = (word) => line.things.some((thing) => form(word, thing)) || shown(line, [word])
    if (here.some(may)) return may
  }
  return null
}

export function halfSaid(text, design, page = [text]) {
  const here = wordsIn(text).filter((word) => !LIGHT.has(word)), all = page.flatMap(wordsIn)
  if (here.length < 2) return null
  return ownLines(design).find((line) => {
    if (!STANDS[line.verb] || shown(line, all) || !here.every((word) => line.things.some((thing) => form(word, thing)))) return false
    const things = wordsIn(line.said)
    const at = things.findIndex((_, i) => here.every((word, k) => things[i + k] && form(word, things.filter((each, j) => j >= i && (each === things[i] || !LIGHT.has(each)))[k] ?? '')))
    return at < 0
  }) ?? null
}

export function unsaid(page, design) {
  const all = page.flatMap(wordsIn)
  return ownLines(design).filter((line) => /^(?:i|we)\b/.test(line.who) && STANDS[line.verb] && line.verb !== 'want' && line.things.length > 1 && !(shown(line, all) || line.things.filter((thing) => all.some((word) => form(word, thing))).length * 2 > line.things.length))
}

const NAMED = /(^|[.!?,;\n]\s*)(?:(?:her|his|its|my|our|their)(?:\s+(?!name)\p{L}+(?:'s)?)?\s+names?\s+(?:is|are)|(?:the|our|my)\s+\p{L}+\s+is\s+called|(?:it|she|he)(?:'s|\s+is)\s+called)\s+(?=\p{L})/giu
// ... and who it is about is on the page: "There's a dog. His name is Monday" is said to the reader
const HE_IS = /(?<!\p{L})s?he(?:'s| is| has)(?!\p{L})/iu
const ABOUT = /(?<!\p{L})(?:dogs?|cats?|pupp(?:y|ies)|pups?|kittens?|bird|parrot|horse|pony|rabbit|bunny|pet)(?!\p{L})/iu
/** What tells us a name is only that name for a reader. A name that is on another piece already is not said twice. */
export function toReader(texts, design) {
  const exact = (text) => design.quoted?.some((words) => fold(text).includes(fold(words)))
  return texts.map((text, i) => {
    NAMED.lastIndex = 0
    if (!NAMED.test(text) || exact(text) || (/(?<!\p{L})(?:his|her|its|their) name/iu.test(text) && texts.some((other, j) => j !== i && (ABOUT.test(other) || HE_IS.test(other))))) return text
    NAMED.lastIndex = 0
    return text.split(/(?<=[.!?\n])\s+/).map((sentence) => {
      NAMED.lastIndex = 0
      if (!NAMED.test(sentence)) return sentence
      NAMED.lastIndex = 0
      const said = sentence.replace(NAMED, '$1'), name = wordsIn(said)
      const twice = name.length <= 3 && !sentence.slice(0, sentence.search(NAMED)).trim() && texts.some((other, j) => j !== i && name.every((word) => wordsIn(other).some((each) => stem(each) === word)))
      return twice ? '' : said
    }).filter(Boolean).join(' ')
  })
}
