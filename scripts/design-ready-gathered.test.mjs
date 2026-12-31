// "Make a flyer for it" after a message that told everything, or with a file beside it (server/design/ready/gathered.mjs): the finished
// page holds what they told there, a fact the writer leaves out is put back or named, and nothing but the person's own words counts as
// theirs. The agent is a stand-in here: it names the sources it is told to, all of them unless a test says otherwise.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { checkAnswer } from './fixtures/design-ready/check.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { filesForAgent } from '../web/app/server/chat-files/prompt.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { readNowhere } from '../web/app/server/design/ready/claims.mjs'
import { about, lostOf, matterFor, mayLack, notOn, numbered, remarksIn, servedWith, spread } from '../web/app/server/design/ready/gathered.mjs'
import { leftOut } from '../web/app/server/design/ready/guard.mjs'
import { asOne, makeReady, pastedIn, servedBy } from '../web/app/server/design/ready/make.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'

await loadContent()
const NOW = new Date('2026-12-28T18:00:00Z')
const COOK = 'Our chili cook-off is Saturday, January 30, noon to 3 pm at VFW Post 246, 18 Mill Road. $8 a bowl, kids under 6 free. Call Dana 555-0119 to enter a pot.'
const FILE = 'Chili cook-off\nSaturday, January 30, noon to 3 pm\nVFW Post 246, 18 Mill Road\n$8 a bowl, kids under 6 free\nCall Dana 555-0119 to enter a pot'
const NEWS = 'Maple Street School news, January\nThe science fair is on Friday, January 22, at 6 pm in the gym. Projects go up from 4 pm.\nThe new library opens on January 12.\nQuestions: office@maplestreet.example, 555-0132'
const event = (words) => ({ occasion: 'day', words: { title: 'Chili cook-off', line: '', day: 'Saturday, January 30', time: 'noon to 3 pm', place: 'VFW Post 246', address: '18 Mill Road', price: '$8 a bowl, kids under 6 free', what: [], notes: [], act: '', reach: 'Call Dana 555-0119', host: '', ...words }, thing: '', lang: 'en', choices: [] })
const news = { occasion: 'news', words: { name: 'Maple Street School news', from: '', lead: { kicker: 'January', title: 'Science fair on January 22', body: 'The science fair is on Friday, January 22, at 6 pm in the gym. Projects go up from 4 pm.' }, facts: [{ about: 'where', value: 'the gym' }], stories: [{ title: 'The new library opens', body: 'The new library opens on January 12.', thing: '' }], dates: [], ask: '', reach: '555-0132', reach2: 'office@maplestreet.example' }, thing: '', lang: 'en', choices: [] }
const told = (message, reply = 'Good. What shall I make?') => ({ message, reply })
const asked = (kind, message, { history = [], file = null, slate = [], board = {}, selection = null } = {}) => designContext(designOf(kind), message, { ...board, nodes: slate.map((text, i) => ({ options: { id: `n${i}`, text } })) }, NOW, history, file ? filesForAgent([{ id: 'a', name: 'notes.txt', kind: 'document', text: file, left: [] }]) : null, null, selection)
const ALONE = ({ n }) => ({ about: [n], takesFrom: [] }), EVERY = ({ sources, n }) => ({ about: [...sources.map((one) => one.n), n], takesFrom: [] })
/** The sources with one of these words in them, by meaning as an agent would. */
const WITH = (...words) => ({ sources, n }) => ({ about: [...sources.filter(({ text }) => words.some((word) => text.includes(word))).map((one) => one.n), n], takesFrom: [] })
const named = (design, names = ALONE) => { const read = numbered(design); return read ? about(design, names(read), NOW) : design }
/** What the page says of theirs, what is still ours on it, and what is named as left out. */
async function made(kind, message, written, { names = EVERY, ruled = false, onFill = () => {}, second = null, nowhere = [], onCheck = () => {}, ...more } = {}) {
  const read = numbered(asked(kind, message, more)), answer = { ...(read && names?.(read)), ...written }
  const both = servedWith(asked(kind, message, more), servedBy, NOW), design = pastedIn(both.design, both.served), shown = []
  let fills = 0
  const same = (request) => [...request.prompts.map(({ content }) => (Array.isArray(content) ? content.map(({ text }) => text).join('') : content)).join('\n').matchAll(/"part":"([^"]+)","text":"((?:[^"\\]|\\.)*)"/g)].map(([, part, text]) => ({ part, text: JSON.parse(`"${text}"`) }))
  const ask = async (step, { function_call: { name }, ...request }) => (name === 'design_fill' && (onFill(), fills += 1), name === 'design_check' && onCheck(request), { toolCall: { name, arguments: JSON.stringify(name === 'design_check' ? checkAnswer(request, undefined, undefined, nowhere) : name === 'design_mend' ? { parts: same(request) } : second && fills > 1 ? { ...answer, ...second(read) } : answer) }, usage: { inputTokens: 3000, outputTokens: 900 } })
  const out = await makeReady({ ask, picture: pictureOf, pixels: pixelsOf, publish: async (page) => { shown.push(page) } }, { design, config: designConfig(), routes: { idea: ruled ? null : { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } }, served: both.served, now: NOW, count: 1 })
  assert.equal(out.state, 'made', message)
  const words = (sample) => shown[0].words.filter((one) => Boolean(one.sample) === sample).map(({ text }) => text.replace(/\s+/g, ' '))
  return { own: words(false).join(' ~ '), open: words(true), left: shown[0].left ?? [], say: shown[0].say ?? '' }
}
const ALL = [/Saturday, January 30/, /noon to 3 pm/, /VFW Post 246/, /18 Mill Road/, /\$8 a bowl/, /555-0119/]
const holds = (page, all, what) => { for (const one of all) assert.match(page.own, one, `${what}: ${page.own}`) }

test('what they told one message earlier stands on the page, however they point at it', async () => {
  for (const [kind, words] of [['flyer', 'Make a flyer for it'], ['flyer', 'Make a flyer for the chili cook-off'], ['flyer', 'make a flyer'], ['poster', 'Haz un cartel para esto']]) {
    const page = await made(kind, words, event(), { history: [told(COOK)] })
    holds(page, ALL, words)
    assert.deepEqual([page.open, page.left], [[], []], words)
  }
  holds(await made('flyer', 'Make a flyer for it', event(), { history: [told('Chili cook-off on Saturday, January 30, noon to 3 pm'), told('At VFW Post 246, 18 Mill Road, $8 a bowl, kids under 6 free. Call Dana 555-0119')] }), ALL, 'told in two messages')
  const letter = await made('newsletter', 'Now make a newsletter with that', news, { history: [told(NEWS)] })
  holds(letter, [/January 22/, /in the gym/, /January 12/, /555-0132/], 'a newsletter')
  assert.doesNotMatch(letter.own, /with that/i)
})

test('what a file says stands on the page, and what the writer leaves out of it is put there or named', async () => {
  for (const words of ['Make a flyer from this', 'make a flyer']) holds(await made('flyer', words, event(), { file: FILE }), ALL, words)
  for (const words of ['make a newsletter', 'a newsletter for our school', 'haz un boletín']) holds(await made('newsletter', words, news, { file: NEWS }), [/January 22/, /in the gym/, /January 12/, /555-0132/], words)
  const page = await made('flyer', 'Make a flyer from this', event({ price: '', reach: '' }), { file: FILE }), all = `${page.own} ~ ${page.left.join(' ~ ')}`
  assert.match(all, /\$8 a bowl/); assert.match(all, /555-0119/)
  assert.doesNotMatch(all, /Mill Road \$8|free Call/, 'one line of the file is no part of the next')
})

test('what they say now goes before what they told, and what only the agent said is not theirs', async () => {
  const later = await made('flyer', 'Make a flyer for it, but it starts at 4 pm now', event({ time: '4 pm' }), { history: [told(COOK)] })
  assert.match(later.own, /4 pm/); assert.doesNotMatch(later.own, /noon/)
  const page = await made('flyer', 'Make a flyer for it', event({ time: '7 pm', address: '', price: '', reach: '' }), { history: [told('Our chili cook-off is Saturday, January 30 at VFW Post 246', 'Shall it start at 7 pm?')] })
  assert.match(page.own, /January 30/); assert.doesNotMatch(page.own, /7 pm/)
})

test('something else they told before is no part of this page', async () => {
  const sale = event({ title: 'Church bake sale', day: 'Saturday, February 6', time: '10 am to 2 pm', place: 'Hollis Hall', address: '', price: '', reach: '' })
  const page = await made('flyer', 'Make a flyer for our church bake sale Saturday February 6, 10 to 2, Hollis Hall', sale, { names: ALONE, history: [told(COOK)] })
  assert.doesNotMatch(`${page.own} ${page.left.join(' ')}`, /chili|Mill Road|\$8|Dana/i)
  // but a fact of it that the writer takes over because they point at it is theirs
  holds(await made('flyer', 'Make a flyer for our bake sale on February 6 at the same place', { ...sale, words: { ...sale.words, title: 'Bake sale', day: 'February 6', time: '', place: 'VFW Post 246', address: '18 Mill Road' } }, { names: ({ n }) => ({ about: [n], takesFrom: [1] }), history: [told(COOK)] }), [/VFW Post 246/, /18 Mill Road/], 'the same place')
  for (const [words, before] of [['Make a birthday card for Leo', 'Our budget: rent $400, food $120'], ['Make a flyer for this Saturday\'s yard sale', COOK]]) { const whole = named(asked('flyer', words, { history: [told(before)] })); assert.equal(whole.words, words); assert.doesNotMatch(`${whole.known}${whole.gave.earlier}`, /rent|chili/i, words) }
})

test('what is taken is what the agent named: the matter that is open, the one the request names, with what put it right', async () => {
  const MIA = 'Our daughter Mia turns 6 on June 5, party at 2pm, 12 Elm St. RSVP to Jen 555-0101', SALE = 'Garage sale Saturday 8am, 40 Oak Ave'
  const taken = (words, before, names, file = null) => named(asked('flyer', words, { history: before.map((one) => told(one)), file }), names).words.split('\n').slice(1).join('\n')
  assert.equal(taken('Make a flyer for it', [MIA, SALE], WITH('Garage')), SALE, 'the last of two')
  assert.equal(taken("Make an invitation for Mia's party", [MIA, SALE], WITH('Mia')), MIA, 'the one it names')
  assert.equal(taken('Make a flyer for it', [COOK, 'Sorry, it is on Sunday, not Saturday'], EVERY), `${COOK}\nSorry, it is on Sunday, not Saturday`, 'put right')
  assert.equal(taken('Make a flyer from this', [MIA], ({ n }) => ({ about: [2, n], takesFrom: [] }), FILE), FILE, 'beside a file it is the file')
  const sale = event({ title: 'Garage sale', day: 'Saturday', time: '8am', place: '40 Oak Ave', address: '', price: '', reach: '' })
  const page = await made('flyer', 'Flyer for the garage sale. It starts at 8am Saturday, 40 Oak Ave', sale, { names: ALONE, history: [told(MIA)] })
  assert.doesNotMatch(`${page.own} ${page.left.join(' ')}`, /Mia|Elm|Jen|0101/)
})

test('a writer that mixes two matters up has none of the other one on the page, and what is off in doubt is said', async () => {
  const MIA = 'Our daughter Mia turns 6 on June 5, party at 2pm, 12 Elm St. RSVP to Jen 555-0101. Make an invitation'
  const mixed = event({ title: 'Garage sale for Mia', day: 'Saturday', time: '8am', place: '40 Oak Ave', address: '12 Elm St', price: '', reach: 'RSVP to Jen 555-0101', notes: [{ text: 'Party at 2pm on June 5' }] })
  for (const words of ['Flyer for the garage sale. It starts at 8am Saturday, 40 Oak Ave', 'Make a flyer for this: garage sale Saturday 8am, 40 Oak Ave', 'Thanks for that! Now a flyer for our garage sale, Saturday 8am, 40 Oak Ave']) {
    const page = await made('flyer', words, mixed, { names: ALONE, history: [told(MIA)] })
    assert.match(page.own, /40 Oak Ave/, words)
    assert.doesNotMatch(`${page.own} ${page.left.join(' ')}`, /Mia|Elm|Jen|0101|June|2pm/, words)
    assert.match(page.say, /I left this out: “Our daughter Mia/, 'told, and on no page yet')
  }
  const page = await made('flyer', 'Make a flyer for my bakery', { ...mixed, words: { ...mixed.words, title: 'My bakery', day: 'June 5', time: '', place: '' } }, { names: ALONE, history: [told(MIA)] })
  assert.doesNotMatch(`${page.own} ${page.left.join(' ')}`, /Mia|Elm|Jen|0101|June/)
  assert.match(page.say, /I left this out: “Our daughter Mia turns…”\. If it belongs on this page, tell me\./)
})

test('a page is remembered by what they typed, never by what a file says, and of a very long file what is not on the page is said', () => {
  const kept = named(asked('flyer', 'Make a flyer from this', { file: FILE }), EVERY)
  assert.match(kept.words, /VFW Post 246/); assert.equal(kept.kept, 'Make a flyer from this')
  assert.match(named(asked('flyer', 'Make a flyer for it', { history: [told(COOK)] }), EVERY).kept, /VFW Post 246/)
  const long = named(asked('flyer', 'Make a flyer from this', { file: `${FILE}\n${'The committee met again and went over the list. '.repeat(120)}` }), EVERY)
  assert.equal(long.words, 'Make a flyer from this'); assert.match(long.known, /VFW Post 246/); assert.equal(long.over.length, 1)
  assert.deepEqual(notOn(long.over, 'Chili cook-off, January 30, VFW Post 246, 18 Mill Road, noon to 3 pm'), ['$8 a bowl, kids under 6 free', 'Call Dana 555-0119 to enter a pot'])
})

const sold = (words) => ({ occasion: 'day', words: { title: '', line: '', day: '', time: '', place: '', address: '', price: '', what: [], notes: [], act: '', reach: '', host: '', ...words }, thing: '', lang: 'en', choices: [] })
const CHAT = ['Garage sale on Saturday', 'Starts 8am', 'Address is 40 Oak Ave', 'cash only'], GARAGE = sold({ title: 'Garage sale', day: 'Saturday', time: '8am', address: '40 Oak Ave', what: [{ text: 'Cash only' }] })
const onIt = (page) => `${page.own} ~ ${page.left.join(' ~ ')}`

test('told in four short messages: all of it is on the page, with an agent, with one that names nothing, and with none', async () => {
  for (const [how, more] of [['named', {}], ['nothing named', { names: null }], ['a number there is not', { names: () => ({ about: [77], takesFrom: [] }) }], ['nobody writes', { ruled: true }]]) {
    const page = await made('flyer', 'make a flyer please', GARAGE, { ...more, history: CHAT.map((one) => told(one)) })
    assert.match(onIt(page), /cash only/i, `${how}: ${JSON.stringify(page)}`)
    for (const one of [/garage sale/i, /Saturday/, /8am/i, /40 Oak Ave/]) assert.match(page.own, one, `${how}: ${JSON.stringify(page)}`)
    assert.doesNotMatch(page.own, /please/i, how)
  }
  // left out by the agent: named to them
  assert.deepEqual((await made('flyer', 'make a flyer please', { ...GARAGE, words: { ...GARAGE.words, what: [] } }, { history: CHAT.map((one) => told(one)) })).left, ['cash only'])
  const [mia, later] = ['Our daughter Mia turns 6 on June 5, party at 2pm, 12 Elm St. RSVP to Jen 555-0101', 'Make an invitation for it, but the party is at 4pm']
  const page = await made('invitation', later, sold({ title: 'Mia turns 6', day: 'June 5', time: '4pm', address: '12 Elm St', reach: 'RSVP to Jen 555-0101' }), { names: (all) => ({ ...EVERY(all), noLonger: ['party at 2pm'] }), history: [told(mia)] })
  for (const one of [/Mia/, /June 5/, /4pm/i, /12 Elm St/, /555-0101/]) assert.match(page.own, one, page.own)
  assert.doesNotMatch(onIt(page), /2pm|(?:^|~ )It(?: ~|$)/)
})

test('a matter that begins with And, On or In: nothing of the one before it, also from an agent that mixes them', async () => {
  const mia = 'Our daughter Mia turns 6 on June 5, party at 2pm, 12 Elm St. RSVP to Jen 555-0101'
  const mixed = sold({ title: 'Garage sale', day: 'Saturday', time: '8am', place: '', address: '12 Elm St', reach: 'RSVP to Jen 555-0101' })
  for (const next of ['On Saturday we have a garage sale, 8am, 40 Oak Ave', 'And we have a garage sale Saturday 8am, 40 Oak Ave', 'In other news: garage sale Saturday 8am, 40 Oak Ave']) {
    const page = await made('flyer', 'Make a flyer for it', mixed, { names: WITH('garage'), history: [told(mia), told(next)] })
    assert.doesNotMatch(onIt(page), /Jen|0101|Elm|Mia|June/, next)
    assert.match(onIt(page), /40 Oak Ave/, next)
  }
})

test('notes on the slate are sources each: all that belong are on the page or named, and none that do not', async () => {
  const REST = ['Q3 budget 48,000', 'Hire two people by May', 'Call the bank 555-0199'], many = (own) => [...Array.from({ length: 40 - own.length }, (_, i) => `Idea ${i + 1}: ticket ${2000 + i}`), ...own]
  const BAKE = ['Bake sale', 'Saturday, March 6, 10am', 'Church hall, 40 Oak Ave', 'Bring cakes to Rosa, 555-0133'], bake = sold({ title: 'Bake sale', day: 'Saturday, March 6', time: '10am', place: 'Church hall', address: '40 Oak Ave' }), ROSA = [/Bake sale/i, /March 6/, /10am/i, /Church hall/i, /40 Oak Ave/, /Rosa/, /555-0133/]
  const SLATES = [
    // own-facts-reader's
    ['the reader\'s four notes', BAKE, 'make a flyer from the notes on this slate', bake, EVERY, ROSA, null],
    ['named', BAKE, 'make a flyer for the bake sale', bake, EVERY, ROSA, null],
    ['beside other notes', [...REST, ...BAKE], 'make a flyer for the bake sale', bake, WITH(...BAKE), ROSA, /budget|48,000|0199|bank/i],
    ['two occasions', [...BAKE, 'Spring fair', 'May 9, 11am', 'Town park', 'Stalls: Ben 555-0144'], 'make a flyer for the bake sale from these notes', bake, WITH(...BAKE), ROSA, /May 9|11am|park|Ben|0144/i],
    ['forty notes', many(BAKE), 'make a flyer from the bake sale notes', bake, WITH(...BAKE), ROSA, /20[0-3]\d|Idea/],
    ['one long note', [BAKE.join('. ')], 'make a flyer from the note', bake, EVERY, ROSA, null],
    ['the order turned round', [...BAKE].reverse(), 'turn these notes into a flyer', bake, EVERY, ROSA, null],
    ['German', ['Flohmarkt', '21. Juli, 11 Uhr', 'Lindenplatz 9', 'Fragen an Jochen 0170 5550177'], 'Mach einen Flyer aus den Notizen', { ...sold({ title: 'Flohmarkt', day: '21. Juli', time: '11 Uhr', address: 'Lindenplatz 9' }), lang: 'de' }, EVERY, [/Flohmarkt/, /21\. Juli/, /11 Uhr/, /Lindenplatz 9/, /Jochen/, /5550177/], null],
    ['Spanish', ['Venta de garaje', '14 de agosto a las 10', 'Calle Sol 22', 'Llamar a Rosa 555-0166'], 'Haz un cartel con las notas', { ...sold({ title: 'Venta de garaje', day: '14 de agosto', time: 'a las 10', address: 'Calle Sol 22' }), lang: 'es' }, EVERY, [/Venta de garaje/, /14 de agosto/, /10/, /Calle Sol 22/, /Rosa/, /555-0166/], null],
    ['an earlier plan', BAKE, 'make a flyer for the bake sale', bake, WITH(...BAKE), ROSA, /Ana|plan with/, [told('We meet Sunday the 14th to plan with Ana')]],
    ['an agent that mixes', [...BAKE, 'Mia turns 6, June 5, call Jen 555-0101'], 'make a flyer for the bake sale', sold({ title: 'Bake sale', day: 'June 5', time: '10am', place: 'Church hall', reach: 'Call Jen 555-0101' }), WITH(...BAKE), [/March 6/, /40 Oak Ave/, /555-0133/], /Jen|0101|June|Mia/],
  ]
  for (const [what, slate, words, answer, names, all, none, history = []] of SLATES) {
    const page = await made(/cartel/.test(words) ? 'poster' : 'flyer', words, answer, { names, slate, history })
    for (const one of all) assert.match(onIt(page), one, `${what}: ${onIt(page)}`)
    if (none) assert.doesNotMatch(onIt(page), none, what)
  }
  // nothing named: the notes are not taken, and it is said
  const none = await made('flyer', 'make a flyer from the notes on this slate', bake, { names: null, slate: BAKE })
  assert.match(none.say, /^I left this out: “Church hall…”\. If it belongs on this page, tell me\./)
  // the ones they chose are what "this" is
  const chosen = await made('flyer', 'make a flyer of this', bake, { names: null, slate: [...REST, ...BAKE], selection: { kind: 'notes', ids: ['n3', 'n4', 'n5', 'n6'], count: 4 } })
  for (const one of ROSA) assert.match(onIt(chosen), one)
  assert.doesNotMatch(onIt(chosen), /budget|0199/)
})

test('a note a board still hides is no source, whatever is asked: nobody reads it, and nothing of it is given', async () => {
  const quiz = (laneId) => ({ creative: { model: { kind: 'workshop', workshop: { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['n1'] }] } } } } })
  const slate = ['Science quiz on Friday', 'The answer is 42 newtons, ask Vera 555-0188', 'Room 7']
  const design = asked('flyer', 'make a flyer from the notes on this slate', { slate, board: quiz('tray') }), whole = named(design, EVERY)
  assert.doesNotMatch(JSON.stringify([design, whole, numbered(design)]), /42 newtons|Vera|0188/)
  assert.match(whole.words, /Room 7/)
  assert.match(named(asked('flyer', 'make a flyer from the notes on this slate', { slate, board: quiz('yes') }), EVERY).words, /42 newtons/, 'answered, it is in sight')
  const page = await made('flyer', 'make a flyer from the notes on this slate', sold({ title: 'Science quiz', day: 'Friday', place: 'Room 7', line: 'The answer is 42 newtons', reach: 'Ask Vera 555-0188' }), { slate, board: quiz('tray') })
  assert.doesNotMatch(`${onIt(page)} ${page.say}`, /42|Vera|0188/)
})

