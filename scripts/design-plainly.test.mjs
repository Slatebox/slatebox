// A design is changed in the words people use: "make his name bigger", "he is turning 6", "make it 30% off", "put our logo on it", with the
// reason behind them. What is printed is what the person said; what nobody understood changes nothing and names what can be said.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { otherwise } from '../web/app/imports/api/common/design/plainly.mjs'
import { calledFrom, loadStarter, pagedPlans, startersFit, toldOf, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { TAP_EDIT, wantsEdit } from '../web/app/imports/ui/components/design/talk.mjs'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'

const NOW = new Date(2026, 11, 24), OFF = { error: 'ai-unavailable' }, source = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
await pageWords()
const MADE = {
  party: ['invitation', 'toasted', 'Birthday party for Leo, turning 5, Saturday January 16 at 2 pm, 14 Elm Street, RSVP to 555 0142'],
  ageless: ['invitation', 'toasted', 'birthday party for Sam sunday 2pm'],
  wedding: ['invitation', 'reef-knot', 'Wedding of Priya and Daniel, June 12, 2027 at 4 pm, Hillcrest Farm, reply by May 1'],
  sale: ['flyer', 'big-words', 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street'],
  bake: ['flyer', 'big-words', 'Bake sale, cookies $2, brownies $4, Friday May 7, 3 to 5 pm, School gym'],
  plain: ['flyer', 'big-words', 'Spring sale, March 6, 10 am to 4 pm, 210 Main Street'],
  leeds: ['invitation', 'paper-shapes', "Come to Olivia's 30th at The Dog and Duck, 14 High Street, Leeds LS1 4AP, 14 March 7.30pm"],
  hochzeit: ['invitation', 'reef-knot', 'Einladung zur Hochzeit von Anna und Lukas am Samstag, 14. Juni 2027 um 14 Uhr, Schloss Benrath, Düsseldorf'],
  lucia: ['invitation', 'paper-shapes', 'Cumpleaños de Lucía, cumple 8 años, sábado 5 de junio a las 17:00, Calle Mayor 12, Madrid'],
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
