// What a sentence asks for, read by rule on "What should we make?" (make/read.mjs): 130 sentences, a third of them boards,
// courses and plain talk that must not become a design because a design's name is in them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dayDoubt, dayIn, gap, noDay, readMake, tongueOf } from '../web/app/imports/api/common/make/read.mjs'
import { daysIn } from '../web/app/imports/api/common/make/days.mjs'
import { makeOf } from '../web/app/imports/api/common/make/list.mjs'

const now = new Date(2026, 11, 22)
const SAID = JSON.parse(readFileSync(new URL('./fixtures/make-door/sentences.json', import.meta.url), 'utf8'))

test('the sentences cover what people ask for, and what only sounds like it', () => {
  assert.ok(SAID.length >= 120, `${SAID.length}`)
  const design = ({ kinds }) => kinds.some((id) => makeOf(id).group === 'designs')
  assert.ok(SAID.filter((one) => !design(one)).length >= 40)
})
for (const { said, kinds, day = null, gap: need = null } of SAID) test(`"${said}"`, () => {
  const read = readMake(said, { now })
  assert.deepEqual(read.kinds, kinds)
  const row = makeOf(kinds[0])
  if (row?.group === 'designs') {
    if (day) assert.equal(read.day?.line, day)
    assert.equal(gap(row, read)?.need ?? null, need)
  }
})
test('a tag is the first thing asked for, and the words after it are its answer', () => {
  const read = readMake('Wren and Otis, September 18, in the orchard', { tag: 'invitation', now })
  assert.deepEqual([read.kinds, read.size, read.who, read.line], [['invitation'], 'invitation-5x7', true, 'Invitation, 5 x 7 in. Saturday, September 18.'])
  assert.equal(gap(makeOf('invitation'), read), null)
  assert.deepEqual(readMake('', { tag: 'flyer', now }).line, null)
  assert.equal(gap(makeOf('flyer'), readMake('', { tag: 'flyer', now })).question, makeOf('flyer').ask)
})
test('a size they name is the page: one of the list, or the numbers they gave', () => {
  assert.equal(readMake('an A5 flyer for the fair', { now }).size, 'a5')
  assert.equal(readMake('a square post about tea', { now }).size, 'square')
  assert.equal(readMake('an 18 x 24 inch poster for the fair', { now }).size, 'poster-18x24')
  const big = readMake('a 24 x 36 inch poster for the shop window', { now })
  assert.deepEqual([big.size, big.page, big.line], [null, { w: 24, h: 36, unit: 'in' }, 'Poster, 24 x 36 in.'])
})
test('their brand, and a page they are looking at', () => {
  assert.equal(readMake('a flyer for our open day, use our brand', { now }).brand, true)
  assert.equal(readMake('a flyer for our open day', { now }).brand, false)
  const read = readMake('a post, a story and a poster of this', { now })
  assert.deepEqual([read.ofThis, read.kinds, gap(makeOf('post'), read)], [true, ['post', 'story', 'poster'], null])
})
test('a weekday that does not fit the date is said, never changed silently', () => {
  assert.equal(dayIn('Sunday, September 18', now).other, 'Sunday')
  assert.equal(dayIn('Saturday, September 18', now).other, undefined)
})
test('what they say of a day is read as they say it, and a doubt is said out loud', () => {
  const line = (text) => dayIn(text, now)?.line ?? null
  assert.deepEqual(['on 5/6', '13/6/2027', 'today', 'tonight at 8', 'tomorrow', 'next Friday', 'every Monday', 'Mondays', 'Tuesday to Sunday', 'June 5 to 7', "New Year's Eve", 'open 24/7', 'the 1/2 price table', 'June 5, 4 to 7'].map(line),
    ['5/6', 'Sunday, June 13', 'Tuesday, December 22', 'Tuesday, December 22', 'Wednesday, December 23', 'Next Friday', 'Every Monday', 'Mondays', 'Tuesday to Sunday', 'June 5 to 7', 'Thursday, December 31', null, null, 'Saturday, June 5'])
  assert.equal(dayDoubt(dayIn('Friday September 18', now)), 'September 18 is a Saturday, not a Friday.')
  // May 6 or June 5: it stands as they wrote it, and nothing is guessed
  assert.equal(dayDoubt(dayIn('5/6', now)), null)
  assert.equal(dayDoubt(dayIn('Saturday, September 18', now)), null)
  assert.equal(readMake('an invitation for Jo and Max, Friday September 18', { now }).line, 'Invitation, 5 x 7 in. September 18 is a Saturday, not a Friday.')
  const none = readMake('an invitation for Jo and Max on September 31', { now })
  assert.equal(noDay('September 31'), 'September 31')
  assert.equal(noDay('February 29'), null)
  assert.equal(gap(makeOf('invitation'), none).question, 'There is no September 31. When is it?')
})
test('what a talk is about may be named like another thing', () => {
  assert.equal(readMake('our retro', { tag: 'presentation', now }).who, true)
  assert.equal(readMake('a flyer', { tag: 'flyer', now }).who, false)
})
test('a request in another language is known for one', () => {
  assert.deepEqual(['Einladung zur Hochzeit von Anna und Ben', 'invitación de boda para Ana y Luis', 'faire-part de mariage', 'Свадьба Анны и Ивана', 'a wedding invitation for Jörg and Zoë', 'fiesta at Casa Lupe'].map((text) => tongueOf(text)?.id ?? null), ['de', 'es', 'fr', 'other', null, null])
})
test('several days in a list are all of them days, however many, and hours or a house number are none', () => {
  const days = (text) => daysIn(text, now).map(({ print }) => print)
  for (const [text, want] of [
    ['May 6, 7, 8 at 7pm', ['May 6, 7, 8']], ['July 6, 13, 20 from 9 to 12, Mill Park', ['July 6, 13, 20']], ['March 2, 9, 16, 23 at 10am', ['March 2, 9, 16, 23']], ['June 7-11, 14-18, Hill School', ['June 7-11, 14-18']],
    ['Thursday to Saturday May 6, 7, 8 at 7pm', ['Thursday to Saturday May 6, 7, 8']], ['March 3-4 Austin', ['March 3-4']], ['May 6, 7 at 7pm', ['May 6, 7']],
    ['June 5, 6, 7 pm', ['Saturday, June 5']], ['June 7-9, 10-12, gym', ['June 7-9']], ['June 5, 7, 9 Elm St', ['Saturday, June 5']], ['May 6, 10 am', ['Thursday, May 6']], ['June 5-7 people', ['Saturday, June 5']],
    ['bake sale fri from 11:30 to 1', ['Fri']], ['thurs from 5', ['Thurs']], ['this sat 9-1', ['This Sat']], ['we sat, then left', []], ['yoga Mon Wed Fri 6am', ['Mon Wed Fri']], ['pilates mon wed fri 6am', ['Mon Wed Fri']], ['karate Mon/Wed 4:15pm', ['Mon/Wed']], ['Monday, Wednesday, Friday 6am', ['Monday, Wednesday, Friday']], ['the sun sat low', []], ['lie in the sun, 5 beds', []],
  ]) assert.deepEqual(days(text), want, text)
})
test('a sentence that names the thing gets its designs, and one that only sounds like it does not', () => {
  const kind = (text) => readMake(text, { now }).kinds[0] ?? null
  for (const [text, want] of [
    ['valentines card for daddy from Lily and Sam', 'card'], ['get well card for Joe', 'card'], ['mothers day card for Mom', 'card'], ['sympathy card', 'card'], ['WELCOME BACK STUDENTS poster', 'poster'], ['flyer yoga studio first class free', 'flyer'],
    ['Together with their families, Hannah Cole and Marcus Webb invite you to celebrate their marriage on Saturday, May 22, 2027 at half past four in the afternoon, Rosewood Barn, Hudson NY. Dinner and dancing to follow', 'invitation'],
    ['invitation dinner party with Mom, May 5 at 7', 'invitation'], ['Launch party for Project Falcon v2.0, Friday 29 January, 16:30 CET, rooftop', 'invitation'], ['launch party Friday 29 January 4:30 pm, Rooftop', 'invitation'], ['launch party', 'ship'], ['plan the launch party for Friday', 'plan'], ['launch party tasks by Friday: book the room, send invites', 'ship'], ['flyer distribution plan for the spring launch', 'plan'], ['invitation only event for our donors next week', null], ['poster contest for the kids', null], ['flyer swim lessons', 'flyer'], ['poster chess lessons Saturday 10am', 'poster'], ['flyer art class, Tuesdays, Oak Hall', 'flyer'], ['lessons about fractions', 'course'], ['course on chess', 'course'], ['sign up card for each student', null],
  ]) assert.equal(kind(text), want, text)
})