test('what they put right is on no page, also from an agent that writes the old one, and is not named as left out', async () => {
  const history = ['Garage sale on June 12', 'Starts 8am at 40 Oak Ave', 'Sorry, it is June 13'].map((one) => told(one)), names = (all) => ({ ...EVERY(all), noLonger: ['June 12', '8am'] })
  for (const day of ['June 13', 'June 12']) {
    const page = await made('flyer', 'make a flyer please, from 9am', sold({ title: 'Garage sale', day, time: day === 'June 13' ? '9am' : '8am', address: '40 Oak Ave' }), { names, history })
    for (const one of [/June 13/, /9am/i, /40 Oak Ave/]) assert.match(onIt(page), one, JSON.stringify(page))
    assert.doesNotMatch(onIt(page), /June 12|8am|sorry/i, JSON.stringify(page))
    // (which one was taken out is said, so that a wrong one is seen)
    assert.match(page.say, /You put this right later, so I left out the earlier “June 12”, “8am”\./)
  }
})

test('an agent that takes a true fact for one that was put right: it stays, or is said', async () => {
  const page = (words) => event({ place: '', address: '', price: '', reach: '', time: '', ...words }), run = (history, words, noLonger) => made('flyer', 'make a flyer please', page(words), { history: history.map((one) => told(one)), names: (all) => ({ ...EVERY(all), noLonger }) })
  // nothing of its kind came later: a phone and then an hour, an hour and then a price, a price and then a day
  for (const [history, words, noLonger, fact] of [
    [['Yard sale June 5, call 555-0119', 'kids welcome, from 9 am'], { title: 'Yard Sale', day: 'June 5', time: '9 am', what: [{ text: 'Kids welcome' }], reach: 'Call 555-0119' }, '555-0119', /555-0119/],
    [['Bake sale Saturday at 3 pm, 12 Oak Street', 'cookies are $2'], { title: 'Bake Sale', day: 'Saturday', time: '3 pm', address: '12 Oak Street', price: 'Cookies $2' }, '3 pm', /3 pm/],
    [['Pancake breakfast: adults $5, kids $3', 'Sunday at the pier'], { title: 'Pancake Breakfast', day: 'Sunday', place: 'The pier', price: 'Kids $3' }, 'adults $5', /\$5/],
    [['Flohmarkt am 5. Juli ab 15 Uhr', 'Standgebühr 8 €'], { title: 'Flohmarkt', day: '5. Juli', time: 'ab 15 Uhr', price: 'Standgebühr 8 €' }, '5. Juli', /5\. Juli/],
  ]) { const out = await run(history, words, [noLonger]); assert.match(onIt(out), fact, JSON.stringify(out)); assert.doesNotMatch(out.say, /put this right/) }
  // two hours of one evening, and the wrong one named: code cannot tell, so they are told, whether the agent wrote it or not
  const jazz = await run(['Jazz night June 5, doors 7 pm, show 8 pm', 'no, doors 6 pm'], { title: 'Jazz Night', day: 'June 5', time: 'Show 8 pm', what: [{ text: 'Doors 6 pm' }] }, ['8 pm'])
  assert.match(onIt(jazz), /6 pm/); assert.match(jazz.say, /“8 pm”/)
  // the wrong day beside the right one, on the page the agent wrote: only the right one is on it
  const both = await run(['Garage sale on June 12, 8am', 'Sorry, it is June 13'], { title: 'Garage sale', day: 'June 13', time: '8am', what: [{ text: 'June 12' }] }, ['June 12'])
  assert.match(both.own, /June 13/); assert.doesNotMatch(onIt(both), /June 12/); assert.match(both.say, /“June 12”/)
  const gone = await run(['Jazz night June 5, doors 7 pm, show 8 pm', 'no, doors 6 pm'], { title: 'Jazz Night', day: 'June 5', time: 'Doors 6 pm' }, ['8 pm'])
  assert.match(gone.say, /“8 pm”/); assert.ok(!gone.left.includes('show'), JSON.stringify(gone.left))
})

