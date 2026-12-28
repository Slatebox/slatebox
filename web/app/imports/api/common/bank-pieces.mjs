// The music in Slatebox's bank: what each piece is, what it fits, and which one a slate gets. No model is asked and
// nothing is made: words are counted and a row is read. Small and pure: the page, the chat, the server and a film use the same.
//
// Two kinds. `ours` is computed by our own code (ui/components/presentations/sound/score.mjs and scores/) and is there for everybody.
// `made` was made once with Google Lyria 4 and measured (scripts/sound-bank-make.mjs): its sound is never in this repo. An
// operator puts it on a server (scripts/sound-bank-load.mjs), and who may hear it is asked of the server's gate, as for any
// piece that was made. Everybody else, and every server without it, has the piece of ours that stands in for it.
//
// The made pieces listed here are the first ones. A server's bank can hold others: each comes with its own description (cleanListed), so
// that a piece is added or taken out without a new version of the app.
//
//   subjectOf(words)     → the id of a row of FITS, or null       words: { title, texts }
//   aimOf(words)         → { subject, group } that a few words ask for: "a product launch", "calm"
//   pickSound({ subject, group, seed, before, made, effects }) → { piece, set }
//   rowOfPieces(…)       → the ids of all pieces that fit, in order
//   pieceOf(id)          → a piece, or null        standIn(id) → the piece of ours for everybody who may not have that one

/** What a list of them is ordered by. Every piece is in one. */
export const GROUPS = Object.freeze([['quiet', 'Quiet'], ['warm', 'Warm'], ['bright', 'Bright'], ['clear', 'Clear'], ['wide', 'Wide']].map(([id, name]) => Object.freeze({ id, name })))
const GROUP_OF = {
  'first-light': 'clear', 'low-tide': 'wide', 'morning-walk': 'bright', 'paper-lanterns': 'warm',
  'long-dive': 'wide', 'long-shadow': 'warm', 'string-lights': 'warm', switchback: 'bright', 'six-parts': 'clear', 'cold-aisle': 'clear', 'three-doors': 'clear', 'seed-tray': 'bright', 'long-orbit': 'wide', 'morning-wire': 'bright',
  piano: 'quiet', sunrise: 'warm', rain: 'quiet', play: 'bright', organic: 'warm', retro: 'warm', confident: 'clear', water: 'wide', cosmic: 'wide', winter: 'quiet', focus: 'clear',
}
/** How fast it is, in a word. */
export const tempoOf = (bpm) => (bpm <= 66 ? 'Very slow' : bpm <= 76 ? 'Slow' : bpm <= 88 ? 'Easy' : bpm <= 104 ? 'Medium' : 'Quick')

const ours = (id, name, bpm, key, about) => Object.freeze({ id, name, by: 'ours', group: GROUP_OF[id], bpm, key, about })
/** Ours too, written later for one of Slatebox's own presentations each: anybody can choose one, and none is picked for a slate by itself. */
const later = (...one) => Object.freeze({ ...ours(...one), later: true })
/** `sets`: the transition sounds it goes with, where its key is not at home with the notes of the others. */
const made = (id, name, bpm, key, about, instead, sets = null) => Object.freeze({ id, name, by: 'made', group: GROUP_OF[id], bpm, key, about, instead, ...(sets && { sets: Object.freeze(sets) }) })
/** The sets that have no note of their own. */
const NO_NOTE = ['air', 'paper', 'wood']

