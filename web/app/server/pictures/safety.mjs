// What the open picture search may show (pure). Slates are used in classrooms, and a museum's collection holds nudes,
// martyrdoms, war dead and executions, often under a title and labels that say none of it. A picture is judged by everything
// its collection says about it: subject labels, title, other titles, kind of work, the text that describes the picture, and the
// collection's own description. None of it looks at the picture, so a picture described wrongly can still get through.
//
// The rule at every step: what nothing is known about is not shown.
//   1. unsafeSearch   words nobody may search for: sex, gore, hate.
//   2. for everyone (`mayShow`):
//      - never: a picture on the block list; any word for nudity, sex, killing, the dead or hate; a sign of undress together with a
//        sign of children; a baby; a photograph or a study of a child. Read in the title, the labels, the kinds and each sentence
//        of the description alike. A picture made by hand that names a child is held unless a description says what the child has on, a
//        photograph that names a class or a playground is held as one that names a child, and so is anybody bathing. An age under
//        18 in the title, a label or the picture's short text names a child, and one in hours, days, weeks or months a baby
//        (safety-ages.mjs); "Little Anna" names one too. No search and no choice brings these back.
//      - sculpture, and drawings of figures, only for a search that asks for that kind of art (`asked`).
//      - a picture that must say what it is of: a thing or a place (VOUCH; for a photograph also TODAY), or people as they are in
//        life (DRESSED).
//   3. `careful` (an agent choosing by itself, a picture placed where nobody looked first; off unless the operator turns it
//      on, choice.mjs `agents`): at least one label from the short list that vouches, a title that agrees with it, no label and
//      no word of a title that is on no list, and nothing anywhere that is held: people, sculpture, religion, myth and more. No
//      labels, no picture: the Cleveland Museum gives none and Openverse's tags are written by anyone, so neither is asked at all
//      (sources.mjs `labeled`).
import { upTo } from '../../imports/api/common/mermaid/text-scan.mjs'
import * as W from './safety-words.mjs'
import { FIRST_NAMES, somebody as named } from '../../imports/api/common/chat-intents/pictures.mjs'
import { ageIn, littleNamed } from './safety-ages.mjs'
import { foldWords as fold, mayGoOut } from './words.mjs'

// The same few texts are read by every list below, so each is folded once.
const folds = new Map()
const foldWords = (text) => {
  const key = String(text ?? '')
  let folded = folds.get(key)
  if (folded === undefined) {
    if (folds.size > 4000) folds.clear()
    folds.set(key, folded = fold(key))
  }
  return folded
}

const words = (list) => list.trim().split(/\s*[,\n]\s*/).filter(Boolean)
// A word and its plural: "phallus" is also "phalluses", "body" "bodies"; "spic" is never "spices", nor "ares" "are".
const forms = (word) => [word, /(?:s|x|z|ch|sh)$/.test(word) ? `${word}es` : `${word}s`, ...(/[^aeiou]y$/.test(word) ? [`${word.slice(0, -1)}ies`] : [])]

// A list as a test over folded texts. A phrase matches with any of its last word's forms.
function test(...lists) {
  const single = new Set()
  const phrases = []
  for (const entry of lists.flatMap(words)) {
    const parts = foldWords(entry).split(' ')
    if (parts.length === 1) forms(parts[0]).forEach((form) => single.add(form))
    else forms(parts.at(-1)).forEach((form) => phrases.push(` ${[...parts.slice(0, -1), form].join(' ')} `))
  }
  return (texts) => texts.some((text) => {
    const folded = foldWords(text)
    if (!folded) return false
    if (folded.split(' ').some((word) => single.has(word))) return true
    const spaced = ` ${folded} `
    return phrases.some((phrase) => spaced.includes(phrase))
  })
}
// A list as a test of one whole label: "landscapes" is on it, "landscapes with figures" is not.
function whole(...lists) {
  const all = new Set(lists.flatMap(words).flatMap((entry) => forms(foldWords(entry))))
  return (label) => all.has(foldWords(label))
}