test('an answer that names nothing is asked for once more, and one that names them is asked once', async () => {
  const count = async (names) => { let fills = 0; await made('flyer', 'make a flyer please', GARAGE, { names, history: CHAT.map((one) => told(one)), onFill: () => { fills += 1 } }); return fills }
  assert.deepEqual([await count(null), await count(EVERY)], [2, 1])
})

test('an ordinary request in one message: nothing of how they put it is named as left out, and a fact that is not on the page is', async () => {
  const page = (words) => event({ place: '', address: '', price: '', reach: '', time: '', ...words })
  for (const [kind, message, words, onlyToUs, lang = 'en'] of [
    ['flyer', 'Flyer for my yard sale, everything must go, Sunday 8am, 22 Pine St, keep it simple and easy to read from a car', { title: 'Yard Sale', day: 'Sunday', time: '8am', address: '22 Pine St', what: [{ text: 'Everything must go' }] }, ['keep it simple and easy to read from a car']],
    ['poster', 'Poster for the jazz night at Blue Door, June 12, 8 pm, tickets $15 at the door. The band is the Hill Trio, they are fantastic', { title: 'Jazz Night', day: 'June 12', time: '8 pm', place: 'Blue Door', price: '$15 at the door', what: [{ text: 'Hill Trio' }] }, ['they are fantastic']],
    ['flyer', 'Make a flyer for our bake sale on June 5. We did one last year but nobody could read it.', { title: 'Bake Sale', day: 'June 5' }, ['We did one last year but nobody could read it.']],
    ['flyer', 'Hi there! Hope you can help. I need a flyer for our car boot sale on July 4 at Mill Field, sellers from 7am', { title: 'Car Boot Sale', day: 'July 4', place: 'Mill Field', what: [{ text: 'Sellers from 7am' }] }, ['Hi there! Hope you can help.']],
    ['flyer', 'Wir eröffnen am 3. März unser Café in der Lindenstraße 4, mach einen Flyer, die Leute sollen Lust auf Kuchen bekommen', { title: 'Unser Café eröffnet', day: '3. März', address: 'Lindenstraße 4' }, ['die Leute sollen Lust auf Kuchen bekommen'], 'de'],
    ['plakat', 'Plakat für unser Chorkonzert am 12. Juni um 19 Uhr in der Kirche. Letztes Jahr kamen wenige Leute, das soll anders werden', { title: 'Chorkonzert', day: '12. Juni', time: '19 Uhr', place: 'Kirche' }, ['Letztes Jahr kamen wenige Leute, das soll anders werden'], 'de'],
    ['flyer', 'Haz un cartel para la fiesta del barrio el 5 de julio a las 18 h en la plaza Mayor, con música en vivo, que se vea alegre', { title: 'Fiesta del barrio', day: '5 de julio', time: '18 h', place: 'Plaza Mayor', what: [{ text: 'Música en vivo' }] }, ['que se vea alegre'], 'es'],
  ]) assert.deepEqual((await made(kind, message, { ...page(words), onlyToUs, lang })).left, [], message)
  const sale = page({ title: 'Garage Sale', day: 'Saturday', time: '9 to 2', address: '48 Birch Lane', what: [{ text: 'Furniture, toys, tools' }] }), request = 'Garage sale flyer. Furniture, toys, tools. Saturday 9 to 2. 48 Birch Lane. Cash only.'
  assert.deepEqual((await made('flyer', request, { ...sale, onlyToUs: [] })).left, ['Cash only'])
  assert.deepEqual((await made('flyer', request, sale)).left, [], 'an answer without a word on it: nobody has told them apart')
})