export const PIECES = Object.freeze([
  ours('first-light', 'First light', 96, 'C major', 'Warm piano, a round bass and a light beat'),
  ours('low-tide', 'Low tide', 72, 'A minor', 'Wide and calm, up and down like the sea'),
  ours('morning-walk', 'Morning walk', 84, 'F major', 'Light on its feet, bright and friendly'),
  ours('paper-lanterns', 'Paper lanterns', 90, 'G major', 'Plucked and light, for an evening'),
  // these are fetched only when one of them is to be played (sound/scores/index.mjs)
  later('long-dive', 'Long dive', 64, 'D minor', 'Deep and dark, with light far above'),
  later('long-shadow', 'Long shadow', 88, 'B flat major', 'Marimba and double bass, walking'),
  later('string-lights', 'String lights', 104, 'E minor', 'Kalimba and a hand drum, a warm evening'),
  later('switchback', 'Switchback', 96, 'D major', 'Nylon guitar and brushes, going up'),
  later('six-parts', 'Six parts', 100, 'F major', 'Small round machine notes that interlock'),
  later('cold-aisle', 'Cold aisle', 106, 'A minor', 'A soft organ and one dry tick'),
  later('three-doors', 'Three doors', 84, 'G major', 'Vibraphone and a walking bass, at ease'),
  later('seed-tray', 'Seed tray', 78, 'A major', 'Plucked strings and wooden bars'),
  later('long-orbit', 'Long orbit', 60, 'C lydian', 'Weightless, almost without a beat'),
  later('morning-wire', 'Morning wire', 98, 'C major', 'Short soft keys that keep moving'),
  made('piano', 'Quiet piano', 70, 'G major', 'Close and soft, almost alone', 'low-tide'),
  made('sunrise', 'Sunrise', 80, 'F major', 'Opens slowly, warm and hopeful', 'morning-walk'),
  made('rain', 'Rainy evening', 70, 'A minor', 'Soft keys behind a wet window', 'low-tide'),
  made('play', 'Light feet', 96, 'C major', 'Playful and round', 'first-light'),
  made('organic', 'Garden path', 80, 'G major', 'Plucked strings and wood', 'paper-lanterns'),
  made('retro', 'Old cassette', 96, 'A minor', 'Round old keys, a little worn', 'first-light'),
  made('confident', 'Steady steps', 96, 'C major', 'Clear and sure, never loud', 'first-light'),
  made('water', 'Still water', 60, 'D minor', 'Wide open, a glint here and there', 'low-tide'),
  made('cosmic', 'Night sky', 60, 'A major', 'Long, high and far away', 'low-tide', NO_NOTE),
  made('winter', 'First snow', 60, 'A flat major', 'Quiet bells over a soft ground', 'low-tide', NO_NOTE),
  made('focus', 'In focus', 95, 'D minor', 'Even and clear, stays behind you', 'first-light'),
])
/** What a piece of the other kind has to be called where it is shown: their terms ask for it, and people should know. */
export const MADE_WITH = 'Made with Google Lyria 4'
const BY_ID = new Map(PIECES.map((one) => [one.id, one]))
export const pieceOf = (id) => BY_ID.get(id) ?? null
export const PIECE_IDS = Object.freeze(PIECES.map(({ id }) => id))
/** The first of ours is the music a slate has when its sound is turned on. */
export const FIRST_PIECE = PIECES[0].id
/** A piece's name as it may be kept. One this release does not know is kept too, and plays as our own. */
export const cleanPiece = (value) => (typeof value === 'string' && /^[a-z-]{1,24}$/.test(value) ? value : null)
export const standIn = (id) => { const piece = pieceOf(id); return piece?.by === 'made' ? piece.instead : piece?.id ?? FIRST_PIECE }

const row = (id, music, own, sets, say) => Object.freeze({ id, music: Object.freeze(music), own: Object.freeze(own), sets: Object.freeze(sets), say: new RegExp(`\\b(?:${say})\\b`, 'gi') })
/**
 * What fits what: the pieces in the order they are tried, then ours, then the transition sounds. `say`: the words that count for a row.
 * Where words of two rows are said equally often the first row has it, and grief comes before all: nothing cheerful is
 * ever played to a slate about the dead because it also says "city".
 */
