// A design is changed in the words people use: "make his name bigger", "he is turning 6", "make it 30% off", "put our logo on it", with the
// reason behind them. What is printed is what the person said; what nobody understood changes nothing and names what can be said.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { chatUnavailableWords } from '../web/app/imports/api/common/chat-words.mjs'
import { kindOf, readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { inkOf, logoBox, logoPlaces, readsStill } from '../web/app/imports/api/common/design/room.mjs'
import { CONTACT } from '../web/app/imports/api/common/design/facts.mjs'
import { otherwise } from '../web/app/imports/api/common/design/plainly.mjs'
import { calledFrom, loadStarter, pagedPlans, startersFit, toldOf, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { TAP_EDIT, wantsEdit } from '../web/app/imports/ui/components/design/talk.mjs'
import { photosPlan } from '../web/app/imports/api/common/photos/photos.mjs'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'

const NOW = new Date(2026, 11, 24), OFF = { error: 'ai-unavailable' }, source = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
await pageWords()
const MADE = {
  party: ['invitation', 'toasted', 'Birthday party for Leo, turning 5, Saturday January 16 at 2 pm, 14 Elm Street, RSVP to 555 0142'],
  ageless: ['invitation', 'toasted', 'birthday party for Sam sunday 2pm'],
  wedding: ['invitation', 'reef-knot', 'Wedding of Priya and Daniel, June 12, 2027 at 4 pm, Hillcrest Farm, reply by May 1'],
  anna: ['invitation', 'reef-knot', 'Wedding of Anna and Jo, June 12, 2027 at 4 pm, Ann Street Hall, reply by May 1'],
  sale: ['flyer', 'big-words', 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street'],
  bake: ['flyer', 'big-words', 'Bake sale, cookies $2, brownies $4, Friday May 7, 3 to 5 pm, School gym'],
  plain: ['flyer', 'big-words', 'Spring sale, March 6, 10 am to 4 pm, 210 Main Street'],
  leeds: ['invitation', 'paper-shapes', "Come to Olivia's 30th at The Dog and Duck, 14 High Street, Leeds LS1 4AP, 14 March 7.30pm"],
  hochzeit: ['invitation', 'reef-knot', 'Einladung zur Hochzeit von Anna und Lukas am Samstag, 14. Juni 2027 um 14 Uhr, Schloss Benrath, Düsseldorf'],
  lucia: ['invitation', 'paper-shapes', 'Cumpleaños de Lucía, cumple 8 años, sábado 5 de junio a las 17:00, Calle Mayor 12, Madrid'],
  thanks: ['card', 'wont-forget', 'Thank you card for Mrs Okafor from class 3B'],
  dan: ['card', 'paper-shapes', 'Happy birthday card for my brother Dan, turning 40, love from Jo'],
  both: ['card', 'paper-shapes', 'Congratulations Ana and Bo on your wedding'],
  leo: ['invitation', 'paper-shapes', 'Birthday party for Leo, turning 5, Saturday January 16 at 2 pm, 14 Elm Street'],
  lina: ['invitation', 'paper-shapes', 'Lina wird 6! Samstag 16. Januar, 15 Uhr, Gartenweg 3, Köln'],
  cat: ['flyer', 'big-words', 'Lost cat, black and white, answers to Milo, last seen Oak Road, call 07700 900123'],
  dog: ['flyer', 'big-words', 'Lost dog, brown terrier, call 07700 900123'],
  boot: ['poster', 'big-words', 'car boot sale sunday 14 march 9am till 1pm st marys school field york YO1 7HH cars 8 pounds'],
  yoga: ['flyer', 'big-words', 'Yoga for beginners with Priya, Tuesdays 6.30pm, Community Hall, Bath, call Priya on 07700 900123'],
  nair: ['business-card', 'paper-shapes', 'Priya Nair, Architect, Nair Studio, priya@nair.example, 020 7946 0958, nair.example'],
  closed: ['story', 'big-words', "We're closed Monday 28 December, back Tuesday 5 January, Moss Bakery"],
  guitar: ['flyer', 'big-words', 'Guitar lessons, all ages, £25 an hour, Leeds, call Ben 0113 496 0123'],
  bbq: ['invitation', 'paper-shapes', 'come to my bbq on sat 12 june 1pm till late 8 willow way sheffield bring your own drinks'],
  quiz: ['poster', 'big-words', 'Quiz night every first Thursday 8pm The Red Lion teams of 6 £2 a head'],
  sommer: ['invitation', 'paper-shapes', 'Einladung zum Sommerfest, Samstag, 3. Juli 2027, 15 Uhr, Gemeindehaus, Hauptstraße 5, Köln'],
  mariage: ['invitation', 'reef-knot', 'Invitation au mariage de Claire et Hugo, samedi 19 juin 2027 à 15h, Château de Vigny, 95450 Vigny'],
  grandad: ['card', 'paper-shapes', 'get well soon grandad love from Ellie and Max'],
  casa: ['menu', 'one-skewer', 'Lunch menu for Casa Lola, tortilla 6 €, croquetas 7,50 €, paella 14 €'],
  fair: ['poster', 'big-words', 'Science fair, Thursday February 11, 6 to 8 pm, Maple Hill School gym, all families welcome'],
}
const lines = (page) => page.parts.filter(wordsOf).map((o) => wordsOf(o).replace(/\s+/g, ' '))
async function opened(which, host = {}) {
  const [make, look, text] = MADE[which], one = wordStarter(await loadStarter(look), make, startersFit(make, text, NOW).said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  const w = world({ nodes: slate.nodes, host: { pageInView: () => `${one.page}_page`, made: () => ({ make, starter: look, text, told: '' }), now: () => NOW, ...host } })
  return { ...w, all: () => readPages(w.nodes()).map(lines), size: (words) => readPages(w.nodes()).find(({ id }) => id === `${one.page}_page`).parts.find((o) => wordsOf(o) === words) }
}
/** What stood on the pages and does not now, and what stands there instead. */
const changed = (was, now) => { const a = was.flat(), b = now.flat(); return [[...new Set(a.filter((line) => !b.includes(line)))], [...new Set(b.filter((line) => !a.includes(line)))]] }

test('how old somebody is, a price and how much is off: the one line that says it, and no other', async () => {
  for (const [which, ask, from, to] of [
    ['party', 'he is turning 6', 'is 5.', 'is 6.'], ['party', 'he’s 6 now', 'is 5.', 'is 6.'], ['party', 'its his 6th birthday', 'is 5.', 'is 6.'], ['party', 'Leo will be 6', 'is 5.', 'is 6.'], ['party', 'he turns six', 'is 5.', 'is 6.'],
    ['sale', 'make it 30% off', '20% off all plants', '30% off all plants'], ['sale', 'its 25% off now', '20% off all plants', '25% off all plants'],
    ['bake', 'cookies are $3 now', '$2', '$3'], ['bake', 'make the brownies $5', '$4', '$5'],
    ['wedding', 'the date is June 19', 'Saturday, June 12, 2027', 'Saturday, June 19, 2027'], ['wedding', 'change June 12 to June 19', 'Saturday, June 12, 2027', 'Saturday, June 19, 2027'], ['wedding', 'the date is June 19, 2028', 'Saturday, June 12, 2027', 'Monday, June 19, 2028'],
    // (a date in the order they write it in, and in another language no English weekday beside it)
    ['leeds', 'its 15 march not 14', 'Sunday, 14 March', 'Monday, 15 March'], ['hochzeit', 'the date is 21 June', 'Samstag, 14. Juni 2027', '21 June 2027'], ['hochzeit', 'the date is 21. Juni', 'Samstag, 14. Juni 2027', '21. Juni 2027'], ['lucia', 'change the date to 12 de junio', 'Sábado 5 de junio', '12 de junio'],
    ['lucia', 'she is turning 9', 'Cumple 8 años', 'Cumple 9 años'], ['leeds', 'its her 31st', 'Come to Olivia\'s 30th', 'Come to Olivia\'s 31st'],
    ['leeds', 'the postcode is LS1 5AB', 'The Dog and Duck 14 High Street, Leeds LS1 4AP', 'The Dog and Duck 14 High Street, Leeds LS1 5AB'], ['sale', '20% should be 25%', '20% off all plants', '25% off all plants'], ['sale', 'open till 5', '10 am to 4 pm', '10 am to 5 pm'],
    ['sale', 'change plants to flowers because we have no plants', '20% off all plants', '20% off all flowers'],
    ['party', 'change the time to half 3 because of the match', 'at 2 pm', 'at 3:30 pm'], ['party', 'his name is Leon', 'Leo', 'Leon'], ['sale', 'the title should be Summer sale', 'Spring sale', 'Summer sale'], ['sale', 'all plants are 30% off', '20% off all plants', '30% off all plants'],
  ]) {
    const w = await opened(which), was = w.all(), out = await w.ask(ask), [gone, there] = changed(was, w.all()), at = `${ask} → ${out?.reply}: ${gone} / ${there}`
    assert.ok(gone.length === 1 && there.length === 1, at)
    if (from instanceof RegExp) { assert.match(gone[0], from, at); assert.match(there[0], to, at) } else assert.deepEqual([gone[0], there[0]], [from, to], at)
    await w.ask('undo that')
    assert.deepEqual(w.all(), was, `${ask}: undone`)
  }
})
test('what it says already is said to be there, and what stands nowhere is added in their words or not at all', async () => {
  const party = await opened('party'), was = party.all()
  assert.match((await party.ask('he is turning 5')).reply, /already/)
  assert.match((await (await opened('leeds')).ask('starts at half seven')).reply, /^It says 7\.30pm already/)
  assert.match((await (await opened('leeds')).ask('rsvp to Dave on 07700 900123')).reply, /^“RSVP to Dave on 07700 900123” is on it now/)
  // (two prices: which one is not guessed)
  for (const [which, ask] of [['bake', 'its $3 now'], ['ageless', 'he is turning 6'], ['sale', 'the sale ends March 13'], ['sale', 'the title should be more fun'], ['sale', 'add the word logo'], ['party', 'he is 5 feet tall'], ['party', 'they are 12 people']]) { const w = await opened(which), before = w.all(); assert.equal(await w.ask(ask), null, ask); assert.deepEqual(w.all(), before, ask) }
  assert.deepEqual(party.all(), was)
  const off = await opened('plain'), before = off.all()
  await off.ask('make it 30% off')
  assert.deepEqual(changed(before, off.all()), [[], ['30% off']])
  const ageless = await opened('ageless')
  const { reply } = await ageless.talk.refused(OFF, 'he is turning 6', { turn: 't' })
  assert.match(reply, /You can say add “turning 6”/)
  assert.match((await ageless.ask('add “turning 6”')).reply, /^Added “turning 6”/i)
})
test('a new name takes the place of the old one wherever it stands, and never of the words around it', async () => {
  for (const [which, ask, from, to] of [
    ['thanks', 'change the name to Mrs Okoro', 'Dear Mrs Okafor,', 'Dear Mrs Okoro,'], ['dan', 'his name is Sam', 'Happy birthday, Dan', 'Happy birthday, Sam'], ['dan', 'change the name to sam', 'Happy birthday, Dan', 'Happy birthday, Sam'],
    ['both', 'change the names to Ana and Ben', 'Congratulations Ana and Bo on your wedding', 'Congratulations Ana and Ben on your wedding'], ['leo', 'change the name to Sam', 'Birthday party for Leo', 'Birthday party for Sam'],
    ['lina', 'change the name to Lena', 'Lina wird 6!', 'Lena wird 6!'], ['lucia', 'change the name to Sofía', 'Cumpleaños de Lucía', 'Cumpleaños de Sofía'], ['cat', 'change the name to Otto', 'Answers to Milo. Last seen Oak Road.', 'Answers to Otto. Last seen Oak Road.'],
    ['wedding', 'change the name to Priya and David', '& Daniel', '& David'], ['casa', 'change the name to Casa Pepe', 'Casa Lola', 'Casa Pepe'], ['party', 'my son\'s name is Leon', 'Leo', 'Leon'], ['nair', 'change my name to Priya Shah', 'Priya Nair', 'Priya Shah'],
  ]) {
    const w = await opened(which), was = w.all(), out = await w.ask(ask), [gone, there] = changed(was, w.all())
    assert.deepEqual([gone, there], [[from], [to]], `${ask} → ${out?.reply}`)
  }
  // (nobody's name is on it, one name for two, or somebody else's: nothing changes)
  for (const [which, ask] of [['dog', 'change the name to Otto'], ['both', 'change the name to Cleo'], ['party', "mum's name is Kate"], ['party', "the host's name is Kate"], ['thanks', 'the name is wrong'], ['closed', 'change the name to Moss & Co'], ['yoga', 'text Sam instead']]) { const w = await opened(which), was = w.all(); await w.ask(ask); assert.deepEqual(w.all(), was, ask) }
})
test('one line that says where it is among the rest never gets a second place beside it, and the names of nobody are not a headline', async () => {
  for (const [which, ask, say, before, after] of [['bbq', 'its at my mums now', 'change “8 willow way” to “My mums”', '8 willow way', 'My mums'], ['quiz', 'its at the White Hart', 'change “The Red Lion” to “The White Hart”', 'The Red Lion', 'The White Hart'], ['boot', 'its at the village hall', 'change “st marys school field” to “The village hall”', 'st marys school field', 'The village hall']]) {
    const w = await opened(which), was = w.all(), out = await w.ask(ask)
    assert.deepEqual(w.all(), was, ask)
    assert.ok(out.reply.includes(say), out.reply)
    await w.ask(say)
    assert.deepEqual(w.all(), was.map((page) => page.map((line) => line.replace(before, after))), say)
  }
  // (a headline with its day, and no place anywhere: there is room for one)
  const fair = await opened('plain')
  assert.match((await fair.ask('its at the gym')).reply, /The gym/)
  const card = await opened('grandad'), said = card.all()
  assert.doesNotMatch((await card.ask('take off the names'))?.reply ?? '', /take that out/)
  assert.deepEqual(card.all(), said)
  const fest = await opened('sommer')
  assert.match((await fest.ask('change the date to 4. Juli')).reply, /^“4\. Juli 2027” is on it now/)
})
test('a new headline leaves the day, the place and the price that stand in the same words', async () => {
  const w = await opened('boot'), [[line]] = w.all()
  const out = await w.ask('the headline should say big car boot sale')
  assert.equal(w.all()[0][0], line.replace('Car boot sale', 'Big car boot sale'), out.reply)
  assert.match(out.reply, /^“Car boot sale” is “Big car boot sale” now/)
  const other = await opened('boot'), was = other.all()
  assert.match((await other.ask('change the title to Jumble sale 20 march')).reply, /^Those words also say when it is and where/)
  assert.deepEqual(other.all(), was)
})
test('a weekday, a day of the month, a price and a phone number as they are said in Britain and on the Continent', async () => {
  for (const [which, ask, from, to] of [
    ['yoga', 'its wednesdays now', 'Tuesdays', 'Wednesdays'], ['yoga', "it's on Thursdays", 'Tuesdays', 'Thursdays'], ['leo', 'actually sunday 17th', 'Saturday January 16', 'Sunday, January 17'],
    ['boot', 'actually sunday 21st', /sunday 14 march/, /Sunday, 21 March 9am till 1pm st marys/], ['casa', 'paella is 15 now', '14 €', '15 €'], ['casa', 'the tortilla is 6,50', '6 €', '6,50 €'],
    ['yoga', 'change the number to 07700 900456', 'Call Priya on 07700 900123', 'Call Priya on 07700 900456'], ['bbq', 'from 2pm till 6', /1pm till late 8 willow way/, /^Come to my bbq on sat 12 june 2pm to 6, 8 willow way sheffield/], ['sommer', 'change the time to 16 Uhr', '15 Uhr', '16 Uhr'], ['mariage', 'change the time to 16h', 'à 15h', 'à 16h'], ['guitar', 'its £30 an hour', 'All ages. £25 an hour. Leeds.', 'All ages. £30 an hour. Leeds.'], ['yoga', 'the number is 020 7946 0958', 'Call Priya on 07700 900123', 'Call Priya on 020 7946 0958'],
  ]) {
    const w = await opened(which), was = w.all(), out = await w.ask(ask), [gone, there] = changed(was, w.all()), at = `${ask} → ${out?.reply}`
    assert.equal(gone.length, 1, at)
    if (from instanceof RegExp) { assert.match(gone[0], from, at); assert.match(there[0], to, at) } else assert.deepEqual([gone[0], there[0]], [from, to], at)
  }
  for (const [text, contact] of [['+44 7700 900123', '+44 7700 900123'], ['06 12 34 56 78', '06 12 34 56 78'], ['0221 123456', '0221 123456'], ['(020) 7946 0958', '(020) 7946 0958'], ['555 0142', '555 0142'], ['01.06.2027 15 Uhr', undefined], ['07.30-09.30', undefined], ['March 6 2027 at 10 30', undefined]]) assert.equal(CONTACT.exec(text)?.[0], contact, text)
})
test('when the agent finds no change to make on a design, what can be said of its page is named, and its other troubles keep their own words', async () => {
  const party = await opened('party'), was = party.all(), words = 'the party is cancelled if it rains'
  for (const reason of [chatUnavailableWords({}), chatUnavailableWords({ reason: 'no_change' })]) {
    const out = await party.talk.refused({ error: 'draft-unavailable', reason }, words, { turn: 't' })
    assert.match(out.reply, /^Nothing changed\. You can say add “the party is cancelled if it rains”, “it starts at 7 pm”/)
    assert.equal(out.keep, true)
  }
  assert.equal(await party.talk.refused({ error: 'draft-unavailable', reason: 'Drawings are off here.' }, words, { turn: 't' }), null)
  assert.equal(await party.talk.refused({ error: 'draft-unavailable', reason: chatUnavailableWords({}) }, 'make a retro board', { turn: 't' }), null)
  assert.deepEqual(party.all(), was)
})
test('larger and smaller, as people say it: the words they mean, and none change', async () => {
  for (const [which, ask, words, way] of [
    ['party', 'make his name bigger', 'Leo', 1], ['party', 'make Leo bigger', 'Leo', 1], ['party', 'I think the name should be bigger', 'Leo', 1], ['party', 'make his name less big', 'Leo', -1], ['party', 'make his name stand out more', 'Leo', 1],
    ['sale', 'make the 20% off bigger', '20% off all plants', 1], ['wedding', 'make the venue stand out', 'Hillcrest Farm', 1], ['sale', 'the address is too small', 'Fern & Fig 210 Main Street', 1],
  ]) {
    const w = await opened(which), was = w.all(), find = () => w.size(w.all().flat().find((line) => line === words)) ?? readPages(w.nodes())[0].parts.find((o) => wordsOf(o).replace(/\s+/g, ' ') === words), before = find().fontSize, { reply } = await w.ask(ask) ?? {}
    assert.ok(Math.sign(find().fontSize - before) === way, `${ask}: ${before} to ${find().fontSize}, “${reply}”`)
    assert.deepEqual(w.all(), was, ask)
  }
  // no room for it: said, with something that can be said
  const sale = await opened('sale'), was = structuredClone(sale.nodes()), { reply } = await sale.ask('make the headline stand out more')
  assert.match(reply, /as big as this page has room for\. Another color helps: say “make the headline red”/)
  assert.deepEqual(sale.nodes(), was)
  assert.match((await sale.ask('make the headline red')).reply, /red/)
})
test('a name that grows takes the space under it first, and moves no line onto the picture', async () => {
  const w = await opened('party'), at = (part) => readPages(w.nodes())[0].parts.find((o) => o.partName === part), y = (part) => Number(at(part).yPos ?? at(part).y), was = Object.fromEntries(['Age', 'Day', 'Reply', 'Place'].map((part) => [part, y(part)])), size = at('Name').fontSize
  assert.match((await w.ask('make his name bigger')).reply, /bigger/)
  assert.match((await w.ask('make his name stand out more')).reply, /big/)
  assert.ok(at('Name').fontSize >= size * 1.2, String(at('Name').fontSize))
  assert.ok(y('Age') > was.Age + 10)
  const page = readPages(w.nodes())[0], candles = page.parts.filter((o) => kindOf(o) === 'drawing')
  assert.ok(candles.length)
  for (const part of ['Day', 'Reply', 'Place']) assert.ok(readsStill(page, { letters: inkOf(at(part)), was: { ...inkOf(at(part)), y: inkOf(at(part)).y + was[part] - y(part) }, ink: at(part).foregroundColor, size: at(part).fontSize }), part)
})
test('one more line on a page that is full leaves lines that can be told apart', async () => {
  const w = await opened('fair')
  for (const ask of ['change gym to library', 'make it letter size', 'make the words bigger', 'add pizza will be served']) assert.ok((await w.ask(ask))?.reply, ask)
  for (const page of readPages(w.nodes())) {
    const small = page.parts.filter((o) => wordsOf(o) && o.partName !== 'Title').map((o) => ({ o, at: inkOf(o) })).sort((a, b) => a.at.y - b.at.y)
    assert.ok(small.some(({ o }) => /Pizza/.test(wordsOf(o))), page.name)
    for (const [i, { o, at }] of small.entries()) if (i) assert.ok(at.y - small[i - 1].at.y >= o.fontSize * 1.22, `${page.name}: ${wordsOf(o)} ${at.y - small[i - 1].at.y} at ${o.fontSize}`)
  }
})
test('the reason behind a wish is no part of it', async () => {
  for (const ask of ['make it letter size so I can print it here', 'make it letter size because the school printer has nothing else', 'can we make it letter size to print at home']) assert.match((await (await opened('fair')).ask(ask)).reply, /^8\.5 x 11 in now\./, ask)
  assert.match((await (await opened('fair')).ask('make it a4 so we can print it at school')).reply, /^A4 now\./)
  // a line to print is all of what they said, or nothing: never a part of it
  for (const ask of ['add bring a coat because it is cold', 'bring a coat because it is cold']) { const w = await opened('party'), was = w.all(); await w.ask(ask); const [, there] = changed(was, w.all()); assert.ok(there.every((line) => /because it is cold/i.test(line)), `${ask}: ${there}`) }
  assert.deepEqual(otherwise('make the title red', null), [])
})
test('a logo and a photo are pictures they have: the picture file is asked for, and no words are printed', async () => {
  for (const ask of ['put our logo on it', 'use our logo', 'add our company logo', 'can you put the logo at the top', 'add our logo in the corner']) {
    const w = await opened('sale'), was = structuredClone(w.nodes()), out = await w.ask(ask)
    assert.match(out.reply, /^Choose the picture file of your logo\./, ask)
    assert.equal(out.attach.intent.card, 'photos', ask)
    assert.equal(out.attach.intent.args.logo, true, ask)
    assert.deepEqual(w.nodes(), was, ask)
  }
  assert.match((await (await opened('party')).ask('add his photo')).reply, /^Choose the photo/)
  // it lands on one plain color, off every word, inside the margin: on each design here, wide or tall
  let had = 0
  for (const which of Object.keys(MADE)) for (const page of readPages((await opened(which)).nodes())) for (const shape of [2.5, 1, 0.6]) {
    const spot = logoBox(page, shape)
    if (!spot) continue
    had += 1
    assert.ok(Math.abs(spot.width / spot.height / shape - 1) < 0.05, `${which}: ${JSON.stringify(spot)}`)
    assert.ok(spot.x > page.box.x && spot.y > page.box.y && spot.x + spot.width < page.box.x + page.box.width && spot.y + spot.height < page.box.y + page.box.height, which)
    for (const o of page.parts.filter(wordsOf)) { const b = inkOf(o); assert.ok(!(b.x < spot.x + spot.width && spot.x < b.x + b.width && b.y < spot.y + spot.height && spot.y < b.y + b.height), `${which}: on ${wordsOf(o)}`) }
  }
  assert.ok(had > 60, String(had))
  // and as the file lands: one new note of that page, nothing else moved
  const sale = await opened('sale'), front = readPages(sale.nodes())[0], logo = { url: 'https://slatebox.com/files/logo.png', width: 600, height: 240 }, before = structuredClone(sale.nodes())
  const after = readPages(applyPlanToJSON({ options: { id: 's' }, nodes: before }, photosPlan([logo], logoPlaces(front, logo))).slate.nodes)[0]
  assert.deepEqual(after.parts.length, front.parts.length + 1)
  assert.ok(after.parts.some((o) => kindOf(o) === 'photo'))
  // the card of the conversation says so and asks for one file; without it, photos as ever
  const card = source('ui/components/chat-cards/PhotosCard.jsx')
  assert.match(card, /askForPhotos\(logo \? \{ one: true/)
  assert.match(source('ui/components/photos/PhotoLayer.jsx'), /multiple = !detail\.noteId && !detail\.one/)
})
test('the slate goes on being called by what its design says, and a name somebody gave it stays', async () => {
  const [make, look, text] = MADE.party, given = calledFrom(make, startersFit(make, text, NOW).said)
  assert.equal(given, 'Leo, invitation')
  assert.ok(look)
  for (const [name, after] of [[given, 'Leon, invitation'], ['Party plans for Leo', 'Party plans for Leo']]) {
    let slate = name
    const w = await opened('party', { named(to) { if (to) slate = to; return slate } })
    await w.ask('change Leo to Leon')
    assert.equal(slate, after)
    await w.ask('make it blue') // (nothing of its name changed)
    assert.equal(slate, after)
    await w.ask('undo that')
    await w.ask('undo that')
    assert.equal(slate, name)
  }
  let two = 'Priya and Daniel, invitation'
  await (await opened('wedding', { named(to) { if (to) two = to; return two } })).ask('change Daniel to Dan')
  assert.equal(two, 'Priya and Dan, invitation')
})
test('one change of a name is one change of the slate\'s name, on however many pages of the design it stands', async () => {
  /** What the slate is called after one note is told to say something else, and after its Undo. */
  const told = async (nodes, slate, note, words, made) => {
    const w = world({ nodes, host: { pageInView: () => pages(nodes)[0].id, made: () => ({ starter: '', told: '', ...made }), now: () => NOW, named(to) { if (to) slate = to; return slate } } })
    await w.ask(`change it to "${words}"`, [note.id])
    const after = slate
    assert.ok(readPages(w.nodes()).every((page) => page.parts.some((o) => wordsOf(o).replace(/^& /, '') === words)), `every page says ${words}: ${JSON.stringify(readPages(w.nodes()).map(lines))}`)
    await w.ask('undo that')
    return [after, slate]
  }
  const pages = (nodes) => readPages(nodes), saying = (nodes, words) => pages(nodes)[0].parts.find((o) => wordsOf(o) === words)
  /** The same design with as many pages as asked for. */
  const paged = (nodes, many) => { const [one] = pages(nodes), own = nodes.filter(({ options: o }) => o.id === one.id || o.pageId === one.id); return Array.from({ length: many }, (_, n) => own.map((node) => ({ ...node, options: { ...node.options, id: `${node.options.id}-${n}`, xPos: (node.options.xPos ?? node.options.x) + n * 2000, ...(node.options.x !== undefined && { x: node.options.x + n * 2000 }), ...(node.options.pageId ? { pageId: `${one.id}-${n}` } : { pageSet: 'many', pageIndex: n }) } }))).flat() }
  const wedding = (await opened('wedding')).nodes(), [make, , text] = MADE.wedding, made = { make, text }
  // the new name holds the old one: said once, on two pages and on five
  for (const nodes of [wedding, paged(wedding, 1), paged(wedding, 5)]) assert.deepEqual(await told(nodes, 'Priya and Daniel, invitation', saying(nodes, 'Priya'), 'Priya & Dan', made), ['Priya & Dan and Daniel, invitation', 'Priya and Daniel, invitation'], `${pages(nodes).length} pages`)
  assert.equal(pages(paged(wedding, 5)).length, 5)
  // two of one name: the one that was changed
  const twins = wedding.map((node) => (node.options.text === '& Daniel' ? { ...node, options: { ...node.options, text: '& Priya' } } : node)), both = { make, text: text.replace('Daniel', 'Priya') }
  assert.deepEqual(await told(twins, 'Priya and Priya, invitation', saying(twins, 'Priya'), 'Ana', both), ['Ana and Priya, invitation', 'Priya and Priya, invitation'])
  assert.deepEqual(await told(twins, 'Priya and Priya, invitation', saying(twins, '& Priya'), 'Ana', both), ['Priya and Ana, invitation', 'Priya and Priya, invitation'])
})
test('words that are not in the slate\'s name, or only inside another word of it, leave it alone', async () => {
  for (const [from, to] of [['Ann Street Hall', 'Oak Farm'], ['Ann Street Hall', 'Bea Street Hall'], ['Ann', 'Bea']]) {
    let slate = 'Anna and Jo, invitation'
    const w = await opened('anna', { named(name) { if (name) slate = name; return slate } })
    await w.ask(`change ${from} to ${to}`)
    assert.ok(w.all().flat().includes(from === 'Ann' ? 'Bea Street Hall' : to), `${from} to ${to}: ${JSON.stringify(w.all()[0])}`)
    assert.equal(slate, 'Anna and Jo, invitation', `${from} to ${to}`)
  }
})
test('on a phone that only shows the slate, a change asked for says to tap Edit, and a question does not', async () => {
  const w = await opened('party')
  for (const ask of ['make his name bigger', 'change Leo to Leon', 'he is turning 6', 'make it blue', 'the date is June 19', 'put our logo on it']) assert.equal(wantsEdit(w.nodes(), ask), true, ask)
  for (const ask of ['who made this?', 'download it as a PDF', 'what is this?', 'print it', 'show me my slates']) assert.equal(wantsEdit(w.nodes(), ask), false, ask)
  assert.equal(wantsEdit([], 'make it blue'), false)
  assert.match(TAP_EDIT, /Tap Edit, then say it again/)
  assert.match(source('ui/components/NativeCanvasConversation.jsx'), /viewed:!canEdit && mayEdit \? slateNow : null/)
})

const WORD = /\p{L}{4,}/gu, words = (text) => [...String(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').matchAll(WORD)].map(([word]) => word)
test('no design prints a sentence nobody said, whatever it is and however little they said', async () => {
  // (what a line needs around their own words, and the days and months a date is written out in)
  const FRAME = /^(?:from|with|dear|reply|love|happy|birthday|party|save|date|page|open|saturday|sunday|monday|tuesday|wednesday|thursday|friday|january|february|march|april|june|july|august|september|october|november|december|baby|shower|wedding|invitation|thank|until|till|half|menu|call|write)$/
  for (const [kind, text] of [['invitation', 'Wren and Otis, September 18, in the orchard'], ['invitation', 'Housewarming, Mia and Tom, Saturday 7pm'], ['invitation', 'Baby shower for Priya, May 9'], ['invitation', 'birthday party for Leo, turning 5'], ['card', 'Thank you card for Beatriz, for the sofa, from Leo'], ['menu', 'Rosie: soup 9, bread 4'], ['flyer', 'Yard sale Saturday 9 to 1'], ['poster', 'Science fair'], ['business-card', 'Ana Ruiz, dog walker, 555 0142'], ['post', 'We are open late on Fridays']]) for (const name of new Set([...startersFit(kind, text, NOW).names, 'big-words', 'quiet-frame', 'paper-shapes'])) {
    const made = wordStarter(await loadStarter(name), kind, startersFit(kind, text, NOW).said), theirs = words(text)
    for (const page of made.starter.pages) for (const note of page.notes) for (const word of words(note.text)) assert.ok(FRAME.test(word) || theirs.some((one) => one.slice(0, 4) === word.slice(0, 4)), `${kind} ${name} “${text}” prints “${String(note.text).replace(/\s+/g, ' ')}” (${word})`)
    assert.doesNotMatch(toldOf(made), /I kept “(?:are|I) /)
  }
})
test('what they ask for at the door is done, not printed', async () => {
  for (const [text, printed, never] of [
    ['Spring sale, March 6, 210 Main Street, add our website, fernandfig.com', /fernandfig\.com/, /website|add our/i], ['Spring sale, March 6, 210 Main Street. Put our logo on it', /Spring sale/, /logo/i],
    ['Garden party May 2 at 3 pm, please mention that kids are welcome', /kids are welcome/i, /mention/i],
  ]) for (const name of ['big-words', 'paper-shapes', 'quiet-frame']) {
    const on = wordStarter(await loadStarter(name), 'flyer', startersFit('flyer', text, NOW).said).starter.pages[0].notes.map((note) => String(note.text ?? '').replace(/\s+/g, ' ')).join(' | ')
    assert.match(on, printed, `${name}: ${on}`)
    assert.doesNotMatch(on, never, `${name}: ${on}`)
  }
})