test('told in more messages: what the agent says was only said to us is not named, and every fact it left out is', async () => {
  const history = ['Hi there! Hope you can help', 'We have a garage sale on June 12, 8am, my wife likes things tidy', 'cash only', 'bring boxes, call Lou 555-0142'].map((one) => told(one))
  const written = event({ title: 'Garage sale', day: 'June 12', time: '8am', place: '', address: '', price: '', reach: '' }), told_ = (page) => [page.own, ...page.left, page.say].join(' ~ ')
  const says = (onlyToUs) => made('flyer', 'make a flyer please, something cheerful', written, { history, names: (all) => ({ ...EVERY(all), noLonger: [], onlyToUs }) })
  const right = await says(['Hi there! Hope you can help', 'my wife likes things tidy', 'something cheerful'])
  assert.doesNotMatch(told_(right), /Hi there|Hope you|tidy|cheerful/)
  for (const fact of [/cash only/i, /bring boxes/i, /555-0142/]) assert.match(told_(right), fact)
  // a number is never only said to us, whatever the agent says of it, and words that they did not say take nothing away
  const wrong = await says(['call Lou 555-0142', 'June 12, 8am', 'cash and cards'])
  for (const fact of [/cash only/i, /555-0142/, /June 12/]) assert.match(told_(wrong), fact)
  // an agent that says nothing of it: too much is named, and nothing is lost in silence
  assert.match(told_(await says([])), /cash only/i)
})

test('a condition the agent takes for a remark is named, and so is a headline that stands nowhere on the page', async () => {
  const page = (words) => event({ place: '', address: '', price: '', reach: '', time: '', ...words })
  for (const [message, words, onlyToUs, fact, lang = 'en'] of [
    ['Flyer for the picnic on June 5 in Elm Park, bring a chair', { title: 'Picnic', day: 'June 5', place: 'Elm Park' }, ['bring a chair'], /bring a chair/],
    ['Flyer für den Flohmarkt am 5. Juni am Hafen, nur Barzahlung', { title: 'Flohmarkt', day: '5. Juni', place: 'Hafen' }, ['nur Barzahlung'], /nur Barzahlung/, 'de'],
    ['Make a flyer for our science fair on February 11 at 6 pm in the gym', { title: 'A night to wonder', day: 'February 11', time: '6 pm', place: 'The gym' }, [], /science fair/],
    ['Mach einen Flyer für unser Sommerfest am 5. Juli im Garten', { title: 'Komm vorbei', day: '5. Juli', place: 'Garten' }, [], /Sommerfest/, 'de'],
  ]) { const out = await made('flyer', message, { ...page(words), onlyToUs, lang }); assert.match(onIt(out), fact, JSON.stringify(out)) }
  // where the page has it, and where the request only points at what they told: nothing is named
  const fair = await made('flyer', 'Make a flyer for our science fair on February 11', { ...page({ title: 'Science Fair', day: 'February 11' }), onlyToUs: [] })
  assert.deepEqual(fair.left, [])
  const points = await made('invitation', 'an invitation for the party please', { ...page({ title: 'Mia turns 6', day: 'June 5' }), onlyToUs: [] }, { history: [told('Mia turns 6 on June 5')] })
  assert.deepEqual(points.left, [])
})

test('a part of a sentence that is not on the page is named though the rest of the sentence is, and nothing when all of it is there', async () => {
  const page = (words) => event({ place: '', address: '', price: '', reach: '', time: '', ...words }), sale = { title: 'Garage sale', day: 'June 5', time: '8 am' }
  for (const [message, words, left, { lang = 'en', history = [], slate = [] } = {}] of [
    ['Make a flyer for our garage sale with free lemonade for kids, June 5, 8 am', sale, /free lemonade/],
    ['Make a flyer for the garage sale on June 5 and say cash only', sale, /cash only/],
    ['Flyer for the picnic in Elm Park on June 5 but no dogs in the park', { title: 'Picnic', day: 'June 5', place: 'Elm Park' }, /no dogs/],
    ['make a flyer please', { title: 'Garage sale', day: 'June 12', address: '40 Oak Ave' }, /cash only/, { history: [told('Garage sale June 12 at 40 Oak Ave and it is cash only')] }],
    ['Mach einen Flyer für den Flohmarkt am 5. Juni am Hafen und schreib dazu nur Barzahlung', { title: 'Flohmarkt', day: '5. Juni', place: 'Hafen' }, /nur Barzahlung/, { lang: 'de' }],
    ['Haz un cartel para el mercadillo del 5 de junio y pon solo efectivo', { title: 'Mercadillo', day: '5 de junio' }, /solo efectivo/, { lang: 'es' }],
    ['Garage sale flyer. June 5, 8 am.', { ...sale, title: 'Big bargains' }, /Garage sale/],
    ['Make a flyer for our science fair on June 5 at 6 pm', { title: 'A night to wonder', day: 'June 5', time: '6 pm' }, /science fair/],
    // (with a note on the slate that has nothing to do with it, and with an earlier message the request builds on)
    ['Make a flyer for our science fair', { title: 'A night to wonder' }, /science fair/, { slate: ['Buy milk'] }],
  ]) { const out = await made('flyer', message, { ...page(words), onlyToUs: [], lang }, { history, slate }); assert.match(out.left.join(' ~ '), left, `${message} ${JSON.stringify(out)}`) }
  for (const [message, words, lang = 'en'] of [
    ['Make a flyer for our garage sale with free lemonade for kids, June 5, 8 am', { ...sale, what: [{ text: 'Free lemonade for kids' }] }],
    ['Can you make a garage sale flyer please, June 5, 8 am', sale],
    ['Make a flyer for my yoga class on June 5 at 8 am, people should bring their own mat', { title: 'Yoga class', day: 'June 5', time: '8 am', what: [{ text: 'Bring a mat' }] }],
    ['Faz um cartaz para a festa junina no dia 14 de junho às 16h', { title: 'Festa junina', day: '14 de junho', time: '16h' }, 'pt'],
  ]) assert.deepEqual((await made('flyer', message, { ...page(words), onlyToUs: [], lang })).left, [], message)
})

test('what the page says in no words at all is found by the second reading and named, in their words alone', async () => {
  const ask = 'Make a flyer for our garage sale with live music and pony rides, June 5, 8 am, my wife likes things tidy', words = { ...event({ title: 'Garage sale', day: 'June 5', time: '8 am', place: '', address: '', price: '', reach: '', line: 'Come and look around' }), onlyToUs: ['my wife likes things tidy'] }
  let seen = null
  const page = await made('flyer', ask, words, { nowhere: ['live music and pony rides', 'my wife likes things tidy', 'a magician', 'garage sale', 'June 5'], onCheck: ({ prompts }) => { seen = prompts[0].content[0].text } })
  assert.deepEqual(page.left, ['live music and pony rides'], 'no word they never said, none that stands there, nothing only said to us')
  assert.match(JSON.parse(/```json\n([^]*)\n```/.exec(seen)[1]).page.join(' '), /Garage sale/, 'the reader sees the page')
  assert.deepEqual((await made('flyer', ask, words, { nowhere: [] })).left, [], 'a page said in other words is left in peace')
  // a request without a day that comes after earlier messages: only the reader knows whether its subject is on the page
  const later = await made('flyer', 'Make a flyer for our science fair', { ...words, words: { ...words.words, title: 'A night to wonder', line: '' }, onlyToUs: [] }, { history: [told('It is on June 5 at 8 am')], nowhere: ['science fair'] })
  assert.match(later.left.join(' '), /science fair/)
})