test('to talk is no presentation, a talk is', () => {
  const first = (text) => readMake(text).kinds[0]?.id ?? readMake(text).kinds[0] ?? null
  for (const text of ['Draw how our services talk to each other, from this file', 'Draw how these talk to each other', 'how our services talk to the database', 'we talk with the parents first, then sign', 'a map of who should talk to whom'])
    assert.notEqual(first(text), 'presentation', text)
  for (const text of ['a talk to the board about hiring', 'a short talk to parents', 'my talk with slides on bees', 'talk about tide pools'])
    assert.equal(first(text), 'presentation', text)
})
test('a colon and a comma list is a thing to print when what it lists says so, and work when it does not', () => {
  const kind = (text) => readMake(text, { now }).kinds[0] ?? null
  for (const [text, want] of [
    ['ice cream menu: vanilla 3, chocolate 3.50, mango 4', 'menu'], ['taco menu, al pastor 4, carnitas 4, horchata 3', 'menu'], ['ig story: we are out of oysters tonight, clams instead', 'story'],
    ['a cover slide for my deck', 'cover'], ['make me a title slide: Tides, by Ana Ruiz, May 2', 'cover'], ['title slide for my talk "Bees"', 'cover'],
    // and these stay what they were
    ['menu redesign: research, wireframes, copy, test', null], ['update the menu: photos, prices, allergens', null], ['a menu of options for onboarding', null], ['user story: login, logout, reset', null], ['story map: signup, onboarding, billing', null],
    ['add a cover slide, agenda and summary to the deck', 'presentation'], ['change the title slide of my deck', 'presentation'], ['Slide deck review: cover slide, agenda, charts', 'presentation'], ['cover letter tips: tone, length, format', null],
  ]) assert.equal(kind(text), want, text)
})
