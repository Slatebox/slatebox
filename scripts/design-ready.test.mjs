// A page from a finished template (web/app/server/design/ready): the kind read from the words, the agent's words held to what the
// person said, the choice, the stand-ins, and whole pages drawn by the server's painter. The model is a stand-in here; what the one
// bound in AI control writes is not proved, what the code does with any answer is. DESIGN_OUT=<folder> keeps the pictures.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { checkAnswer, isCheck } from './fixtures/design-ready/check.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { inPlans, placed, slateOf } from '../web/app/server/design/page.mjs'
import { layoutOf } from '../web/app/server/design/ready/edit.mjs'
import { askedKind, askFirst, familyOf, kindById, kindFor, KINDS, plainAsk, readyAsk, SAMPLES } from '../web/app/server/design/ready/kinds.mjs'
import { FAMILIES } from '../web/app/server/design/ready/lib/families.mjs'
import { checkContent, leftOut, mended, placedIn, readAnswer, textsIn, writtenFault, factFault } from '../web/app/server/design/ready/guard.mjs'
import { byRule, complete, subjectOf } from '../web/app/server/design/ready/complete.mjs'
import { offer, orderOf, scenesFor, sizeFor } from '../web/app/server/design/ready/choose.mjs'
import { fillTool } from '../web/app/server/design/ready/ask.mjs'
import { langOf, makeReady, readyCost, servedAgain, servedBy } from '../web/app/server/design/ready/make.mjs'
import { begun, dated, polished } from '../web/app/server/design/ready/polish.mjs'
import { replyOf } from '../web/app/server/design/ready/reply.mjs'
import { labelsIn, LANGS, named, sample, samplesLeft } from '../web/app/server/design/ready/samples.mjs'
import { ASKED } from './fixtures/design-ready/asked.mjs'
import { IN_USE } from '../web/app/server/design/ready/in-use.mjs'
import { galleryRows } from '../web/app/server/design/ready/gallery.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'

await loadContent()
const NOW = new Date('2026-12-26T12:00:00Z')
const asked = (label, ...turns) => designContext(designOf(label), designBrief(turns, designOf(label)), null, NOW)
const OWNER = () => asked('newsletter', 'a newsletter for my church', 'the january sledding tournament')

// ---- the kind ----------------------------------------------------------------------------------------------------------------

test('every kind a family lays out is one people can ask for, and is read from its own name', () => {
  const ids = new Set(KINDS.map(({ id }) => id))
  for (const { kinds } of Object.values(FAMILIES)) for (const id of kinds) assert.ok(ids.has(id), id)
  assert.ok(!KINDS.some(({ name }) => /announcement$/i.test(name) && name.split(' ').length === 1), 'an announcement is no kind of thing')
})
test('what they ask for is read by its name, in five languages', () => {
  for (const [said, id] of [
    ['a newsletter for my church', 'newsletter'], ['Make me a newsletter about our January sledding tournament', 'newsletter'], ['boletín para mi iglesia', 'newsletter'], ['ein Gemeindebrief für Januar', 'newsletter'],
    ['flyer for our church bake sale, Saturday 10 to 2', 'event-flyer'], ['birthday party flyer for Leo', 'event-flyer'], ['einen Flyer für unser Sommerfest', 'event-flyer'], ['a menu for my taco truck: al pastor 4', 'menu'],
    ['dinosaur birthday invitation for Leo, turning 6 on Feb 13', 'birthday-invitation'], ['lost dog poster, brown beagle', null], ['i need a thank you card for my nurse', 'thank-you-card'], ['Instagram post for our opening', 'social-post'], ['a cover slide for my presentation on whales', 'presentation-cover'],
  ]) { const kind = askedKind(said, { open: true }); if (id) assert.equal(kind?.id, id, said); else assert.ok(kind, said) }
  for (const said of ['newsletter schedule for the spring', 'flyer distribution plan for the campaign', 'poster campaign tasks', 'the newsletter is late again', 'plan our church picnic', 'a presentation about whales', 'who writes the newsletter?', 'budget for the flyers and the band']) assert.equal(askedKind(said, { open: true }), null, said)
  assert.equal(askedKind('a newsletter for my church'), null, 'on a full slate the bare name asks for nothing')
  assert.equal(askedKind('make a newsletter for my church')?.id, 'newsletter')
})
test('the agent\'s label is made exact by their words, and an announcement becomes what it is', () => {
  for (const [label, words, id] of [
    ['card', 'for my dad, he turns 70 and loves boats', 'birthday-card'], ['card', 'Thanks to Dr. Wu from all of us', 'thank-you-card'], ['card', 'for a coworker whose mother died', 'greeting-card'], ['invitation', 'Ana and Luis are getting married June 5', 'wedding-invitation'],
    ['flyer', 'lost cat, gray tabby, Elm Street', 'lost-pet-flyer'], ['flyer', 'we are hiring line cooks', 'hiring-flyer'], ['flyer', 'chess night at the library Friday 7', 'event-flyer'], ['post', '20% off all plants this weekend', 'sale-post'],
    ['announcement', 'a newsletter for my church', 'newsletter'], ['announcement', 'news from our school this month', 'newsletter'], ['announcement', 'Mia is born, March 3, 7 lb', 'birth-announcement'], ['announcement', 'we open late on Fridays', 'social-post'],
    ['cover', 'my presentation on tides, by Kofi', 'presentation-cover'], ['menu', 'cocktails 12, wine 9', 'drinks-menu'], ['sign', 'garage sale Saturday 8 to 2', 'garage-sale-sign'], ['newsletter', 'for the parents of class 3b', 'class-newsletter'],
  ]) assert.equal(kindFor({ label, words })?.id, id, `${label}: ${words}`)
  assert.equal(familyOf('raffle-ticket'), null)
  assert.deepEqual(familyOf('staff-notice'), { family: 'event', own: false })
})
test('one plain request for every kind is read as that kind, and there are finished pages for it', () => {
  assert.deepEqual(Object.keys(ASKED).sort(), Object.keys(IN_USE).sort())
  for (const [id, words] of Object.entries(ASKED)) {
    const read = readyAsk(words, { open: true }), served = read && servedBy(designContext(read, words, { nodes: [] }, NOW))
    if (!IN_USE[id]) { assert.equal(served, null, words); continue }
    assert.equal(served?.kind.id, id, words)
  }
})
test('the list of kinds that are made from templates names every one, and one that is off is made the way it was before', () => {
  assert.deepEqual(Object.keys(IN_USE).sort(), KINDS.map(({ id }) => id).filter((id) => familyOf(id)).sort())
  const words = 'a newsletter for my church', menu = 'a menu for our snack bar: fries 4, lemonade 3', was = { ...IN_USE }
  const every = () => [askFirst(words), readyAsk(words, { open: true }), servedBy(OWNER()), readyAsk(menu, { open: true }), servedBy(asked('menu', menu))].map(Boolean)
  try {
    for (const id of ['newsletter', 'class-newsletter', 'menu']) IN_USE[id] = true
    assert.deepEqual(every(), [true, true, true, true, true])
    IN_USE.newsletter = false
    assert.deepEqual(every(), [false, false, false, true, true])
    assert.ok(galleryRows({ kind: 'newsletter' }).length, 'a class newsletter is still one')
    IN_USE['class-newsletter'] = false
    assert.equal(galleryRows({ kind: 'newsletter' }).length, 0)
    assert.equal(galleryRows({ kind: 'newsletter', words }).length, 0)
    assert.ok(!galleryRows().some(({ family }) => family === 'news') && galleryRows({ kind: 'menu' }).length)
    // (a page that was made already is laid out again all the same)
    assert.equal(servedAgain({ template: 'news/hillside', kind: 'newsletter', family: 'news' })?.family, 'news')
  } finally { Object.assign(IN_USE, was) }
})