test('a page made of their words alone is read once more when words of theirs are nowhere on it, and only then', async () => {
  const page = (words) => ({ ...event({ place: '', address: '', price: '', reach: '', ...words }), onlyToUs: ['my wife likes things tidy'] })
  const ask = 'Make a flyer for our garage sale on June 5 at 8 am with live music and pony rides', sale = { title: 'Garage sale', day: 'June 5', time: '8 am' }
  let read = 0
  const count = { nowhere: ['live music and pony rides'], onCheck: () => { read += 1 } }
  assert.deepEqual((await made('flyer', ask, page(sale), count)).left, ['live music and pony rides'])
  assert.equal(read, 1)
  assert.doesNotMatch((await made('flyer', 'no, at noon', page({ title: 'Bake sale', day: 'Saturday', time: 'noon' }), { history: [told('Bake sale Saturday at 9 am')] })).left.join(' ~ '), /^no$|~ no\b/, 'an answer is no condition')
  // nothing is missing, or only what was said to us: no second reading is paid for
  read = 0
  for (const [message, words] of [['Make a flyer for our garage sale on June 5 at 8 am', sale], ['Make a flyer for our garage sale on June 5 at 8 am, my wife likes things tidy', sale]]) assert.deepEqual((await made('flyer', message, page(words), count)).left, [], message)
  assert.equal(read, 0)
})

test('a wish that only points is no headline, whatever became of the one the agent wrote', async () => {
  const page = (words) => ({ ...event({ title: '', place: '', price: '', reach: '', ...words }), onlyToUs: [] })
  for (const [message, before, words, holds, lang = 'en'] of [
    ['make a flyer for that', 'On Sunday we give away kittens, 3 pm, 9 Lake Road', { day: 'Sunday', time: '3 pm', address: '9 Lake Road' }, /kittens/i],
    ['make a flyer for that', 'On Sunday we give away kittens, 3 pm, 9 Lake Road', { title: 'Half off everything', day: 'Sunday', time: '3 pm', address: '9 Lake Road' }, /kittens/i],
    ['mach einen Flyer dafür', 'Am Sonntag verschenken wir Kätzchen, 15 Uhr, Seeweg 9', { day: 'Sonntag', time: '15 Uhr', address: 'Seeweg 9' }, /Kätzchen/, 'de'],
    ['haz un cartel para esto', 'El domingo regalamos gatitos, 15:00, calle Lago 9', { day: 'Domingo', time: '15:00', address: 'Calle Lago 9' }, /gatitos/i, 'es'],
  ]) {
    const out = await made('flyer', message, { ...page(words), lang }, { history: [told(before)] })
    assert.match(out.own, holds, `${message} ${JSON.stringify(out)}`)
    assert.deepEqual(out.left, [], 'all of it is on the page, on more lines than one')
    assert.doesNotMatch(out.own, /(?:^|~ )(?:that|esto|dafür|mach|haz|make)(?!\p{L})/iu, JSON.stringify(out))
  }
  // a request that names the page after a day and a place were told: that is its headline
  const sale = await made('flyer', 'make a flyer for our bake sale', page({ day: 'June 5', place: 'Elm Park' }), { history: [told('It is on June 5 in Elm Park')] })
  assert.match(sale.own, /bake sale/i)
  // one that says where it hangs or whom it is for, after they told what it is about: no headline
  for (const message of ['make a flyer for the shop window', 'make a flyer for the neighbors', 'can I have a flyer for my boss']) {
    const out = await made('flyer', message, page({ day: 'Saturday', time: '9 am' }), { history: [told('Bake sale on Saturday at 9 am')] })
    assert.match(out.own, /bake sale/i, message)
    assert.doesNotMatch(out.own, /window|neighbors|boss/i, message)
  }
})

test('the agent names the matter in their words, and the headline and what is missing go by it', async () => {
  const page = (words) => ({ ...event({ title: '', place: '', address: '', price: '', reach: '', ...words }), onlyToUs: [] }), names = (matter) => (all) => ({ ...EVERY(all), matter })
  const FAIR = ['The money goes to the new playground', 'June 5 at 2 pm in the school yard'].map((one) => told(one)), SALE = [told('Bake sale on June 5 at 9 am')]
  // the same words in the same places: only a reader knows which of the two is what the page is for
  assert.match((await made('flyer', 'make a flyer for the summer fair', page({ day: 'June 5', time: '2 pm' }), { history: FAIR, names: names('summer fair') })).own, /^summer fair/i)
  const hangs = await made('flyer', 'make a flyer for the shop window', page({ day: 'June 5', time: '9 am' }), { history: SALE, names: names('Bake sale') })
  assert.match(hangs.own, /^bake sale/i)
  assert.doesNotMatch(hangs.own, /window/i)
  // one they never said, one that only points, and one of a message that was not named count for nothing
  for (const [matter, pick] of [['Grand opening', EVERY], ['that', EVERY], ['Grandpa turns 80', WITH('Bake')]]) {
    const out = await made('flyer', 'make a flyer for that', page({ day: 'June 5', time: '9 am' }), { history: [told('Grandpa turns 80 on May 2'), ...SALE], names: (all) => ({ ...pick(all), ...(pick === EVERY && { about: WITH('Bake')(all).about }), matter }) })
    assert.match(out.own, /^bake sale/i, matter)
    assert.doesNotMatch(out.own, /opening|grandpa|that/i, matter)
  }
  // a day alone, all of it in one string, and a matter with a day that was put right later: none of them is one
  for (const [matter, more] of [['June 5', {}], ['Bake sale on June 5 at 9 am, homemade cakes and pies and bread from our choir', {}], ['Bake sale on June 5', { noLonger: ['June 5'] }]]) {
    const out = await made('flyer', 'make a flyer for that', page({ day: more.noLonger ? 'June 6' : 'June 5', time: '9 am' }), { history: [told('Bake sale on June 5 at 9 am, homemade cakes and pies and bread from our choir'), ...(more.noLonger ? [told('no, June 6')] : [])], names: (all) => ({ ...EVERY(all), ...more, matter }) })
    assert.match(out.own, /^bake sale(?: ~|$)/i, `${matter} ${JSON.stringify(out)}`)
    if (more.noLonger) assert.doesNotMatch([out.own, ...out.left].join(' '), /June 5/)
  }
  // a day that is part of the name stays in it (their day and hour stand on the page: one without them is made the usual way, design-ready-held.test.mjs)
  for (const [matter, earlier, when, lang = 'en'] of [['First Friday Art Walk', 'First Friday Art Walk on January 8 at 6 pm', { day: 'January 8', time: '6 pm' }], ['Sunday brunch', 'Sunday brunch at 10 am', { day: '', time: '10 am' }], ['5K fun run', '5K fun run on March 6 at 8 am', { day: 'March 6', time: '8 am' }], ['Bal du 14 juillet', 'Bal du 14 juillet à 21h', { day: '', time: '21h' }, 'fr'], ['Fiesta del Cinco de Mayo', 'Fiesta del Cinco de Mayo a las 18:00', { day: '', time: '18:00' }, 'es']]) {
    const out = await made('flyer', 'make a flyer for that', { ...page(when), lang }, { history: [told(earlier)], names: names(matter) })
    assert.ok(out.own.toLowerCase().startsWith(matter.toLowerCase()), `${matter} ${JSON.stringify(out)}`)
  }
  // a day the page has nowhere else is never cut off: a sign that says only "Closed" is no sign
  for (const [matter, earlier, back, lang = 'en'] of [['Closed on Monday', 'Closed on Monday, back Tuesday 8 am', 'Back Tuesday 8 am'], ['Geschlossen am Montag', 'Geschlossen am Montag, ab Dienstag 8 Uhr wieder da', 'Ab Dienstag 8 Uhr wieder da', 'de'], ['Cerrado el lunes', 'Cerrado el lunes, volvemos el martes a las 8:00', 'Volvemos el martes a las 8:00', 'es']]) {
    const out = await made('flyer', 'make a flyer for that', { ...page({ day: '', time: '', what: [{ text: back }] }), lang }, { history: [told(earlier)], names: names(matter) })
    assert.ok(out.own.toLowerCase().startsWith(matter.toLowerCase()), `${matter} ${JSON.stringify(out)}`)
  }
  // all of it is on the page, on lines of its own, and the asking itself is no fact
  for (const [message, earlier, words] of [['mach einen Flyer dafür', '1. Mai Fest um 11 Uhr am Hafen', { title: '1. Mai Fest', day: '', time: '11 Uhr', place: 'Hafen' }], ['mach ein Schild dafür', 'Geschlossen am Montag', { title: 'Geschlossen am Montag', day: '', time: '' }]]) assert.deepEqual((await made('flyer', message, { ...page(words), lang: 'de' }, { history: [told(earlier)], names: names(words.title) })).left, [], message)
  assert.deepEqual((await made('flyer', 'haz un cartel para esto', { ...page({ title: 'Fiesta del Cinco de Mayo', time: '18:00', place: 'La plaza' }), lang: 'es' }, { history: [told('Fiesta del Cinco de Mayo a las 18:00 en la plaza')], names: names('Fiesta del Cinco de Mayo') })).left, [])
  // a sentence that ends in "for this" tells something, and only the asking itself is owed to nobody; the second reading sees nothing here
  for (const [message, said] of [['make a flyer for that. We need helpers for this', 'We need helpers for this'], ['make a flyer for that. Wear aprons for this please', 'Wear aprons for this please'], ['mach einen Flyer dafür. Wir suchen noch Helfer dafür', 'Wir suchen noch Helfer dafür'], ['haz un cartel para esto. Buscamos voluntarios para esto', 'Buscamos voluntarios para esto'], ['make a flyer for that. Please make a cake for this', 'make a cake for this'], ['mach einen Flyer dafür. Bitte macht einen Kuchen dafür', 'macht einen Kuchen dafür']]) {
    const { left } = await made('flyer', message, page({ title: 'Bake sale', day: 'June 5', time: '9 am' }), { history: [told('Bake sale on June 5 at 9 am')], names: names('Bake sale') })
    assert.ok(left.some((one) => one.includes(said.split(' ').at(-3))), `${message} -> ${JSON.stringify(left)}`)
  }
  // the hour of the party is not the end of its music, and its place not where one parks
  for (const [line, note, words] of [['Music until 10 pm', 'Music', { time: '10 pm' }], ['Parking at Oak Street', 'Parking', { time: '2 pm', address: 'Oak Street' }], ['Street party until 10 pm', 'Come along', { time: '10 pm' }], ['Yard open until noon', 'Yard', { time: 'noon' }], ['Musik bis 22 Uhr', 'Musik', { time: '22 Uhr' }]]) {
    const { left } = await made('flyer', 'make a flyer for that', page({ title: 'Street party', day: 'June 5', time: '', ...words, what: [{ text: note }] }), { history: [told('Street party on June 5'), told(line)], names: names('Street party') })
    assert.ok(left.some((one) => one.includes(line.split(' ').at(-3))), `${line} -> ${JSON.stringify(left)}`)
  }
  // what one does there is missing and its place stands as the party's: the second reading is asked
  let read = 0
  const lone = await made('flyer', 'make a flyer for that', page({ title: 'Street party', day: 'June 5', time: '', address: 'Oak Street' }), { history: [told('Street party on June 5'), told('Parking at Oak Street')], names: names('Street party'), nowhere: ['Parking'], onCheck: () => { read += 1 } })
  assert.equal(read, 1); assert.ok(lone.left.some((one) => /parking/i.test(one)), JSON.stringify(lone.left))
  // and nothing is named that the page does say: a span of hours, a line that has all of it, a sentence about the page's own matter
  for (const [line, words] of [['Street party 2 pm until 10 pm', { time: '2 – 10 pm' }], ['Street party until 10 pm', { time: 'until 10 pm' }], ['Music until 10 pm', { time: '2 pm', what: [{ text: 'Music until 10 pm' }] }], ['The street party is in Elm Park at 2 pm', { time: '2 pm', place: 'Elm Park' }]]) {
    const { left } = await made('flyer', 'make a flyer for that', page({ title: 'Street party', day: 'June 5', time: '', ...words }), { history: [told('Street party on June 5'), told(line)], names: names('Street party') })
    assert.deepEqual(left, [], line)
  }
  // the agent names no matter, and the day was put right: no little word hangs behind the headline
  const bare = await made('flyer', 'make a flyer for that', page({ day: 'June 6', time: '9 am' }), { history: [told('Bake sale on June 5 at 9 am'), told('no, June 6')], names: (all) => ({ ...EVERY(all), noLonger: ['June 5'], matter: '' }) })
  assert.match(bare.own, /^bake sale(?: ~|$)/i)
  // a headline of the agent that leaves the matter out: it is named, also when the request has no day of its own
  const wonder = await made('flyer', 'make a flyer for our science fair', page({ title: 'A night to wonder', day: 'June 5', time: '6 pm' }), { history: [told('It is on June 5 at 6 pm')], names: names('science fair') })
  assert.match(wonder.left.join(' '), /science fair/)
})

