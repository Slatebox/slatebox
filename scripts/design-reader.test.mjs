// A line on a design speaks to its reader (web/app/server/design/reader.mjs): what they say about themself is written for the
// reader with nothing added and nothing lost, or left out and asked about. And which lines belong together (kinds.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { ideaRequest } from '../web/app/server/design/idea.mjs'
import { checkWords, mendWords } from '../web/app/server/design/words.mjs'

const design = (words) => designContext(kindIn(words), words, null, new Date('2026-12-21T12:00:00Z'))
const cut = (texts) => texts.map((text, i) => ({ n: i + 1, text, by: 'them', level: i ? 'small' : 'headline' }))
const page = (request, ...texts) => checkWords(cut(texts), design(request))
const TEACH = 'flyer. I teach older people to use their phones, call 555-0101'

test('a line about themself, written for the reader, holds what they said and no more', () => {
  for (const [request, ...texts] of [
    [TEACH, 'Phone lessons for older people', 'Call 555-0101'], [TEACH, 'Older people', 'Phone lessons', 'Call 555-0101'],
    [TEACH, 'I teach older people to use their phones', 'Call 555-0101'],
    ['we need people for saturday 9am, Mill Park', 'People needed Saturday', '9am', 'Mill Park'], ['we need people for saturday 9am, Mill Park', 'We need people for Saturday', '9am', 'Mill Park'],
    ['card. my mom is turning 70, her name is Gloria', 'Gloria is turning 70'], ['card. my mom is turning 70, her name is Gloria', 'Gloria turns 70'],
    ['sign. we sell fresh honey from our hives', 'Fresh honey from our hives'], ['sign. we sell fresh honey', 'Fresh honey for sale'],
    ['flyer. i fix bikes on weekends, 555-0101', 'Bike repairs on weekends', '555-0101'], ['we walk dogs in Bend', 'Dog walking in Bend'],
    ['we open at 9, closed sunday', 'Open at 9', 'Closed Sunday'], ["we're moving to Elm St may 3", 'Moving to Elm St', 'May 3'],
    ['we are looking for 2 line cooks', '2 line cooks wanted'], ['please bring a dish, we have drinks', 'Bring a dish'],
  ]) assert.deepEqual(page(request, ...texts).wrong, [], `${request} → ${texts.join(' / ')}`)
})

test('it is never an order to the reader, and never gains a price, a place, a promise or loses who it is for', () => {
  for (const [request, ...texts] of [
    [TEACH, 'Teach older people to use their phones', 'Call 555-0101'], [TEACH, 'Teach older people\nto use their phones', '555-0101'],
    [TEACH, 'Phones for older people', '555-0101'], [TEACH, 'Free phone lessons for older people', '555-0101'], [TEACH, 'Phone lessons for older people at home', '555-0101'],
    [TEACH, 'Friendly phone lessons for older people', '555-0101'], [TEACH, 'Phone lessons for seniors', '555-0101'], [TEACH, 'Phone lessons', '555-0101'],
    ['we need people for saturday', 'Need people for Saturday'], ['we need people for saturday', 'Volunteers needed Saturday'],
    ['we sell fresh honey', 'Sell fresh honey'], ['i fix bikes on weekends', 'Fix bikes on weekends'], ['we walk dogs in Bend', 'Walk dogs in Bend'],
  ]) assert.ok(page(request, ...texts).wrong.length, `${request} → ${texts.join(' / ')}`)
})

test('one that can\'t be written safely is left out the second time, and the reply says which and asks', () => {
  for (const [bad, left] of [['Teach older people to use their phones', ['Call 555-0101']], ['Tech help for seniors', ['Call 555-0101']], ['Phones for older people', ['Call 555-0101']]]) {
    const first = page(TEACH, bad, 'Call 555-0101'), after = mendWords(first.words, design(TEACH)), again = checkWords(after, design(TEACH))
    assert.deepEqual([again.words.map(({ text }) => text), again.wrong], [left, []], bad)
    assert.equal(again.say, 'I left out “I teach older people to use their phones”. How should it read for the people who see this?')
  }
  // nothing else to put on it: their whole sentence
  const only = 'flyer. I teach older people to use their phones'
  assert.deepEqual(mendWords(page(only, 'Teach older people to use their phones').words, design(only)).map(({ text }) => text), ['I teach older people to use their phones'])
  assert.equal(page(TEACH, 'Phone lessons for older people', 'Call 555-0101').say, '')
  assert.equal(page('flyer for the open day May 3, we want kids to feel welcome', 'Open day', 'May 3').say, '')
  assert.equal(page('make a post, I want it to look fun, I have a photo. Bake sale May 3', 'Bake sale', 'May 3').say, '', 'what they say of the job is not a line')
})

test('what tells us a name is only the name for a reader', () => {
  const said = 'invitation to my moms 70th birthday. her name is Gloria. no gifts please'
  assert.deepEqual(page(said, "My mom's 70th birthday", 'Her name is Gloria. No gifts please').words.map(({ text }) => text), ["My mom's 70th birthday", 'Gloria. No gifts please'])
  assert.deepEqual(page(said, 'Gloria', "My mom's 70th birthday", 'Her name is Gloria', 'No gifts please').words.map(({ text }) => text), ['Gloria', "My mom's 70th birthday", 'No gifts please'])
})

test('the agent is told what is put right for it, and nothing when nothing is', () => {
  const told = (request) => { const { spelling, twoReadings } = ideaRequest(design(request), { count: 3, ownLine: true }); return { spelling, twoReadings } }
  assert.deepEqual(told('my moms 70th birthday'), { spelling: [{ typed: 'moms', write: "mom's" }], twoReadings: undefined })
  assert.deepEqual(told('card for my kids teacher'), { spelling: undefined, twoReadings: ['my kids teacher'] })
  assert.deepEqual(told('Yard sale Saturday'), { spelling: undefined, twoReadings: undefined })
})
