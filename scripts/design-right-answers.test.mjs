// A right word is never made wrong, and a right answer is never refused (web/app/server/design/{spelling,words,facts,given,reader}.mjs). Whole
// requests as people type them, with right answers: names, times, prices, shop signs, slang (fixtures/design-right.mjs). What is in doubt
// after the second answer is on the design all the same, and the reply names it. No model is called.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { CHECKED, DAYS_OUT, NAMED, NAMED_DOUBT, NOT_ON_IT, OWN, SLIPS, TURNED, TYPED_SO } from './fixtures/design-right.mjs'
import { REAL_NAMES } from './fixtures/real-names.mjs'
import { standIn } from './design-steps-model.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { kindIn, weekdaysIn } from '../web/app/server/design/given.mjs'
import { spellingOf, spellingTold } from '../web/app/server/design/spelling.mjs'
import { makeDesign } from '../web/app/server/design/steps.mjs'
import { checkWords, letDoubtsBe, takenOff } from '../web/app/server/design/words.mjs'
import { aboutOne } from '../web/app/server/design/photo-place.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'

const design = (words) => designContext(kindIn(words), words, null, new Date('2026-12-21T12:00:00Z'))
const cut = (texts) => texts.map((text, i) => ({ n: i + 1, text, by: 'them', level: i ? 'small' : 'headline' }))
const read = (request, texts) => checkWords(cut(texts), design(request))