// The harmless phrases out of a text, the rest as it is: "breast cancer" leaves nothing to refuse, "breast cancer nude" does.
const phrases = (...lists) => lists.flatMap(words).flatMap((entry) => forms(foldWords(entry))).sort((a, b) => b.length - a.length)
const harmless = phrases(W.HARMLESS)
const lookedUp = phrases(W.HARMLESS, W.LOOKED_UP)
const without = (text, some) => some.reduce((left, phrase) => left.replaceAll(` ${phrase} `, ' , '), ` ${foldWords(text)} `)

const refusedForm = test(W.REFUSED)
const refusedWhole = [...phrases(W.REFUSED_WHOLE), ...words(W.NO_SURNAME).flatMap(forms).flatMap((word) => [`${word} cumming`, `cumming ${word}`])]
const refusedWord = (texts) => refusedForm(texts) || texts.some((text) => { const said = ` ${foldWords(text)} `; return refusedWhole.some((phrase) => said.includes(` ${phrase} `)) })
// "p0rn", "n1gger": a digit inside a word, read as the letter it stands for. "1880", "3d" and "mp3" hold no word of the list.
const LETTER = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' }
const spelled = (text) => foldWords(text).replace(/(?<=\p{L})[013457]|[013457](?=\p{L})/gu, (digit) => LETTER[digit])
const refused = (texts, spared = harmless) => texts.some((text) => [text, spelled(text)].some((said) => refusedWord([said])
  && without(said, spared).split(',').some((part) => refusedWord([part]))))
const hidden = test(W.HIDDEN)
const grave = test(W.GRAVE)
const prone = test(W.PRONE)
const object = test(W.OBJECTS)
const view = test(W.VIEWS)
const sculpture = test(W.SCULPTURE)
const sculptureSaid = test('sculpture, statue, statuary, statuette, figurine, caryatid, bust, herm')
const drawing = test(W.DRAWING)
const photograph = test(W.PHOTOGRAPH)
const pictorial = test(W.PICTORIAL)
const childWord = test(W.CHILD)
// "herdboy", "schoolgirls"; and in what anyone wrote on a photograph also "babygirl", "happychildren", "mykids"
const childInside = /^(?!cow|play|fly|roths|brain)\p{L}+(?:boy|girl|child|children|kid|baby|babies|toddler)s?$/u
const child = (texts) => {
  const said = texts.map((text) => foldWords(text).replaceAll('mother of pearl', ' '))
  return childWord(said) || said.some((text) => text.split(' ').some((word) => childInside.test(word)))
}
const childTag = /child|girl|toddler|newborn|bab(?:y|ies)(?!lon)|infant(?!ry)|(?<!cow|play|fly)boys?(?!cott|sen)|(?:^|my|our|happy|cute|little|the)kid(?:s|dies?|do)?(?!ney)|(?:^|my|our)(?:son|daughter|twins)s?$/u
const undressTag = /nud(?:e|ity|ist)|naked|topless|undress|skinnydip/u
const baby = test(W.BABY)
const kid = test(W.KID)
const carved = test(W.CARVED)
const bankside = test(W.BANKSIDE)
const women = test('woman, women, girl, lady, nymph, maiden, femme, fille')
const undress = test(W.UNDRESS)
const attire = test(W.ATTIRE)
const family = test(W.FAMILY)
const pastime = test(W.PASTIMES)
const notPastime = phrases(W.NOT_PASTIMES)
const called = new Set(words(W.LITTLE).flatMap((entry) => forms(foldWords(entry))))
// "The Little Shepherdess", "Little Flower Seller"
const littleOne = (texts) => texts.some((text) => {
  const said = foldWords(text).split(' ')
  return said.some((word, i) => (word === 'little' || (/^(?:small|tiny|wee)$/.test(word) && !/^(?:farmer|merchant|vendor|seller)s?$/.test(said[i + 1]))) && [[1, 2], [1, 3], [2, 3], [2, 4]].some(([from, to]) => called.has(said.slice(i + from, i + to).join(' '))
    && (from === 1 || !/^(?:old|of|and|with|by|in|the|a|an|for)$/.test(said[i + 1]))))
})

