// Pictures in a presentation only when words plainly ask for them (picture-ask.mjs, deck-pictures-asked.mjs). Since a presentation
// nobody asked pictures for gets none at all, a wish that isn't heard is as wrong as one heard where there was none.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pictureWish } from '../web/app/imports/api/common/picture-ask.mjs'
import { deckPicturesAsked, pictureWishField, picturesDecided, placesMeant, quoteHolds } from '../web/app/server/methods/deck-pictures-asked.mjs'
import { PICTURE_SENTENCES } from './fixtures/picture-sentences.mjs'

const decided = (given) => { const { held, ...rest } = picturesDecided(given); return rest }

test('sixty sentences, half asking and half not, in changes and in briefs: every one read as meant', () => {
  const wrong = PICTURE_SENTENCES.filter(([words, kind, asks]) => deckPicturesAsked(words, { kind }) !== asks)
  assert.deepEqual(wrong, [])
})

test('fetching, grabbing or pulling in pictures asks for them, as finding does; "me" and "us" are no obstacle', () => {
  for (const words of ['fetch other pictures', 'please fetch new pictures', 'find other pictures', 'grab some photos of the harbor', 'can you fetch images of a river', 'pull in some photos of the coast', 'fetch me some photos', 'get us a picture of the harbor'])
    assert.equal(pictureWish(words).ask, 'add', words)
  assert.equal(pictureWish('fetch other pictures').all, true)
  for (const words of ['fetch photos of a river', 'pull in photos of the coast']) assert.equal(deckPicturesAsked(words, { kind: 'brief' }), true, words)
})

test('not fetching them asks for none, also after "go and" or "try and"', () => {
  for (const words of ["don't fetch any pictures", 'please do not grab images', "don't pull in any photos", "don't go and fetch new pictures", "don't try and fetch images", 'never go and get pictures']) {
    assert.equal(pictureWish(words).ask, 'none', words)
    assert.equal(deckPicturesAsked(words), false, words)
  }
  // (a wish after the "go and" of another clause still asks)
  for (const words of ["don't change the words and fetch new pictures", 'try and grab some photos']) assert.equal(deckPicturesAsked(words), true, words)
})

test('the planner is asked about pictures only where the person\'s words name some', () => {
  for (const words of ['make it bolder', 'the big picture is unclear', '']) assert.equal(pictureWishField(words), null, words)
  const field = pictureWishField('I think step 2 needs a shot of the bridge, pictures maybe')
  assert.deepEqual(field.properties.wants.enum, ['yes', 'no', 'unclear'])
  assert.match(field.description, /step 2 needs a shot of the bridge/)
})

test('code decides: the planner may point at the words that ask, and its NO and the word rule\'s NO always stand', () => {
  const words = 'I think step 2 would love some pictures of the bridge'
  // a quote that stands in the person's words, names pictures and turns nothing down: asked
  assert.deepEqual(decided({ words, rule: false, answer: { wants: 'yes', quote: 'would love some pictures of the bridge' } }), { asked: true, hint: false, places: null })
  // a quote that isn't theirs, names no picture, or says no: not taken; the rule decides, and the person is told how to get some
  for (const quote of ['add pictures of the bridge', 'of the bridge', 'not pictures', '', undefined])
    assert.deepEqual(decided({ words, rule: false, answer: { wants: 'yes', quote } }), { asked: false, hint: true, places: null }, String(quote))
  assert.deepEqual(decided({ words, rule: false, answer: { wants: 'unclear' } }), { asked: false, hint: true, places: null })
  // the planner's NO wins over the rule's yes; the rule's NO wins over the planner's yes
  assert.deepEqual(decided({ words: 'add photos, or don\'t trouble yourself with photos', rule: true, answer: { wants: 'no' } }), { asked: false, hint: false, places: null })
  const no = "don't go and fetch new pictures"
  assert.deepEqual(decided({ words: no, rule: false, answer: { wants: 'yes', quote: 'fetch new pictures' } }), { asked: false, hint: false, places: null })
  // no answer (no plan of the model's, or the field left out): the word rule, as before, and no line
  assert.deepEqual(decided({ words: 'add photos', rule: true, answer: null }), { asked: true, hint: false, places: null })
  assert.deepEqual(decided({ words: 'I like the pictures', rule: false, answer: null }), { asked: false, hint: false, places: null })
  // words that name no picture: nothing, whatever an answer says
  assert.deepEqual(decided({ words: 'make it bolder', rule: false, answer: { wants: 'yes', quote: 'make it bolder' } }), { asked: false, hint: false, places: null })
  // the quote is matched as typed, curly quotes and spaces aside
  assert.equal(quoteHolds('I’d  love photos', "I'd love photos of the coast"), true)
})