export const FITS = Object.freeze([
  row('grief', ['piano'], ['low-tide'], ['air'], String.raw`(?<!\b(?:star|price|bidding|browser) )wars?(?! rooms?)|died|dead(?![ -](?:letters?|locks?|code|links?|ends?|pixels?|weight|lifts?|zones?|bolts?|stock|sea|poets?))|deaths?|deadly|deadliest|dying|killed|casualt\w+|victims?|grie(?:f|ving)|mourn\w*|funerals?|obituar\w+|cancer|tumou?rs?|dementia|alzheimer\w*|epidemics?|pandemics?|diseases?|illness\w*|suicid\w+|refugees?|famines?|genocide|holocaust|massacres?|earthquakes?|tsunamis?|hurricanes?|tornado(?:e?s)?|typhoons?|cyclones?|wildfires?|natural disasters?|overdos\w+|bereave\w+|hospice`),
  row('water', ['water', 'rain', 'piano'], ['low-tide', 'first-light'], ['water', 'glass'], String.raw`waters?|rivers?|rain\w*|floods?|flooding|streams?|creeks?|waterfalls?|lakes?|seas?|oceans?|coast\w*|tides?|waves?|beach\w*|reefs?|fish\w*|whales?|swim\w*|boats?|harbou?rs?|ponds?|wells?(?= (?:water|depth))|canals?|deltas?`),
  row('winter', ['winter', 'piano', 'sunrise'], ['low-tide', 'paper-lanterns'], ['glass', 'air'], String.raw`snow\w*|winters?|ice|icy|frost\w*|ski|skiing|skis|sled\w*|glaciers?|arctic|antarctic\w*|polar|blizzards?|christmas|holidays?`),
  row('space', ['cosmic', 'piano', 'rain'], ['low-tide', 'first-light'], ['synth', 'air'], String.raw`moons?|lunar|planets?|space(?=craft|ship| ?station| ?flight| ?travel|walk|x\b)\w*|outer space|stars?|galax\w+|solar system|orbits?|rockets?|astronaut\w*|astronom\w+|telescopes?|eclipses?|nasa|mars|jupiter|saturn|comets?|meteors?|nights?|midnight`),
  row('travel', ['confident', 'focus', 'retro'], ['first-light', 'morning-walk'], ['tape', 'air'], String.raw`airports?|airlines?|flights?|planes?|travel\w*|trips?|trains?|railways?|metro|subways?|buses|traffic|cit(?:y|ies)|downtown|roads?|highways?|bridges?|commut\w+|tourist?s?|tourism|passengers?|cars?|bikes?|cycling|skyscrapers?`),
  row('party', ['play', 'sunrise', 'retro'], ['morning-walk', 'paper-lanterns'], ['wood', 'glass'], String.raw`celebrat\w+|congrat\w+|anniversar\w+|birthdays?|part(?:y|ies)|festival|festive|awards?|graduation|farewell|thank you|kudos`),
  row('food', ['play', 'organic', 'retro'], ['morning-walk', 'paper-lanterns'], ['wood'], String.raw`foods?|recipes?|cook\w*|bak(?:e|es|ing|ery|eries)|bread|cheeses?|coffee|tea|restaurants?|menus?|pizzas?|cakes?|fruits?|vegetables?|kitchens?|home|house|games?|toys?|play(?:ground|time|ful)?|pets?|dogs?|cats?|birthday|part(?:y|ies)|weekend|fun`),
  row('science', ['cosmic', 'focus', 'piano'], ['first-light', 'low-tide'], ['synth', 'glass'], String.raw`scien\w+|physics|chemistry|chemical|biolog\w+|molecul\w+|atoms?|atomic|proteins?|bacteria\w*|virus(?:es)?|genes?|genetics?|dna|evolution|experiments?|hypothes\w+|laborator\w+|labs?|neurons?|quantum|ecosystems?|photosynthesis`),
  row('numbers', ['focus', 'retro', 'confident'], ['first-light', 'paper-lanterns'], ['tape', 'slatebox'], String.raw`numbers?|statistic\w*|stats|data|datasets?|percent\w*|charts?|graphs?|metrics?|surveys?|averages?|math\w*|algebra|geometry|forecasts?`),
  row('history', ['organic', 'piano', 'retro'], ['paper-lanterns', 'low-tide'], ['paper', 'piano'], String.raw`histor\w+|centur(?:y|ies)|ancient|medieval|museums?|empires?|archaeolog\w+|civili[sz]ations?|dynast\w+|renaissance|revolution`),
  row('design', ['focus', 'organic', 'cosmic'], ['paper-lanterns', 'first-light'], ['paper', 'glass'], String.raw`design\w*|brand(?:s|ing)?|logos?|typograph\w+|fonts?|mood ?boards?|wireframes?|prototypes?|architects?|interiors?|gallery|galleries|exhibitions?`),
  row('books', ['organic', 'piano', 'retro'], ['paper-lanterns', 'low-tide'], ['paper', 'piano'], String.raw`books?|read(?:ing|ers?)|librar\w+|novels?|poe\w+|histor\w+|centur(?:y|ies)|ancient|museums?|schools?|students?|teachers?|lessons?|class(?:es|rooms?)?|courses?|homework|essays?|universit\w+|stud(?:y|ies)|letters?|law|chapters?`),
  row('sun', ['sunrise', 'organic', 'piano'], ['morning-walk', 'paper-lanterns'], ['piano', 'wood'], String.raw`suns?|sunny|sunlight|sunrise|sunset|daylight|mornings?|gardens?|flowers?|plants?|trees?|forests?|farms?|farming|harvests?|spring(?!s?\b.{0,3}boot)|summers?|autumn|leaves|birds?|bees?|parks?|nature|seeds?|wellness|yoga`),
  row('launch', ['confident', 'play', 'focus'], ['first-light', 'morning-walk'], ['slatebox', 'synth'], String.raw`launch\w*|announc\w+|unveil\w*|introducing|releases?|release day|go(?:ing)? live|kick-?offs?|keynotes?|demo day`),
  row('retro', ['retro', 'organic', 'focus'], ['paper-lanterns', 'first-light'], ['wood', 'paper'], String.raw`retros?|retrospectives?|went well|look(?:ing)? back|lessons learned|post-?mortems?|year in review`),
  row('work', ['focus', 'confident', 'retro'], ['first-light', 'paper-lanterns', 'morning-walk'], ['slatebox', 'wood'], String.raw`plans?|planning|roadmaps?|teams?|projects?|launch\w*|systems?|servers?|databases?|api|apis|clouds?|software|architecture|deploy\w*|sprints?|backlogs?|goals?|okrs?|kpis?|budgets?|revenue|sales|customers?|markets?|marketing|strateg\w+|milestones?|deadlines?|quarters?|q[1-4]|process\w*|workflows?|retrospectives?|options?|decisions?|risks?|owners?`),
])
/** A slate whose words say none of it. Two that are alike in nothing but this begin at different places of it. */
const ANY = Object.freeze({ id: null, music: Object.freeze(['focus', 'organic', 'sunrise', 'retro', 'confident', 'piano']), own: Object.freeze(['first-light', 'paper-lanterns', 'morning-walk', 'low-tide']), sets: Object.freeze(['slatebox', 'wood', 'paper']) })
const rowOf = (subject) => FITS.find(({ id }) => id === subject) ?? ANY