test(`no word of a right answer is changed, and none is sent back (${CHECKED.length + OWN.length} requests)`, () => {
  assert.ok(OWN.length >= 80)
  const changed = [], refused = []
  for (const [request, texts] of [...CHECKED, ...OWN]) {
    const { words, wrong } = read(request, texts), got = words.map(({ text }) => text)
    if (JSON.stringify(got) !== JSON.stringify(texts)) changed.push({ request, got, texts })
    if (wrong.length) refused.push({ request, wrong })
  }
  assert.deepEqual(changed, [], 'right words made wrong')
  assert.deepEqual(refused, [], 'right answers refused')
})
test('a slip of theirs that the agent wrote right is not put back', () => {
  for (const [request, line] of SLIPS) {
    const { words, wrong, say } = read(request, [line])
    assert.equal(words[0].text, line, request)
    assert.ok(!wrong.some((one) => /did not say|never gave/.test(one)), `${request}: ${wrong}`)
    assert.doesNotMatch(say, /as you typed/, request)
  }
  assert.match(read('sign: elevator stoped, use stairs', ['Elevator stopped']).say, /I wrote stopped\./)
})
test('what may be a name is printed as they typed it, and the reply says so', () => {
  for (const [request, line, printed] of NAMED) { const { words, say } = read(request, [line]); assert.equal(words[0].text, printed, request); assert.match(say, /^I kept “[^”]+” as you typed it\.$/, request) }
  assert.match(read('menu: borek 5', ['Burek 5']).say, /I wrote “Burek” where you typed “borek”\./)
  assert.equal(read('flyer cakes by bakker', ['Cakes by Baker']).say, 'I wrote “Baker” where you typed “bakker”.')
  assert.equal(read('flyer piano with marrta, call jonh', ['Piano with Marta', 'Call John']).say, 'I kept “marrta” and “jonh” as you typed them.')
})
test('a name that looks like a slip is printed as they typed it, and the reply says so; a name that is only rarer is not remarked on', () => {
  const say = (request, ...texts) => { const { words, say: told, wrong } = read(request, texts); assert.deepEqual(words.map(({ text }) => text), texts, request); assert.deepEqual(wrong, [], request); return told }
  assert.equal(say('flyer piano lessons with Marrta, call Siobhn', 'Piano lessons with Marrta', 'Call Siobhn'), 'I kept “Marrta” and “Siobhn” as you typed them.')
  assert.equal(say('birthday invitation for daneil', 'Birthday for Daneil'), 'I kept “daneil” as you typed it.')
  for (const name of ['Norah', 'Kristyn', 'Jon', 'Britta', 'Christian', 'Barbra', 'Carlo', 'Garth', 'Jeffery', 'Shelly', 'Marta', 'Daniel', 'Oduya']) assert.equal(say(`flyer piano lessons with ${name}`, `Piano lessons with ${name}`), '', name)
  // a word that is no name, wherever it stands
  assert.equal(say('flyer for brain health', 'Brain health'), '')
  assert.equal(say('poster: great coffee, lean prices', 'Great coffee', 'Lean prices'), '')
})
test('no real name is taken for a slip, however rare it is in English', () => {
  const names = Object.values(REAL_NAMES).flatMap((list) => list.split(' ')), told = names.filter((name) => /kept/.test(read(`flyer piano lessons with ${name}`, [`Piano lessons with ${name}`]).say ?? ''))
  assert.ok(names.length > 290)
  assert.deepEqual(told, [])
})
test('that a name was kept is said once: not of one they wrote twice, one said before or on their slate, and not with "three more"', () => {
  const request = 'flyer piano with Marrta', told = (words, history = [], board = null, more = {}) => spellingTold(['Piano with Marrta'], { ...designContext(kindIn(words), words, board, new Date('2026-12-21T12:00:00Z'), history), ...more })
  assert.equal(told(request), 'I kept “Marrta” as you typed it.')
  assert.equal(told(`${request}, call Marrta`), '')
  assert.equal(told(request, [{ message: 'an invitation from Marrta' }]), '')
  assert.equal(told(request, [], { nodes: [{ options: { id: 'a', text: 'Marrta', xPos: 0, yPos: 0, width: 10, height: 10 } }] }), '')
  assert.equal(told(request, [], null, { another: true }), '')
  // a finished page being changed (ready/make.mjs) says it no second time either, and more designs are not taken for such a change
  assert.equal(told(request, [], null, { again: { record: {}, nodes: [], pageId: 'p' } }), '')
  const source = readFileSync(new URL('../web/app/server/methods/canvas-conversation.js', import.meta.url), 'utf8')
  assert.match(source, /const design = \{ \.\.\.was\.design, another: true, page:/)
  assert.doesNotMatch(source, /\.\.\.was\.design, again: true/)
})
test('days typed as letters are days: "m/w/f", "mwf", "t/th"', () => {
  for (const [request, ...texts] of [
    ['flyer yoga m/w/f 6pm', 'Yoga', 'Monday, Wednesday, Friday 6 pm'], ['flyer yoga MWF 6pm', 'Yoga', 'Mon, Wed, Fri 6 pm'], ['flyer yoga m, w, f at 6pm', 'Yoga', 'Mondays, Wednesdays and Fridays at 6 pm'],
    ['flyer swim class t/th 4pm', 'Swim class', 'Tuesday and Thursday 4 pm'], ['flyer swim class tu/th 4pm', 'Swim class', 'Tuesdays & Thursdays 4 pm'], ['flyer swim class tth 4pm', 'Swim class', 'Tue & Thu 4 pm'],
    ['sign: open m-f 9-5', 'Open', 'Monday to Friday, 9 to 5'], ['flyer yoga m/w/f 6pm', 'Yoga', 'M/W/F 6 pm'],
  ]) { const { wrong, soft, left } = read(request, texts); assert.deepEqual([wrong, soft.filter((one) => /they said/.test(one)), left], [[], [], []], `${request}: ${texts.join(' / ')}`) }
  // one of them that is on no line is named, and no other day is let in
  assert.deepEqual(read('flyer yoga m/w/f 6pm', ['Yoga', 'Monday and Wednesday 6 pm']).left, ['Friday'])
  assert.ok(read('flyer yoga m/w/f 6pm', ['Yoga', 'Monday, Tuesday, Friday 6 pm']).wrong.some((one) => /Tuesday/.test(one)))
  // sizes, a job for everybody, and parts of a word are no days
  for (const words of ['shirts s/m/l', 'waiter m/w/d', 'waiter m/f', 'size m, w 32', 'mwfest', 'route t-4', 'http://m.w.f/th', 'm&m cookies', 'mth end sale']) assert.deepEqual([...weekdaysIn(words)], [], words)
})
test('noon, midnight, what is free, a number and their exact words are named when they are on no line', () => {
  for (const [request, texts, missing] of NOT_ON_IT) assert.deepEqual(read(request, texts).left, missing, request)
})
test('a weekday that is on no line is asked for once, and named to them if it stays away', () => {
  for (const [request, texts, days] of DAYS_OUT) {
    const { soft, left } = read(request, texts)
    assert.deepEqual(left.filter((one) => /day$/.test(one)), days, request)
    assert.equal(soft.some((one) => /nowhere/.test(one)), days.length > 0, request)
  }
})
test('a line of theirs that mending takes off is named', () => {
  const words = cut(['Volunteers needed', 'Tues and Thurs mornings for free', 'Cozy'])
  assert.deepEqual(takenOff(words, [words[0]], design('poster we need volunteers, tues and thurs, for the desk')), ['Tues and Thurs mornings for free'])
})
test('facts turned round, dropped or never given are sent back', () => {
  for (const [request, texts] of TURNED) assert.ok(read(request, texts).wrong.length, `${request} → ${texts.join(' / ')}`)
})
test('what may be a name, a brand or another word is left as it was typed', () => {
  for (const [request, want] of TYPED_SO) assert.deepEqual(spellingOf(design(request)).repairs.map(({ from, to }) => `${from}>${to}`), want, request)
})
test('what the chat says of the spelling is no nonsense', () => {
  for (const [request, texts] of [...CHECKED, ...OWN]) assert.doesNotMatch(read(request, texts).say, /I kept |wrote I[,. ]/, request)
})
test('a Sunday written short is one, and the sun is none', () => {
  for (const text of ['Sat and Sun', 'Sat and Sun, 9 to 4', 'sun 11-3', 'Sat & Sun', 'Sun, Jan 17', 'every sun']) assert.ok(weekdaysIn(text).has(0), text)
  for (const text of ['Fun in the sun', 'sun hats 10', 'sun and sand', 'hats for the sun, 10 colors']) assert.ok(!weekdaysIn(text).has(0), text)
})
test('a word that says no more than theirs is in doubt at most; an offer, a day, an address or a number is a fact', () => {
  const look = (request, ...texts) => read(request, texts).look
  assert.deepEqual(look('flyer: i am a notary, i come to you, 25 per signature', 'Mobile notary', '25 per signature'), ['mobile'])
  for (const [request, ...texts] of [['flyer for guitar lessons', 'Free guitar lessons'], ['flyer for guitar lessons', 'Guitar lessons on Monday'], ['flyer for guitar lessons', 'Guitar lessons, 12 Main Street'], ['sign: no dogs', 'Dogs'], ['menu for a cafe: latte 4.50, soup 7', 'Latte 7', 'Soup 4.50']]) {
    const got = read(request, texts)
    assert.ok(got.wrong.length, texts.join(' / '))
    assert.equal(got.look, null, texts.join(' / '))
  }
})

const PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }, ROUTES = { idea: { own: false, price: PRICE }, draw: { own: false, price: PRICE, sees: true }, look: { own: false, price: PRICE, sees: true } }
const idea = { move: 'type', idea: 'x', picture: '', touch: '', empty: '', type: 'block', colors: { page: '#14264a', words: '#ffffff', main: '#eda31d', second: '#7d1f1a', loud: '#ffd34d' }, art: { left: 0, top: 0, width: 100, height: 50, off: [] }, places: [] }
async function run(ask, texts) {
  const shown = [], model = standIn(ask, { idea: () => ({ toolCall: { name: 'design_ideas', arguments: { question: '', words: cut(texts), ideas: [idea] } }, message: { content: '' }, usage: { inputTokens: 3000, outputTokens: 900 } }) })
  const result = await makeDesign({ ask: model.ask, picture: pictureOf, pixels: pixelsOf, publish: (version) => { shown.push(version) }, progress: () => {} }, { design: design(ask), config: designConfig({ design: { steps: { ideas: 1, looks: false } } }, null, () => {}), routes: ROUTES })
  return { result, shown, turns: model.count.idea }
}
test('the runs that ended with nothing now make a design', async () => {
  for (const [ask, ...texts] of [
    ['flyer my daughter babysits, 12 an hour, ask for ruben', 'Babysitting', '12 an hour', 'Ask for Ruben'],
    ['poster we are looking for a drummer', 'Drummer wanted'],
    ['flyer yard sale sat and sun at the grange hall 9-4', 'Yard sale', 'Sat and Sun, 9 to 4', 'At the Grange Hall'],
    ['flyer dog walking 15 for half an hour, 25 for an hour', 'Dog walking', '15 for half an hour', '25 for an hour'],
  ]) {
    const { result, shown, turns } = await run(ask, texts)
    assert.deepEqual([result.state, turns], ['made', 1], ask)
    assert.ok(shown.length, ask)
  }
})
test('in doubt twice, the design is made and the reply names the word to look at', async () => {
  for (const [ask, texts, word] of [
    ['flyer: i am a notary, i come to you, evenings ok, 25 per signature, ines 555 0121', ['Mobile notary', 'Evenings ok', '25 per signature', 'Ines 555 0121'], 'mobile'],
  ]) {
    const { result, shown, turns } = await run(ask, texts)
    assert.deepEqual([result.state, turns], ['made', 2], ask)
    assert.match(result.say, new RegExp(`I was not sure of “${word}”: take a look before you use it\\.$`))
    assert.equal(shown.at(-1).say, result.say)
  }
  for (const [ask, texts, word] of NAMED_DOUBT) {
    const { result, shown, turns } = await run(ask, texts)
    assert.deepEqual([result.state, turns, shown.at(-1)?.words.map(({ text }) => text)], ['made', 2, texts], ask)
    assert.match(result.say, new RegExp(`I was not sure of “${word}”: take a look before you use it\\.$`), ask)
  }
  // what is missing twice is no reason for nothing: it comes back in their words, or is named
  const less = await run('poster "eat more pie" friday', ['Eat pie', 'Friday'])
  assert.deepEqual([less.result.state, less.shown.at(-1).left], ['made', ['eat more pie']])
  // a line that is nobody's is left off
  const plain = await run('flyer: knit night, 7 pm, bring yarn', ['Knit night', '7 pm', 'Bring yarn', 'Rain or shine'])
  assert.equal(plain.result.state, 'made')
  assert.ok(!plain.shown.at(-1).words.some(({ text }) => /Rain/.test(text)))
  // a fact nobody gave is never shown, however often it comes
  assert.deepEqual((await run('flyer: knit night, 7 pm', ['Knit night', '7 pm', 'Free cakes'])).shown, [])
})
test('what the reply was not sure of is named as the line has it, and once', () => {
  const told = (request, ...texts) => { const words = design(request), got = checkWords(cut(texts), words); assert.ok(got.look, JSON.stringify(got.wrong)); return letDoubtsBe(got, words) }
  assert.equal(told('flyer apartment for rent, 2 bed 1 bth, $900', 'Apartment', '2 bedroom, 1 bath, $900'), 'I was not sure of “2 bedroom, 1 bath, $900”: take a look before you use it.')
  assert.equal(told('flyer: i am a notary, i come to you, 25 per signature', 'Mobile notary', '25 per signature'), 'I was not sure of “mobile”: take a look before you use it.')
})
test('an event called after a lost thing gets no empty place for a photo, and somebody who died does', () => {
  for (const [request, want] of [
    ['flyer for my band the lost dogs, friday 9pm at the anchor', false], ['lost ring of fire, a johnny cash tribute', false], ['lost cat fundraiser concert, saturday 7pm', false],
    ['lost cat, gray, answers to miso, 555-0100', true], ['lost dog flyer, last seen near the band shell, reward', true], ['missing bike, blue trek', true],
    ['memorial for my uncle ted, sunday 2pm at the lodge', true], ['memorial for ted marsh, june 5', true], ['memorial day cookout', false], ['memorial for the fallen, may 30', false],
  ]) assert.equal(aboutOne(design(request)), want, request)
})
