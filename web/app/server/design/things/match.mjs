// Which of our drawings a request is about, and how sure that is. A page with a wrong picture is worse than one without: when
// nothing here is sure, the page is one that needs no drawing (ready/choose.mjs). Pure.
//
//   SURE     they name it, and it is what the page is about: "lawn mowing", "bees"
//   LIKELY   their day or their trade has it: a birthday's cake, a plumber's wrench; or the agent picked it and their words don't speak against it
//   NEAR     a word names it in passing: what to bring, what is served, what stands beside the hall
//   NONE     nothing of ours shows it
import { THINGS } from './index.mjs'
import { askedPicture } from '../picture-of.mjs'
import { fold, thingsFor, thingsIn, unwanted } from './pick.mjs'

export const SURE = 3, LIKELY = 2, NEAR = 1, NONE = 0

// what is there besides, by the words before it: "bring a chair", "coffee and donuts after", "at the library"
const BESIDE = /(?:\b(?:bring(?:ing)?|wear(?:ing)?|serv(?:e|ed|ing)|there (?:will be|is|are)|we(?: will|'ll|ll)? have|includes?|including|plus|(?<!\b(?:gluten|dairy|sugar|nut|smoke|for) )free|with|near|next to|behind|beside|across from|in front of|at|by|in|inside|to help|to raise money for|benefits?|for)\s+(?:(?:a|an|the|our|my|your|some|any|new|old|big|little|small|free|local|town|city|school|public)\s+)*)$/i
const WITH = /\b(?:with|for)\s+(?:(?:a|an|the|our|my|your|some|lots of|many|all|new|big|little|small|young|local)\s+)*$/i
const AFTER = /\b(?:afterwards?|provided|served|included|to follow)\b|\bafter\s*$/i
// a time of the day or the year, and a room where things are made, call for nothing by themselves
const MOOD = new Set(['night', 'noche', 'nacht', 'noite', 'nuit', 'summer', 'winter', 'spring', 'autumn', 'verano', 'invierno', 'verao', 'inverno', 'sommer', 'herbst', 'workshop'])
// what the page itself is called says nothing of what is on it
const THE_PAGE = new Set(['newsletter', 'letter', 'mail', 'program', 'letters'])
// whose page it is, when their words name nothing else
const WHOSE = [[/\b(?:parish|church|chapel|congregation|parroquia|iglesia|igreja|paroquia|eglise|paroisse|kirche\w*|gemeinde)\b/, 'church'], [/\b(?:school|elementary|pta|pto|classroom|escuela|colegio|escola|ecole|schule)\b/, 'schoolhouse'], [/\b(?:library|biblioteca|bibliotheque|bibliothek|bucherei)\b/, 'shelf']]
// a day by itself says little: a birthday with pirates is about pirates
const DAY = new Set(['snow', 'birthday', 'party', 'geburtstag', 'cumpleanos', 'aniversario', 'anniversaire', 'fiesta', 'festa', 'fete', 'celebration', 'celebrate', 'congratulations', 'hooray', 'felicidades', 'parabens', 'felicitations', 'gluckwunsch', 'wedding', 'marriage', 'engagement', 'boda', 'casamento', 'mariage', 'hochzeit', 'sale', 'announcement', 'newsletter', 'christmas', 'navidad', 'natal', 'noel', 'weihnachten', 'thanksgiving', 'halloween', 'easter', 'tournament', 'prize', 'awards', 'dinner', 'lunch', 'brunch', 'breakfast', 'desayuno', 'fruhstuck', 'supper', 'potluck', 'buffet', 'school', 'high school', 'elementary school', 'middle school', 'preschool', 'kindergarten', 'summer', 'winter', 'spring', 'autumn', 'night', 'hours', 'save the date', 'donation', 'library', 'costume party', 'baby shower', 'baby', 'newborn'])
const AS_A_PLACE = new Set(['library', 'school', 'high school', 'elementary school', 'middle school', 'church', 'chapel', 'parish', 'house', 'home', 'park', 'playground', 'theater', 'theatre', 'gym', 'stage', 'stable', 'stables', 'fire station', 'dance studio', 'schoolhouse', 'garden'])

// a word that is the name of one of our things and here is part of another: a climbing gym has no dumbbells, and "Er hat" no hat.
// [our thing, what the words say it is, what they would say if it were ours after all]
const ANOTHER = [
  ['dumbbell', /\b(?:climbing|bouldering|jungle|rock|trampoline|gymnastics) gyms?\b/, /\b(?:weights?|fitness|dumbbells?)\b/], ['hat', /\b(?:der|die|das|er|sie|es|und|wir|kita|verein|hat (?:ein\w*|den|das|die|\d)) hat\b|\bhat (?:[\d.,]+|ein\w*|den|das|die|uns|sich)\b/, /\bhats?\b.*\b(?:sale|shop|knit|wear)\b/],
  ['phone', /\b(?:phone (?:screens?|wallpaper|number|background|lock)|(?:on|to|by|for|at) (?:a|my|our|the|your) (?:\w+ )?phones?|phone (?:still )?(?:works|is))\b/, /\bphones? (?:repairs?|cases?|shop|store|sale)\b|\b(?:new|used|old|lost|broken|cracked) phones?\b/], ['tag', /\b(?:der|den|am|jeden|guten|einen|ein) tag\b/, /\bprice tags?\b/],
  ['tire', /\b(?:water|ferris|pottery|steering|color|spinning|potters|big) ?wheels?\b/, /\btires?\b/], ['fork', /\b(?:table|kitchen|butter|pocket|bread|hunting) knives\b|\bknife sharpening\b|\bsharpen\w*\b/, /\bforks?\b/],
]
const isAnother = (key, words) => ANOTHER.some(([own, said, not]) => own === key && said.test(words) && !not.test(words))
// what is there because it is somebody's day: shown where they say so, never on the agent's word alone
const OF_A_FEAST = new Set(['cake', 'balloon', 'balloons', 'confetti', 'champagne', 'partyhat', 'pinata', 'bunting', 'gift', 'fireworks', 'crown'])

/** Everything of ours their words name or call for, the surest first: [{ key, sure, at }]. */
export function candidates(design) {
  const words = String(design.words ?? ''), folded = fold(words), all = []
  const add = (key, sure, at, named = false) => { const had = all.find((one) => one.key === key); if (!had) all.push({ key, sure, at, named }); else if (sure > had.sure) Object.assign(had, { sure, at: Math.min(at, had.at) }) }
  for (const { key, at, word, faint } of thingsIn(words, { asked: true })) {
    if (unwanted(design, key) || THE_PAGE.has(word) || isAnother(key, folded)) continue
    const before = words.slice(0, at).split(/[.;!?\n]/).at(-1), after = words.slice(at + word.length, at + word.length + 28).split(/[.,;!?\n]/)[0]
    // (a form, a room, a gym: where it is held is not what it is about)
    const place = AS_A_PLACE.has(word) && /\b(?:at|in|near|behind|inside|to)\s+(?:\S+\s+){0,3}$/i.test(before)
    const beside = BESIDE.test(before) && !WITH.test(before)
    add(key, place || MOOD.has(word) ? 0.5 : beside || AFTER.test(after) ? NEAR : faint || DAY.has(word) ? 1.5 : SURE, at, THINGS[key].names.slice(0, 3).some((name) => fold(name) === word))
  }
  // (their day and their trade: the first thing of each is its plainest)
  const called = thingsFor(design), plain = fold(words)
  called.forEach((key, i) => { if (isAnother(key, folded)) return; const had = all.find((one) => one.key === key); if (!had) all.push({ key, sure: LIKELY, at: 1000 + i }); else if (had.sure === 1.5) Object.assign(had, { sure: LIKELY, at: 1000 + i }) })
  // (an envelope for "newsletter" is the page again)
  if (/\b(?:newsletter|letter|mail)\b/.test(plain)) { const at = all.findIndex(({ key, sure }) => key === 'envelope' && sure === LIKELY); if (at >= 0 && !/\benvelopes?\b/.test(plain)) all.splice(at, 1) }
  const own = all.some(({ sure }) => sure >= LIKELY) ? null : WHOSE.find(([said]) => said.test(plain))?.[1]
  if (own) add(own, LIKELY, 0)
  // ("lost cat, an orange tabby": the word that says which one it is stands before the word for all of them)
  const which = all.find(({ key }) => key === 'stripedcat'), cat = all.find(({ key }) => key === 'cat')
  if (which && cat) Object.assign(which, { at: Math.min(which.at, cat.at) - 1, sure: Math.max(which.sure, cat.sure) })
  return all.sort((a, b) => b.sure - a.sure || a.at - b.at)
}

/** → { thing, sure }: the drawing for this request, or null. picked: the agent's own, by its name; it knows what a word means here. */
export function matchOf(design, picked = null) {
  // (a picture of something, asked for in so many words, is of that and of nothing else)
  const asked = askedPicture(design)
  if (asked) return asked.thing ? { thing: asked.thing, sure: SURE } : { thing: null, sure: NONE }
  const all = candidates(design), best = all[0] ?? null, plainCat = picked === 'cat' && all.some(({ key, sure }) => key === 'stripedcat' && sure >= SURE), own = plainCat ? 'stripedcat' : picked && THINGS[picked] && !unwanted(design, picked) && !isAnother(picked, fold(design.words)) && !(OF_A_FEAST.has(picked) && !all.some(({ key }) => key === picked)) ? picked : null
  if (own) {
    const known = all.find(({ key }) => key === own)
    // (what they named stands before what the agent thinks of, unless it is one of the things they named)
    if (known) return { thing: own, sure: Math.max(known.sure, LIKELY) }
    // (a word of theirs that only calls a drawing to mind, "eggs" a frying pan, does not outweigh the agent; the thing's own name does)
    if (!best || best.sure < SURE || !best.named) return { thing: own, sure: LIKELY }
  }
  return best && best.sure >= NEAR ? { thing: best.key, sure: best.sure } : { thing: null, sure: NONE }
}
export { fold }
