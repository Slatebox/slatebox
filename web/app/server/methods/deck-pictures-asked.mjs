// Whether the words of whoever wants a presentation ask for pictures in it. Only then are any searched for or generated, unless
// the operator turned them on for every presentation (pictures/choice.mjs `presentations`). Pure.
//
// Two readers, and code has the last word. The word rule (picture-ask.mjs) reads first, and its NO ("no pictures", "don't go and
// fetch any") always stands. Where the person's own words name pictures at all, the planner that runs anyway is asked one small
// question beside its plan (pictureWishField): do these words want pictures, yes, no or unclear, and which of them say so. Its NO
// always stands too. Its YES counts only when the words it quotes stand word for word in what the person typed, name pictures, and
// say no NO of their own (picturesDecided). Words that name no picture ask nobody anything, and nothing is fetched.
import { pictureWish } from '../../imports/api/common/picture-ask.mjs'
import { withPictures } from '../../imports/api/common/with-pictures.mjs'

const SOME = "(?:(?:me|us|in|a|an|another|one|two|three|some|more|nice|good|better|real)\\s+){1,4}"
const ORDER = new RegExp(`\\b(?:show|give|put|get|place)\\s+${SOME}(?:pictures?|photos?|photographs?|images?)\\b`, 'i')

/** What a person is told when their words speak of pictures and no wish for any could be read in them. */
export const PICTURES_HINT = 'No pictures were added: say "add photos" if you want some.'
/** What a person is told when their words ask for pictures on particular steps and which ones could not be told. */
export const PLACES_HINT = 'I couldn\'t tell which steps you meant for the pictures, so none were added: name them, for example "add a photo to step 3".'
const NAMES_PICTURES = /\b(?:pictures?|photos?|photographs?|photography|images?|pics?|snapshots?|artworks?|illustrations?|illustrated|illustrate|imagery|fotos?|fotografías?|fotografias?|imágenes|imagen|imagens|bilder|bild|immagini)(?=$|[\s.,;:!?)'"])/iu
const NOT_ABOUT_THEM = /\b(?:big|bigger|whole|full|clear|complete|overall)\s+picture\b|\bpicture\s+(?:this|that|yourself|it)\b/gi
/** A word that turns down what follows it ("don't trouble yourself with images"; not "add images so it's not boring"). */
const SAYS_NO = /\b(?:no|not|don'?t|doesn'?t|never|without|nor|skip|avoid|neither|none)\b/i
/** Where a person's words part into what each part says. */
const PARTS = /[.;!?\n]|,|\s+but\s+/
/** The longest stretch of a person's words that the planner is shown. */
const MAX_WISH_WORDS = 600

/** Whether words name pictures at all (not "the big picture"). */
export const namesPictures = (words) => NAMES_PICTURES.test(String(words ?? '').replace(NOT_ABOUT_THEM, ' '))

/** kind: 'change' (words about a presentation that is there), 'brief' or 'subject' (what a new one is made from: a subject may speak
 *  of pictures without wanting any). */
export function deckPicturesAsked(words, { kind = 'change' } = {}) {
  if (!String(words ?? '').trim()) return false
  const { ask, change } = pictureWish(words, { kind })
  if (ask === 'add' || change?.length) return true
  return ask !== 'none' && (withPictures(words) !== '' || (kind !== 'subject' && ORDER.test(words) && !/\b(?:no|not|don['’]?t|never|without)\b/i.test(words)))
}

/** The word rule's own NO: words that turn pictures down, whatever else they say. */
const refused = (words) => pictureWish(words).ask === 'none' || pictureWish(words, { kind: 'brief' }).ask === 'none'

/**
 * The planner's one question about pictures, a field of its plan, or null where the person's words name none (then nobody is
 * asked). words: what the person typed (a refinement, a brief, a topic), never the slate's notes, names or files.
 */
export function pictureWishField(words) {
  // the sentences that name pictures, as typed, wherever they stand in a long brief
  const said = (String(words ?? '').match(/[^.!?\n]+[.!?]*/g) ?? []).filter(namesPictures).map((one) => one.trim()).join(' ').slice(0, MAX_WISH_WORDS)
  if (!namesPictures(said)) return null
  return {
    type: 'object',
    description: `Only about these words the person typed: ${JSON.stringify(said)}. Do they ask for pictures (photos, images) in this presentation?`
      + ' wants: "yes" if they ask for pictures, "no" if they turn them down or want none, "unclear" if they only mention pictures.'
      + ' quote: the words of theirs that say so, copied exactly as they typed them.'
      + ' steps: only where those words put pictures on particular steps or slides, the indexes (from 0) of your segments they mean; -1 for the title card.',
    properties: {
      wants: { type: 'string', enum: ['yes', 'no', 'unclear'] },
      quote: { type: 'string', description: 'The person\'s exact words, copied character for character' },
      steps: { type: 'array', items: { type: 'integer' } },
    },
    required: ['wants'],
  }
}

const plain = (text) => String(text ?? '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * Whether a quoted wish stands as it is in the person's words, names pictures, and turns nothing down: read in the part of their
 * words it stands in (not in the quote alone, which may leave a "don't" out), where a word that says no counts before the pictures.
 */
export function quoteHolds(quote, words) {
  const said = plain(quote), all = plain(words)
  const at = all.indexOf(said)
  if (said.length < 3 || at < 0 || !namesPictures(said)) return false
  const start = Math.max(...[...all.slice(0, at).matchAll(new RegExp(PARTS, 'g'))].map((part) => part.index + part[0].length), 0)
  const next = all.slice(at + said.length).search(PARTS)
  const part = all.slice(start, next < 0 ? all.length : at + said.length + next)
  const before = part.replace(NOT_ABOUT_THEM, (one) => ' '.repeat(one.length)).search(NAMES_PICTURES)
  return !SAYS_NO.test(part.slice(0, before < 0 ? part.length : before)) && !refused(part)
}

const NUMBER = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)'
const NTH = '(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|final|opening|next|\\d+(?:st|nd|rd|th))'
const STEP = '(?:steps?|slides?|pages?)'
const COVER = new RegExp('\\b(?:cover|title\\s+(?:card|slide|page))\\b', 'i')
/** Steps named one by one: "step 4", "slides 2 and 3", "steps 1, 3, 4 and 6" (the numbers), "the third slide". */
const SINGLES = new RegExp(`\\b${STEP}\\s+(${NUMBER}(?:\\s*(?:,|and|&|,\\s*and)\\s*${NUMBER})*)\\b(?!\\s*(?:-|–|to|through|thru|until|onwards?|on\\b|and\\s+(?:on|after|later)))|\\b${NTH}\\s+${STEP}\\b`, 'gi')
/** Steps named as a stretch: "steps 2 to 5", "2-5", "from step 3 onwards", "the first two slides", "the three last steps". */
const STRETCH = new RegExp(`\\b${STEP}\\s+${NUMBER}\\s*(?:-|–|to|through|thru|until)\\s*${NUMBER}\\b|\\b${STEP}\\s+${NUMBER}\\s+(?:onwards?|on\\b|and\\s+(?:on|after|later))|\\bfrom\\s+(?:the\\s+)?(?:${STEP}\\s+${NUMBER}|${NTH}\\s+${STEP})|\\b(?:first|last|final|next)\\s+${NUMBER}\\s+${STEP}|\\b${NUMBER}\\s+(?:first|last|final|next)\\s+${STEP}`, 'i')
/** All of them: no step in particular. */
const EVERY = new RegExp(`\\b(?:every|each|all(?:\\s+the)?|all\\s+of\\s+the)\\s+${STEP}`, 'i')
const WORD_NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 }
const numberOf = (said) => WORD_NUMBERS[said.toLowerCase()] ?? Number.parseInt(said, 10)

/**
 * Which steps the parts of words that speak of pictures mean: null where they name none in particular ("add photos", "every
 * step", "make step 2 shorter. add photos"); else { stretch, singles: the steps named one by one, as numbers where they are, cover }.
 */
export function placesMeant(words) {
  // parts at . ; ! ? and commas, but a comma inside a list of steps ("steps 1, 3, 4 and 6") keeps it whole
  const parts = String(words ?? '').split(/[.;!?\n]|\s+but\s+/i)
    .flatMap((sentence) => sentence.split(',').reduce((list, chunk) => (list.length && new RegExp(`^\\s*(?:and\\s+)?${NUMBER}\\b`, 'i').test(chunk) ? [...list.slice(0, -1), `${list.at(-1)},${chunk}`] : [...list, chunk]), []))
    .filter(namesPictures)
  let stretch = false, cover = false
  const singles = []
  for (const part of parts) {
    if (EVERY.test(part) && !STRETCH.test(part)) continue
    if (STRETCH.test(part)) stretch = true
    if (COVER.test(part)) cover = true
    for (const [said, numbers] of part.replace(STRETCH, ' ').matchAll(SINGLES)) singles.push(...(numbers ? numbers.split(/\s*(?:,\s*and|,|and|&)\s*/i).filter(Boolean).map(numberOf) : [said]))
  }
  return stretch || cover || singles.length ? { stretch, cover, singles } : null
}

/**
 * Where the asked-for pictures go, when the words that ask name particular steps ("I think step 4 needs a photo", "steps 2 to 5"):
 * the planner's segments for them (-1, the title card). Named one by one, never more than the words name; one plain step or the
 * cover alone is placed by code where the planner told none (step 4 → its fourth segment). null: wherever the plan puts them.
 * [] (unplaced): steps were meant and none could be told; nothing new is found, and the person is told so.
 */
function placesOf(answer, words) {
  const meant = placesMeant(words)
  if (!meant) return { places: null }
  const told = Array.isArray(answer?.steps) ? [...new Set(answer.steps.filter((one) => Number.isInteger(one) && one >= -1))] : []
  const { stretch, cover, singles } = meant
  if (told.length) return { places: stretch ? told : told.slice(0, singles.length + (cover ? 1 : 0)) }
  const numbered = singles.filter(Number.isInteger)
  if (!stretch && singles.length === numbered.length && numbered.length + (cover ? 1 : 0) === 1) return { places: cover ? [-1] : [numbered[0] - 1] }
  return { places: [], unplaced: true }
}

/**
 * Whether a presentation's pictures are asked for: words, what the person typed; rule, the word rule's reading of them
 * (deckPicturesAsked); answer, the planner's pictureWish, or null when there was no plan of the model's (then the rule decides).
 * → { asked, hint }: hint, the person is told how to get pictures (only where the wish was unclear, or a quote did not hold).
 */
export function picturesDecided({ words, rule, answer }) {
  if (!namesPictures(words) || refused(words)) return { asked: false, hint: false, places: null }
  const wants = answer && typeof answer === 'object' ? answer.wants : undefined
  if (wants === 'no') return { asked: false, hint: false, places: null }
  const held = wants === 'yes' && quoteHolds(answer.quote, words)
  const asked = held || Boolean(rule)
  // unclear: nothing is searched for, whatever the word rule read; the person is told how to get pictures
  if (wants === 'unclear') return { asked: false, hint: true, places: null, held: false }
  const where = asked ? placesOf(answer, held ? answer.quote : words) : { places: null }
  return { asked, hint: !asked && wants === 'yes', places: where.places, held, ...(where.unplaced && { unplaced: true }) }
}