test('a wish for particular steps places its pictures there, never on more steps than its words name', () => {
  for (const [words, singles] of [['I think step 4 needs a photo', [4]], ['photos on slides 2 and 3', [2, 3]], ['the 3rd slide needs an image', ['3rd slide']]])
    assert.deepEqual(placesMeant(words)?.singles, singles, words)
  for (const words of ['add photos', 'make step two shorter, add photos', 'add photos to every slide']) assert.equal(placesMeant(words), null, words)
  const words = 'I think step 4 needs a photo'
  const quote = 'step 4 needs a photo'
  assert.deepEqual(decided({ words, rule: false, answer: { wants: 'yes', quote, steps: [3] } }).places, [3])
  assert.deepEqual(decided({ words, rule: false, answer: { wants: 'yes', quote, steps: [3, 4, -1] } }).places, [3])
  assert.deepEqual(decided({ words, rule: false, answer: { wants: 'yes', quote } }).places, [3], 'one plain step and none told: code places it')
  assert.equal(picturesDecided({ words: 'add photos', rule: true, answer: { wants: 'yes', quote: 'add photos', steps: [1] } }).places, null, 'no step named: wherever the plan puts them')
  assert.equal(picturesDecided({ words, rule: false, answer: { wants: 'no', steps: [3] } }).places, null)
})

test('a quote is read in the part of the person\'s words it stands in: a no before the pictures stops it, one after does not', () => {
  assert.equal(quoteHolds('add a few images', "Add a few images so it's not boring"), true)
  assert.equal(quoteHolds('images', "don't trouble yourself with images"), false, 'a bare word quoted out of a no')
  assert.equal(quoteHolds('add photos', "I don't know, maybe add photos"), true)
  assert.equal(quoteHolds('photos', 'No photos, just icons'), false)
  assert.notEqual(pictureWishField('add a pic of the harbor'), null, 'one pic')
  for (const word of ['photography', 'artwork', 'a snapshot']) assert.notEqual(pictureWishField(`more ${word} please`), null, word)
  assert.match(pictureWishField(`${'The bay at dawn and the boats. '.repeat(30)}Please add photos of the bay.`)?.description ?? '', /Please add photos of the bay/, 'the sentences that name pictures, wherever they stand')
  assert.deepEqual(decided({ words: 'add photos, I guess', rule: true, answer: { wants: 'unclear' } }), { asked: false, hint: true, places: null }, 'unclear: never searched')
})

test('ranges and lists of steps keep every step the planner names; one plain step or the cover is placed by code; nothing placed is said', () => {
  const yes = (words, steps) => picturesDecided({ words, rule: false, answer: { wants: 'yes', quote: words, ...(steps && { steps }) } })
  assert.deepEqual(yes('add photos to steps 2 to 5', [1, 2, 3, 4]).places, [1, 2, 3, 4])
  assert.deepEqual(yes('add photos to steps 2-5', [1, 2, 3, 4]).places, [1, 2, 3, 4])
  assert.deepEqual(yes('add photos from step 2 through 5', [1, 2, 3, 4]).places, [1, 2, 3, 4])
  assert.deepEqual(yes('images for the three last steps', [3, 4, 5]).places, [3, 4, 5])
  assert.deepEqual(yes('add a photo to steps 1, 3, 4 and 6', [0, 2, 3, 5]).places, [0, 2, 3, 5])
  assert.deepEqual(yes('add a photo to steps 1, 3, 4 and 6', [0, 2, 3, 5, 6]).places, [0, 2, 3, 5], 'single steps: never more than named')
  assert.deepEqual(yes('add photos from step 3 onwards', [2, 3, 4]).places, [2, 3, 4])
  assert.deepEqual(yes('put a photo on the first two slides', [0, 1]).places, [0, 1])
  assert.equal(yes('add photos to every step', [1]).places, null, 'every step: wherever the plan puts them')
  assert.deepEqual(yes('add a photo to step 4').places, [3], 'one plain step, none told: code places it')
  assert.deepEqual(yes('a different picture on the cover').places, [-1])
  const lost = yes('add photos to steps 2 to 5')
  assert.deepEqual([lost.asked, lost.places, lost.unplaced], [true, [], true], 'places meant, none told: nothing new, and the person is told')
  assert.equal(yes('add photos to step 4', [3]).unplaced, undefined)
})