test('"at ten" does not say "until ten", in any of the languages, and a span of hours does', async () => {
  const page = (words) => ({ ...event({ place: '', address: '', price: '', reach: '', ...words }), onlyToUs: [] })
  for (const [line, time, missing, lang = 'en'] of [
    ['Abierto hasta las 22:00', 'Abierto a las 22:00', true, 'es'], ['Ouvert jusqu\'à 22h', 'Ouvert à 22h', true, 'fr'], ['Aberta até às 22h', 'Aberta às 22h', true, 'pt'], ['Geöffnet bis 22 Uhr', 'Geöffnet 22 Uhr', true, 'de'], ['Open until 10 pm', 'Open 10 pm', true],
    ['Abierto de 10:00 hasta las 22:00', 'Abierto de 10:00 a las 22:00', false, 'es'], ['Ouvert de 8h jusqu\'à 22h', 'Ouvert de 8h à 22h', false, 'fr'], ['Aberta das 14h até às 22h', 'Aberta das 14h às 22h', false, 'pt'], ['Open 2 pm until 10 pm', 'Open 2 pm to 10 pm', false], ['Open noon until 10 pm', 'Open noon – 10 pm', false], ['Open until 10 pm', 'Open until 10 pm', false],
  ]) {
    const { left, own } = await made('flyer', 'make a flyer for that', { ...page({ title: 'Mercado', day: 'June 5', time }), lang }, { history: [told('Mercado June 5'), told(line)], names: (all) => ({ ...EVERY(all), matter: 'Mercado' }) })
    // (put right on the page itself, or named)
    assert.ok(missing ? left.length > 0 || own.includes(line) : left.length === 0, `${line} / ${time} -> ${JSON.stringify([own, left])}`)
  }
  // (a day in front of it is no hour)
  const design = { its: ['Party until 10 pm'], words: 'Party until 10 pm', turns: [], gave: null }
  for (const [on, missing] of [['Party June 5 to 10 pm', true], ['Party 5/6 to 10 pm', true], ['Party 2 to 10 pm', false], ['Party 2\nto 10 pm', true]]) assert.equal(lostOf(design, on, []).length > 0, missing, on)
})

test('an agent that leaves open what the page is for is asked once more, and one that says it is not', async () => {
  const page = (title) => ({ ...event({ title, day: 'June 5', time: '2 pm', place: '', address: '', price: '', reach: '' }), onlyToUs: [] }), FAIR = ['The money goes to the new playground', 'Summer fair on June 5 at 2 pm'].map((one) => told(one))
  const asks = async (title, matter, { message = 'make a flyer for that', history = FAIR } = {}) => { let n = 0; await made('flyer', message, page(title), { history, names: (all) => ({ ...EVERY(all), matter }), onFill: () => { n += 1 } }); return n }
  assert.deepEqual([await asks('', ''), await asks('Summer fair', ''), await asks('', 'Summer fair')], [2, 1, 1])
  // with nothing but the request there is nothing to mix up
  assert.equal(await asks('', '', { message: 'make a flyer for our summer fair', history: [] }), 1)
  // and when it stays open the page is read again, though only one word of weight in a row is missing
  let read = 0
  const { left } = await made('flyer', 'make a flyer about the bake sale for the shop window', { ...page(''), words: { ...page('').words, time: '9 am', place: 'St Mary hall' } }, { history: [told('June 5 at 9 am'), told('St Mary hall')], names: (all) => ({ ...EVERY(all), matter: '' }), nowhere: ['bake sale'], onCheck: () => { read += 1 } })
  assert.equal(read, 1); assert.match(left.join(' '), /bake sale/)
  // nor is it lost when that reading sees nothing
  assert.match((await made('flyer', 'make a flyer for the summer fair', page(''), { history: FAIR.slice(0, 1), names: (all) => ({ ...EVERY(all), matter: '' }) })).left.join(' '), /summer fair/)
})

test('each check for itself: what is only said to us, a lone answer, half of a condition, a name with its day, what is nowhere', () => {
  const design = (...its) => ({ its, words: its.join('\n'), turns: [], gave: null }), none = { words: '', turns: [] }
  // a number, a day, an address or a name is no remark, with no condition beside it
  for (const one of ['the ponies come at 9', 'write to lou@example.org', 'the band is called Riverside', 'my neighbor Burt opens the gate']) assert.deepEqual(remarksIn([one], '', none), [], one)
  assert.deepEqual(remarksIn(['make it cheerful'], '', none), ['make it cheerful'])
  // one word of a condition on the page is not the condition, and "no" by itself is an answer
  assert.deepEqual(lostOf(design('Garage sale with free lemonade'), 'Garage sale\nFree parking', []), ['free lemonade'])
  assert.deepEqual(lostOf(design('Garage sale and cash only'), 'Garage sale\nCash prizes', []), ['cash only'])
  assert.deepEqual(lostOf(design('Bake sale', 'no'), 'Bake sale', []), [])
  // a day that belongs to the name stays though the page has it on a line of its own
  assert.equal(matterFor('Spring sale May 1', 'May 1'), 'Spring sale May 1')
  assert.equal(matterFor('Spring sale on May 1', 'May 1'), 'Spring sale')
  // said on several lines under its own headline, and never when a condition is in it
  assert.equal(spread('1. Mai Fest um 11 Uhr am Hafen', '1. Mai Fest\n11 Uhr\nHafen', '1. Mai Fest'), true)
  assert.equal(spread('Street party with free entry', 'Street party with\nentry\nfree', 'Street party'), false)
  // what it is about is nowhere while its place is there: the second reading is wanted, and not when it is there
  const content = (what) => ({ title: 'Summer fair', day: 'June 5', address: 'Oak Lane', what })
  assert.equal(mayLack(design('Parking at Oak Lane'), 'Summer fair\nJune 5\nOak Lane', [], content([])), true)
  assert.equal(mayLack(design('Parking at Oak Lane'), 'Summer fair\nJune 5\nParking at Oak Lane', [], content([{ text: 'Parking at Oak Lane' }])), false)
  // what a reader calls missing though every word of it stands there
  assert.deepEqual(readNowhere({ nowhere: ['pony rides', 'live music'] }, 'live music and pony rides', 'Pony rides\nMusic'), ['live music'])
})

