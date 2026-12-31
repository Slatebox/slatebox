// A finished page (server/design/ready) has the words of the person for its readers: what they said to the agent by the way is on no part
// of it and nobody asks for it back, and what is certain is spelled right. What is theirs otherwise stays letter for letter.
import './fixtures/studio-on.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { asidesOf, stillOwed } from '../web/app/server/design/asides.mjs'
import { checkContent, leftOut, textsIn, thingNamed } from '../web/app/server/design/ready/guard.mjs'
import { offer, orderOf, scenesFor } from '../web/app/server/design/ready/choose.mjs'
import { complete } from '../web/app/server/design/ready/complete.mjs'
import { kindById, kindFor, readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { polished } from '../web/app/server/design/ready/polish.mjs'
import { replyOf } from '../web/app/server/design/ready/reply.mjs'

const asked = (words) => designContext(readyAsk(words, { open: true }), words, { nodes: [] }, new Date('2026-12-26T18:00:00Z'))
const MOM = 'invitation to my moms 70th birthday, saturday january 30 at 5pm, our house 418 Larch Street. her name is Gloria. no gifts please she means it'

test('a remark to the agent is on no part of the page', () => {
  const design = asked(MOM), out = polished({ lead: 'You are invited', who: 'Gloria', title: '70th birthday', notes: [{ text: 'no gifts please she means it' }, { text: 'she means it' }] }, 'invite', { design })
  assert.deepEqual(out.notes, [{ text: 'No gifts please' }])
})

test('and it is not asked for as something that is missing, while a notice still is', () => {
  const design = asked(MOM), without = leftOut(['Gloria', '70th birthday', 'Saturday January 30', '5pm', 'Our house, 418 Larch Street', 'No gifts please'], design).map(({ said }) => said.toLowerCase())
  assert.ok(!without.some((said) => /means/.test(said)), without.join(' | '))
  const notice = leftOut(['Gloria', '70th birthday', 'Saturday January 30', '5pm', 'Our house, 418 Larch Street'], design).map(({ said }) => said.toLowerCase())
  assert.ok(notice.some((said) => /no gifts/.test(said)), notice.join(' | '))
})

test('what is certain is spelled right in a finished page', () => {
  const post = asked('insta post: were closed for inventory jan 11 and 12, back wednesday at 9. Tilde Books')
  assert.equal(polished({ title: 'were closed for inventory', facts: [] }, 'post', { design: post }).title, 'We\'re closed for inventory')
  assert.equal(polished({ title: 'my moms 70th birthday', notes: [] }, 'invite', { design: asked(MOM) }).title, 'My mom\'s 70th birthday')
})

test('a text written for them, their exact words and what a page of theirs says otherwise stay', () => {
  const card = asked('birthday card for my brother Emeka, 40, he sails'), inside = 'Happy birthday, my brother Emeka. May the wind stay behind you.'
  assert.equal(polished({ front: 'Happy 40th, Emeka', inside }, 'card', { design: card }).inside, inside)
  const quoted = asked('poster that says "she means it" for the debate night friday'), title = 'she means it'
  assert.equal(polished({ title, what: [] }, 'event', { design: quoted }).title, title)
  const typed = polished({ title: 'My moms 70th birthday', notes: [] }, 'invite', { design: asked(MOM), keep: new Set(['My moms 70th birthday']) })
  assert.equal(typed.title, 'My moms 70th birthday')
})

test('"saying" before what it says is no saying to print', () => {
  const kind = (words) => kindFor({ label: 'post', words })?.id
  assert.equal(kind('something for linkedin saying were hiring a line cook and two servers at Pomelo'), 'social-post')
  assert.equal(kind('a saying for our break room: be kind'), 'quote-post')
})

test('two facts are a finished page: no line of ours to take off first, and what a reader will miss is told beside it', () => {
  const whole = (words, kind, family, content) => complete(content, { design: asked(words), kind: kindById(kind), family, lang: 'en', now: new Date('2026-12-26T18:00:00Z') }), samples = (out) => Object.entries(out).filter(([, value]) => value?.sample).map(([key]) => key)
  const walt = 'please make an invitation for a memorial for our friend Walt Sorensen. Sunday March 7, 3 pm, the boat shed at Cutter Point'
  assert.deepEqual(samples(whole(walt, 'party-invitation', 'invite', { title: 'Walt Sorensen', day: 'Sunday March 7', time: '3 pm', place: 'the boat shed at Cutter Point', notes: [] })), [])
  const late = whole('party invitation, Friday at Hollis Hall', 'party-invitation', 'invite', { title: 'Party', day: 'Friday', place: 'Hollis Hall', notes: [] })
  assert.deepEqual(samples(late), [])
  assert.match(replyOf({ kind: { name: 'Invitation' }, family: 'invite', unsaid: late.unsaid }), /^Not on it, because you did not say: .*time.*Tell me and I add it\.$/)
  // with next to nothing to go on, the page shows what goes where, as before
  assert.deepEqual(samples(whole('poster for a chess night', 'poster', 'event', { title: 'Chess night', what: [] })), ['day', 'place', 'time', 'reach'])
  assert.deepEqual(samples(whole('birthday card for my brother Emeka', 'birthday-card', 'card', { front: 'Happy birthday, Emeka', inside: 'Have a good one.' })), [])
})

// ---- forty requests as people type them, looked at page by page (2026-12-27) ----------------------------------------------------

const typed = (...turns) => { const kind = readyAsk(turns[0], { open: true }) ?? designOf('flyer'); return designContext(kind, turns.length > 1 ? designBrief(turns, kind) : turns[0], { nodes: [] }, new Date('2026-12-27T18:00:00Z')) }
const news = (content, ...turns) => { const design = typed(...turns), kind = kindById('newsletter'); return complete(polished(content, 'news', { design, kind, lang: 'en' }), { design, kind, family: 'news', lang: 'en', now: new Date('2026-12-27T18:00:00Z') }) }
const box = (page) => page.facts.map(({ about, value }) => [about, value?.sample ? null : value])

// (2026-12-27: a sentence is no answer to "Where", and a page about something nobody comes to asks for no day and no place: what has no sure
// label is told in the story, and an empty box is not on the page)
test('the box beside a newsletter\'s story says when, where and whom to ask, and what is none of these stands in the story', () => {
  const moving = news({ occasion: 'news', lead: { title: 'Moving to the new workshop', body: 'Boxes will be packed and desks will shift.' }, facts: [{ about: 'where', value: 'the bike rack is behind the shed' }, { about: 'who', value: 'welcome to Rita and Owen' }], dates: [{ day: '3', month: 'Mar', what: 'moving to the new workshop' }], stories: [] },
    'a newsletter for my crew. main thing: were moving to the new workshop on Mar 3, the bike rack is behind the shed. also welcome to Rita and Owen')
  assert.deepEqual(box(moving), [['when', 'Mar 3']])
  assert.match(moving.lead.body, / The bike rack is behind the shed\. Welcome to Rita and Owen\.$/)
  const club = news({ occasion: 'news', lead: { title: 'We won the spring relay', body: 'Our swimmers swam with heart, and we need timers to help the team at its Sunday meets.' }, facts: [{ about: 'ask', value: 'Need timers for Sunday meets' }], dates: [], stories: [] }, 'a newsletter for our swim team, we won the spring relay and need timers for sunday meets')
  assert.deepEqual(box(club), [])
  assert.equal(club.lead.body.match(/timers/g).length, 1, 'said once')
  const fair = news({ lead: { title: 'Spring seed swap', body: 'The tables will be full.' }, facts: [{ about: 'when', value: '9 to 2' }, { about: 'where', value: 'the greenhouse' }], dates: [{ day: '8-12', month: 'Mar' }], stories: [], reach2: 'garden@hazelgrove.example' }, 'a newsletter for our school garden, spring seed swap mar 8-12 in the greenhouse, 9 to 2. helpers email garden@hazelgrove.example')
  assert.deepEqual(box(fair), [['when', 'Mar 8-12, 9 to 2'], ['where', 'The greenhouse'], ['ask', 'garden@hazelgrove.example']])
  assert.deepEqual([fair.dates, fair.name], [[], 'School News'], 'the one day stands in the box, and is no list of dates')
  assert.equal(news({ lead: { title: 'Our week' }, facts: [], dates: [], stories: [] }, 'a newsletter for our third grade class').name, 'Class News')
})

test('a sled is drawn for sledding and not for a winter coat drive, and what they said last is what the picture is of', () => {
  const press = TEMPLATES.find(({ id }) => id === 'news/parish-press'), hill = TEMPLATES.find(({ id }) => id === 'news/hillside'), first = (template, ...turns) => scenesFor(template, typed(...turns))[0].name
  assert.equal(first(press, 'a newsletter for our choir, winter coat drive dec 3-7'), 'firs')
  assert.equal(first(press, 'a newsletter for my church', 'the january sledding tournament'), 'snow')
  assert.equal(first(hill, 'a newsletter for our block', 'the new puppy run opened'), 'dogrun')
  assert.equal(first(hill, 'a newsletter for our block'), 'street')
})

test('who waits for the page and until when is said to us, and the same day in the event is still owed', () => {
  const guitar = typed('flyer for free guitar lessons at the depot on tuesdays 5 to 6. my sister wants it by sunday haha')
  assert.deepEqual(asidesOf(guitar), [{ said: 'my sister wants it by sunday haha', sort: 'remark' }])
  assert.equal(stillOwed('sunday', ['Tuesdays'], guitar), '')
  assert.equal(stillOwed('friday', ['Bake sale'], typed('bake sale on friday. we need it by friday')), 'friday')
  for (const words of ['bake sale, we need it for the school roof', 'our coach wants everyone by the bus at noon']) assert.deepEqual(asidesOf(typed(words)), [], words)
})

test('free stands in the headline when they said it so, a name once, and streets, halls and languages have their capitals', () => {
  const set = (family, content, words, more) => polished(content, family, { design: typed(words), ...more })
  assert.deepEqual(set('event', { title: 'Guitar lessons', price: 'free', what: [] }, 'flyer for free guitar lessons at the depot'), { title: 'Free guitar lessons', what: [] })
  assert.equal(set('event', { title: 'Bake sale', price: 'free', what: [] }, 'bake sale, coffee is free').title, 'Bake sale')
  assert.deepEqual(set('invite', { title: 'Los 15 años de Renata', who: 'Renata', notes: [] }, 'invitación para los 15 años de Renata', { lang: 'es' }), { title: 'Los 15 años de Renata', notes: [] })
  for (const [was, now] of [['29 cedar st', '29 Cedar St'], ['st annes hall', 'St Annes Hall'], ['the rowers lodge', 'The Rowers Lodge'], ['community center', 'Community center'], ['the library', 'The library'], ['room 5 on the way', 'Room 5 on the way'], ['near Alder Pond', 'Near Alder Pond']]) assert.equal(set('event', { title: 'Sale', place: was, what: [] }, `sale, ${was}`).place, now)
  assert.equal(set('resume', { name: 'Bo', jobs: [], school: [], skills: [], languages: [{ text: 'bilingual spanish' }], more: [] }, 'resume for Bo, bilingual spanish').languages[0].text, 'Bilingual Spanish')
})

test('a dinner at home is called by its day and a restaurant by its name', () => {
  const menu = (words, content) => complete(content, { design: typed(words), kind: kindById('menu'), family: 'list', lang: 'en', now: new Date('2026-12-27T18:00:00Z') }), sections = [{ name: null, items: [{ name: 'Leek soup' }] }]
  const home = menu('dinner menu for our reunion, leek soup. its at home', { line: 'Our reunion dinner', sections })
  assert.deepEqual([home.host, home.line], ['Our reunion dinner', null])
  assert.ok(menu('valentine and anniversary menu for my restaurant, leek soup', { sections }).host.sample)
})

test('a resume with two jobs and no more shows where the rest goes, and one that tells a page of it does not', () => {
  const whole = (words, content) => complete({ school: [], skills: [], languages: [], more: [], ...content }, { design: typed(words), kind: kindById('resume'), family: 'resume', lang: 'en', now: new Date('2026-12-27T18:00:00Z') })
  const few = whole('resume. Im a baker, 9 years at Pine Row', { role: 'baker', jobs: [{ title: 'Baker', at: 'Pine Row', when: '9 years', did: [] }] })
  assert.ok(few.begun && few.jobs[0].did[0].text.sample && few.school[0].what.sample && few.skills[0].text.sample)
  assert.ok(!whole('resume', { about: 'I bake.', jobs: [{ title: 'Baker', at: 'Pine Row', when: '9 years', did: ['a', 'b', 'c', 'd', 'e'].map((text) => ({ text })) }] }).begun)
})

test('a drawing is no promise on the page, is found by its own name, and at Christmas a tree is a fir', () => {
  const { bad } = checkContent({ lead: { title: 'We won' }, stories: [{ title: 'Thank you', body: 'Thank you all.', thing: 'medal' }] }, 'news', { design: typed('a newsletter for our chess club, we won') })
  assert.deepEqual(bad.map(({ part }) => part).filter((part) => /thing/.test(part)), [])
  assert.deepEqual([thingNamed('ball'), thingNamed('Ball'), thingNamed('unicorns'), thingNamed('something else')], ['ball', 'ball', 'unicorn', null])
  const card = (words) => complete({ front: 'Hello', inside: 'All the best.', thing: 'tree' }, { design: typed(words), kind: kindById('holiday-card'), family: 'card', lang: 'en', now: new Date('2026-12-27T18:00:00Z') }).thing
  assert.deepEqual([card('christmas card from the Whitlock family'), card('card for our park volunteers')], ['pine', 'tree'])
})

test('a color said roughly is a color: "can it be bluish"', () => {
  assert.deepEqual(typed('menu for my tea room, oolong 4, mint tea 4, scone 3, toast 8. can it be bluish').colors.map(({ said }) => said), ['bluish'])
})

test('ours is American spelling, and who writes "neighbours" gets it back', () => {
  const set = (words) => polished({ title: 'Street party', line: 'Bring a favourite dish for our neighbours, and a cosy jumper', what: [] }, 'event', { design: typed(words) }).line
  assert.equal(set('street party flyer'), 'Bring a favorite dish for our neighbors, and a cozy jumper')
  assert.equal(set('street party flyer for our neighbours'), 'Bring a favourite dish for our neighbours, and a cosy jumper')
  assert.equal(polished({ title: 'Hour of power', line: 'Four hours, your tour, the theater', what: [] }, 'event', { design: typed('party flyer') }).line, 'Four hours, your tour, the theater')
})

test('who signs up reads where, two stories have two drawings, and an apostrophe is no name left out', () => {
  const story = (title, thing) => ({ title, body: 'Come along.', thing })
  const page = news({ lead: { title: 'Spring seed swap', body: 'The tables will be full.' }, facts: [{ about: 'join', value: 'Helpers' }], dates: [], stories: [], reach2: 'garden@hazelgrove.example' }, 'a newsletter for our school garden, spring seed swap. helpers email garden@hazelgrove.example')
  assert.equal(page.facts.find(({ about }) => about === 'join').value, 'Helpers: garden@hazelgrove.example')
  const design = typed('a newsletter for my church', 'the january sledding tournament'), spots = ['mittens', 'heart', 'flowers', 'cup']
  const two = complete({ lead: { title: 'Sledding', body: 'Snow.' }, facts: [], dates: [], stories: [story('Take part', 'boot'), story('Warm hands', 'mitten'), story('Thank you', 'heart')] }, { design, kind: kindById('newsletter'), family: 'news', lang: 'en', now: new Date('2026-12-27T18:00:00Z'), spots })
  assert.equal(new Set(two.stories.map(({ spot }) => spot)).size, 3)
  assert.deepEqual(leftOut(["Gulliver's Travels"], typed('a cover for my essay on Gullivers Travels')), [])
})

test('a gray cat is drawn gray, was last seen somewhere, and is missing since a day', () => {
  const design = typed('lost cat flyer. gray tabby, name is Pepper, last seen near Alder Pond on Monday, call 555-0163'), kind = kindById('lost-pet-flyer')
  const page = complete(polished({ title: 'Lost cat Pepper', day: 'last seen Monday', place: 'near Alder Pond', reach: '555-0163', what: [] }, 'event', { design, kind, lang: 'en' }), { design, kind, family: 'event', lang: 'en', now: new Date('2026-12-27T18:00:00Z') })
  assert.deepEqual([page.day, page.labels.day, page.place, page.labels.place, page.fur], ['Monday', 'Missing since', 'Near Alder Pond', 'Last seen', '#8b919c'])
})

test('a cover on owls begins with one that shows the owl, and one on results stays in the agent\'s order', () => {
  const kind = kindById('presentation-cover'), first = (words, choice) => { const design = typed(words); return orderOf(offer(TEMPLATES, { family: 'cover', kind, design }), [{ template: choice }])[0].template.id }
  assert.ok(['cover/photo-side', 'cover/book'].includes(first('cover for my presentation on owls', 'cover/wide-land')))
  assert.equal(first('title slide: Q2 numbers, by Hana Lind', 'cover/form'), 'cover/form')
  assert.equal(complete({ title: 'Owls' }, { design: typed('cover for my presentation on owls'), kind, family: 'cover', lang: 'en', now: new Date('2026-12-27T18:00:00Z') }).asked, 'owl')
})

test('a play on a stage has a ticket and no clapper board, and a film keeps its own', () => {
  const kind = kindById('event-flyer'), thing = (words) => complete({ title: 'Tonight', thing: 'clapper', what: [] }, { design: typed(words), kind, family: 'event', lang: 'en', now: new Date('2026-12-27T18:00:00Z') }).thing
  assert.deepEqual([thing('poster for the school play'), thing('flyer for our outdoor movie night'), thing('school film festival poster')], ['ticket', 'clapper', 'clapper'])
})

test('a resume that is only begun says where a few words about its person go, and one told in full has no such line', () => {
  const kind = kindById('resume'), of = (content) => complete(content, { design: typed('resume. baker, 9 years at Pine Row'), kind, family: 'resume', lang: 'en', now: new Date('2026-12-27T18:00:00Z') }), job = (n, did) => ({ title: 'Baker', at: `Clinic ${n}`, when: `${n} years`, did })
  assert.equal(of({ jobs: [job(9, [])] }).about.sample, true)
  assert.equal(of({ jobs: [1, 2, 3].map((n) => job(n, [{ text: 'Ran the ovens' }, { text: 'Taught the new bakers' }])) }).about, null)
})