/** Other names somebody may give a row when they describe a piece. */
const ALSO = { teaching: 'books', nature: 'sun', plans: 'work', systems: 'work', keynote: 'launch', celebration: 'party' }
const words = (value, most) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '')
/**
 * A made piece as a server's bank describes it → a piece, or null when it is none. One that is listed above is what the list says. Nobody
 * who may not hear it is told of it: `instead` is what they hear.
 */
export function cleanListed(value) {
  const id = cleanPiece(value?.id), known = id && pieceOf(id)
  if (!id || known) return known?.by === 'made' ? known : null
  // what is asked for in place of a name (setSound) is no name
  if (id === 'fits' || id === 'another') return null
  const name = words(value.name, 40), about = words(value.about ?? value.mood, 60), bpm = Number(value.bpm)
  if (!name || !about || !(bpm >= 40 && bpm <= 180)) return null
  const sets = Array.isArray(value.sets) ? value.sets.filter((set) => /^[a-z]{1,16}$/.test(set)) : []
  return Object.freeze({
    id, name, by: 'made', group: GROUPS.some((one) => one.id === value.group) ? value.group : 'warm', bpm, key: words(value.key, 20), about,
    instead: pieceOf(value.instead)?.by === 'ours' ? value.instead : FIRST_PIECE, subjects: Object.freeze(FITS.map((one) => one.id).filter((one) => Array.isArray(value.subjects) && value.subjects.some((said) => said === one || ALSO[said] === one))),
    ...(sets.length ? { sets: Object.freeze(sets) } : {}),
  })
}