// ---- their words, held -------------------------------------------------------------------------------------------------------

const CHURCH = OWNER()
test('what is written for them holds nothing they did not say', () => {
  const ctx = { design: CHURCH, lang: 'en' }
  for (const fine of ['Find your warmest mittens and the fastest sled in the garage. The January sledding tournament is on its way, and there are two good places to be: on the hill, or at the bottom of it, cheering.', 'Sleds out! Our tournament is this January', 'To everybody who sings, sweeps, bakes and drives: we see you, and we are glad.']) assert.equal(writtenFault(fine, ctx), null, fine)
  for (const [bad, why] of [
    ['Come at 10 am.', /never gave/], ['Forty sleds, one hill.', /number/], ['We race on Saturday.', /weekday/], ['It moves to February if it rains.', /month/], ['Hot chocolate is on us.', /never offered/], ['There are prizes for the youngest.', /never offered/], ['Free for everybody.', /never offered/],
    ['Ask Father Mike about it.', /names/], ['We meet behind Prospect Hill.', /names/], ['Write to office@stmary.org.', /contact|never gave/], ['Last year it was a joy.', /a time/], ['“I can’t wait”, says Ruth.', /quotes/], ['Our Big Winter Sledding Day Is Here', /sentence/], ['See https://example.com', /contact|marks/],
  ]) assert.match(writtenFault(bad, ctx) ?? 'nothing wrong', why, bad)
})
test('a fact is their words and nothing else', () => {
  const bake = asked('flyer', 'flyer for our church bake sale, Saturday 10 to 2 at Hollis Hall, 40 Mill Road. Call Rosa 555-0142')
  for (const fine of ['Saturday', '10 to 2', 'Hollis Hall', '40 Mill Road', 'Call Rosa 555-0142', 'Rosa: 555-0142']) assert.equal(factFault(fine, { design: bake }), null, fine)
  for (const bad of ['Saturday, January 9', '10 am to 2 pm sharp', 'Hollis Parish Hall', '555-0143', 'St. Mary’s Church']) assert.ok(factFault(bad, { design: bake }), bad)
})
test('what they gave and no part says is found, and set in their own words where it belongs', () => {
  const bake = asked('flyer', 'flyer for our church bake sale, Saturday 10 to 2 at Hollis Hall. No dogs please. Call Rosa 555-0142')
  const content = { title: 'Church bake sale', day: 'Saturday', what: [] }
  const missing = leftOut(textsIn(content, 'event').map(({ text }) => text), bake)
  const said = missing.map((one) => one.said).join(' | ')
  for (const word of ['555-0142', '10', 'dogs', 'Hollis']) assert.ok(said.includes(word), `${word} in ${said}`)
  const { content: whole, left } = placedIn(content, 'event', missing)
  assert.match(whole.reach ?? '', /555-0142/)
  assert.ok(whole.what.some(({ text }) => /No dogs/.test(text)))
  assert.ok([...left, JSON.stringify(whole)].join(' ').includes('Hollis'), 'a name without a place is said to them')
  assert.deepEqual(leftOut(['Church bake sale', 'Saturday, 10 to 2', 'Hollis Hall', 'No dogs please', 'Call Rosa 555-0142'], bake), [])
})
test('a price beside another dish and a "no" that is gone are seen', () => {
  const cart = asked('menu', 'menu for my taco truck: al pastor 4, carnitas 5, horchata 3')
  const list = (rows) => ({ sections: [{ items: rows.map(([name, price]) => ({ name, price })) }] })
  assert.deepEqual(checkContent({ line: '', ...list([['Al pastor', '4'], ['Carnitas', '5'], ['Horchata', '3']]) }, 'list', { design: cart, lang: 'en', kind: 'Menu' }).missing, [])
  assert.ok(checkContent(list([['Al pastor', '4'], ['Carnitas', '5']]), 'list', { design: cart, lang: 'en', kind: 'Menu' }).missing.some(({ said }) => /horchata/i.test(said)))
  assert.ok(checkContent(list([['Al pastor', '4'], ['Carnitas', '6'], ['Horchata', '3']]), 'list', { design: cart, lang: 'en' }).bad.length, 'a price they never gave')
  assert.ok(checkContent(list([['Al pastor', '5'], ['Carnitas', '4'], ['Horchata', '3']]), 'list', { design: cart, lang: 'en' }).bad.length, 'two prices the other way round')
})
test('the kind and the request are never words of the page', () => {
  const ctx = { design: CHURCH, lang: 'en', kind: 'Newsletter' }, content = (name, title) => ({ name, lead: { title, body: 'Find your warmest mittens and come out.' }, stories: [], dates: [], facts: [] })
  const parts = (one) => checkContent(one, 'news', ctx).bad.map(({ part }) => part)
  assert.deepEqual(parts(content('Newsletter', 'A newsletter for my church')), ['name', 'lead.title'])
  assert.deepEqual(parts(content('The January Letter', 'The January sledding tournament')), [])
})
test('a second answer changes only the parts it names, and never what code writes', () => {
  const content = { name: 'The January Letter', lead: { title: 'Sleds', body: 'Body' }, stories: [{ title: 'One', body: 'First' }], dates: [], facts: [] }
  const next = mended(content, 'news', [{ part: 'lead.title', text: 'Sleds out' }, { part: 'stories.1.title', text: 'Two' }, { part: 'stories.1.body', text: 'Second' }, { part: 'issue', text: 'May 1999' }, { part: '__proto__.x', text: 'no' }, { part: 'stories.99.title', text: 'no' }, { part: 'name', text: '' }])
  assert.equal(next.lead.title, 'Sleds out')
  assert.equal(next.stories.length, 2)
  assert.equal(next.issue, undefined)
  assert.equal(next.name, undefined)
  assert.equal({}.x, undefined)
})
test('an answer full of rubbish is read as nothing, never thrown', () => {
  for (const [family] of Object.entries(FAMILIES)) for (const rubbish of [{}, { words: null }, { words: { stories: 'x', facts: [3], dates: [{}], lead: 7, sections: [{ items: 'no' }], what: [null] }, choices: 'a' }]) assert.ok(readAnswer(rubbish, family).content)
  assert.equal(readAnswer(null, 'news'), null)
})
test('the strict answer asks for no part that code writes', () => {
  for (const [family] of Object.entries(FAMILIES)) {
    const tool = JSON.stringify(fillTool(family))
    const open = (node) => { if (node?.type === 'object') { assert.equal(node.additionalProperties, false); assert.deepEqual(node.required, Object.keys(node.properties)); Object.values(node.properties).forEach(open) } else if (node?.type === 'array') open(node.items) }
    open(fillTool(family).parameters)
    assert.ok(!/"issue"|"label"/.test(tool))
  }
})