test('a second answer counts only when it says more than the first', async () => {
  const page = (title, place = '') => ({ ...event({ title, day: 'June 5', time: '2 pm', place, address: '', price: '', reach: '' }), onlyToUs: [] }), FAIR = [told('Summer fair on June 5 at 2 pm'), told('Grandpa turns 80 on May 2 in Hollis Hall')], FIRST = (all) => ({ about: WITH('Summer')(all).about, takesFrom: [], matter: '' })
  const run = (names, second, title = '') => made('flyer', 'make a flyer for the fair', page(title), { history: FAIR, names, second })
  // the first says which messages count and leaves the headline open; the second has a headline and names no message, or nothing at all
  for (const second of [() => ({ ...page('Grandpa turns 80', 'Hollis Hall'), about: [], matter: 'Grandpa turns 80' }), () => ({ ...page(''), about: [99], matter: '' }), () => ({ about: null, words: null })]) {
    const out = await run(FIRST, second)
    assert.doesNotMatch(out.own, /Grandpa|Hollis/, JSON.stringify(out)); assert.match(out.own, /Summer fair/i, JSON.stringify(out))
  }
  // and one that says more takes its place
  const better = await run(FIRST, (all) => ({ ...page('Summer fair', ''), ...FIRST(all), matter: 'Summer fair', words: { ...page('Summer fair').words, line: 'Come along' } }))
  assert.match(better.own, /^Summer fair/i); assert.match(better.own, /Come along/)
  // neither of them names a message with the first naming none: the second is taken when it does
  const named = await run(() => ({ about: [], matter: '' }), (all) => ({ ...page('Summer fair'), ...FIRST(all), matter: 'Summer fair' }))
  assert.match(named.own, /Summer fair/i); assert.doesNotMatch(named.own, /Grandpa/)
})

test('a day too long for its line is named, and a headline nobody gave is called a guess', async () => {
  const page = (words) => ({ ...event({ time: '7 pm', place: 'Town library', address: '', price: '', reach: '', ...words }), onlyToUs: [] }), TUESDAY = 'Every second Tuesday of the month from January until June'
  const all = await made('flyer', `Book club flyer: ${TUESDAY.toLowerCase()}, 7 pm, town library`, page({ title: 'Book club', day: TUESDAY }))
  assert.match([all.own, ...all.left].join(' ~ '), /every second tuesday/i, JSON.stringify(all)); assert.match([all.own, ...all.left].join(' ~ '), /from january/i)
  // one that fits is not named, nor one they never said
  assert.deepEqual((await made('flyer', 'Book club flyer: first saturday of the month, 7 pm, town library', page({ title: 'Book club', day: 'First Saturday of the month' }))).left, [])
  assert.doesNotMatch((await made('flyer', 'Book club flyer: tuesday, 7 pm, town library', page({ title: 'Book club', day: `${TUESDAY} at the old mill` }))).left.join(' '), /mill/)
  // asked twice and still open: they are told that the headline is ours, in their language; and not when somebody said it
  const STARTS = [told('It starts at 7 pm'), told('town library')], open = (lang, matter = '') => made('flyer', 'make a flyer for that', { ...page({ title: '', day: '' }), lang }, { history: STARTS, names: (sources) => ({ ...EVERY(sources), matter }) })
  assert.match((await open('en')).say, /headline “[^”]+” is a guess/); assert.match((await open('de')).say, /geraten/)
  assert.doesNotMatch((await made('flyer', 'make a flyer for that', page({ title: 'Book club', day: '' }), { history: [told('Book club at 7 pm'), told('town library')], names: (sources) => ({ ...EVERY(sources), matter: '' }) })).say, /guess/)
})

test('several pages asked for are never one finished page; a card keeps its two sides and a resume runs as long as it is', async () => {
  for (const [kind, words] of [['newsletter', 'a 4-page newsletter for our club'], ['newsletter', 'make a newsletter, 2 pages'], ['menu', 'a menu for the lunch room, front and back'], ['flyer', 'a two-sided flyer for the bake sale on June 5'], ['card', 'a birthday card for Emma, front and back'], ['newsletter', 'un boletín de 4 páginas para el club']]) {
    assert.equal(servedBy(asked(kind, words)), null, words); assert.equal(asOne(asked(kind, words)), null, words)
  }
  for (const [kind, words] of [['newsletter', 'a newsletter for our club'], ['flyer', 'a flyer for our 8-page zine'], ['flyer', 'a flyer for the bake sale and an Instagram story']]) { const design = asked(kind, words); assert.ok(servedBy(design), words); assert.equal(asOne(design), design, words) }
  const card = asked('business card', 'a business card for my dog walking service, front and back'), one = asOne(card)
  assert.ok(servedBy(card)); assert.deepEqual([one.pieces, one.pages, one.asked, one.maybeMore, one.page.id, one.page.label], [undefined, undefined, undefined, undefined, 'design-page', undefined])
  const resume = asked('resume', 'a two page resume for a nurse')
  assert.equal(resume.asked, 2); assert.ok(servedBy(resume)); assert.equal(asOne(resume).maybeMore, true)
  // a page that is there stays one, of any kind, and only what is said of the page itself is answered with that
  for (const kind of ['event-flyer', 'menu', 'birthday-card', 'birthday-invitation', 'resume', 'newsletter']) {
    const change = (words) => asOne({ ...asked('design', words), again: { record: { kind } } })
    for (const [words, more] of [['make it 2 pages', true], ['4 pages please', true], ['hazlo de dos páginas', true], ['add: free 8-page booklet for every visitor', undefined], ['add: our 12-page menu is at the door', undefined], ['the time is 9 to 1', undefined]]) {
      const one = change(words)
      assert.deepEqual([one.asked, one.pieces, one.pages, one.maybeMore], [undefined, undefined, undefined, more], `${kind}: ${words}`)
    }
  }
  // where the number may not be the page's own, they read that more can be had, in their language; and nowhere else
  const page = async (words) => (await made('newsletter', words, { ...news, lang: /[ñóí]/.test(words) ? 'es' : 'en' })).say
  assert.match(await page(`a 4-page newsletter for our school, and I would like a card in it. ${NEWS}`), /This is one page; if you want more, tell me how many/)
  assert.doesNotMatch(await page(`a newsletter for our school. ${NEWS}`), /This is one page/)
})

test('a page made of the notes is asked for once more when they pointed at what they had just told', async () => {
  const SALE = [told('On June 12 we have a garage sale. Starts 8am'), told('40 Oak Ave, cash only')], NOTES = ["It's Mia's birthday on June 5", 'Party at 2pm', '12 Elm St']
  const page = (title, day, time, place) => ({ ...event({ title, day, time, place, address: '', price: '', reach: '', notes: [] }), onlyToUs: [] }), MIA = page("Mia's birthday", 'June 5', '2pm', '12 Elm St'), OURS = page('Garage sale', 'June 12', '8am', '40 Oak Ave')
  const party = (all) => ({ ...WITH('Mia', 'Party', 'Elm')(all), matter: "Mia's birthday" }), sale = (all) => ({ ...OURS, ...WITH('garage', 'Oak')(all), matter: 'garage sale' })
  const run = async (message, more) => { let fills = 0; const out = await made('flyer', message, MIA, { history: SALE, slate: NOTES, names: party, second: sale, onFill: () => { fills += 1 }, ...more }); return { ...out, fills } }
  for (const words of ['Make a flyer for it', 'make a flyer', 'Haz un cartel para esto', 'make a flyer for Instagram', 'make a flyer for our neighbors', 'make a flyer for next week', 'Please note: a flyer for it']) {
    const out = await run(words)
    assert.equal(out.fills, 2, words); assert.match(out.own, /Garage sale/i, words); assert.match(out.own, /40 Oak Ave/); assert.doesNotMatch(`${out.own} ${out.say} ${out.left.join(' ')}`, /Mia|Elm|2pm/, words)
  }
  // and the other way round: a page from the notes that is made of the talk
  for (const words of ['Make an invitation from the notes on this slate', 'Mach eine Einladung aus den Notizen auf diesem Slate', 'Haz una invitación con las notas de este slate']) {
    const out = await run(words, { names: sale, second: (all) => ({ ...MIA, ...party(all) }) })
    assert.equal(out.fills, 2, words); assert.match(out.own, /Mia/, words); assert.doesNotMatch(out.own, /garage|Oak/i, words)
  }
  // when it says so again it is right, and it is not asked again when they name the party, chose its notes, or told nothing before
  assert.match((await run('Make a flyer for it', { second: (all) => ({ ...MIA, ...party(all) }) })).own, /Mia/)
  for (const [words, more] of [["Make a flyer for Mia's birthday", {}], ['Make a flyer for the party', {}], ['Make a flyer from the notes on this slate', {}], ['Make a flyer for it', { selection: { kind: 'notes', ids: ['n0', 'n1', 'n2'], count: 3 } }], ['Make a flyer for it', { history: [told('hello there')] }]]) { const out = await run(words, more); assert.equal(out.fills, 1, words + JSON.stringify(more)); assert.match(out.own, /Mia/) }
})