/** Which row a slate's words belong to: its name counts three times, and of its notes no more than the first 6,000 letters are read. → an id, or null. */
export function subjectOf({ title = '', texts = [] } = {}) {
  const name = String(title ?? ''), body = (Array.isArray(texts) ? texts : []).map((text) => String(text ?? '')).join(' \n ').slice(0, 6000)
  const count = (text, say) => (text.match(say) ?? []).length
  let best = null
  for (const { id, say } of FITS) {
    const points = 3 * count(name, say) + count(body, say)
    if (id === 'grief' && points >= 2) return id
    if (points && points > (best?.points ?? 0)) best = { id, points }
  }
  return best?.id ?? null
}

/** Plain words for how music feels, by group: what "calm music" picks from. Anything finer is a description, and that is made. */
const FEELS = [
  ['quiet', String.raw`calm(?:er|ing)?|quiet(?:er)?|peaceful|gentle|gentler|soft(?:er)?|slow(?:er)?|still|serene|soothing|relax(?:ed|ing)|serious|solemn|thoughtful|sad|tender|evening|night|late[- ]night|rainy`],
  ['warm', String.raw`warm(?:er)?|co[sz]y|friendly|hopeful|kind|welcoming|homely`], ['bright', String.raw`bright(?:er)?|happy|happier|cheerful|playful|upbeat|fun|joyful|sunny|lively|festive|celebratory`],
  ['clear', String.raw`clear|clean|crisp|steady|focus(?:ed)?|confident|professional|corporate|even|neutral`], ['wide', String.raw`wide|open|spacious|airy|dreamy|starry|cosmic|majestic`],
].map(([id, say]) => [id, new RegExp(`\\b(?:${say})\\b`, 'gi')])
const GLUE = /\b(?:a|an|the|some|my|our|your|this|that|and|or|for|to|of|on|in|at|with|very|really|more|little|bit|big|small|new|short|long|nice|good|something|music|day|today|tomorrow|week|event|meeting|talk|presentation|session)\b/gi
/**
 * What a few words ask of the bank: { subject, group, left }. `subject` a row of FITS, `group` one of GROUPS when the words are of one and
 * of no other, `left` how many words are neither: whoever reads a sentence decides by it whether all of it was understood.
 */