// ---- stand-ins ----------------------------------------------------------------------------------------------------------------

test('a stand-in is never something that could be true, in any language', () => {
  for (const lang of LANGS) for (const name of ['day', 'time', 'place', 'when', 'where', 'ask', 'reach', 'reach2', 'who', 'rsvp', 'item', 'service', 'price', 'from', 'presenter', 'date', 'host']) {
    const { text, sample: ours } = sample(name, lang)
    assert.ok(ours && text, `${name} ${lang}`)
    assert.doesNotMatch(text, /\d|@|\bam\b|\bpm\b/)
  }
  for (const lang of LANGS) assert.deepEqual(Object.keys(labelsIn(lang)).sort(), ['act', 'amount', 'date', 'dates', 'day', 'free', 'from', 'inside', 'lasts', 'number', 'open', 'place', 'price', 'program', 'reach', 'rsvp', 'signature', 'specials', 'thanks', 'time', 'to', 'until', 'voucher'])
  assert.equal(sample('host', 'en', { group: 'church' }).text, 'Your church’s name')
  assert.equal(named(['the day', 'the time', 'the place']), 'the day, the time and the place')
  assert.equal(named(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'], 'en'), 'a, b, c, d, e, f, g, h and 2 more')
})
test('a general name is read with the words around it, and a party flyer is a flyer', () => {
  const kindOf = (words) => readyAsk(words, { open: true })?.kindId
  for (const [words, kind] of [['office holiday party flyer dec 18 6pm rooftop', 'event-flyer'], ['we are hiring a barista flyer, Corner Cup cafe', 'hiring-flyer'], ['happy holidays post', 'holiday-post'], ['flyer dog walking service', 'service-flyer'], ['flyer for our church bake sale, Saturday 10 to 2', 'event-flyer'], ['sale flyer 20% off shoes', 'sale-flyer'], ['holiday bake sale flyer', 'event-flyer'], ['garage sale flyer', 'garage-sale-sign'], ['party flyer for Instagram', 'event-post'], ['a birthday card for my grandma', 'birthday-card']]) assert.equal(kindOf(words), kind, words)
})
test('who knows the day and the place can come: no stand-in asks for a name or a phone besides', () => {
  const on = (words, content, kind = 'event-flyer') => complete(content, { design: { ...designContext(designOf('flyer'), words, { nodes: [] }, NOW) }, kind: kindById(kind), family: 'event', lang: 'en', now: NOW })
  const asks = (out) => ['day', 'time', 'place', 'reach', 'host'].filter((part) => out[part]?.sample)
  assert.deepEqual(asks(on('yard sale, Saturday 8 to 2, 14 Maple Street', { title: 'Yard sale', day: 'Saturday', time: '8 to 2', place: '14 Maple Street' }, 'garage-sale-sign')), [])
  assert.deepEqual(asks(on('yard sale', { title: 'Yard sale' })), ['day', 'time', 'place', 'reach'])
  assert.deepEqual(asks(on('we are hiring', { title: 'Barista wanted' }, 'hiring-flyer')), ['reach', 'host'])
  assert.equal(on('lost dog, $100 reward', { title: 'Lost dog', price: '$100 reward' }, 'lost-pet-flyer').labels.price, 'Reward')
})
test('days have their capitals, a line begins with one, and an address or an hour stays as it is', () => {
  for (const [was, now] of [['saturday january 30', 'Saturday January 30'], ['closed for inventory jan 11 and 12', 'Closed for inventory Jan 11 and 12'], ['Open til 2 fri and sat', 'Open til 2 Fri and Sat'], ['the gym', 'The gym'], ['mon-fri 9 to 5, sat 10', 'Mon-Fri 9 to 5, Sat 10'], ['you may march in', 'You may march in'], ['sat on the mat', 'Sat on the mat'], ['the sun is out', 'The sun is out'], ['scifair@march.example', 'scifair@march.example'], ['iPad lessons', 'iPad lessons']]) assert.equal(begun(dated(was)), now)
  const set = (family, content, words, more) => polished(content, family, { design: { words, quoted: [], dates: [], turns: [words] }, ...more })
  assert.deepEqual(set('invite', { who: 'Gloria', day: 'saturday january 30', time: 'half past four', notes: [{ text: 'no gifts please' }] }, 'Gloria, saturday january 30 at half past four, no gifts please'), { who: 'Gloria', day: 'Saturday January 30', time: 'half past four', notes: [{ text: 'No gifts please' }] })
  // what they typed on the page themselves is theirs, letter for letter, and in Spanish a day has no capital
  assert.equal(set('invite', { day: 'saturday, january 30' }, '', { keep: new Set(['saturday, january 30']) }).day, 'saturday, january 30')
  assert.equal(set('invite', { notes: [{ text: 'el domingo 14 de febrero' }] }, '', { lang: 'es' }).notes[0].text, 'El domingo 14 de febrero')
})
test('names stand whole and once, and a line that says the title again goes', () => {
  const set = (family, content, words) => polished(content, family, { design: { words, quoted: [], dates: [], turns: [words] } })
  const wedding = 'Wedding invitation. Bartholomew Featherstonehaugh and Alexandria Papadimitriou-Vandenberg, June 19, 2027'
  assert.deepEqual(set('invite', { lead: 'The wedding of', who: 'Bartholomew and Alexandria', title: 'Their wedding day', line: 'Featherstonehaugh and Papadimitriou-Vandenberg share this day with love' }, wedding), { lead: 'The wedding of', title: 'Bartholomew Featherstonehaugh and Alexandria Papadimitriou-Vandenberg' })
  assert.deepEqual(set('card', { front: 'Thank you, Mr. Abernathy', name: 'Mr. Abernathy' }, 'a thank you card for Mr. Abernathy'), { front: 'Thank you, Mr. Abernathy' })
  assert.deepEqual(set('event', { title: 'Science fair', line: 'Projects to explore', what: [{ text: 'Science fair projects' }, { text: 'Robots' }] }, 'science fair, robots'), { title: 'Science fair', line: 'Projects to explore', what: [{ text: 'Robots' }] })
  assert.equal(set('invite', { title: 'We will remember him', line: 'We will gather to remember him.' }, 'memorial').line, undefined)
})
test('a newsletter gets no name of our own, and says over its headline what they said it is about', () => {
  const said = OWNER(), kind = kindFor(said), set = (content) => polished(content, 'news', { design: said, kind })
  const whole = set({ name: 'Hillside parish news', lead: { kicker: 'From the hill', title: 'A sledding day on the hill' } })
  assert.deepEqual([whole.name, whole.lead.kicker], [undefined, 'The January sledding tournament'])
  assert.equal(set({ name: 'Our parish letter', lead: { title: 'Snow' } }).name, 'Our parish letter')
  assert.equal(set({ lead: { kicker: 'On the snow', title: 'Our January sledding tournament' } }).lead.kicker, 'On the snow')
})
test('a saying for the wall is the saying and asks for nothing', () => {
  const said = asked('poster', 'something for the wall of our pottery studio that says "Center first, then open"'), whole = complete({ title: 'Center first, then open', line: 'Hands on the wheel', act: 'Begin at the center', what: [] }, { design: said, kind: kindFor(said), family: 'event', lang: 'en', now: NOW })
  assert.deepEqual(['line', 'act', 'day', 'time', 'place', 'reach', 'host'].map((part) => whole[part]), Array(7).fill(null))
})
test('a street is the place when the place has no name, and nobody is asked for another', () => {
  const said = asked('flyer', 'Yard sale flyer, Saturday February 6, 8am to 2pm, 77 Quail Run Rd, Bend'), whole = complete({ title: 'Yard sale', day: 'Saturday February 6', time: '8am to 2pm', address: '77 Quail Run Rd, Bend', what: [] }, { design: said, kind: kindFor(said), family: 'event', lang: 'en', now: NOW })
  assert.deepEqual([whole.place, whole.address, whole.reach, whole.host], ['77 Quail Run Rd, Bend', null, null, null])
})
test('a book has its capitals, a save-the-date its title, and a school may be host and place', () => {
  const on = (words, content, family = 'news', kind = 'newsletter') => checkContent(content, family, { design: designContext(designOf('flyer'), words, { nodes: [] }, NOW), kind: kindById(kind).name })
  const club = 'newsletter for our book club, we read The Quiet Orchard'
  assert.deepEqual(on(club, { lead: { title: 'We are reading The Quiet Orchard' } }).bad, [])
  assert.equal(on(club, { lead: { title: 'We Are Reading A Lovely Book' } }).bad.length, 1)
  assert.deepEqual(leftOut(['We meet and read'], designContext(designOf('flyer'), club, { nodes: [] }, NOW)).filter(({ why }) => why === 'a name of theirs').map(({ said }) => said), ['The Quiet Orchard'])
  assert.deepEqual(on('save the date Nora & Sam, October 2, 2027, Lisbon', { who: 'Nora & Sam', title: 'Save the date', day: 'October 2, 2027', place: 'Lisbon' }, 'invite', 'save-the-date').bad, [])
  assert.deepEqual(on('flyer for our fair, May 8, Maple Hill School', { title: 'Our fair', host: 'Maple Hill School', place: 'Maple Hill School', day: 'May 8' }, 'event', 'event-flyer').bad, [])
})
test('an invitation says a name once, and a save-the-date asks for no hour and no answer', () => {
  const on = (words, content, kind) => complete(content, { design: designContext(designOf('invitation'), words, { nodes: [] }, NOW), kind: kindById(kind), family: 'invite', lang: 'en', now: NOW }), asks = (out) => ['who', 'day', 'time', 'place', 'rsvp'].filter((part) => out[part]?.sample)
  const save = on('save the date Nora & Sam, October 2, 2027, Lisbon', { who: 'Nora & Sam', day: 'October 2, 2027', place: 'Lisbon' }, 'save-the-date')
  assert.deepEqual([save.title, save.who, asks(save)], ['Save the date', 'Nora & Sam', []])
  assert.deepEqual(asks(on('birthday invitation for Leo turning 7', { title: 'Leo turning 7' }, 'birthday-invitation')), ['day', 'time', 'place', 'rsvp'])
})
test('with no agent the day, the hour and the place still stand where they belong', () => {
  const by = (words, label = 'flyer') => byRule(designContext(designOf(label), words, { nodes: [] }, NOW), kindById(label === 'flyer' ? 'event-flyer' : 'birthday-invitation'), label === 'flyer' ? 'event' : 'invite')
  // a place by its own name, between two commas or on a line of its own; a shop they ask about, and a name with more behind it, is none
  for (const words of ['a flyer for our fair, Saturday May 9, Town Hall, 5 pm', 'a flyer for our fair\nSaturday May 9\nTown Hall\n5 pm']) assert.equal(by(words).place, 'Town Hall', words)
  for (const words of ['a flyer for the Lincoln School, Saturday May 9', 'a flyer for our fair, Lincoln School Band, Saturday', 'our concert, Sam House, piano, Saturday May 9', 'our concert, Ana Field, Emily Church, Saturday May 9']) assert.equal(by(words).place, undefined, words)
  assert.deepEqual(by('flyer for our church bake sale, Saturday 10 to 2 at Hollis Hall. Call Rosa 555-0142'), { title: 'Church bake sale', what: [], day: 'Saturday', time: '10 to 2', place: 'Hollis Hall' })
  assert.deepEqual(by('birthday invitation for Leo turning 7, March 7 2 to 4, 31 Alder Street', 'invitation'), { title: 'Leo turning 7', notes: [], day: 'March 7', time: '2 to 4', place: '31 Alder Street' })
  assert.deepEqual(by('Open mic Thursday 8pm at The Blue Door, 22 Canal Street'), { title: 'Open mic', what: [], day: 'Thursday', time: '8pm', place: 'The Blue Door', address: '22 Canal Street' })
  assert.equal(subjectOf(designContext(designOf('newsletter'), 'a newsletter for my church about the january sledding tournament', { nodes: [] }, NOW), kindById('newsletter')), 'January sledding tournament')
  assert.deepEqual(by('flyer for our fair, call 555-0142, tickets $5'), { title: 'Fair', what: [], price: '$5' })
})
test('hills are not offered first for a concert inside, nor a shop for an office party', { skip: !TEMPLATES.length }, () => {
  const first = (words) => servedBy(designContext(readyAsk(words, { open: true }), words, { nodes: [] }, NOW), { least: 1 }).offered.map(({ id }) => id).slice(0, 3)
  assert.ok(!first('poster for our choir concert').includes('event/over-the-hill'))
  assert.ok(!first('office holiday party flyer dec 18 6pm').includes('event/sale-window'))
  assert.ok(first('flyer for the summer picnic in the park').includes('event/over-the-hill'))
})
test('what they asked for is no part of what is on it, and "our class" is whose page it is', () => {
  const design = designContext(designOf('flyer'), 'office holiday party flyer dec 18 6pm rooftop, ugly sweaters welcome', { nodes: [] }, NOW)
  assert.ok(leftOut(['Office holiday party', 'Ugly sweaters welcome'], design).some(({ said }) => said === 'dec 18 6pm rooftop'), JSON.stringify(leftOut(['Office holiday party', 'Ugly sweaters welcome'], design)))
  assert.equal(readAnswer({ words: { from: 'our third grade class' } }, 'news').content.from, 'Third grade class')
  assert.equal(readAnswer({ words: { from: 'Our Lady of Grace' } }, 'news').content.from, 'Our Lady of Grace')
})
test('a page of lanterns is not offered first for a morning', { skip: !TEMPLATES.length }, () => {
  const first = (words) => servedBy(designContext(readyAsk(words, { open: true }), words, { nodes: [] }, NOW), { least: 1 }).offered.map(({ id }) => id).slice(0, 3)
  assert.ok(!first('flyer for our neighborhood pancake breakfast, Saturday at 9 am, Hollis Park').some((id) => /night/.test(id)))
  assert.ok(first('flyer for an evening concert with dinner, 7 pm, Hollis Hall').includes('event/lantern-night'))
})
test('the check before a download names the samples that are left, and nothing they typed over one', () => {
  const at = (id, text, slot = 'words') => ({ id, text, slot, pageId: 'p' })
  assert.equal(samplesLeft([at('a', 'Saturday, March 6'), at('b', 'Day and date', null), at('c', 'Day and date', 'picture')]), null)
  const one = samplesLeft([at('a', 'Day\nand date'), at('b', 'Hollis Hall')])
  assert.deepEqual([one.level, one.noteIds], ['stop', ['a']])
  assert.match(one.message, /^“Day and date” is a sample\./)
  assert.match(samplesLeft([at('a', '00'), at('b', 'Monat'), at('c', 'Your church’s name'), at('d', sample('when', 'es').text), at('e', sample('reach', 'fr').text)]).message, /and 1 more are samples\./)
  for (const lang of LANGS) for (const name of ['day', 'place', 'when', 'ask', 'rsvp', 'item', 'price', 'host']) assert.ok(samplesLeft([at('x', sample(name, lang, { group: 'school' }).text)]), `${name} ${lang}`)
})
test('a page of few words has four stand-ins at most and never its title', () => {
  for (const [label, words] of [['flyer', 'flyer for a pottery class'], ['invitation', 'invitation for a dinner'], ['post', 'post about spring'], ['card', 'card for my sister']]) {
    const design = asked(label, words), kind = kindFor(design), { family } = familyOf(kind), whole = complete(readAnswer({}, family).content, { design, kind, family, lang: 'en', now: NOW })
    const all = textsIn(whole, family, { samples: true }), ours = all.filter((one) => one.sample)
    assert.ok(ours.length <= 4, `${label}: ${ours.map(({ text }) => text).join(', ')}`)
    assert.ok(!ours.some(({ part }) => part === 'title' || part === 'front'), label)
  }
})
test('the subject is what they came to say', () => {
  assert.equal(subjectOf(OWNER(), kindFor(OWNER())), 'The January sledding tournament')
  assert.equal(subjectOf(asked('flyer', 'a flyer for our chess night'), kindFor(asked('flyer', 'a flyer for our chess night'))), 'Chess night')
})
test('the reply says what is a stand-in and whose the words are', () => {
  const said = replyOf({ samples: [sample('day', 'en'), sample('time', 'en'), sample('host', 'en', { group: 'church' })], wrote: true, kind: { name: 'Newsletter' }, family: 'news' })
  assert.match(said, /the day, the time and your church’s name/)
  assert.match(said, /The wording is mine/)
  assert.match(replyOf({ own: false, kind: { name: 'Staff notice' }, family: 'event' }), /as a flyer.*staff notice/)
})

// ---- the choice ------------------------------------------------------------------------------------------------------------------

test('a church stands on no school\'s page', () => {
  const template = { scenes: { village: { shows: ['church'], on: ['parish'], theme: 'a' }, hill: { shows: ['church'], on: ['sled', 'sledding'], theme: 'b' }, field: { on: ['farm'], theme: 'c' } } }
  assert.deepEqual(scenesFor(template, OWNER()).map(({ name }) => name), ['hill', 'village', 'field'])
  assert.deepEqual(scenesFor(template, asked('newsletter', 'newsletter for our school, the sledding day')).map(({ name }) => name), ['field'])
  assert.deepEqual(scenesFor(template, asked('newsletter', 'newsletter for our mosque')).map(({ name }) => name), ['field'])
})
test('templates that do not fit are not offered, and the agent\'s order counts only among those that do', () => {
  const one = (id, more) => ({ id, name: id, family: 'event', kinds: ['event-flyer'], sizes: ['letter', 'a4'], tags: [], takes: {}, needs: [], scenes: {}, is: '', good: '', not: '', ...more })
  const all = [one('event/a'), one('event/b', { not: 'a sad message' }), one('event/c', { sizes: ['post'] }), one('event/d', { good: 'a church or a school' })], kind = { id: 'event-flyer' }
  const ids = (design) => offer(all, { family: 'event', kind, design }).map(({ id }) => id)
  assert.equal(ids(asked('flyer', 'flyer for our church supper'))[0], 'event/d')
  assert.ok(!ids(asked('flyer', 'flyer for our church supper')).includes('event/c'))
  assert.ok(!ids(asked('flyer', 'flyer, celebration of life for Joan')).includes('event/b'))
  const offered = offer(all, { family: 'event', kind, design: asked('flyer', 'flyer for our church supper') })
  assert.deepEqual(orderOf(offered, [{ template: 'event/c' }, { template: 'event/b', scene: 'nowhere' }]).map(({ template }) => template.id)[0], 'event/b')
  assert.equal(orderOf(offered, []).length, 3)
})
test('a size is one the template is laid out for, or one of the same shape', () => {
  const template = { sizes: ['letter', 'post'] }
  assert.equal(sizeFor(template, { width: 816, height: 1056, said: '8.5 x 11 inches' }), 'letter')
  assert.equal(sizeFor(template, { width: 1728, height: 1100, said: '18 x 11 inches' }), null)
  assert.equal(sizeFor(template, { width: 1600, height: 2000, said: '1600 x 2000 px' }).unit, 'px')
})
test('who goes the other ways', () => {
  const serve = (label, words) => servedBy(asked(label, words), { least: 1 })
  assert.ok(serve('newsletter', 'a newsletter for my church'))
  for (const [label, words] of [['newsletter', 'a newsletter for my church, draw it freely'], ['ticket', 'raffle tickets for our school'], ['logo', 'logo for my bakery'], ['flyer', 'flyer, no pictures please, chess on Friday'], ['flyer', 'チェスの夜のチラシ']]) assert.equal(serve(label, words), null, words)
  assert.equal(servedBy(OWNER(), { least: 99 }), null, 'a family with few layouts waits')
  assert.equal(langOf('boletín para nuestra iglesia y los vecinos'), 'es')
  assert.equal(langOf('Einladung zum Geburtstag für unsere Oma'), 'de')
})

// ---- whole pages -------------------------------------------------------------------------------------------------------------------

const ANSWER = {
  words: {
    name: 'The January Letter', from: '', lead: { kicker: 'This month', title: 'Sleds out! Our tournament is this January', body: 'Bring the sled from the garage, the saucer from the neighbors or a good piece of cardboard. This January we race each other down the hill, small riders and tall ones, and nobody is too slow to count. Never tried it? Come and cheer, hold a coat, or go down once just to say you did.' },
    facts: [], stories: [{ title: 'What to wear', body: 'Dress in layers you can take off. Waterproof gloves beat wool ones, and a dry pair of socks in your pocket saves the day.', thing: 'mitten' }, { title: 'Not a sledder?', body: 'Someone has to call the start, someone has to watch the finish, and someone has to hold the coats. Tell us which one is yours.', thing: 'flag' }, { title: 'Thank you, all of you', body: 'To everybody who sings, sweeps, bakes, drives, sets out chairs and puts them away again: we see you, and we are glad.', thing: 'heart' }],
    dates: [], reach: '', reach2: '',
  }, thing: 'snowflake', lang: 'en', choices: [{ template: 'news/hillside', scene: 'hill' }],
}
const PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }
async function make(design, answers, more = {}) {
  const shown = [], sent = [], queue = [...answers], served = servedBy(design, { least: 1 })
  const result = await makeReady({
    // (the second reading finds nothing here: what it takes off is design-ready-claims.test.mjs's matter)
    ask: async (step, request) => { if (isCheck(request)) return { toolCall: { name: request.function_call.name, arguments: JSON.stringify(checkAnswer(request)) } }; sent.push(request); const next = queue.shift(); return next && { toolCall: { name: request.function_call.name, arguments: JSON.stringify(next) }, usage: { inputTokens: 3000, outputTokens: 1200 } } },
    picture: pictureOf, pixels: pixelsOf, publish: async (version) => { shown.push(version) }, ...more,
  }, { design, anyKind: true, config: designConfig(), routes: { idea: { price: PRICE } }, served, now: NOW })
  return { result, shown, sent, served }
}
async function keep(name, shown, page) {
  if (!process.env.DESIGN_OUT) return
  mkdirSync(process.env.DESIGN_OUT, { recursive: true })
  for (const [i, one] of shown.entries()) for (const [j, sheet] of one.notes.filter(({ style }) => style.page).entries()) writeFileSync(`${process.env.DESIGN_OUT}/${name}-${i + 1}${j ? `-${j + 1}` : ''}.png`, await (await pictureOf(one.notes, page))({ width: 1224, frame: { x: sheet.x, y: sheet.y, width: sheet.width, height: sheet.height } }))
}
test('the owner\'s two sentences become a finished newsletter', { skip: !TEMPLATES.length }, async () => {
  const { result, shown, sent, served } = await make(OWNER(), [ANSWER])
  await keep('owner', shown, served.page)
  assert.equal(result.state, 'made', JSON.stringify(result.log))
  assert.equal(sent.length, 1, 'one call')
  assert.deepEqual(result.log.filter(({ step }) => step === 'draw').flatMap(({ problems }) => problems ?? []), [])
  const words = shown[0].words.map(({ text }) => text).join('\n')
  assert.match(words, /Sleds out/)
  assert.doesNotMatch(words, /^announcement$|newsletter for my church/im)
  assert.match(shown[0].say, /your church’s name/)
  assert.equal(shown[0].notes[0].style.page.unit, 'in')
  const cost = 2 * (3000 * PRICE.inPerMillion + 1200 * PRICE.outPerMillion)
  assert.ok(cost < 40_000 && readyCost(designConfig(), PRICE).mostMicros < 10_000)
})
test('with no agent it is still a finished page, in their own words', { skip: !TEMPLATES.length }, async () => {
  const { result, shown, served } = await make(OWNER(), [])
  await keep('no-agent', shown, served.page)
  assert.equal(result.state, 'made', JSON.stringify(result.log))
  assert.match(shown[0].words.map(({ text }) => text).join('\n').replace(/\n/g, ' '), /The January sledding tournament/)
  assert.match(shown[0].say, /your own words/)
})
test('what is invented twice is not on the page, and what is missing is', { skip: !TEMPLATES.length }, async () => {
  const design = asked('newsletter', 'a newsletter for St. Brendan’s Parish: the sledding tournament on January 23 at 10 am, behind the parish hall. Questions to Ana, 555-0148')
  const wrong = structuredClone(ANSWER)
  wrong.words.lead.body = 'Hot chocolate is free, and Father Mike rides in the canoe at noon.'
  wrong.words.reach = '40 Mill Road, 555-9999'
  const { result, shown, sent, served } = await make(design, [wrong, { parts: [{ part: 'lead.body', text: 'Prizes for all forty riders.' }] }])
  await keep('hostile', shown, served.page)
  assert.equal(sent.length, 2, 'one more try, and no other')
  assert.equal(result.state, 'made')
  const words = shown[0].words.map(({ text }) => text).join('\n')
  assert.doesNotMatch(words, /chocolate|Father Mike|9999|Prizes|forty|Mill Road/)
  for (const theirs of [/23/, /10 am/, /555-0148/]) assert.match(`${words}\n${shown[0].left.join('\n')}`, theirs)
})

// ---- changes by talking, on a page that is there ----------------------------------------------------------------------------------------

const APART = 'design-page'
/** The owner's page as it lies on a slate, and the record that was kept with it. */
async function onSlate(answer = ANSWER, design = OWNER()) {
  const { shown } = await make(design, [answer]), { ready, notes } = shown[0]
  return { record: ready, nodes: [{ options: { id: 'other', text: 'a note of somebody', x: 0, y: 0, xPos: 0, yPos: 0, width: 100, height: 50 } }, ...slateOf(placed(notes, { x: 300, y: 40, id: APART })).nodes] }
}
async function talk({ record, nodes }, words, parts, answers = []) {
  const design = { ...designContext(designOf('design'), words, { nodes }, NOW, [{ message: record.words }]), page: record.page, again: { record, pageId: APART, parts, nodes: nodes.filter(({ options }) => options.id.startsWith(APART)) } }
  const shown = [], sent = [], queue = [...answers]
  const result = await makeReady({
    ask: async (step, request) => { if (isCheck(request)) return { toolCall: { name: request.function_call.name, arguments: JSON.stringify(checkAnswer(request)) } }; sent.push(request); const next = queue.shift(); return next && { toolCall: { name: request.function_call.name, arguments: JSON.stringify(next) }, usage: { inputTokens: 900, outputTokens: 200 } } },
    picture: pictureOf, pixels: pixelsOf, publish: async (version) => { shown.push(version) },
  }, { design, anyKind: true, config: designConfig(), routes: { idea: { price: PRICE } }, served: servedAgain(record), count: 1, now: NOW })
  return { result, sent, shown, next: shown[0]?.change && inPlans(shown[0].change.operations).reduce((slate, operations) => applyPlanToJSON(slate, { message: 'x', operations: structuredClone(operations) }).slate, { options: {}, nodes: structuredClone(nodes) }).nodes }
}
const noteOf = (nodes, words) => nodes.find(({ options }) => String(options.text).replace(/\s+/g, ' ').includes(words))?.options
test('a story about something else and one date more: the same page, everything else where it was', { skip: !TEMPLATES.length }, async () => {
  const slate = await onSlate(), { result, next, sent, shown } = await talk(slate, 'make the second story about the choir, and add a soup supper on February 3', [
    { part: 'stories.1.title', text: 'Come and sing' }, { part: 'stories.1.body', text: 'The choir would love to hear you. You do not have to read music, only to turn up and open your mouth.' }, { part: 'stories.1.thing', text: 'note' }, { part: 'dates.0.day', text: '3' }, { part: 'dates.0.month', text: 'February' }, { part: 'dates.0.what', text: 'Soup supper' },
  ])
  assert.equal(result.state, 'made', JSON.stringify(result.log))
  assert.equal(sent.length, 0, 'the words came with the change')
  for (const words of ['Come and sing', 'Soup supper', 'What to wear', 'Sleds out!']) assert.ok(noteOf(next, words), words)
  assert.ok(!noteOf(next, 'Not a sledder?'))
  assert.deepEqual(next.find(({ options }) => options.id === 'other').options, slate.nodes[0].options, 'nothing off the page moves')
  assert.equal(next.filter(({ options }) => options.id === APART).length, 1)
  assert.deepEqual(noteOf(next, 'Sleds out!').id, noteOf(slate.nodes, 'Sleds out!').id)
  assert.equal(shown[0].change.pageId, APART)
})
test('what they changed by hand stays: a word, a color, a note taken off', { skip: !TEMPLATES.length }, async () => {
  const slate = await onSlate()
  noteOf(slate.nodes, 'What to wear').text = 'What to put on'
  const lead = noteOf(slate.nodes, 'Sleds out!')
  lead.fontColor = lead.foregroundColor = '#aa1144'
  slate.nodes = slate.nodes.filter(({ options }) => options.text !== 'Thank you, all of you')
  const { next } = await talk(slate, 'add a soup supper on February 3', [{ part: 'dates.0.day', text: '3' }, { part: 'dates.0.month', text: 'February' }, { part: 'dates.0.what', text: 'Soup supper' }])
  assert.ok(noteOf(next, 'What to put on') && !noteOf(next, 'What to wear') && !noteOf(next, 'Thank you, all of you') && noteOf(next, 'Soup supper'))
  assert.equal(noteOf(next, 'Sleds out!').fontColor, '#aa1144')
})
test('an invention in a change is asked about once, then left out and said; after an Undo the page is read as it is', { skip: !TEMPLATES.length }, async () => {
  const slate = await onSlate(), { next, sent, shown, result } = await talk(slate, 'say more about the food', [{ part: 'stories.1.body', text: 'Free hot chocolate from Ruth at 9 am.' }], [{ parts: [{ part: 'stories.1.body', text: 'Prizes and cookies for all.' }] }])
  assert.equal(sent.length, 1)
  assert.equal(next, undefined, 'nothing is left to change')
  assert.equal(shown.length, 0)
  assert.equal(result.state, 'question')
  assert.match(result.question, /^I left out “Prizes and cookies for all\.”/)
  const one = await talk(slate, 'add a soup supper on February 3', [{ part: 'dates.0.day', text: '3' }, { part: 'dates.0.month', text: 'February' }, { part: 'dates.0.what', text: 'Soup supper' }])
  // (they undid it: the slate is as before, the record is one ahead)
  const two = await talk({ record: one.shown[0].ready, nodes: slate.nodes }, 'call it What we wear', [{ part: 'stories.0.title', text: 'What we wear' }])
  assert.ok(noteOf(two.next, 'What we wear') && !noteOf(two.next, 'Soup supper'))
})
test('a day typed over its stand-in stays, and the place beside it still waits', { skip: !TEMPLATES.length }, async () => {
  // (no list of dates is asked for any more: the day they did not say stands once, in the box)
  const slate = await onSlate({ ...ANSWER, words: { ...ANSWER.words, dates: [] } }), waits = () => slate.nodes.filter(({ options }) => options.text === 'Day, date and time').map(({ options }) => options)
  assert.equal(waits().length, 1, 'they said the month and no day')
  assert.ok(!slate.nodes.some(({ options }) => options.text === '00'))
  waits()[0].text = 'January 16 at 10 am'
  const { next } = await talk(slate, 'call it What we wear', [{ part: 'stories.0.title', text: 'What we wear' }])
  assert.ok(noteOf(next, 'What we wear') && noteOf(next, 'January 16 at 10 am') && noteOf(next, 'Name of the place, and where to park'), 'and the place still waits')
})
test('what the agent may ask for on such a page, and what it may not', { skip: !TEMPLATES.length }, async () => {
  const { record, nodes } = await onSlate(), layout = layoutOf({ record, pageId: APART }, nodes)
  assert.equal(layout.place.words['stories.0.title'], 'What to wear')
  assert.ok(layout.place.places.some((place) => place.startsWith('dates.0 to 7.what')))
  assert.equal(layout.read([{ part: 'issue', text: 'May' }, { part: 'nothing', text: 'x' }]), null)
  assert.deepEqual(layout.read([{ part: 'stories[1].title', text: 'Hello' }]).parts, [{ part: 'stories.1.title', text: 'Hello' }])
  assert.equal(layout.sized({ width: 200, height: 1000, said: '2 x 10 inches' }), null)
  assert.ok(layout.sized({ width: 794, height: 1123, said: 'A4' }))
})

// ---- the front door ----------------------------------------------------------------------------------------------------------------

test('one question when nothing says what a page is about, and none when something does', () => {
  for (const said of ['a newsletter for my church', 'make me a newsletter', 'a flyer for our club']) assert.ok(askFirst(said)?.quick.length >= 2, said)
  assert.equal(askFirst('a newsletter for my church').quick.at(-1), SAMPLES)
  for (const said of ['a newsletter for my church about the january sledding tournament', 'flyer for our bake sale', 'birthday invitation for Leo, turning 6 on Feb 13', 'plan a trip']) assert.equal(askFirst(said), null, said)
})

test('with no agent asked, only words that plainly ask for a design make one; what only sounds like one is the agent\'s to read', () => {
  for (const said of [
    'Open rates of our newsletters',
    'Menu items nobody ordered in June',
    'Les affiches qui restent à coller',
    'Os convites que voltaram',
    'Nossos cardápios antigos e os preços',
    'Alle Plakate mit ihrem Standort',
    'Menus we still have to translate',
    'Posters: which ones are still up in the hallway',
    'Newsletter from March: who opened it',
    'Three flyers, which one got more calls',
    'Speisekarten der letzten drei Jahre im Vergleich',
    'Flyer, die noch verteilt werden müssen',
    'Plakate in der Turnhalle: was hängt noch',
    'Menús que probamos en el viaje',
    'Invitaciones enviadas y respuestas recibidas',
    'Affiches perdues pendant la tempête',
    "Bulletins de l'année et leurs sujets",
    'Cardápios que testamos no verão',
    'Convites enviados e respostas',
  ]) assert.equal(plainAsk(said, { open: true }), null, said)
  for (const said of [
    'A menu for a small taco truck',
    'Speisekarte für unser Restaurant',
    'Carta para mi bar',
    'Menu pour notre crêperie',
    'Cardápio para minha lanchonete',
    'Menu: soup 6, salad 8, on a board outside',
    'Poster for the school science fair',
    "Make me a poster for the library's reading week",
    'I need a flyer for guitar lessons',
    'please make a flyer: lost parrot, green, answers to Kiwi',
    'Flyer für unseren Flohmarkt',
    'Erstelle ein Plakat für das Schulkonzert',
    'Ich brauche einen Flyer für Klavierunterricht',
    'Cartel para el torneo de ajedrez',
    'Hazme un volante para clases de inglés',
    'Affiche pour la fête du village',
    'Fais-moi une affiche pour le vide-grenier',
    "J'ai besoin d'un flyer pour des cours de yoga",
    'Cartaz para a feira de ciências',
    'Faça um panfleto para aulas de violão',
    'Preciso de um cartaz para o bazar',
  ]) assert.ok(plainAsk(said, { open: true }), said)
  // on a slate with notes the name alone never asks, as before
  assert.equal(plainAsk('Flyer for our open day'), null)
  assert.equal(plainAsk('make a list of our flyers'), null)
  assert.ok(plainAsk('make me a flyer for our open day'))
})