test('a day of theirs is missed though an hour or a price has the same number, and a name is named whole', () => {
  const off = (message, ...texts) => leftOut(texts, asked('flyer', message)).map(({ said }) => said)
  for (const [message, day, ...rest] of [['make a flyer: bake sale June 5, 5 pm', 'June 5', '5 pm'], ['make a flyer: bake sale June 5, 5 to 7 pm', 'June 5', '5 to 7 pm'], ['make a flyer: bake sale June 5, $5', 'June 5', '$5'], ['mach einen Flyer: Hafenfest am 1. Mai um 11 Uhr', '1. Mai', '11 Uhr'], ['une affiche: bal le 1er mai, 21h', '1er mai', '21h'], ['un cartel: baile el 5 de mayo, a las 5 de la tarde', '5 de mayo', 'a las 5 de la tarde'], ['mach einen Flyer: Hafenfest am 5. Mai, 5 Euro', '5. Mai', '5 Euro'], ['make a flyer: bake sale June 5, at 5', 'June 5', 'at 5'], ['make a flyer: bake sale June 5, 5 dollars', 'June 5', '5 dollars'], ["make a flyer: bake sale June 5, 5 o'clock", 'June 5', "5 o'clock"]]) {
    assert.ok(off(message, ...rest).some((said) => said.includes(day)), message)
    for (const other of [day, day.replace(/ /g, '\n'), day.startsWith('June') ? '5th of June' : day.startsWith('5') ? '05/05' : '01.05.']) assert.ok(!off(message, 'Bake sale Hafenfest Bal Baile', other, ...rest).some((said) => /\d/.test(said)), `${message} | ${other}`)
  }
  // (a day with its hours right behind it is there)
  for (const line of ['June 5-7 pm', 'June 5 to 7 pm', 'June 5 – 7 pm', 'Sat June 5 at 7 pm']) assert.deepEqual(off('make a flyer: bake sale June 5, 7 pm', 'Bake sale', line), [], line)
  assert.ok(!off('make a flyer: bake sale, I need it by June 5', 'Bake sale', '5 pm').includes('June 5'))
  assert.deepEqual(off('make a flyer. Maple Street Elementary third grade spring musical, June 5, 6 pm', 'Third Grade Spring Musical', 'June 5', '6 pm'), ['Maple Street Elementary'])
  assert.deepEqual(off('Make Jen Park a flyer for her party, June 5', 'Party', 'June 5'), ['Jen Park'])
})

test('a day is missing from a page only where it surely is one: the French "mon" is no Monday', async () => {
  const { daysLeftOut } = await import('../web/app/server/design/facts.mjs'), page = ['Samedi 5 juin', 'Saturday June 5', '9 h']
  for (const said of ['Brocante le samedi 5 juin, 9 h. ne mets pas mon numéro', 'Brocante le samedi 5 juin, 9 h. mon numéro est le 555-0133', 'Fête chez mon frère samedi 5 juin', 'Samedi 5 juin, avec mon père', 'Mon anniversaire, samedi 5 juin à 15 h',
    'Menu de mon café', 'Affiche pour mon café', 'Samedi 5 juin, on fête ça dans mon jardin']) assert.deepEqual(daysLeftOut(page, said), [], said)
  for (const said of ['Saturday June 5. See you mon at the shop', 'Saturday June 5 9 am, setup mon 4 pm', 'open mon to fri', 'Mon & Sat 9 to 5', 'le salon est ouvert lundi et samedi', 'closed mon', 'Le Bistro opens mon morning',
    'Mon-Fri, 9 h', 'mon, 9 h', 'Cours chez nous, mon and fri']) assert.ok(daysLeftOut(page, said).includes('Monday'), said)
  for (const said of ['open tue to wed', 'we meet wed at noon', 'Saturday June 5 we wed at noon', 'Saturday June 5, they wed at last', 'Wed 9 to 5', 'arts and crafts wed 5 pm']) assert.ok(daysLeftOut(page, said).includes('Wednesday'), said)
  // (the hour behind a day is no day of the month: "9" on the page says nothing of the Sunday)
  for (const said of ['Feira domingo, 9 h', 'Sonntag, 9 Uhr', 'Dimanche 9 heures', 'Domenica ore 9', 'Zondag 9 uur', 'Sunday 9 am']) assert.deepEqual(daysLeftOut(['Feira', '9'], said), ['Sunday'], said)
  assert.deepEqual(daysLeftOut(['Feira', '9'], 'Sonntag, 9. Mai'), [])
  // ("chez mon frère" on the page is no Monday either: the one they told is still missing)
  assert.deepEqual(daysLeftOut(['Chez mon frère', 'Samedi 5 juin'], 'Brocante lundi et samedi 5 juin, chez mon frère'), ['Monday'])
})

test('a day they rule out is owed with the word that rules it out', async () => {
  for (const [words, whole] of [['Brocante samedi, 9 h, pas le lundi', 'pas le lundi'], ['Market Saturday but not on Monday', 'not on Monday'], ['Mercado sábado, excepto el lunes', 'excepto el lunes'], ['Flohmarkt Samstag, nicht am Montag', 'nicht am Montag'], ['Open Saturday, closed Monday', 'closed Monday']]) {
    const got = leftOut([words.split(/,| but /)[0]], asked('flyer', words)).map(({ said }) => said)
    assert.ok(got.some((one) => one.includes(whole)), `${words}: ${JSON.stringify(got)}`)
    assert.ok(!got.some((one) => /^(?:monday|lundi|lunes|montag)$/i.test(one)), `${words}: ${JSON.stringify(got)}`)
  }
  // (Portuguese "no domingo" is on Sunday)
  assert.ok(leftOut(['Feira', '9 h'], asked('flyer', 'Feira no domingo, 9 h')).some(({ said }) => said === 'domingo'))
})
test('a time is on the page however its numbers and its "pm" are joined, and one that is not there is named', async () => {
  const lines = (time) => ['Yard sale', 'Friday March 5', time, '12 Oak St', 'Call 555-0133'].filter(Boolean).join('\n'), lost = (said, on) => lostOf(asked('flyer', `Flyer for our yard sale, Friday March 5, ${said}, 12 Oak St. Call 555-0133`), lines(on), [], 'en', {})
  for (const [said, on] of [['7:30pm', '7:30 pm'], ['7:30pm', '7:30 p.m.'], ['7:30 pm', '7:30pm'], ['10pm', '10 pm'], ['6-7:30pm', '6 to 7:30 pm'], ['6–7:30 pm', '6-7:30pm'], ['6:00-7:30pm', '6:00 – 7:30 pm'], ['10pm-11:30pm', '10 to 11:30 pm'], ['6-7:30', '6 to 7:30'], ['18-19:30', '18 to 19:30'], ['9-5', '9 to 5'], ['19h30', '19:30'], ['17uhr', '17 Uhr'], ['de 6 a 7:30', '6 a 7:30']]) assert.deepEqual(lost(said, on), [], `${said} as ${on}`)
  for (const [said, on] of [['7:30pm', ''], ['10pm', ''], ['6-7:30pm', ''], ['11:15am', '11 am'], ['7:30pm', '7 am'], ['19h30', '']]) assert.equal(lost(said, on).length, 1, `${said} as ${on || 'nothing'}`)
  // (its number in an address, a date, a price or an age is no time, and another time's "pm" is not its own)
  const all = (said, ...page) => lostOf(asked('flyer', `Flyer for our ${said}`), page.join('\n'), [], 'en', {})
  for (const [said, page, time] of [
    ['yard sale, Saturday May 8, 8am-2pm, early birds 7am, 7 Elm St', ['Yard sale', 'Saturday May 8', '8 am – 2 pm', '7 Elm St'], '7am'], ['recital, May 7, 6pm, rehearsal 7pm', ['Recital', 'May 7', '6 pm'], '7pm'], ['open mic, Friday May 7, doors 7pm, show 9pm, $9', ['Open mic', 'Friday May 7', 'Doors 7 pm', '$9'], '9pm'],
    ['karaoke, Saturday May 8, 9pm, kitchen closes 11pm, 21 and over, 11 Pine St', ['Karaoke', 'Saturday May 8', '9 pm', '21 and over', '11 Pine St'], '11pm'], ['concert, vendredi 7 mai, 20h30, portes 19h, 19 rue des Lilas', ['Concert', 'Vendredi 7 mai', '20 h 30', '19 rue des Lilas'], '19h'], ['film night, Friday May 7, 8:30pm, snacks 7:30pm', ['Film night', 'Friday May 7', '8:30 pm'], '7:30pm'],
  ]) assert.ok(all(said, ...page).some((one) => one.includes(time)), `${time} of ${said}`)
  assert.deepEqual(all('fest, Samstag 8. Mai, 19.30uhr', 'Fest', 'Samstag 8. Mai', '19.30 Uhr'), [])
  // (half of a span is not the span: the end is named, and so is the beginning)
  for (const [said, on] of [['10am-4pm', '10 am'], ['10am-4pm', '4 pm'], ['11am-5pm', '11 am'], ['6:30pm-11pm', '6:30 pm'], ['10am to 4pm', 'from 10 am'], ['7pm-9pm', '7 pm'], ['10uhr bis 18uhr', '10 Uhr'], ['12:15pm', '3 pm'], ['3pm-6:15pm', '3 pm']]) assert.equal(lost(said, on).length, 1, `${said} as ${on}`)
  for (const [said, on] of [['10am-4pm', '10 am to 4 pm'], ['11am-1pm', '11 am – 1 pm'], ['10am to 4pm', '10am-4pm'], ['10uhr bis 18uhr', '10 bis 18 Uhr'], ['7pm-9pm', '7 to 9 pm']]) assert.deepEqual(lost(said, on), [], `${said} as ${on}`)
  // (and as it was typed it stands at the time's place, whoever set the page)
  for (const time of ['6-7:30pm', '6-7:30', '6–7:30 pm', '18-19:30', '9-5', 'de 6 a 7:30']) for (const more of [{ history: [] }, { history: [], ruled: true }]) {
    const page = await made('flyer', `Flyer for our yard sale, Friday March 5, ${time}, 12 Oak St. Call 555-0133`, { occasion: 'day', words: { title: 'Yard sale', line: '', day: 'Friday March 5', time, place: '', address: '12 Oak St', price: '', what: [], notes: [], act: '', reach: 'Call 555-0133', host: '' }, thing: '', lang: 'en', choices: [] }, more)
    assert.ok(page.own.split(' ~ ').some((line) => line.toLowerCase() === time), `${time}: ${page.own}`); assert.deepEqual(page.left, [], time)
  }
})