export function aimOf(text) {
  const said = words(text, 200), felt = FEELS.filter(([, say]) => said.match(say)), subject = subjectOf({ title: said })
  let rest = said
  for (const [, say] of felt) rest = rest.replace(say, ' ')
  if (subject) rest = rest.replace(rowOf(subject).say, ' ')
  return { subject, group: felt.length === 1 ? felt[0][0] : null, left: (rest.replace(GLUE, ' ').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length }
}

const spin = (seed) => { let h = 2166136261; for (const c of String(seed ?? '')) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h }
/** The first of `list` that is not among the last `most` of `had`; when all of them are, the one that was heard longest ago. */
function fresh(list, had, most) {
  const recent = had.slice(-most), free = list.find((one) => !recent.includes(one))
  return free ?? [...list].sort((a, b) => recent.lastIndexOf(a) - recent.lastIndexOf(b))[0] ?? null
}
/** What may be had: the made pieces that are there, the ones of this list and the ones a server's bank describes, and ours. */
function there(may) {
  const extra = Array.isArray(may) ? may.filter((one) => one && typeof one === 'object' && !BY_ID.has(one.id)) : [], ids = Array.isArray(may) ? may.map((one) => (typeof one === 'string' ? one : one?.id)) : null
  return { extra, of: new Map([...BY_ID, ...extra.map((one) => [one.id, one])]), has: (id) => (ids ? ids.includes(id) : Boolean(may)) }
}
/**
 * Every piece that fits, the best first: the row's own first one, those a server's bank has for the same subject, the row's others, then ours. With `group`, only pieces of
 * that group, those that fit first. `made`, `effects`: as pickSound has them.
 */
export function rowOfPieces({ subject = null, group = null, seed = '', made: may = false, effects = null } = {}) {
  const { id, music, own } = rowOf(subject), { extra, of, has } = there(may), turn = (list) => { const at = id === null && list.length ? spin(seed) % list.length : 0; return [...list.slice(at), ...list.slice(0, at)] }
  const goes = (piece) => !of.get(piece).sets || !effects || effects === 'none' || of.get(piece).sets.includes(effects)
  const more = extra.filter((one) => (id === null ? !one.subjects.includes('grief') : one.subjects.includes(id))).map((one) => one.id)
  // the row's first is made for it; its others only go with it, so what a server has for just this comes before them
  const [best, ...rest] = music.filter(has), fits = [...turn([...(best ? [best] : []), ...more, ...rest]), ...turn(own)]
  const all = group ? [...new Set([...fits, ...[...of.values()].filter((one) => (one.by === 'ours' ? !one.later : has(one.id))).sort((a, b) => (a.by === 'ours') - (b.by === 'ours')).map((one) => one.id)])].filter((one) => of.get(one).group === group) : fits
  const good = all.filter(goes)
  // none of ours is only quiet: the wide one is the calmest there is
  if (!good.length && group === 'quiet') return rowOfPieces({ subject, group: 'wide', seed, made: may, effects })
  return good.length ? good : [...turn(own)].filter(goes)
}
/**
 * The music and the transition sounds for a slate, the same every time it is asked the same.
 * subject   subjectOf's answer
 * group     only pieces of this one of GROUPS, when somebody asked for it
 * seed      the slate's own id: where nothing is said, it decides
 * before    [{ piece, set }] what was heard before, oldest first: other slates of the person, or the films of the days before.
 *           A piece is none of the last three and a set none of the last two, as long as there is another
 * made      whether made pieces may be had here at all, or those that are there: ids, or pieces as cleanListed gives them. Without it
 *           all music is ours
 * effects   the set somebody chose themselves: it stays, and the piece is one that goes with it
 * last      how many of `before` count for the piece, when it is not three
 */
export function pickSound({ subject = null, group = null, seed = '', before = [], made: may = false, effects = null, last = 3 } = {}) {
  const { id, sets } = rowOf(subject), had = (Array.isArray(before) ? before : []).filter(Boolean), { of } = there(may)
  const piece = fresh(rowOfPieces({ subject, group, seed, made: may, effects }), had.map((one) => one.piece), last)
  if (effects) return { piece, set: effects }
  // the row's own sets, and then those without a note, which are at home everywhere; grief has its one
  const only = of.get(piece).sets, fits = [...new Set([...sets, ...(id === 'grief' ? [] : NO_NOTE)])].filter((set) => !only || only.includes(set))
  return { piece, set: fresh(fits, had.map((one) => one.set), 2) }
}