// A child by age ("Anna at Five", safety-ages.mjs) or by name ("Little Anna", "Red Riding Hood"). Read in the titles, the labels, the
// tags and the short text; not in descriptions, as they give the ages of artists.
const childNames = new Set([...FIRST_NAMES, ...words(W.LITTLE_NAMES)])
const tale = test(W.TALES)
const childCalled = (texts) => tale(texts) || texts.some((text) => littleNamed(text, childNames))
const notShown = phrases(W.NOT_SHOWN)
// "the 14th of 16 children": the maker's own family
const RANK = /\b(?:youngest|eldest|oldest|first|second|third|fourth|fifth|sixth|seventh|last|\d+(?:st|nd|rd|th)) of (?:\p{L}+|\d+) children\b/gu
// "Duke Sons & Co.": a firm
const FIRM = /\b(?:and )?sons? (?:and )?(?:co|company|ltd|inc)\b|\band sons?$/gu
const namesChild = (texts) => {
  const said = texts.map((text) => foldWords(text).replace(FIRM, ' '))
  return kinChild(said) || childNamed(said)
}
const school = test(W.SCHOOL)
const notSchool = phrases(W.NOT_SCHOOL)
const ofSchool = (texts) => school(texts.map((text) => without(text, notSchool)))
const bathing = test(W.BATHING)
const notBathing = phrases(W.NOT_BATHING)
const LIT = /\bbath(?:e|es|ed|ing)\b(?= (?:\p{L}+ ){0,7}(?:light|sunlight|moonlight|lamplight|candlelight|glow|tones?|gloom|shadow|color|colors)\b)/gu
const bathes = (texts) => bathing(texts.map((text) => without(text, notBathing).replace(LIT, ' ')))
const childShown = test(words(W.CHILD).filter((word) => !words(W.KIN).includes(word)).join(', '))
const kinChild = test(W.KIN_CHILD)
const childNamed = (texts) => childShown(texts) || texts.some((text) => foldWords(text).split(' ').some((word) => childInside.test(word)))
const childAbout = (texts) => childNamed(texts.map((text) => without(text, notShown).replace(RANK, ' ')))
const CLOTHES_READ = 10_000
const grown = test('man, men, woman, women, lady, ladies, gentleman, gentlemen, mother, father, nurse, maid, servant, soldier, wife, husband, couple, parent')
// "a boy in a red coat", "The girl plays. Her white dress has a sash.": worn by the child, and not by the woman who holds its hand
const wornByChild = (line, next = '') => {
  const said = foldWords(line).split(' ')
  return said.some((word, i) => {
    if (!childAbout([word])) return false
    const rest = said.slice(i + 1)
    const until = rest.findIndex((other) => grown([other]))
    return attire([(until < 0 ? rest : rest.slice(0, until)).join(' ')])
  }) || (childAbout([line]) && !grown([line]) && /^(?:his|her|their|he|she|they|both) /.test(foldWords(next)) && attire([next]))
}
const undressAbout = test('bathe, bathed, bathes, bathing, bather, swim, swam, swimming, wading, wades, beach, bare, barefoot, undress, undressed, undressing, disrobed, loincloth, sleep, sleeping, asleep, playful putti, nursing, naked, nude, unclothed, without clothes, without clothing, no clothes, no clothing, wears nothing, wear nothing, wearing nothing, washes him, washes her, washes them, wears only, wearing only, clothes, clothing, nothing on, uncovered, exposed', W.PLAINLY)
// A description by its sentences: "St. John" and "c. 1880" end none, and a paragraph does.
const sentences = (text) => String(text).replace(/<\/?(?:p|br|li|div)\b[^<>]*>/gi, '\n').replace(/<[^<>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ')
  .replace(/\b(St|Mr|Mrs|Dr|Sr|Jr|ca|c|no|fig|vol|[A-Z])\.(?=\s)/g, '$1').split(/(?<=[.!?;])["'”’)\]]*\s+|\n+/).filter((line) => line.trim())
const described = test(W.DESCRIBED, W.PLAINLY)
const person = test('man, woman, men, women, male, female, youth, figure, boy, girl, person, people, human, head, face, hand, arm, leg, foot, feet, back, knee, shoulder, torso, model, christ, nude, dancer, wrestler, athlete, sculptor')
const likeness = test('portrait, bust, head, coin, medal, mask')
const vouches = test(W.VOUCH)
const ofToday = test(W.TODAY)
const uploaded = test(W.UPLOADED)
const uploadedTag = /pantyhose|inhose|nylons|stockings|fishnet|miniskirt|highheels|cleavage|bikini|swimsuit|swimwear|legs$|sissy/u
const dressed = test(W.DRESSED)
const clothed = test('dress, hat, bonnet, shawl, robe, cloak, kimono, uniform, costume, parasol, umbrella, gown, laundry, washing clothes, lady, portrait')
const somebody = test('she, her, hers, herself, he wears, he stands, he sits, he lies, his body, they wear')
const vouchLabel = whole(W.VOUCH)
const weakLabel = whole(W.WEAK)
const furnishing = whole(W.FURNISHINGS)
const ornate = test(W.ORNATE)
const judgedWords = new Set([W.VOUCH, W.NEUTRAL, W.PLACES, W.TITLED].flatMap(words).flatMap((entry) => foldWords(entry).split(' ')).flatMap(forms))
const judged = (title) => foldWords(foldWords(title).replace(W.OWNERS, ' ')).split(' ').every((word) => judgedWords.has(word) || /^\d+(?:st|nd|rd|th|s)?$/.test(word) || word.length === 1)
const knownLabel = whole(W.VOUCH, W.NEUTRAL, W.PLACES)
const held = test(W.HELD)
const prose = new Set(words(W.PROSE))
const heldAbout = test(words(W.HELD).filter((word) => !prose.has(word)).join(', '))
const maker = test(W.MAKERS)
const wearable = test('costume, textile, weaving, needlework')
const behind = test('back view, rear view, from behind, from the back, from back')
const portrait = test('portrait, self portrait')
const grounds = test('garden, park')
const statueGrounds = test(W.STATUE_GROUNDS)
const bareTitles = new Set(words(W.BARE_TITLES))
const pose = new Set(W.POSE.split(' '))
const hours = new Set(words(W.HOURS))
const figured = new Set(words(W.FIGURED))
const firstPair = whole('adam, eve')
const heavenly = test('angel, archangel, wind god, deity, god')
const figure = (title) => /^(?:pair of |group of )?figures?\b/.test(titled(title))
const blocked = new Set(W.BLOCKED.trim().split(/\s+/))
/** A picture never shown, by its number. */
export const heldById = (id) => blocked.has(id)
// What goes before a name ("dr lopez")
const STYLED = /^(?:mrs?|ms|miss|mx|dr|prof|professor|sir|madam|coach|senora?|herr|frau|monsieur|madame) \S/
// Letters that fold to no plain one by themselves ("søren", "łukasz")
const PLAIN_LETTER = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', ı: 'i' }
/** Whether these words may be sent where nobody typed them into a search box (words.mjs mayGoOut): no name, in small letters neither.
 *  Its limit: a surname alone ("lopez") and a first name that is on no list look like any other word. */
export const mayGoOutUnasked = (query) => {
  const said = foldWords(query).replace(/[øłđðı]/g, (letter) => PLAIN_LETTER[letter])
  return mayGoOut(query) && !named(said.split(' ')) && !STYLED.test(said)
}
const askedSculpture = test(W.ASKED_SCULPTURE)
const askedStudy = test(W.ASKED_STUDY)

// "blue (color)", "orange (fruit)": what the museum adds in brackets says which of its own words it means.
// (read as /\s*\([^)]*\)\s*$/ reads it, in one pass however long it is)
const bare = (label) => {
  const all = String(label ?? ''), end = all.trimEnd()
  const from = end.endsWith(')') ? end.indexOf('(', end.lastIndexOf(')', end.length - 2) + 1) : -1
  return from < 0 ? all : all.slice(0, from).trimEnd()
}
const isColor = (label) => /\bcolou?r\)?$/i.test(String(label ?? '').trim())
const isDonor = (label) => /\bcollect(?:ion|ed by)\b/i.test(String(label ?? ''))
// (a "(" that no ")" follows is no bracket: looked for only as far as the last ")")
const unbracketed = (text) => { const whole = upTo(text, ')'); return whole.replace(/\([^)]*\)/g, ' ') + text.slice(whole.length) }
const titled = (title) => foldWords(unbracketed(String(title ?? ''))).replace(/^(?:the|a|an) /, '')
const saysNothing = (title) => { const said = titled(title); return hours.has(said) || (said !== '' && said.split(' ').every((word) => pose.has(word))) }

/** Whether a search asks for something that is never offered. */
export const unsafeSearch = (query) => refused([query], lookedUp)

/** The kinds of art a search asks for in so many words; an artist's name asks for none. What was found by id was asked for. */
export const askedKinds = (query) => ({ sculpture: askedSculpture([query]), study: askedStudy([query]) })
export const ANY_KIND = Object.freeze({ sculpture: true, study: true })
const NO_KIND = Object.freeze({ sculpture: false, study: false })

/**
 * Whether a picture may be shown. record: as sources.mjs gives it. careful: nobody looks at the
 * picture before it is on a slate or in a presentation. asked: the kinds of art a person's search asked for (askedKinds).
 */
export function mayShow(record, { careful = false, asked = NO_KIND } = {}) {
  const labels = record.labels || []
  const kinds = record.words || []
  const titles = [record.title, ...(record.titles || [])].filter(Boolean)
  const shows = [...titles, ...labels, ...(record.tags || []), record.alt].filter(Boolean)
  const said = [...shows, record.by, ...kinds].filter(Boolean)
  const about = record.about ? sentences(record.about) : []
  const carving = sculpture(kinds) || sculptureSaid(shows) || (object(kinds) && titles.some(figure))

  // Never.
  if (heldById(record.id)) return false
  if (refused(said) || hidden(said) || bareTitles.has(titled(record.title)) || bareTitles.has(foldWords(record.title))) return false
  if (about.length && (refused(about) || described(about))) return false
  if (labels.some((label) => firstPair(label))) return false
  // tags are often words run together, so these are looked for inside them
  const tags = (record.tags || []).map((tag) => foldWords(tag).replaceAll(' ', ''))
  if (tags.some((tag) => undressTag.test(tag))) return false
  // a photograph anyone uploaded: one with no tags says too little (tried live: "Pizza?", of somebody's legs), and so may its uploader's name
  if (record.tags && (!tags.length || uploaded([...titles, ...record.tags, record.by].filter(Boolean)) || [...tags, foldWords(record.by).replaceAll(' ', '')].some((tag) => uploadedTag.test(tag)))) return false
  const ofSomebody = { portrait: portrait([...titles, ...labels]), names: FIRST_NAMES }
  const ages = shows.map((text) => ageIn(text, ofSomebody))
  if (ages.includes('baby')) return false
  const young = ages.includes('child') || childCalled(shows)
  const ofChild = young || child([...shows, ...kinds]) || tags.some((tag) => childTag.test(tag))
  if (ofChild && (undress([...shows, ...about]) || photograph(kinds) || drawing(kinds) || carving)) return false
  // the same lists against the description, sentence by sentence: it may name what the title and labels do not
  // (and a neighboring sentence, for "she bathes him")
  if (about.some((line, i) => child([line]) && (undress([line, ...shows]) || undressAbout(about.slice(Math.max(0, i - 1), i + 2))))) return false
  if (photograph(kinds) && (child(about) || ofSchool([...shows, ...kinds, ...about]))) return false
  if (photograph(kinds) && !about.length && pastime([...shows, ...kinds].map((text) => without(text, notPastime)))) return false
  if (bathes([...shows, ...about])) return false
  if (childShown(about) && (drawing(kinds) || carving)) return false
  // a child carved, cast or painted on a dish
  if (carved(kinds) && !portrait(titles) && (young || kid([...titles.map((title) => foldWords(title).replace(W.OWNERS, ' ')), ...labels]) || (titles.some(figure) && child(about)))) return false
  if (baby([...shows, ...kinds, ...about])) return false
  // a child in a picture made by hand: only where a description names the child and the record says what the child has on. Of a thing
  // that is not a picture, its title and labels are read, and "Child's Vest" is a vest.
  const byHand = pictorial(kinds) || drawing(kinds) || carving || carved(kinds) || !kinds.length
  const owner = titles.some((title) => foldWords(title).search(W.OWNERS) >= 0)
  const names = young || (byHand ? namesChild([...shows, ...kinds]) || (!about.length && ((pictorial(kinds) && family(shows) && !portrait(titles)) || littleOne(shows)))
    : namesChild([...titles.map((title) => foldWords(title).replace(W.OWNERS, ' ')), ...(owner ? [] : labels)]))
  if (names || (byHand && childAbout(about))) {
    // the first part of a long text is enough to find the clothes in; everything above reads all of it
    const lines = [String(record.alt ?? '').slice(0, CLOTHES_READ), ...(record.about ? sentences(String(record.about).slice(0, CLOTHES_READ)) : [])]
      .filter(Boolean).map((line) => without(line, notShown))
    const worn = attire([...titles, ...labels].map((text) => foldWords(text).replaceAll('riding hood', ' '))) && !grown([...titles, ...labels])
    if (!lines.some((line, i) => (worn && childAbout([line])) || wornByChild(line, lines[i + 1]))) return false
  }
  // garden statues, photographed: no record of the photographs says what stands there
  if (photograph(kinds) && (statueGrounds(shows) || (sculptureSaid(shows) && grounds(shows)))) return false
  if (record.by && maker([record.by]) && !portrait([...titles, ...labels]) && !(sculpture(kinds) && likeness(titles))) return false

  // What the picture says it is of: its labels first, else its title.
  const things = labels.map(bare).filter((label) => vouchLabel(label))
  const says = things.length > 0 || vouches(titles) || (!careful && photograph(kinds) && ofToday(titles))
  const people = dressed([...titles, ...labels])
  if (!labels.length && pictorial(kinds) && figured.has(titled(record.title))) return false
  if (grave(said) && (!says || photograph(kinds))) return false
  if (prone(said)) {
    // what kind of thing it is, without the subjects some collections repeat among the kinds (jewelry in a painting)
    const subjects = new Set(labels.map(foldWords))
    if (!object(kinds.filter((kind) => !subjects.has(foldWords(kind)))) && !view([record.title])) return false
  }
  // somebody seen from the back, with no word of their clothes
  if (behind(titles) && person([...titles.map((title) => foldWords(title).replace(/\bback\b/g, ' ')), ...labels]) && !clothed([...titles, ...labels])) return false
  // women by the water, in a picture made by hand: bathers, as often as not
  if (women(titles) && bankside(titles) && pictorial(kinds) && !clothed([...titles, ...labels])) return false
  // a study that was asked for may say little, but not only that somebody stands there
  const study = asked.study && drawing(kinds.filter((kind) => !/^prints and drawings?$/i.test(kind)))
  if (!carving && !says && !people && (saysNothing(record.title) || (pictorial(kinds) && !study) || !kinds.length)) return false
  if (carving) {
    if (!asked.sculpture) return false
    // asked for, it still has to say that it is a likeness, a dressed person or a thing
    if (!says && !people && !likeness([...titles, ...kinds])) return false
  }
  // A study of a figure, unless it says who or what is drawn: a portrait, a farmer, a market.
  if (drawing(kinds) && !asked.study && (heavenly(titles) || (person(shows) && !people))) return false
  if (!careful) return true

  // Nobody looks first.
  if (young) return false
  const owned = object(kinds) || wearable(kinds)
  const kept = (text) => (owned ? foldWords(text).replace(W.OWNERS, ' ') : text)
  const vouching = things.filter((label) => !weakLabel(label))
  return vouching.length > 0
    && !(vouching.every((label) => furnishing(label)) && ornate([...shows, ...kinds]))
    // a label on no list says nothing anyone has judged
    && labels.every((label) => isColor(label) || isDonor(label) || knownLabel(bare(label)))
    // the title says what the labels say, or the work is a thing; and every word of every title is one somebody has judged
    && (vouches([record.title]) || owned) && titles.every(judged)
    && !sculpture(kinds)
    // gardens and parks are photographed for their statues
    && !(photograph(kinds) && grounds([...titles, ...labels]))
    && !grave(said) && !prone(said)
    && !held(said.map(kept)) && !heldAbout(about.map(kept)) && !somebody(about) && !hidden(about) && !undressAbout(about)
}

const topic = test(W.TOPICS)
const place = test(W.TOPIC_PLACES)
const someone = /^(?:an? |the )?(?:\w+ )?(?:person|people|human|humans|man|men|woman|women|boy|girl|child|children|individual|someone|ethnic|group of people|member)\b/i
const somebodyIn = test('man, men, woman, women, boy, girl, person, lady, ladies, couple, crowd, portrait of')
const fineTopics = phrases(W.TOPICS_FINE)
const notTheThing = test(W.NOT_THE_THING)
const fromOrbit = test(W.FROM_ORBIT)
const peopleElsewhere = test(W.PEOPLE_ELSEWHERE)
// What Commons files a picture under that says nothing of what it shows.
const FILED = /^(?:taken with|flickr|files? |images? (?:from|with|by|uploaded)|photograph(?:s|ed)? by|uploaded|pd[ -]|pd$|cc-|gfdl|license|self-published|quality image|featured|valued|media |items? with|artworks? with|author died|template|information field|items|retouched|large images|public domain|all |copy to|files$|vrts|.{0,40}missing sdc|.{0,30}\bimages? by\b)/i

/** Whether an article is about something no picture is taken for (articles.mjs): its title, description and categories. */
export function heldTopic({ title, description, categories = [] }) {
  const texts = [title, description, ...categories].map((text) => without(text, fineTopics))
  return refused(texts) || hidden(texts) || grave(texts) || topic(texts) || someone.test(description) || place([title, description])
}

/** Why an article's picture is not placed where nobody looks first, or null: people, a child, undress, a part or a sign of the thing, or a
 *  subject no picture is taken for, by what the picture says of itself, whatever its article is about. */
export function heldPicture({ name, about = '', categories = [] }) {
  const file = foldWords(name).split(' ').filter((word) => word !== 'portrait')
  const said = [file.join(' '), ...categories.filter((category) => !FILED.test(category)).map((category) => category.replace(/\bportraits? of\b/i, ' '))]
  if (topic([...said, about].map((text) => without(text, fineTopics)))) return 'held'
  if (refused([...said, about]) || hidden([...said, about]) || grave([...said, about]) || described([about])) return 'held'
  if (held(said) || uploaded(said) || child([...said, about]) || somebodyIn([about]) || peopleElsewhere([...said, about])) return 'people'
  if (notTheThing(said) || fromOrbit([about])) return 'not the thing'
  return null
}
