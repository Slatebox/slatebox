// Whose day it is (server/design/ready/sure.mjs, claims.mjs). A request tells of more than one thing: "Our fall fair is on May 9. The planning
// meeting is on April 2." Only what is certain is printed as the page's own day, hour or place. What is not certain is read once more by the
// agent, and without one it stays in their own sentence, whole, while the page asks. The agent is a stand-in here.
import { LIVE, OURS } from './fixtures/design-ready/door-asks.mjs'
import { timesSaid } from '../web/app/server/design/ready/door.mjs'
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { checkAnswer, factsAsked, isCheck } from './fixtures/design-ready/check.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { openFacts, readFacts } from '../web/app/server/design/ready/claims.mjs'
import { anotherOf, isReplaced, standing, toldOff } from '../web/app/server/design/ready/taken-back.mjs'
import { withoutOpening } from '../web/app/server/design/ready/opening.mjs'
import { unwished } from '../web/app/server/design/ready/wishes.mjs'
import { weekdaysIn } from '../web/app/server/design/given.mjs'
import { ENDS } from '../web/app/server/design/ready/marks.mjs'
import { complete } from '../web/app/server/design/ready/complete.mjs'
import { kindById, readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { asksFor, madeByRule, makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { eachItsHour } from '../web/app/server/design/ready/each-hour.mjs'
import { polished } from '../web/app/server/design/ready/polish.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { isSought, photoOf, photoSaysIt, placeSays } from '../web/app/server/design/ready/photo.mjs'
import { pageOf } from '../web/app/server/design/ready/gallery.mjs'
import { among, besides, daysToCome, inDoubt, isMixed, isNews, isOver, isSure, TIME_IS, issueIn, newOf, nowhereOn, ownSentences, surely, withLimit, toldBehind } from '../web/app/server/design/ready/sure.mjs'

await loadContent()
const NOW = new Date('2026-12-26T12:00:00Z')
// (words that name no kind of page: they pressed Flyer first)
const asked = (words) => { const kind = readyAsk(words, { open: true }); return kind ? designContext(kind, words, { nodes: [] }, NOW) : designContext(designOf('flyer'), designBrief([words], designOf('flyer')), { nodes: [] }, NOW) }
const FAIR = 'Make a flyer for our fall fair. It is on May 9 at 2 pm in the school gym. We have a planning meeting on April 2.'

test('a day, an hour, a place and a price have a place of their own only when they can be of nothing else', () => {
  for (const [words, facts] of [
    ['A flyer for our fall fair on May 9 at Oak Park, 2 to 5 pm, $5', { day: 'May 9', time: '2 to 5 pm', place: 'Oak Park', price: '$5' }],
    [FAIR, { day: 'May 9', time: '2 pm', place: 'The school gym' }],
    ["Make a flyer for our picnic. This year's picnic will take place at Lakeview Park on June 6 at noon.", { day: 'June 6', time: 'noon', place: 'Lakeview Park' }],
    ['Make me a flyer. The spring fair is on May 9 at Oak Park.', { day: 'May 9', place: 'Oak Park' }],
    ['a flyer for our car wash\nWhen: May 9\nTime: 10 to 2\nWhere: Lincoln School', { day: 'May 9', time: '10 to 2', place: 'Lincoln School' }],
    ['Garage sale May 15, 7 am, 88 Larch Lane, everything must go', { day: 'May 15', time: '7 am', place: '88 Larch Lane' }],
    // (of something else, or not certain to be of the page)
    ['a flyer for our fair, planning meeting is April 2', {}],
    ['a flyer for our fall fair and our craft market is on May 9 at Oak Park', {}],
    ['a flyer for our 5k. Sign up by May 1.', {}],
    ['a flyer for our dance class. No class on May 9.', {}],
    ['a poster for our bake sale. Pies cost $12.', {}],
    ['a flyer for our lost dog. He ran away on March 3 near Elm Street.', {}],
    // (a row of days is whole, or it is not read)
    ['poster for the play Romeo and Juliet, May 6, 7, 8 at 7pm', { day: 'May 6, 7, 8', time: '7pm' }],
    ['invitation for a birthday on Sunday the 14th of March from noon to 4 at the Lakeside Inn', { day: 'Sunday the 14th of March', time: 'noon to 4', place: 'Lakeside Inn' }],
    ['a flyer for our fair, May 6, 7 at the club', {}],
    ['an invite for a birthday, Sunday 1/17', {}],
    // (in a sentence of its own, what stands before the day says what it is of)
    ['a flyer for our picnic. We sat in the sun, May 9', {}],
    ['a flyer for our fair. The planning meeting is on April 2. The volunteer lunch is on April 20.', {}],
  ]) assert.deepEqual(surely(words), facts, words)
})
test('one day that may be the page\'s own is asked about, a last day to answer by is not', () => {
  assert.deepEqual(inDoubt('Make a flyer for our school. The spring concert is on May 9.'), { key: 'day', text: 'May 9' })
  assert.equal(inDoubt('a flyer for our 5k. Sign up by May 1.'), null)
  assert.equal(inDoubt('a flyer. The fair is May 9. The meeting is April 2.'), null, 'two days: the page asks for the day, and guesses at neither')
  assert.equal(inDoubt('a birthday invite, Sunday 1/17'), null, 'half a date is no question')
})
test('what they wrote stays in their own sentences, and no date stands by itself', () => {
  assert.deepEqual(ownSentences(FAIR, Object.values(surely(FAIR))), ['We have a planning meeting on April 2.'])
  const leo = 'a birthday party for Leo, turning 6, May 9, 2 pm, at Sky Zone'
  assert.deepEqual(ownSentences(leo, ['Birthday party for Leo', 'May 9', '2 pm', 'Sky Zone']), ['turning 6'])
  // (what it is about stands nowhere on the page: then the sentence does)
  assert.deepEqual(ownSentences(leo, ['May 9', '2 pm', 'Sky Zone']), [leo])
  assert.equal(among('April 2', FAIR), 'We have a planning meeting on April 2')
  assert.equal(isSure('April 2', FAIR), false)
  assert.equal(isSure('May 9', FAIR), true)
})
test('the agent is asked only about what is not certain, and has to show their words', () => {
  const design = asked('A flyer for our school. The spring concert is on May 9 at 7 pm in the gym.')
  const facts = openFacts({ title: 'Spring concert', day: 'May 9', time: '7 pm', place: 'The gym', what: [] }, 'event', design)
  assert.deepEqual(facts.map(({ n, key, text }) => [n, key, text]), [[1, 'day', 'May 9'], [2, 'time', '7 pm'], [3, 'place', 'The gym']])
  assert.deepEqual(openFacts({ title: 'Fall fair', day: 'May 9', time: '2 pm', what: [] }, 'event', asked(FAIR)), [])
  const read = readFacts({ facts: [{ n: 1, from: 'The spring concert is on May 9 at 7 pm', of: 'page' }, { n: 2, from: 'the concert begins at 7 pm', of: 'page' }, { n: 3, from: 'in the gym', of: 'other' }] }, facts, design)
  assert.deepEqual([read.open.map(({ key }) => key), read.other.map(({ key }) => key)], [['time'], ['place']], 'words that are not theirs prove nothing')
  for (const rubbish of [null, {}, { facts: 'x' }, { facts: [null, { n: 'one', of: 'page' }] }]) assert.equal(readFacts(rubbish, facts, design).open.length, 3)
})

const made = async (words, { fill = null, of, silent = false, again = null, lang = 'en', kind = null } = {}) => {
  const design = kind ? designContext(designOf(kind), designBrief([words], designOf(kind)), { nodes: [] }, NOW) : asked(words), shown = [], calls = []
  const result = await makeReady({
    ask: async (_, request) => { const name = request.function_call.name; if (!fill) return null; calls.push([name, isCheck(request) ? factsAsked(request).map(({ text }) => text) : null]); if (isCheck(request) && silent) return null; const answer = isCheck(request) ? checkAnswer(request, () => 'told', of) : name === 'design_fill' ? { occasion: 'day', words: fill, thing: '', lang, choices: [] } : again && name === 'design_mend' ? { parts: again } : null; return answer && { toolCall: { name, arguments: JSON.stringify(answer) }, usage: { inputTokens: 1, outputTokens: 1 } } },
    picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) },
  }, { design, anyKind: true, config: designConfig(), routes: { idea: fill ? { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } : null }, served: servedBy(design, { least: 1 }), count: 1, now: NOW })
  assert.equal(result.state, 'made', JSON.stringify(result.log))
  const [one] = shown
  return { calls, stand: one.words.filter(({ sample }) => sample).map(({ text }) => text), say: one.say, left: one.left, log: result.log, texts: one.words.filter(({ sample }) => !sample).map(({ text }) => text.replace(/\s+/g, ' ')), page: one.words.filter(({ sample }) => !sample).map(({ text }) => text).join(' ').replace(/\s+/g, ' ') }
}
const CONCERT = 'Make a flyer for our school. The spring concert is on May 9 at 7 pm in the gym. The parents meet on April 2.'
const fill = (more) => ({ host: '', title: 'Spring concert', line: '', day: '', time: '', place: '', address: '', price: '', what: [], act: '', reach: '', ...more })

test('with the agent: a day of the page stands, a day of something else leaves and is named with its own words', async () => {
  const good = await made(CONCERT, { fill: fill({ day: 'May 9', time: '7 pm', place: 'The gym' }) })
  assert.deepEqual(good.calls.at(-1), ['design_check', ['May 9', '7 pm', 'The gym']])
  assert.match(good.page, /May 9/)
  assert.doesNotMatch(good.say, /Is May 9/)
  const wrong = await made(CONCERT, { fill: fill({ day: 'April 2', time: '7 pm', place: 'The gym', what: [{ text: 'The spring concert is on May 9' }] }), of: ({ text }) => (text === 'April 2' ? 'other' : 'page') })
  assert.doesNotMatch(wrong.page, /April 2/, 'never on the page as its day')
  assert.ok(wrong.left.some((one) => one === 'The parents meet on April 2'), JSON.stringify(wrong.left))
})
test('with the agent: what it can\'t tell, or does not answer, stays open and is asked once', async () => {
  const unsure = await made(CONCERT, { fill: fill({ day: 'May 9', time: '7 pm', place: 'The gym' }), of: ({ as }) => (as === 'day' ? 'unsure' : 'page') })
  assert.ok(!unsure.texts.includes('May 9'))
  assert.match(unsure.say, /Is May 9 the day of it\? I left the day open\./)
  const none = await made(CONCERT, { fill: fill({ day: 'May 9', time: '7 pm', place: 'The gym' }), silent: true })
  assert.match(none.say, /Is May 9 the day of it\?/)
  for (const said of ['7 pm', 'gym']) assert.ok(none.page.includes(said) || none.left.some((one) => one.includes(said)), `${said} is on the page or named: ${none.page} / ${none.left}`)
})
test('without the agent: certain facts, their own sentences whole, a true headline, and one question', async () => {
  const fair = await made(FAIR)
  for (const said of ['Fall fair', 'May 9', '2 pm', 'The school gym', 'We have a planning meeting on April 2']) assert.ok(fair.texts.includes(said), `${said}: ${fair.texts.join(' | ')}`)
  assert.doesNotMatch(fair.say, /April 2/)
  const concert = await made('Make a flyer for our school. The spring concert is on May 9 at 7 pm in the gym.')
  assert.ok(concert.texts.includes('Spring concert'), concert.texts.join(' | '))
  assert.ok(concert.texts.some((text) => text === 'The spring concert is on May 9 at 7 pm in the gym'))
  assert.match(concert.say, /Is May 9 the day of it\?/)
  const dog = await made('a flyer for our lost dog Biscuit. He ran away on March 3 near Elm Street. Call 612-555-0148')
  assert.match(dog.page, /Lost dog/)
  assert.match(dog.page, /He ran away on March 3 near Elm Street/)
  assert.match(dog.page, /612-555-0148/)
  assert.doesNotMatch(dog.say, /day of it/, 'a lost dog has no day to come to')
})
test('no weekday that nobody typed, an hour span asked about in words that fit, and no question where two days are unclear', async () => {
  const picnic = await made('a flyer for our picnic at Oak Park. We sat in the sun, May 9')
  assert.match(picnic.page, /We sat in the sun, May 9/)
  assert.doesNotMatch(picnic.page, /Sun\b/)
  assert.match((await made('a flyer for our school. The shop fair runs 9 to 5')).say, /Is 9 to 5 the time of it\? If so, I give it a line of its own; if not, tell me the time\./)
  const two = await made('a flyer for our school. The planning meeting is on April 2. The volunteer lunch is on April 20.')
  assert.doesNotMatch(two.say, /the day of it\?/)
  assert.match(two.say, /More than one day stands on it: tell me which one it is/, 'an open day is said, also where nobody can guess it')
})
test('a card by rule keeps whom it is for, their own sentence and who signs it', async () => {
  const card = await made('a birthday card for my mom Joan from Ben and Sue. We love your pies.')
  for (const said of ['Joan', 'We love your pies.', 'Ben and Sue']) assert.ok(card.texts.includes(said), `${said}: ${card.texts.join(' | ')}`)
  assert.ok((await made('a thank you card for Mr. Abernathy from the Lee family')).texts.some((text) => /the Lee family/i.test(text)))
  assert.match((await made('a flyer for our bake sale on May 9 in the gym. Please have it ready by noon.')).page, /ready by noon/, 'nothing goes silently')
})
test("a newsletter's month is the one they gave the issue, never one of our calendar or of a meeting", async () => {
  for (const [words, issue] of [['our June newsletter for the garden club', 'June'], ['a newsletter for March 2027', 'March 2027'], ['a school newsletter, issue 12', 'Issue 12'], ['a newsletter for my church. The meeting is on June 3', null], ['a newsletter for my church. the january sledding tournament', null]]) assert.equal(issueIn(words), issue, words)
  const page = await made('a newsletter for my church. the january sledding tournament')
  assert.doesNotMatch(page.page, /20\d\d/)
  assert.match(page.say, /the month of the issue/)
})
test('without an agent the first words are the subject, and what stands behind a colon or "before" stays', async () => {
  for (const [words, ...all] of [['Pop-up shop, Sat 9 to 5, Sun 10 to 2, 7 Dock Street', 'Pop-up shop', 'Sat 9 to 5', 'Sun 10 to 2'], ['Lost dog: Biscuit, brown beagle, last seen: Oak Park, Dec 20. Call: 555 0133', 'Biscuit', 'Oak Park', '555 0133'], ['Puppies for sale, 8 weeks old, $300, email litter@example.com', '8 weeks old', '$300', 'litter@example.com'], ["Found: child's bike, red, at Riverside Park, email found@example.org", 'Riverside Park', 'found@example.org'], ['Lawn mowing, $35, call the Ortiz brothers, 555 0190', '$35', 'the Ortiz brothers', '555 0190'], ['Order your yearbook before February 28. $35 at the front office.', 'Order your yearbook', 'Before February 28', '$35 at the front office'], ['Raffle tickets, $2 each, at booth 11 until noon on Saturday', '$2 each'], ['Tutor for math, $20 an hour, library or online. Text Kai 612-555-0144', '$20 an hour']]) {
    const { page } = await made(words)
    for (const said of all) assert.ok(page.includes(said), `${said}: ${page}`)
  }
})
test('a fact is theirs whatever capitals the agent gave it, and in pieces', () => {
  const words = 'Flyer: chair yoga at the library, Mondays 9 to 10, room 2, free. The board meets in room 9.'
  for (const [text, sure] of [['The library, room 2', true], ['The library', true], ['Room 9', false], ['The library, room 9', false], ['The library, room 4', false]]) assert.equal(isSure(text, words), sure, text)
})
test('a resume without an agent keeps every line whole, its years beside the job', async () => {
  const cole = await made('a resume for Ben Cole. B.A. in history, University of Iowa, 2012. Teacher at Oak School, 2013 to 2020.')
  for (const said of ['B.A. in history, University of Iowa, 2012', 'Teacher at Oak School, 2013 to 2020']) assert.ok(cole.page.includes(said), `${said}: ${cole.page}`)
  const shah = await made("a resume please. I'm Priya Shah. I was a cashier at Hank's Hardware for three years.")
  assert.ok(shah.texts.includes('Priya Shah') && /cashier at Hank's Hardware for three years/.test(shah.page), shah.page)
  const kim = await made("a resume for Ruth Kim, waitress at Lou's Diner, 2019 to 2023, and hostess at The Rex, 2023 to now")
  for (const said of ["Waitress at Lou's Diner, 2019 to 2023", 'Hostess at The Rex, 2023 to now']) assert.ok(kim.page.includes(said), `${said}: ${kim.page}`)
})
test('without an agent what the page is about is its headline: never the paper, the next sentence, or a word less', async () => {
  for (const [words, title, ...all] of [
    ['Make a poster. Our band The Late Bus plays The Rex on Saturday, May 9 at 9 pm.', 'Our band The Late Bus plays The Rex'], ['Make a flyer for story time. Kids gather at the public library every Tuesday at 10 am.', 'Story time', 'Kids gather at the public library every Tuesday at 10 am'],
    ['Now hiring lifeguards for the summer. Applications due April 30. Maple Pool office.', 'Now hiring lifeguards for the summer', 'Applications due April 30'], ['Permission slips are due Friday. Give them to Ms. Cole in room 7.', 'Permission slips', 'Due Friday'], ['Join the choir! No audition. Sign up at table 6 by Friday.', 'Join the choir', 'No audition'],
    ['Make a flyer for our school play. Rehearsals start April 2 at 3 pm in the gym.', 'School play', 'Rehearsals start April 2 at 3 pm in the gym'], ['Make a flyer for our shop. We moved to 40 Oak Avenue on May 1.', 'We moved to 40 Oak Avenue', 'Our shop']]) {
    const { texts, page } = await made(words)
    assert.ok(texts.includes(title), `${title}: ${texts.join(' | ')}`)
    for (const said of all) assert.ok(page.includes(said), `${said}: ${page}`)
  }
  for (const [words, title] of [['Everyone is invited to our open house at Oak Street School on September 3 from 5 to 7 pm. Make an invitation.', 'Everyone is invited to our open house'], ['Mark your calendars for the spring gala on April 24 at 6 pm at the Hyatt. I need an invitation.', 'Mark your calendars for the spring gala']]) {
    const { texts, page } = await made(words)
    assert.ok(texts.includes(title), texts.join(' | '))
    assert.doesNotMatch(page, /(?:make|need) an invitation/i)
  }
  assert.doesNotMatch((await made('I teach pottery at 14 Mill Street on Mondays at 6 pm. Make a flyer for my class.')).page, /make a flyer/i)
  assert.doesNotMatch((await made("We've booked the Elks Lodge for our trivia night on Friday, May 8 at 7 pm. Make a flyer please.")).page, /make a flyer/i)
})
test('no page asks for what its own sentence says, and the reply asks one question at most', async () => {
  for (const words of ["Make a flyer for our picnic. This year's picnic will take place at Lakeview Park on June 6 at noon.", 'Make a flyer for our toy drive. Drop your toys at the fire station on December 12 from 9 to 5.', 'Make an invite for game night. My place, 9 Birch Court, Friday the 8th at 7.']) {
    const { stand, say } = await made(words)
    assert.deepEqual(stand, [], words)
    assert.doesNotMatch(say, /stand-ins/, words)
    assert.ok((say.match(/\?/g) ?? []).length < 2, say)
  }
  // (nothing is called missing that stands on the page, in the headline too)
  for (const words of ["We've booked the Elks Lodge for our trivia night on Friday, May 8 at 7 pm. Make a flyer please.", 'Make a poster. Our band The Late Bus plays The Rex on Saturday, May 9 at 9 pm.', 'Could you make a flyer? We are doing a neighborhood yard sale on Elm Street this Saturday starting at 8 am.', 'Make a flyer for a Zoom workshop. We start Thursday, May 14 at 7 pm on Zoom.', 'Make an invite for game night. My place, 9 Birch Court, Friday the 8th at 7.']) assert.doesNotMatch((await made(words)).say, /no line of its own|did not say|left the/, words)
  // (a day nobody gave is still asked for)
  assert.match((await made('a flyer for our bake sale')).say, /the day/)
})
test('no reply says that they did not say something', async () => {
  const one = await made('a flyer for our bake sale, Saturday, in Room 12')
  assert.doesNotMatch(one.say, /did not say/)
})

// ---- where the photo is the message ------------------------------------------------------------------------------------------------

test('somebody or something missing, for sale or remembered has a photo place, everything else keeps its drawing', () => {
  for (const [words, says] of [
    ['Missing: Leo Park, red jacket, blue cap. Call 612-555-0148', 'Add a photo of Leo Park'], ['Missing: Maria Lopez. Last seen on May 3', 'Add a photo of Maria Lopez'], ['a flyer for our missing friend. Last seen at the lake', 'Add a photo'],
    ['Missing Cat, gray, call 612-555-0148', 'Add a photo'], ['MISSING PERSON, call the police', 'Add a photo'], ['Lost: black backpack on the number 9 bus', 'Add a photo'], ['Room for rent near campus, $450 a month', 'Add a photo'], ['memorial service for Ruth Black, May 9', 'Add a photo'],
    ['our jazz night with The Missing Links, May 9', null], ['a flyer for our craft fair. Handmade candles for sale', null], ['a flyer for our school play The Missing Crown, tickets $5', null], ['a flyer for our summer camp', null], ['Are you missing out? Join our gym', null],
  ]) { const design = asked(words); assert.equal(photoSaysIt(design) ? placeSays(design, 'en') : null, says, words) }
  assert.equal(photoOf(asked('a flyer for our missing friend')), null)
  assert.equal(isSought(asked('memorial service for Ruth Black, May 9')), false, 'people come to that')
})
test('every layout with a picture has the quiet place there, no drawing, and the reply asks for the photo once', async () => {
  let seen = 0
  for (const facts of TEMPLATES.filter(({ family }) => family === 'event')) {
    const page = await pageOf({ template: facts.id, words: 'Missing: Leo Park, red jacket. Call 612-555-0148', now: NOW }).catch(() => null), picture = page?.notes.find(({ style }) => style.design?.slot === 'picture')
    if (!picture) continue
    seen += 1
    assert.ok(!picture.style.artwork, `${facts.id}: a drawing stands for a missing person`)
    assert.equal(picture.text, 'Add a photo of Leo Park', facts.id)
    assert.equal(page.say.match(/photo/g)?.length, 1, page.say)
  }
  assert.ok(seen > 0, 'no layout was looked at')
  const { say } = await made('Missing: Leo Park, red jacket. Call 612-555-0148')
  assert.match(say, /Please add a photo of Leo Park/)
  assert.doesNotMatch(say, /the day|the place|the time/, 'nobody comes to it')
})
test('no page has an empty place for a photo that nobody spoke of, and "our photo" keeps its place', async () => {
  const shownFor = async (words) => {
    const design = asked(words), shown = []
    await makeReady({ ask: async () => null, picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) } }, { design, anyKind: true, config: designConfig(), routes: { idea: null }, served: servedBy(design, { least: 1 }), count: 3, now: NOW })
    return shown.map(({ notes }) => notes.some((one) => one.style?.artwork && /Your photo here/.test(JSON.stringify(one.style.artwork))))
  }
  for (const words of ['a flyer for a Zoom workshop, May 14', 'Permission slips are due Friday. Give them to Ms. Cole in room 7.', 'Make a flyer for our shop. We moved to 40 Oak Avenue on May 1.', 'Line cook wanted at the diner, $19 an hour. Apply by March 15.']) {
    const all = await shownFor(words)
    assert.ok(all.length > 0 && !all.some(Boolean), `${words}: ${all}`)
  }
  assert.ok((await shownFor('a flyer with our photo for our family reunion, June 6')).some(Boolean))
})
test('what a layout has no room for is named, a phone number has its own place', async () => {
  const cat = await made('Lost cat, gray with white paws, answers to Miso. Last seen on Pine Street on Tuesday. He is shy. He has a red collar. He limps a little. Call 612-555-0148')
  assert.match(cat.page, /612-555-0148/)
  for (const said of ['white paws', 'answers to Miso', 'Pine Street', 'He is shy', 'red collar', 'limps']) assert.ok(cat.page.toLowerCase().includes(said.toLowerCase()) || cat.left.some((one) => one.toLowerCase().includes(said.toLowerCase())), `${said}: ${cat.page} / ${cat.left}`)
})

test('what has been is no day to come to, and of a changed day only the new one counts', () => {
  for (const [text, words, over] of [
    ['May 2', 'A poster for our band. We played at the Fillmore on May 2.', true], ['May 9 2010', 'A wedding invitation. We met on May 9 2010.', true],
    ['May 9', 'A flyer for our fair. It was on May 9, now it is on May 16.', true], ['May 16', 'A flyer for our fair. It was on May 9, now it is on May 16.', false],
    ['June 6', 'A flyer for our picnic. It was moved to June 6.', false], ['May 9', 'A flyer. The school was founded in 2010, open house May 9.', false], ['April 2', 'A flyer for our fair. The meeting is on April 2.', false],
  ]) assert.equal(isOver(text, words, NOW), over, `${text}: ${words}`)
  for (const [text, now] of [['not on May 9 but on May 16', 'May 16'], ['Was May 9, now May 16', 'May 16'], ['May 16, not May 9', 'May 16'], ['from May 9 to May 16', 'from May 9 to May 16'], ['May 6 and 7', 'May 6 and 7']]) assert.equal(newOf(text), now)
  assert.equal(surely('Make a flyer for our fair. It is not on May 9 but on May 16.').day, 'May 16')
  assert.equal(daysToCome('A sublet from July 1 to August 31', NOW), 1, 'one stretch')
})
test('two matters in one place, and the words of a matter beside it', () => {
  const church = 'A flyer for our church. The food pantry is open Tuesdays from 9 to 11. Worship is Sundays at 10 am.'
  assert.equal(isMixed('Tuesdays and Sundays', church), true)
  assert.equal(isMixed('Friday and Saturday', 'A flyer for our play on Friday and Saturday'), false)
  assert.deepEqual(besides('A flyer for our spring fair. The planning meeting is on April 2.', []), ['planning', 'meeting'])
  assert.deepEqual(besides('A flyer for our spring fair. The planning meeting is on April 2.', ['April 2']), [], 'its own day stands on the page: it is no other matter')
  assert.deepEqual(besides('A flyer for our 5k. Sign up by May 1 with Kim.', []), [], 'a last day to answer by is part of it')
})
test('with the agent: what is of a matter beside it is never its day, its street, its headline or its call', async () => {
  const PLANNING = 'Make a flyer for our spring fair. The planning meeting is on April 2 at 6 pm in room 5.'
  const fair = await made(PLANNING, { fill: fill({ title: 'Spring fair planning meeting', day: 'April 2', time: '6 pm', place: 'Room 5', act: 'Come to the meeting' }), of: () => 'other' })
  assert.doesNotMatch(fair.texts.filter((text) => !/April 2/.test(text)).join('\n'), /meeting/i)
  assert.match(fair.page, /Spring fair/)
  assert.ok(fair.left.some((one) => /planning meeting/.test(one)) || /planning meeting is on April 2/i.test(fair.page), 'and it is named')
  const inLine = await made(PLANNING, { fill: fill({ title: 'Spring fair', day: null, time: null, place: null, what: [{ text: 'Planning meeting April 2 at 6 pm in room 5' }], act: 'Come to the planning meeting' }) })
  assert.ok(!inLine.texts.some((text) => /Come to the planning/.test(text)), inLine.page)
  assert.match(inLine.say, /Is April 2 the day of it\?/, 'the open day is said')
  const office = await made('Make a flyer for our picnic. Our office is at 12 Main Street. The picnic is at Maple Park on June 6 at noon.', { fill: fill({ title: 'Office picnic', day: 'June 6', time: 'noon', place: 'Maple Park', address: '12 Main Street' }), of: ({ text }) => (text === '12 Main Street' ? 'other' : 'page') })
  assert.ok(!office.texts.includes('12 Main Street') && !office.texts.includes('Office picnic'), office.page)
  const band = await made('Make a poster for our band. We played at the Fillmore on May 2 at 8 pm.', { fill: fill({ title: 'Band concert', day: 'May 2', time: '8 pm', place: 'The Fillmore' }) })
  assert.ok(!band.texts.includes('May 2') && !band.texts.includes('8 pm'), band.page)
  assert.match(band.say, /the day/, 'and its open day is said')
})
test('a last day keeps its "by", a street keeps its number, and what the reply calls open is nowhere on the page', async () => {
  assert.equal(withLimit('December 15', 'Bring new toys by December 15 to booth 4.'), 'By December 15')
  assert.equal(withLimit('May 9', 'Our fair is on May 9. Sign up before May 9.'), 'May 9', 'the day of the fair as well')
  const pottery = await made('I teach pottery at 14 Mill Street on Mondays at 6 pm. Make a flyer for my class.', { fill: fill({ title: 'Pottery class', day: 'Mondays', time: '6 pm', address: '14 Mill Street' }) })
  assert.ok(pottery.texts.includes('14 Mill Street'), pottery.page)
  const readers = await made('Volunteers needed to read to kids. Tell Mrs. Ortiz at the front desk by January 15.', { fill: fill({ title: 'Volunteers needed to read to kids', reach: 'Tell Mrs. Ortiz at the front desk by January 15' }) })
  assert.match(readers.page, /front desk by January 15/)
  assert.doesNotMatch(readers.say, /the day|the place/)
})
test('a shop that moved: the move is its news, its day and its new street stand, and nobody is asked about them', async () => {
  const MOVED = 'Make a flyer for our shop. We moved to 40 Oak Avenue on May 1.'
  assert.equal(isNews('May 1', MOVED), true)
  assert.equal(isNews('May 2', 'A poster for our band. We played at the Fillmore on May 2.'), false)
  assert.equal(isNews('April 2', 'A flyer for our fair. We moved the meeting to April 2.'), false)
  const shop = await made(MOVED, { fill: fill({ title: 'Our shop has moved', day: 'May 1', address: '40 Oak Avenue' }), of: () => 'other' })
  assert.ok(!shop.texts.includes('May 1') && shop.page.includes('We moved to 40 Oak Avenue on May 1'), 'the day of the move in its own sentence, never as a day to come')
  for (const said of ['May 1', '40 Oak Avenue', 'Our shop has moved']) assert.ok(shop.page.includes(said), shop.page)
  assert.doesNotMatch((await made(MOVED)).say, /day of it/)
})
test('a page with only their own sentences: every note has a place, in every layout for an event', async () => {
  const { filled, checkOf } = { filled: (await import('../web/app/server/design/ready/lib/fill.mjs')).fill, checkOf: (await import('../web/app/server/design/ready/lib/check.mjs')).checkOf }
  for (const facts of TEMPLATES.filter(({ family }) => family === 'event')) {
    const template = (await facts.load()).default
    for (const size of template.sizes) {
      const made = filled(template, { title: 'Summer camp', labels: {}, scene: facts.scenes?.[0] ?? Object.keys(template.scenes ?? {})[0], what: [{ text: 'The parent meeting is on May 2 at 6 pm' }] }, { size })
      for (const { notes } of made.pages) assert.ok(notes.every((note) => [note.x, note.y, note.w, note.h].every(Number.isFinite)), `${facts.id} ${size}`)
    }
  }
  assert.ok(checkOf({ notes: [{ id: 'rule', x: 1, y: NaN, w: 1, h: 1 }] }, { u: 1 }, { width: 100, height: 100, unit: 'pt' }, null).includes('rule: has no place on the page'))
})
test('with the agent: a day the page itself calls something else is asked about, a season they gave stands, and several days left out are said', async () => {
  const sale = await made('Make a flyer for our toy sale. The auction is on May 30 at 2 pm.', { fill: fill({ title: 'Toy sale', line: 'Auction', day: 'May 30', time: '2 pm' }) })
  assert.ok(!sale.texts.includes('May 30'), sale.page)
  assert.match(sale.say, /Is May 30 the day of it\?/)
  const race = await made('Make a flyer for our 5k. The race is Saturday at 8 am at Pier 4.', { fill: fill({ title: '5k race', day: 'Saturday', time: '8 am', place: 'Pier 4' }) })
  assert.ok(race.texts.includes('Saturday'), race.page)
  const pool = await made('Now hiring lifeguards for the summer. Apply by April 30.', { fill: fill({ title: 'Now hiring lifeguards', act: 'Apply by April 30' }) })
  assert.match(pool.page, /for the summer/i)
  const cook = await made('Line cook wanted. Apply by March 15 at 22 Canal Street.', { fill: fill({ title: 'Line cook wanted', address: '22 Canal Street', act: 'Apply by March 15' }), of: () => 'unsure' })
  assert.ok(cook.texts.includes('22 Canal Street'), cook.page)
  const church = await made('Make a flyer for our church. The food pantry is open Tuesdays from 9 to 11. Worship is Sundays at 10 am.', { fill: fill({ title: 'Our church', day: 'Tuesdays and Sundays', time: '9 to 11 and 10 am' }) })
  assert.match(church.page, /Tuesdays from 9 to 11/)
  assert.match(church.say, /More than one day stands on it/)
})

test('hours with minutes, the years of a life and every price are theirs as they wrote them', async () => {
  const { factFault, leftOut } = await import('../web/app/server/design/ready/guard.mjs')
  for (const [words, text] of [['Fish fry, Fridays, 4:30-7pm', '4:30 to 7pm'], ['Yoga 9:30-11am', '9:30-11am'], ['Fest am Samstag, 18:00-20:30', '18:00-20:30'], ['Open house 18:00–20:30', '18:00 to 20:30']]) assert.equal(factFault(text, { design: asked(`A flyer. ${words}`) }), null, text)
  assert.match(factFault('3:30 to 7pm', { design: asked('A flyer. Fish fry, Fridays, 4:30-7pm') }) ?? '', /3:30/)
  const life = "Invitation to a memorial for Grace Ann O'Neill, 1941–2026. Saturday January 23, 11:00, St Brigid's Church, 60 Hill Road."
  for (const template of ['invite/typed', 'invite/sprig']) {
    const page = (await pageOf({ template, words: life, kind: 'invitation', now: NOW })).notes.map(({ text }) => String(text ?? '')).join('\n')
    assert.match(page, /1941–2026/, template); assert.doesNotMatch(page, /19412026/, template)
  }
  // ("5th & Main" is no $5)
  const truck = 'Flyer for our food truck Wok This Way. Tacos $4, bao $5, thai tea $3.50. Find us at 5th & Main 11:30-2 weekdays'
  assert.deepEqual(leftOut(['Food truck Wok This Way', 'Tacos $4', 'Thai tea $3.50', 'Find us at 5th & Main 11:30-2 weekdays'], asked(truck)).map(({ said }) => said), ['bao $5'])
  assert.deepEqual(leftOut(['Food truck Wok This Way', 'Tacos $4.00', 'Bao $5', 'Thai tea $3.50', 'Find us at 5th & Main 11:30-2 weekdays'], asked(truck)), [])
  for (const template of ['event/pattern-night', 'event/photo-notice', 'event/one-big-thing']) {
    const made = await pageOf({ template, words: truck, kind: 'flyer', now: NOW }), page = made.notes.map(({ text }) => String(text ?? '')).join('\n')
    assert.ok(/bao \$5/i.test(page) || made.left.some((one) => /bao \$5/i.test(one)), `${template}: ${page}`)
  }
})

test('a price said later is taken, with what it is of when they say so, and never called untold', async () => {
  const { checkContent, pricedAs } = await import('../web/app/server/design/ready/guard.mjs')
  for (const [text, words, set] of [['$4', 'tickets are $4 now', 'Tickets $4'], ['$4', 'the tickets cost $4', 'Tickets $4'], ['$30', 'price is $30', '$30'], ['$30', "it's $30", '$30'], ['$5', 'kids are $5 and adults are $9', '$5'], ['$4 each', 'tickets are $4 each', '$4 each']]) assert.equal(pricedAs(text, words), set, words)
  const at = (words, change) => checkContent({ price: '$30' }, 'event', { design: { ...asked(words), known: 'Watercolor class, $25 with materials, brushes $6, paper $4' }, owed: { ...asked(words), only: true }, lang: 'en', kind: 'flyer', change }).bad.map(({ why }) => why)
  assert.deepEqual(at('price is $30', true), [])
  // (made for them, a page still says what each price is of; and nobody said $30 here)
  assert.match(at('price is $30', false)[0] ?? '', /stands apart/)
  assert.match(at('make it bigger', true)[0] ?? '', /never gave|you have not|words they/)
  // ("until 8" to a page that says "4:30-7")
  const later = checkContent({ time: '4:30-8' }, 'event', { design: { ...asked('until 8'), known: 'Fish fry, Fridays, 4:30-7' }, owed: { ...asked('until 8'), only: true }, lang: 'en', kind: 'flyer', change: true })
  assert.deepEqual(later.bad, [])
})
test('what they took back is no fact of theirs: never printed, never called missing, on both roads', async () => {
  const cases = [
    ['flyer for our spring concert may 7, no wait may 8, 6:30pm, gym, free', { title: 'Spring concert', day: 'May 8', time: '6:30pm', place: 'Gym', price: 'Free' }, /May 7/i, /May 8/i],
    ['Flyer for our garage sale this saturday, actually no make it sunday the 10th of january, 8 to 1, 27 Birch Lane. cash only', { title: 'Garage sale', day: 'Sunday the 10th of January', time: '8 to 1', address: '27 Birch Lane', what: [{ text: 'Cash only' }] }, /saturday/i, /Sunday/i],
    ['quiz night flyer. was gonna be friday but now its saturday feb 6 at 7, The Crown, teams of 4, 5 quid each', { title: 'Quiz night', day: 'Saturday Feb 6', time: '7', place: 'The Crown', price: '5 quid each', what: [{ text: 'Teams of 4' }] }, /friday|gonna/i, /Feb 6/i],
    ["the concert is march 6 not march 13 like i said on facebook. flyer pls, St. Mark's Hall, 7pm, choir of 40 singers", { title: 'Concert', day: 'March 6', time: '7pm', place: "St. Mark's Hall", what: [{ text: 'Choir of 40 singers' }] }, /13|facebook/i, /March 6/i],
    ['Sale flyer: coats $40, sorry I mean $45, boots $60, this weekend only at Fern & Co', { title: 'Sale', day: 'This weekend only', place: 'Fern & Co', what: [{ text: '$45 coats' }, { text: '$60 boots' }] }, /\$40|sorry/i, /\$45/],
    ['yard sale sat, sorry sunday, 9-1, 12 Oak St', { title: 'Yard sale', day: 'Sunday', time: '9-1', address: '12 Oak St' }, /\bsat|sorry/i, /Sunday/i],
  ]
  for (const [words, answer, old, now] of cases) for (const one of [null, fill(answer)]) {
    const out = await made(words, { fill: one }), road = `${one ? 'agent' : 'rule'}: ${words}\n${out.page}\n${out.say}`
    assert.doesNotMatch(out.page, old, road)
    assert.match(out.page, now, road)
    assert.doesNotMatch(out.say, old, road)
  }
})
test('a name with a month or a day in it stands on the page', async () => {
  for (const [words, answer, name] of [
    ["baby shower for Mei-Ling, Sunday Feb 7, 1 pm, at Aunt Jo's, 9 Fern Court", { title: 'Baby shower for Mei-Ling', day: 'Sunday Feb 7', time: '1 pm', place: "Aunt Jo's", address: '9 Fern Court' }, /Mei-Ling/],
    ['invitation for April-Rose turning 5, March 6 2pm, at our house 9 Elm Way', { title: 'April-Rose turns 5', day: 'March 6', time: '2pm', address: '9 Elm Way' }, /April-Rose/],
  ]) for (const one of [null, fill(answer)]) {
    const out = await made(words, { fill: one })
    assert.match(out.page, name, `${one ? 'agent' : 'rule'} ${out.page}\n${out.say}`)
    assert.deepEqual(out.log.filter((line) => /wrong place/.test(JSON.stringify(line))), [])
  }
})
test('an hour beside prices keeps its line, and is not asked for', async () => {
  // (as the real agent wrote both pages)
  const wash = 'car wash saturday 10-2 at the fire station, $8 cars $12 trucks, all money goes to the girls softball team', bee = 'poster for the spelling bee final, wed jan 27, 13.30, library. winner gets a $50 book token given by Harper Books'
  for (const [words, answer, hour] of [
    [wash, { title: 'Car wash', day: 'Saturday', time: '10-2', place: 'The fire station', price: '$8 cars $12 trucks', line: 'All money goes to the girls softball team', act: 'Bring your car by' }, /10\s?[-–]\s?2/g],
    [bee, { title: 'Spelling bee final', day: 'Wed Jan 27', time: '13.30', place: 'Library', what: [{ text: 'Winner gets a $50 book token given by Harper Books' }], act: 'Come and listen' }, /13[.:]30/g],
  ]) for (const one of [null, fill(answer)]) {
    const out = await made(words, { fill: one }), said = `${one ? 'agent' : 'rule'}: ${JSON.stringify(out.texts)}\n${out.say}`
    assert.match(out.page, hour, said)
    assert.doesNotMatch(out.say, /\btime\b/i, said)
    if (one) assert.equal(out.page.match(hour).length, 1, said)
  }
})
test('a bare hour by the 24-hour clock is read as one, a price and a verse are not', () => {
  for (const text of ['13.30', 'wed jan 27, 13.30, library', 'at 19:30', 'um 18.15']) assert.ok(TIME_IS.test(text), text)
  for (const text of ['£13.30', '€ 13.30', '13.30 €', '$13.30', 'Psalm 19:14', '15.20 km', 'version 1.13.30']) assert.ok(!TIME_IS.test(text), text)
})
test('the reader of what is taken back changes nothing else', () => {
  for (const [text, now] of [['Picnic May 7, scratch that, the 9th, noon', 'Picnic May 9th, noon'], ['Bake sale friday at 6, no wait, saturday, in the gym', 'Bake sale saturday at 6, in the gym'], ['Yoga 6 pm, sorry, 7', 'Yoga 7 pm'], ['Party friday 3pm wait no saturday 4pm', 'Party saturday 4pm'], ['Movie night Friday at 7. Actually, let\'s do Saturday at 7', 'Movie night Saturday at 7'], ['Fundraiser May 7 (sorry, May 8) at noon', 'Fundraiser May 8 at noon'], ['la fiesta es el sabado, perdon, el domingo a las 5', 'la fiesta es domingo a las 5'], ['Fest am Freitag, nein, am Samstag um 18 Uhr', 'Fest Samstag um 18 Uhr'], ['Feria el 7 de mayo, no, mejor el 8 de mayo', 'Feria 8 de mayo']]) assert.equal(standing(text).toLowerCase().replace(/ (?:am|el) /g, ' '), now.toLowerCase())
  for (const text of ['Open Saturday, not Sunday', 'Open Monday to Friday, no Saturday', 'Table 5, No 12 Main Street', 'Doors at 6, show at 7', 'Kids $5, adults $9', 'Kids 5, no, 6 and up', 'May 7 or actually May 8?', 'Kids class $10 now $8', 'rain date sunday, actually no rain date', 'open friday, sorry, no saturday', 'no dogs, sorry, no kids', 'meet at the school, wait at the gate', 'bus at 6, wait 7 minutes', 'show May 7, actually May 8 is full', 'was 40 now 30', 'bbq june 5 no june 6', 'Sublet from July 1 to August 31', '20% off from Jan 2 to Jan 8', 'open May 1 or May 2', 'camp June 7 at the lake, June 14 on the hill', 'Friday May 8 and Saturday May 9', 'No class on May 9, back on May 16', 'sorry we are closed Monday, open Tuesday', 'was founded in 1990, now open Sundays', 'Our fair was on May 2. Now join us June 6']) assert.equal(standing(text), text)
  assert.equal(standing('Open Saturday, not Sunday', { agent: true }), 'Open Saturday, not Sunday')
  assert.equal(standing('The fair is March 6, not March 13', { agent: true }), 'The fair is March 6')
})
test('"missing since" is said of somebody who is missing, and of nothing else', () => {
  const kind = kindById('lost-pet-flyer'), day = (words, content) => complete(content, { design: asked(words), kind, family: 'event', lang: 'en', now: NOW }).labels?.day
  assert.equal(day('lost cat Miso, gray tabby, since January 8, 555-0142', { title: 'Miso', day: 'January 8' }), 'Missing since')
  assert.notEqual(day('yoga in the park tuesdays and thursdays 6:45 am', { title: 'Yoga in the park', day: 'Tuesdays and Thursdays' }), 'Missing since')
})
test('the hours of a shop and a misspelled weekday stand on the page, on both roads', async () => {
  const shop = 'flyer for our bike shop. Repairs from $20. Mon-Fri 8-6, Sat 9-2, closed Sun. Wheel Good, 3 Canal Walk', club = 'chess club flyer wendsday 3:15 to 4:30 in room 12, starts jan 13', once = 'flyer for a talk wed at 3 in the library'
  for (const [words, answer, there, never] of [
    [shop, { title: 'Bike repairs', day: 'Monday to Friday, Saturday', time: '8-6, 9-2', place: 'Wheel Good', address: '3 Canal Walk', price: 'Repairs from $20' }, [/Mon(?:day)?(?: to |\s?[-–]\s?)Fri/, /Sat/, /closed Sun/i, /8\s?[-–]\s?6/, /9\s?[-–]\s?2/], /Name of the place/],
    [club, { title: 'Chess club', day: 'Wednesdays, starts Jan 13', time: '3:15 to 4:30', place: 'Room 12' }, [/We[dnes]+day/i, /3:15/, /Jan(?:uary)? 13/i], null],
    [once, { title: 'A talk', day: 'Wednesdays', time: '3', place: 'The library' }, [/Wed/i], /Wednesdays/],
  ]) for (const one of [null, fill(answer)]) {
    const out = await made(words, { fill: one }), said = `${one ? 'agent' : 'rule'}: ${JSON.stringify(out.texts)}\n${out.say}\n${JSON.stringify(out.log)}`
    for (const fact of there) assert.match(out.page, fact, said)
    if (never) assert.doesNotMatch(out.page, never, said)
    if (one) assert.doesNotMatch(out.say, /\bday\b(?! and)/i, said)
  }
  for (const [word, day] of [['Mon-Fri', '1,5'], ['Sat-Sun', '0,6'], ['wendsdays', '3'], ['wensday', '3'], ['thrusday', '4'], ['tuseday', '2'], ['firday', '5'], ['sun-dried tomatoes', ''], ['sundry goods', ''], ['weekday', ''], ['wedding day', ''], ['holiday', '']]) assert.equal([...weekdaysIn(word)].sort().join(), day, word)
})
test('a comma or a dot between two digits parts nothing, so no price, measure or day is printed cut', async () => {
  for (const [words, figures, cut] of [
    ['Speisekarte: Schnitzel 14,90, Kartoffelsalat 4,50, Bier 3,80', ['14,90', '4,50', '3,80'], /(?<![\d,])(?:14|4|3)(?![\d,])/],
    ['Menu: soupe 5,50 €, steak frites 14,90 €, mousse 4 €', ['5,50 €', '14,90 €', '4 €'], /(?<![\d,])(?:5|14)(?![\d,])/],
    ['Used piano $1,250', ['$1,250'], /\$1,25(?!0)|\$1(?![\d,])/],
    ['Price list: wedding cake $1,200, birthday cake $85, cupcakes $3.50', ['$1,200', '$85', '$3.50'], /\$1(?![\d,])/],
    ['Cardápio: pastel R$ 7,50, coxinha R$ 6, suco R$ 9,90', ['R$ 7,50', 'R$ 6', 'R$ 9,90'], /R\$ (?:7|9)(?![\d,])/],
    ['Karte: Fondue CHF 24.90, Rösti CHF 14.90', ['CHF 24.90', 'CHF 14.90'], /(?<![\d.])(?:24|14)(?![\d.])/],
    ['Klavier zu verkaufen, 1.250,00 €, Tel. 0170 1234567', ['1.250,00 €'], /(?<![\d.,])(?:1|250,00)(?![\d.,])/],
    ['Piano à vendre, 1 250 €, appeler Luc 06 11 22 33 44', ['1 250 €'], /(?<!1 )250 €/],
    ['Fahrrad 1.249 €, wenig gefahren, Tel. 0170 7654321', ['1.249 €'], /Fahrrad 1(?![\d.])/],
    ['Flyer for our sale, 12,5 % off everything, Saturday 9 to 3', ['12,5 %'], /(?<!\d)12(?![\d,])/],
    ['Lost dog, weighs 3,5 kg, brown, call 555-0199', ['3,5 kg'], /(?<!\d)3(?![\d,])/],
    ['Flohmarkt am 12,13. Juni, 10 Uhr, Schulhof', ['12,13. Juni'], /12(?![\d,])/],
  ]) {
    const out = await made(words)
    for (const figure of figures) assert.ok(out.page.replace(/\s+/g, ' ').includes(figure), `${figure} of "${words}": ${out.page}`)
    assert.doesNotMatch(out.page, cut, words)
  }
  // (a day comes back in their own words: whole behind a long sentence, never in English, and a day they are closed says so)
  for (const [words, own, kind] of [
    ['Einladung zur Hochzeit von Anna und Jonas am 12. Juni 2027 um 14 Uhr in der Klosterkirche Bronnbach, danach Feier im Weingut Hofmann. Um Antwort bis 1. April wird gebeten', /12\. Juni 2027 um 14 Uhr/, 'invitation'],
    ['Speisekarte: Pizza 9,50, Pasta 8,50. Montag Ruhetag', /Montag Ruhetag/, 'menu'],
    ['Cardápio: pastel R$ 8, coxinha R$ 6. Aberto de terça a domingo', /terça a domingo/, 'menu'],
  ]) {
    const out = await made(words, { kind })
    assert.match(out.page, own, words)
    assert.doesNotMatch(out.page, /Monday|Tuesday|Sunday/, words)
  }
  for (const said of ['cake $1,200, cupcakes $3.50', 'was $1,250, now $999']) assert.equal(standing(said), said)
  assert.equal(standing('Klavier 1.250 €, nein, 1.200 €'), 'Klavier 1.200 €')
})
test('what is made up leaves in every language, also where a short request looks like another one', async () => {
  for (const [lang, words, more, inventions] of [
    ['es', 'Clases de guitarra a domicilio, 20 € la hora, primera clase gratis. Llamar a Marcos 600 123 456', { title: 'Clases de guitarra', price: '20 € la hora', reach: 'Marcos 600 123 456' }, ['Patrocinado por Banco Santander', 'Descuento para hermanos']],
    ['fr', "Cours de guitare à domicile, 25 € l'heure, premier cours offert, Luc 06 11 22 33 44", { title: 'Cours de guitare à domicile', price: "25 € l'heure", reach: 'Luc 06 11 22 33 44' }, ['Avec le soutien de la Banque Populaire', 'Matériel fourni']],
    ['de', 'Gitarrenunterricht bei dir zu Hause, 25 € pro Stunde, Probestunde gratis, Tim 0170 1234567', { title: 'Gitarrenunterricht', price: '25 € pro Stunde', reach: 'Tim 0170 1234567' }, ['Mit Unterstützung der Sparkasse', 'Leihgitarre inklusive']],
    ['pt', 'Aulas de violão a domicílio, R$ 60 a hora, primeira aula grátis, Marcos 11 98888-7777', { title: 'Aulas de violão a domicílio', price: 'R$ 60 a hora', reach: 'Marcos 11 98888-7777' }, ['Patrocínio do Banco Itaú', 'Instrumento incluído']],
  ]) for (const text of inventions) {
    const out = await made(words, { fill: fill({ ...more, what: [{ text }] }), lang })
    assert.ok(!out.page.includes(text), `${text}: ${out.page}`)
    assert.ok(out.page.includes(more.price), out.page)
  }
  for (const [lang, words] of [['es', 'Make a flyer in Spanish for our bake sale'], ['es', 'yard sale flyer, en español please, for the 5th of May'], ['es', 'a Spanish flyer for the bake sale'], ['es', 'bake sale flyer, spanish please'], ['es', 'bake sale flyer, make it Spanish'], ['pt', 'a poster in Brazilian Portuguese'], ['es', 'a poster in Mexican Spanish'], ['fr', 'affiche en français for our bake sale'], ['de', 'an invitation in German'], ['en', 'Haz un cartel en inglés para la rifa'], ['en', 'Plakat auf Englisch, Samstag 10 Uhr']]) assert.ok(asksFor(lang, words), words)
  for (const [lang, words] of [['es', 'Clases de guitarra, 20 € la hora'], ['es', 'Cartel en español para la rifa'], ['de', 'Flyer auf Deutsch, Samstag'], ['fr', 'flyer for our French bakery'], ['es', 'Spanish classes, Tuesday 6 pm'], ['fr', 'French menu night, May 9'], ['fr', 'affiche en français pour la kermesse'], ['de', 'German shepherd puppies for sale'], ['es', 'Menú: tortilla 6 €'], ['en', 'Clases de inglés para niños, martes']]) assert.ok(!asksFor(lang, words), words)
})
test('a word that only looks like a weekday stays what it is', async () => {
  for (const said of ['Ice cream social: hot fudge sundae $5, banana split $6', 'Sundae bar at the gym, May 7', 'Make your own sundaes, Friday 6pm']) assert.equal(standing(said), said)
  assert.equal(standing('chess club wendsday and saterday'), 'chess club wednesday and saturday')
  const out = await made('Menu: hot fudge sundae $5, banana split $6')
  assert.match(out.page, /sundae/i)
  assert.doesNotMatch(out.page, /sunday/i)
})
test('a place that holds is never lost to a line about another place', () => {
  for (const said of ['Party at the hall, sorry no parking at the school, May 7 6pm', 'Party at the hall on May 7, sorry, no parking at the school', 'Dinner at the lodge, sorry, no kids at the bar', 'Party at the hall, sorry no phone calls, text only', 'Party at the hall, sorry the school is full', 'Fiesta en el salón, perdón, no hay aparcamiento en la escuela', 'Festa no salão, desculpa, não tem estacionamento na escola']) for (const agent of [false, true]) assert.equal(standing(said, { agent }), said)
  for (const [said, now] of [['Party at the hall, sorry, at the school, May 7', 'Party at the school, May 7'], ['Festa no salão, desculpa, no ginásio', 'Festa no ginásio'], ['Party at the hall, sorry, at the Free Library', 'Party at the Free Library']]) assert.equal(standing(said), now)
})

test('what may have been taken back is neither set on the page nor kept quiet: the reply names it', async () => {
  for (const [words, answer, old, now] of [
    ['Our food truck will be at Pier 6, I mean Pier 9, from 11 to 3. Flyer please', { title: 'Food truck', time: '11 to 3', place: 'Pier 9' }, /Pier 6/, /Pier 9/],
    ["Can you make a sign for the cookies, $2 each, no change that to $3 each, brownies $4", { title: 'Cookies', what: [{ text: 'Cookies $3 each' }, { text: 'Brownies $4' }] }, /\$2/, /\$3/],
    ["Movie night invite, Thursday 7:30. hmm, let's do Friday so nobody has school", { title: 'Movie night', day: 'Friday', time: '7:30' }, /Thursday/, /Friday/],
    ['Poster for the ski swap, Nov 6, 9am. change the date to Nov 13', { title: 'Ski swap', day: 'Nov 13', time: '9am' }, /Nov(?:ember)? 6/, /Nov(?:ember)? 13/],
    ['Einladung zum Essen um 18 Uhr, ach nein, 19 Uhr, am Freitag bei Familie Brandt', { title: 'Einladung zum Essen', day: 'Freitag', time: '19 Uhr', place: 'Familie Brandt' }, /18 Uhr/, /19 Uhr/],
  ]) {
    const out = await made(words, { fill: fill(answer) }), said = `${words}\n${JSON.stringify(out.texts)}\n${JSON.stringify(out.left)}\n${JSON.stringify(out.log)}`
    assert.doesNotMatch(out.page, old, said)
    assert.match(out.page, now, said)
    assert.match(out.left.join(' ; '), old, said)
  }
  // (as the real agent answered, and answered again: no word of theirs is known here, it left the old one off twice)
  const sale = await made('boutique sale sign 30% off everything, nah 40, we gotta clear stock, this weekend only, Juniper & Fig', { fill: fill({ host: 'Juniper & Fig', title: '40% off everything', day: 'this weekend only' }), again: [] })
  assert.doesNotMatch(sale.page, /30%/, sale.page)
  assert.match(sale.left.join(' ; '), /30%/)
  const mic = await made('poster for open mic night, it was going to be Wednesdays but the bar moved us to Tuesdays, 9pm, The Rusty Anchor, free entry', { fill: fill({ title: 'Open mic night', day: 'Tuesdays', time: '9pm', place: 'The Rusty Anchor', price: 'Free entry' }), again: [] })
  assert.ok(mic.texts.some((text) => /^Tuesdays/.test(text)), JSON.stringify(mic.texts))
  assert.doesNotMatch(mic.page, /Wednesdays/, mic.page)
  assert.ok(isOver('May 2', 'A poster for our band. We played at the Fillmore on May 2.'))
  // (nothing replaced the Friday: it holds, whatever else they took back)
  const FILM = 'movie night invite, were showing The Paper Comet delete that, Midnight Submarine, friday 730 in our backyard'
  assert.ok(!isOver('Friday', FILM), 'we\'re showing')
  assert.ok(isOver('May 2', 'A poster for our band. We were playing the Fillmore on May 2.'))
  assert.equal(isReplaced('Friday', FILM, ['Midnight Submarine', '7:30', 'Our backyard']), false)
  assert.equal(isReplaced('Friday', 'a flyer, friday, delete that, saturday', ['Saturday']), true)
  for (const [old, now, words] of [['3e étage', '5e étage, code 4512B', "3e étage, code 4512B, oublie l'étage on est au 5e"], ['Friday at 6', '7:30', "Friday at 6, hmm people work late, let's say 7:30"], ['$10', 'Eight dollars per car', '$10 per car, not $10, eight dollars, sorry'], ['Studio B', 'Studio D', 'Can you put Studio B? Actually make that Studio D']]) assert.ok(anotherOf(old, ['Friday', now]) && isReplaced(old, words, ['Friday', now]), old)
  // (taken back altogether, with nothing in its place: left off twice, so it is named and not printed)
  for (const [said, more, old] of [
    ["flyer for game night, friday 7pm at the library, no, not friday, i'll tell you the day later", { title: 'Game night', time: '7pm', place: 'The library' }, /friday/i],
    ['flyer for game night at the library, entry $5. Actually forget the price', { title: 'Game night', place: 'The library' }, /\$5/],
    ['Poster for the book sale, Saturday 9am, in the gym. Not Saturday anymore! New day tbd', { title: 'Book sale', place: 'The gym' }, /saturday/i],
  ]) {
    const out = await made(said, { fill: fill(more), again: [] })
    assert.doesNotMatch(out.page, old, said)
    assert.match(out.left.join(' ; '), old, said)
  }
  // (left off once and put back when asked: it stands)
  const twice = await made('flyer for game night, entry $5, at the library, actually make the title fun', { fill: fill({ title: 'Game night', place: 'The library' }), again: [{ part: 'price', text: 'Entry $5' }] })
  assert.match(twice.page, /\$5/)
  // (the cappuccino keeps its new price: "3,60 stands at 'kostet'" is no reason to take it off)
  const cafe = await made('Plakat für unser Café: Käsekuchen 3,80 €, Cappuccino 3,20 €. Der Preis beim Cappuccino stimmt nicht mehr, der kostet jetzt 3,60 €.', { fill: fill({ title: 'Unser Café', what: [{ text: 'Käsekuchen 3,80 €' }, { text: 'Cappuccino 3,60 €' }] }), again: [] })
  assert.match(cafe.page, /Cappuccino 3,60 €/)
  assert.match(cafe.left.join(' ; '), /3,20/)
  const zumba = await made('postar for zumba tues 6pm and thrs 7pm frist class free, $8 after', { fill: fill({ title: 'Zumba classes', day: 'Tues and Thurs', time: '6pm and 7pm', price: 'First class free, $8 after' }), again: [] })
  assert.match(zumba.page, /First class free, \$8 after/)
  // (both hold: an agent that forgets one gets it back on the page, as before)
  const both = await made('Flyer for the book fair, May 7 and May 8, adults $5, kids $2, in the gym', { fill: fill({ title: 'Book fair', day: 'May 7 and May 8', place: 'The gym', price: 'Adults $5' }) })
  assert.match(both.page, /\$2/, both.page)
})
test('a bilingual poster keeps its headline in both languages, and "I am 15" may be "15 years old"', async () => {
  const flu = 'bilingual poster english and spanish for flu shots jan 12 9-3 at Centro Hispano, free, no ID needed'
  const out = await made(flu, { fill: fill({ title: 'Flu shots / Vacunas contra la gripe', day: 'Jan 12', time: '9-3', place: 'Centro Hispano', price: 'Free', what: [{ text: 'No ID needed' }] }) })
  assert.match(out.page, /Vacunas contra la gripe/, `${out.page}\n${JSON.stringify(out.log)}`)
  assert.doesNotMatch(out.page, /bilingual/i, out.page)
  assert.doesNotMatch((await made(flu)).texts[0], /bilingual/i)
  const sit = await made('flyer for babysitting, I am 15 and took the red cross course, $12/hr, evenings and weekends. Call 651-555-0104, Chase', { fill: fill({ host: 'Chase', title: 'Babysitting', time: 'Evenings and weekends', price: '$12/hr', what: [{ text: '15 years old' }, { text: 'Took the Red Cross course' }], reach: '651-555-0104' }) })
  assert.match(sit.page, /15 years old/, `${sit.page}\n${JSON.stringify(sit.log)}`)
})
test('a table, a list or a chart about designs is no design', () => {
  for (const said of ['Table of the newsletters we sent and their open rates', 'Lost and found items we have right now, on a board', 'compare our three menus', 'Rank the birthday invitations we got back', 'Our flyers by month', 'Welche Flyer haben am besten funktioniert', 'Übersicht der Flyer, die wir verteilt haben', 'Quadro dos cartazes que faltam imprimir', 'Liste des invités qui ont répondu', 'Gráfico de los menús más vendidos', '¿Cuántos volantes repartimos en mayo?']) assert.equal(readyAsk(said, { open: true }), null, said)
  for (const said of ['Flyer for the round table on housing', 'Track meet flyer, Saturday 9am', 'Count Dracula movie night poster', 'Table tennis club flyer', 'Chart House restaurant menu', 'Compare and save: sale flyer', 'newsletter from this week at school', 'Menu with a list of wines', 'Flyer listing our yard sale items', 'Einladung zum Tag der offenen Tür']) assert.ok(readyAsk(said, { open: true }), said)
})
test('a line with a word of theirs that stands nowhere else stays, however much of the title it says again', () => {
  const lines = (title, said, words) => polished({ title, what: [{ text: said }, { text: 'Everyone welcome' }] }, 'event', { design: { words, quoted: [], dates: [], turns: [words] } }).what.map(({ text }) => text.toLowerCase())
  for (const [title, said, words] of [['Eid dinner', 'dinner after maghrib', 'Eid dinner at the Islamic Center, dinner after maghrib'], ['Art class', 'class is outdoors', 'Art class for adults, class is outdoors'], ['Gym open day', 'open to nonmembers', 'Gym open day, open to nonmembers'], ['Sommerfest', 'Sommerfest bei Regen', 'Sommerfest auf dem Schulhof, Sommerfest bei Regen']]) assert.ok(lines(title, said, words).includes(said.toLowerCase()), said)
  assert.deepEqual(lines('Science fair', 'Science fair projects', 'science fair, robots'), ['everyone welcome'])
})
test('a price, a phone or a day told off by its name is not asked for again', () => {
  for (const [said, words] of [['$8', 'clase de salsa, viernes, $8. Olvida el precio, todavía no lo sé'], ['call 612-555-0177', 'piano lessons, $35 a lesson, call 612-555-0177. dont put the phone number actually, email okafor@example.org'], ['thursday feb 4', 'trivia night thursday feb 4 7pm. never mind the date, cancelled for now'], ['19 h', "Concert vendredi à 19 h. Oubliez l'heure"], ['8 €', 'Kinoabend am Freitag, 8 €. Vergiss den Preis']]) assert.ok(toldOff(said, words), words)
  for (const [said, words] of [['$8', "salsa class $8. don't forget the price"], ['$8', "salsa $8. don't put the price at the top"], ['$8', 'salsa $8, workshop $20. forget the price'], ['May 8', 'party May 7. forget the date, it is May 8'], ['7pm', 'movie at 7pm, forget the time and enjoy'], ['May 7', 'May 7, take the day off'], ['$8', 'class $8. no olvides el precio']]) assert.ok(!toldOff(said, words), words)
})
test('a German birthday keeps its number, whose it is and the place, on every finished invitation', async () => {
  const now = new Date('2026-12-27T18:00:00Z')
  for (const [words, all] of [['Einladung zum 5. Geburtstag von Emil, Samstag 6. Februar, 14 Uhr, Kletterhalle Nord', [/Emil/, /5\. Geburtstag/, /Kletterhalle Nord/, /14 Uhr/]], ['Einladung zum 40. Geburtstag, Jonas, Freitag 5. Februar, 19 Uhr, Hafenbar', [/Jonas/, /40\. Geburtstag/, /Hafenbar/]], ['Emils 5. Geburtstag, Samstag 6. Februar, 14 Uhr, Kletterhalle Nord', [/Emils 5\. Geburtstag/, /Kletterhalle Nord/]]]) for (const { id } of TEMPLATES.filter(({ family }) => family === 'invite')) {
    const texts = (await pageOf({ template: id, words, kind: 'invitation', now })).notes.map(({ text }) => String(text ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
    for (const one of all) assert.match(texts.join(' ~ '), one, id)
    // (the hall is nobody's birthday)
    assert.ok(texts.filter((text) => /^(?:Kletterhalle Nord|Hafenbar)$/.test(text)).length < 2, `${id}: ${texts.join(' ~ ')}`)
  }
})
test('no agent: the dot of a short form ends no sentence, and the name behind it stands whole, in five languages', async () => {
  for (const [said, whole] of [
    ['Flyer for piano lessons with Ms. Okafor, $35 a lesson, email okafor@example.org', 'Piano lessons with Ms. Okafor'],
    ['flyer for tutoring by Mr. Diaz, $20 an hour', 'Tutoring by Mr. Diaz'],
    ['Invitation to the retirement party of Mrs. Bell, June 4, 5 pm, at the Elks Lodge', 'Retirement party of Mrs. Bell'],
    ['Poster for a reading with Dr. Lena Hart, Friday May 7, 6 pm, at the library', 'Reading with Dr. Lena Hart'],
    ['Poster for the lecture by Prof. Anna Lind, Friday May 7, 6 pm', 'Lecture by Prof. Anna Lind'],
    ['Flyer for a talk by Rev. J. Smith, Sunday May 9, 11 a.m., Grace Church', 'Talk by Rev. J. Smith'],
    ["Flyer for the St. Mary's bake sale, Saturday May 8, 9 am", "St. Mary's bake sale"],
    ['Flyer for the Martin Luther King Jr. Day march, January 18, 10 am', 'Martin Luther King Jr. Day march'],
    ['Flyer for a concert by Hank Hill Sr. and friends, Friday May 7', 'Concert by Hank Hill Sr. and friends'],
    ['Flyer for the open day at Fire Station No. 5, Saturday May 8', 'Open day at Fire Station No. 5'],
    ['Flyer for the Park Ave. block party, Saturday May 8, 2 pm', 'Park Ave. block party'],
    ['Poster for the 6 p.m. show of Hamlet, Friday May 7', '6 p.m. show of Hamlet'],
    ['Flyer for the U.S. history club, Tuesdays 3 pm, room 12', 'U.S. history club'],
    ['Flyer für den Vortrag von Dr. Weiß, Freitag 7. Mai, 18 Uhr, Rathaus', 'Vortrag von Dr. Weiß'],
    ['Flyer für die Lesung mit Fr. Schmidt, Freitag 7. Mai, 18 Uhr, Bücherei', 'Lesung mit Fr. Schmidt'],
    ['Flyer für das Konzert von Hr. Bauer, Freitag 7. Mai, 19 Uhr', 'Konzert von Hr. Bauer'],
    ['Flyer für das Fest der Feuerwache Nr. 3, Samstag 8. Mai', 'Fest der Feuerwache Nr. 3'],
    ['Volante para la charla de la Dra. Ana Ruiz, viernes 7 de mayo, 18:00, biblioteca', 'charla de la Dra. Ana Ruiz'],
    ['Volante para la clase de la Sra. Gómez, lunes 10 de mayo', 'clase de la Sra. Gómez'],
    ['Affiche pour la lecture de Mme. Dupont, vendredi 7 mai, 18h, bibliothèque', 'lecture de Mme. Dupont'],
    ['Affiche pour le concert de M. Petit, samedi 8 mai, 20h', 'concert de M. Petit'],
    ['Cartaz para a palestra da Dra. Lúcia Reis, sexta 7 de maio, 19h', 'Palestra da Dra. Lúcia Reis'],
    ['Cartaz para o show do Sr. Tadeu, sábado 8 de maio', 'show do Sr. Tadeu'],
  ]) {
    const { page, texts } = await made(said), flat = (text) => text.replace(/[’]/g, "'").toLowerCase()
    assert.ok(flat(page).includes(flat(whole)), `${said}\n${page}`)
    assert.ok(!texts.some((text) => /(?:^| )(?:Ms|Mrs?|Dra?|Prof|Rev|St|No|Nr|Fr|Hr|Mme|M|Sra?|p)$/.test(text)), `${said}\n${page}`)
  }
})
test('a street, an hour, a room and an open day of the week end where they ended', () => {
  const parts = (text) => text.split(new RegExp(ENDS.source, 'giu')).map((one) => one.trim()).filter(Boolean)
  for (const two of [['at 12 Oak St', 'Bring a chair'], ['5 Lake View Dr', 'Free'], ['Sale at Main St', 'Come'], ['at 12 Park Ave', 'Bring food'], ['block party on Park Ave', 'Bring food'], ['10 a.m. to 2 p.m', 'Come'], ['6 p.m', 'Bring a chair'], ['Room B', 'Come'], ['Vitamin C', 'Gesund'], ['Mo–Fr', 'Eintritt frei'], ['Montag bis Fr', 'Eintritt frei'], ['tutoring $12/hr', 'Call me'], ['$20 an hr', 'Call me'], ['Say no', 'Bring it'], ["May 7 at St. Mary's hall", 'Bring'], ['by J. Smith', 'Come'], ['Station No. 5', 'Come'], ['Pasta 8,50', 'Montag'], ['zum 5. Geburtstag', 'Komm']]) assert.deepEqual(parts(two.join('. ')), two)
})
test('no agent: what stands behind the hour or the day in the asking sentence is on the page as well', async () => {
  for (const [said, ...all] of [
    ['Flyer for the concert at 7 p.m. bring chairs, Saturday May 8, city park', /Bring chairs/, /7 p\.m\./, /City park/],
    ['Flyer for the concert at 7pm bring chairs, Saturday May 8, city park', /Bring chairs/, /7pm/],
    ['Flyer for the concert on Saturday May 8 bring chairs, 7pm, city park', /Bring chairs/, /Saturday May 8/],
    ['Flyer for the bake sale Saturday 9 to 2 cash only, church hall', /Cash only/, /9 to 2/, /Church hall/],
    ['Invitation to dinner at 7 p.m. dress warm, Saturday May 8, our garden', /Dress warm/, /Our garden/],
    ['Volante para el concierto a las 19:00 traigan sillas, sábado 8 de mayo, parque', /^El concierto(?! a las)/, /Traigan sillas/],
  ]) { const { page } = await made(said); for (const one of all) assert.match(page, one, `${said}\n${page}`) }
  // (what the reply names already is not lost)
  const lena = await made('Flyer for yoga on Mondays at 6 p.m. with Lena, bring a mat')
  assert.match(`${lena.page}\n${lena.left.join('\n')}`, /Lena/)
  assert.match((await made('Excuse me, the meeting moved to Tuesday. Make a flyer for the town meeting at 7pm')).page, /^Meeting moved to.*Tuesday/)
  // (what is said to us behind the hour is no line; what thanks somebody is)
  for (const said of ['Flyer for the book fair Friday March 5 9 to 3 thanks so much, Hill School gym', 'Flyer for the book fair Friday March 5 at 9 am asap please, Hill School gym', 'Poster for the talent show March 5 7pm make it fun, Hill School', 'Poster for the talent show March 5 at 7pm I need it by tonight, Hill School']) assert.doesNotMatch((await made(said)).page, /thanks|asap|fun|tonight/i, said)
  // ("in" and a capital letter is no place yet)
  for (const [said, never] of [['a flyer in German for our choir concert, March 5, 7 pm, Lion Inn', 'German'], ['Men in Black movie night, Friday March 5, 8 pm, gym', 'Black'], ['Mass in Latin, Sunday March 7, 11 am, St. Anne Church', 'Latin'], ['Lunch at Noon club, Mondays, Hill Hall', 'Noon'], ["Breakfast at Tiffany's movie night, Friday March 5, 8 pm, gym", "Tiffany's"]]) assert.doesNotMatch((await made(said)).page, new RegExp(`(?:Place|Where)[ |\\n:]+(?:In )?${never} *(?:[|\\n]|$)`, 'i'), said)
  for (const [said, kept] of [['Poster for the talent show Friday 7pm please rsvp, Hill School', /please rsvp/i], ['Flyer for the book fair Friday March 5 9 to 3 please register, Hill School gym', /please register/i], ['Flyer for the book fair Friday March 5 9 to 3 thanks for coming, Hill School gym', /thanks for coming/i], ['Flyer for the book fair Friday March 5 9 to 3 make it a family day, Hill School gym', /make it a family day/i]]) assert.match((await made(said)).page, kept, said)
  assert.match((await made('Flyer for the book fair Friday March 5 9 to 3 thanks to our sponsors, Hill School gym')).page, /thanks to our sponsors/i)
  // (what has its own place is not said twice, and "19 Uhr Stühle" is no street)
  for (const [said, not] of [['Flyer for yoga at 6 p.m. in the park, bring a mat', /in the park/i], ['Flyer for the picnic on June 6 at noon in Lakeview Park', /in Lakeview/i], ['Flyer for a run at 8 a.m. sharp, Sunday May 9, the pier', /Sharp/], ['Poster for the 6 p.m. show of Hamlet, Friday May 7', /Show of/], ['Flyer für das Konzert um 19 Uhr Stühle mitbringen, Samstag 8. Mai, Stadtpark', /19 Uhr St(?!ühle)/]]) assert.doesNotMatch((await made(said)).page, not, said)
})
test('no agent: the sentence behind "p.m.", "St." or "Room B." is on the page as well, and a name with a dot stays whole', async () => {
  for (const [said, ...all] of [
    ['Party invitation at 3 p.m. Bring cake. Saturday June 5, 12 Oak St.', /Bring cake/, /3 p\.m\./],
    ['Flyer for a book club at 7 p.m. New members welcome. Thursdays, City Library.', /New members welcome/],
    ['Flyer for a yard sale at 12 Oak St. Cash only. Saturday June 5, 8 am.', /Cash only/, /12 Oak St/],
    ['Flyer for a potluck at 40 Hill Ave. Kids welcome. Saturday June 5, 5 pm.', /Kids welcome/],
    ['Flyer for a dance in Room B. Bring water. Friday June 4, 8 pm.', /^Dance in Room B$/m, /Bring water/],
    ['Flugblatt: Kochkurs im Raum B. Schürze mitbringen. Samstag 6. Februar, 10 Uhr.', /Schürze mitbringen/],
    ['Birthday party invitation for Lee Jr. Bring cake. Saturday May 8, 3 pm', /Bring cake/, /Lee Jr/],
    ['Volante para un concierto, viernes 5 de febrero, 20:00, Av. Central 5', /Av\. Central 5/], ['Affiche pour un atelier, samedi 6 février, 14 h, Bd. Voltaire 5', /Bd\. Voltaire 5/],
    ['Flyer for the J. K. Rowling book club, Tuesdays 5 pm, library', /^J\. K\. Rowling book club$/m], ['Flyer for the hike up Mt. Hood, Saturday May 8, 6 am', /^Hike up Mt\. Hood$/m],
    ['Poster for Lions vs. Tigers, Friday May 7, 7 pm, Hill Field', /^Lions vs\. Tigers$/m], ['Flyer for the John F. Kennedy School open day, Friday May 7', /^John F\. Kennedy School open day$/m],
  ]) { const page = (await made(said)).texts.join('\n'); for (const one of all) assert.match(page, one, `${said}\n${page}`); assert.doesNotMatch(page, /Jr\. Bring|B\. Bring/) }
})
test('no agent: the headline is what the page is for, never the greeting or who asks, in six languages', async () => {
  for (const [said, title, ...all] of [
    ['Hello! Could you please make a flyer for our food drive? Saturday Feb 6, 10 am, Lake Park.', 'Food drive', /Lake Park/], ['hey so i need a flyer for the chess club, Wednesdays 3 pm, library', 'Chess club'],
    ['hey can someone do a flyer for the car wash, Saturday Feb 6, 10 am, $5', 'Car wash', /\$5/], ['The school asked me to make a flyer for the bake sale, Friday Feb 5, 2 pm, gym', 'Bake sale'], ['hi, my boss wants a flyer for the blood drive, Monday Jan 18, 9 to 4, staff canteen', 'Blood drive', /canteen/i],
    ['Hallo! Könntest du bitte einen Flyer für unser Sommerfest machen? Samstag 5. Juni, 14 Uhr, Schulhof', 'Sommerfest', /Schulhof/], ['¡Hola! ¿Me puedes hacer un volante para la venta de pasteles? Sábado 5 de junio, 10 am, iglesia', 'La venta de pasteles', /iglesia/],
    ['Bonjour ! Pouvez-vous faire une affiche pour la fête de quartier ? Samedi 5 juin, 14 h, parc', 'La fête de quartier'], ['Olá! Você pode fazer um cartaz para a festa junina? Sábado 12 de junho, 18h, escola', 'Festa junina'], ['Ciao! Puoi fare un volantino per la festa di primavera? Sabato 5 giugno, ore 15, parco', 'Festa di primavera'],
    ['Sorry to bother you. I am not good at this. Make a flyer for the car wash, Saturday May 8, 10 am', 'Car wash'], ['I need this by tomorrow. Make a flyer for the car wash, Saturday May 8, 10 am', 'Car wash'],
    // (a pleasantry ends at its comma: what stands behind it is a fact)
    ['Sorry for the short notice, the venue changed to Mill Hall. Make a flyer for the dance, Saturday 8pm', 'Dance', /the venue changed to Mill Hall/i], ['Sorry for the rush, it is now at Mill Hall. Make a flyer for the dance, Saturday 8pm', 'Dance', /it is now at Mill Hall/i],
    ['Sorry to ask again - the gym is flooded. Make a flyer for the dance, Saturday 8pm', 'Dance', /the gym is flooded/i],
    ['Thanks in advance, tickets are at the door only. Make a flyer for the dance, Saturday 8pm', 'Dance', /tickets are at the door only/i], ['Sorry to bother you but the sale moved to June 5. Make a flyer for the yard sale, 9 am', /./, /June 5/], ['I hope you are well and the hall is still free. Make a flyer for the dance, Saturday 8pm', /./, /hall is still free/i],
    // (a hope with a fact in it, a verb with its "um", a request behind what they tell, who makes the cards)
    ['Hope everyone brings a dish! We need a flyer for the potluck, Saturday noon', /./, /brings a dish/i], ['Wir ziehen um. Neue Adresse: Lindenweg 5, ab 1. März', 'Wir ziehen um', /Lindenweg 5/],
    ['Our old hall burned down. Please make a poster for the rebuild concert, May 7, 7 pm, Town Hall', /./, /7 pm/], ['Kids will make cards for veterans, Tuesday Nov 9, 3 pm, library', /Kids will make cards/, /3 pm/],
    ['Need a sign? We paint signs for shops, $80, call 555-0133', /./, /We paint signs for shops/],
    ['We need volunteers to make signs for the march, Friday March 5, 6 pm, Room 2', /volunteers to make signs/i, /6 pm/],
    // (whose it is and what they tell with it is not lost)
    ['The chess club needs a flyer for the spring tournament, Friday May 7, 3 pm, library', 'Spring tournament', /The chess club/], ['Our band needs new drums so we want a poster for the auction, Friday May 7', 'Auction', /Our band needs new drums/],
    ['This is our last week. Make a flyer for the closing sale at Bea\'s Yarn, Friday May 7', /closing sale/i, /This is our last week/], ['This is free for all members. Make a flyer for the yoga class, Mondays 6 pm, Hall 5', 'Yoga class', /free for all members/],
    ['I am selling two bikes. Make a flyer for the bikes, $80 each, call 555-0142', 'Bikes', /selling two bikes/], ['Hope House is moving. We need a flyer for the open day, Saturday May 8, 10 am', /./, /Hope House is moving/], ['I need help on Saturday May 8. Make a flyer for the food bank, 9 am', /./, /Saturday May 8/],
    // (what only looks like a greeting is a name)
    ['Hello Kitty party flyer, Saturday May 8, 2 pm', 'Hello Kitty party'], ['Good Morning Yoga flyer, Mondays 7 am, Hall 5', 'Good Morning Yoga'], ['hello kitty party flyer, saturday march 6, 2 pm', 'Hello kitty party'], ['We design posters for bands, $40 each, call 555-0133', /We design posters/], ['Kids make cards for veterans, Tuesday Nov 9, 3 pm, library', /Kids make cards/],
    ['yo, need a poster for open mic night, Friday 8 pm, The Attic', 'Open mic night', /The Attic/], ['Dear Slatebox, please create a flyer for the neighborhood cleanup, Saturday April 10, 9 am, Elm Park', 'Neighborhood cleanup'],
    ['Our gym is closing for good so we need a flyer for the farewell party, May 8, 7pm', 'Farewell party', /closing for good/], ['Make a flyer for the yoga class on Friday at 6', 'Yoga class', /Friday/], ['Our school needs new shirts. Make a poster for that.', 'School needs new shirts'],
  ]) { const page = (await made(said, { kind: /volantino/.test(said) ? 'flyer' : null })).texts.join('\n'); assert.ok(title instanceof RegExp ? title.test(page) : page.split('\n').includes(title), `${said}\n${page}`); for (const one of all) assert.match(page, one, said); assert.doesNotMatch(page, /^(?:hello!?|hey|hallo|¡?hola|bonjour|olá|ciao)$|make a |hacer un/im, said) }
  assert.match((await made('Hi, this is Ann Bell from the library. We need a poster for the book swap, Friday May 7, 3 pm')).left.join('\n'), /Ann Bell/)
})
test('no agent: a line of its own only for what is sure, and each piece of what they wrote is on the page or named, and nothing is named that stands', async () => {
  // (a venue behind "at" is the place; a name with more words behind it is what goes on)
  for (const [said, place] of [['Trivia night Thursday 7pm at Hops, teams of four', 'Hops'], ['Flyer for the bake sale Friday March 5 2 pm at Lincoln Elementary', 'Lincoln Elementary'], ['Salsa lessons Tuesdays 7 pm at Casa Azul, $10', 'Casa Azul'], ['Karaoke at Hops, Friday March 5, 9 pm', 'Hops'], ["Bingo at St. Rita's every Thursday 7 pm, 18 and over", "St. Rita's"]]) assert.equal(surely(said).place, place, said)
  for (const said of ["Breakfast at Tiffany's movie night, Friday March 5, 8 pm, gym", 'Class in German, Mondays 6 pm', 'Men in Black film night, Friday March 5, 8 pm, gym']) assert.equal(surely(said).place, undefined, said)
  // (two days, two hours that compete: neither gets a line, both sentences stand)
  for (const [said, key] of [['The museum closes early Friday. Please create a poster for the night tour, March 6, 9 pm, $8', 'day'], ['The office is closed Friday. Flyer for the open house, March 9, 5 pm, Hill Hall', 'day'], ['Our dance is June 5. Please make a flyer for ticket sales, starting May 1, gym', 'day'], ['The pool closes at 5 pm. Please make a poster for the swim meet, March 6, 9 am, Hill Pool', 'time']]) assert.equal(surely(said)[key], undefined, said)
  assert.equal(surely('Our fair is June 5. Please make a flyer for the fair by Monday, gym').day, 'June 5')
  const museum = await made('The museum closes early Friday. Please create a poster for the night tour, March 6, 9 pm, $8')
  for (const own of ['The museum closes early Friday', 'March 6', '9 pm', '$8']) assert.ok(museum.page.includes(own), `${own}: ${museum.page}`)
  // (piece by piece, not sentence by sentence)
  for (const [said, own] of [['Party in the Park, Saturday June 5, 3 pm, Elm Park', /Elm Park/], ['Clases de guitarra a domicilio, 20 € la hora, primera clase gratis', /20 € la hora/], ['The river trail is closed until May 1. We need a notice for hikers, use Mill Road instead', /use Mill Road instead/i]]) { const { page } = await made(said); assert.match(page, own, said) }
  for (const [said, own] of [['Open house flyer for our preschool', 'Open house'], ['birthday card for my grandma Rosa', 'grandma'], ['Coffee cart menu: drip 2, latte 4', 'Coffee cart']]) { const { left } = await made(said); assert.ok(left.includes(own), `${said}: ${left.join(' | ')}`) }
  const { left } = await made('Einladung zur Taufe von Mia Berger, Sonntag 7. März, 11 Uhr, Kirche St. Anna'); assert.ok(!left.some((one) => /Mia Berger|Kirche/.test(one)), left.join(' | '))
})
test('no agent: a sentence of theirs no word of which is on the page is placed or named, never lost', () => {
  const words = 'Our garden is open to all. Make a flyer for the plant swap on Friday May 7. Dogs stay outside.'
  assert.deepEqual(nowhereOn(words, ['Plant swap', 'Friday May 7']).print, ['Our garden is open to all.', 'Dogs stay outside.'])
  // (whatever stands before it: what the paper is asked for is held)
  assert.deepEqual(nowhereOn('In charge of the flyer for the talent show this year, Friday March 5', ['In charge of the flyer', 'Friday March 5']).print, ['the talent show this year'])
  assert.deepEqual(nowhereOn(words, ['Plant swap', 'Friday May 7', 'Our garden is open to all', 'Dogs stay outside']), { print: [], gone: [] })
})

// ---- the door: what is made by rule at all when no agent answers (ready/door.mjs) ----------------------------------------------------
async function atTheDoor(words, { ask = async () => null, routes = { idea: null }, kind = 'flyer' } = {}) {
  const read = readyAsk(words, { open: true }), other = designOf(kind), design = read ? asked(words) : other && designContext(other, designBrief([words], other), { nodes: [] }, NOW), served = design && servedBy(design, { least: 1 }), shown = []
  if (!served) return { shown, state: 'none', begun: false }
  const { state, reason } = await makeReady({ ask, picture: async () => null, pixels: async () => null, publish: async (one) => { shown.push(one) } }, { design, config: designConfig(), routes, served, count: 1, now: NOW })
  return { shown, state, reason, begun: madeByRule(design, served), page: shown[0]?.words.filter((one) => !one.sample).map(({ text }) => text) }
}
test('no agent: a page is made by rule for something people come to, and for nothing else', async () => {
  for (const words of ['Make a flyer for our bake sale, Saturday May 8, 9 am, Mill Hall', 'Poster for the spring concert, May 7, 7 pm, St. Mary Church', 'Invitation to a surprise party for Joan, May 8, 6 pm, Lion Inn', 'Wedding invitation for Priya & Tom, June 19, 3 pm, Kew Gardens', 'A sign for our garage sale, May 15, 7 am, 88 Larch Lane', 'Haz un cartel para el concierto de primavera, viernes 4 de junio, 20:00, plaza', 'Ein Plakat für das Herbstkonzert, Samstag 9. Oktober, 19 Uhr, Aula']) {
    const { shown, begun, state } = await atTheDoor(words)
    assert.deepEqual([shown.length, begun, state], [1, true, 'made'], words)
  }
  for (const [kind, ...all] of [
    ['card', 'Business card for Leo Marsh, electrician, 555-0123', 'Loyalty card for Cafe Sol: 10th coffee free', 'Get well card for Nina', 'Thank you card for Coach Alvarez, Friday', 'Recipe card for plum cake: 1 kg plums, 45 minutes'],
    ['menu', 'Menu for Chez Lou: onion soup $7, steak frites $19', "Price list for Kim's Nails: manicure $20, pedicure $30", 'Menu for the wedding dinner, June 5, 6 pm'],
    ['newsletter', 'Newsletter for our church, May'], ['certificate', 'Certificate for the race winner, May 9'], ['post', 'Instagram post: our sourdough is back Thursday'], ['cover', 'Book cover: The Quiet Orchard, a novel by Ines Vale'],
    ['voucher', 'Voucher for one free drink at the summer party, July 3'], ['label', 'Label for the wedding jam, June 5'], ['ticket', 'Ticket for the winter concert, December 5, 7 pm, $8'], ['program', 'Program for the spring concert, May 7, 7 pm'],
    ['flyer', 'Lost cat, gray, last seen Tuesday near Elm Park, call 555-0177', 'Room for rent in Maple Court, $650 a month, from April 1', 'We are hiring cooks at The Oak Room, apply by May 1', 'Flyer for our party supplies store, open 9 to 5, 12 Mill Rd', 'Flyer about parking for the spring concert, Lot C, May 7',
      'Flyer for picnic tables for sale, pick up Saturday at Elm Park', 'Flyer: meeting room rules, no food after 5 pm', 'Flyer for the bus to the festival, every 20 minutes from Gate B', 'Flyer with the results of the chess tournament on May 2', 'Flyer: bake sale price list, cookies $1, Saturday', 'Flyer for our bake sale'],
    ['poster', 'Poster with the rules for the swim meet, Saturday, Hill Pool', 'Poster: wash your hands before lunch'], ['sign', 'Wifi sign for the guest house: network HillGuest', 'No parking sign, loading zone 6 am to 10 am'], ['invitation', 'Invitation to apply for the art grant, by May 1'],
  ]) for (const words of all) {
    const { shown, begun, state } = await atTheDoor(words, { kind })
    assert.deepEqual([shown.length, begun, state], [0, false, 'none'], words)
  }
})
test('no agent: an hour or a day that was changed is told by their own sentence alone', async () => {
  for (const words of ['Yoga class moved from 5 pm to 6 pm, Mondays, Room 2', 'Swim practice changed from 7 am to 8 am starting March 1, Hill Pool', 'Flyer: the concert has moved from 7 pm to 8 pm, Friday March 5, Town Hall', 'Book club pushed back from 6 to 7 pm, Tuesdays, library', 'Make a flyer for our bake sale. It is at 5 pm instead of 3 pm, Saturday, Mill Hall.', 'Flyer: the bake sale is cancelled on May 8', 'Flyer für den Flohmarkt, verschoben von Samstag auf Sonntag, 10 Uhr']) {
    const { shown, begun } = await atTheDoor(words)
    assert.deepEqual([shown.length, begun], [0, false], words)
  }
  // (and on a finished page they chose themselves: the sentence whole, and no hour or day beside it called the one)
  for (const [words, whole] of [['Yoga class moved from 5 pm to 6 pm, Mondays, Room 2', 'Yoga class moved from 5 pm to 6 pm'], ['Swim practice changed from 7 am to 8 am starting March 1, Hill Pool', 'Swim practice changed from 7 am to 8 am starting March 1'], ['Book club pushed back from 6 to 7 pm, Tuesdays, library', 'Book club pushed back from 6 to 7 pm'], ["Invitation: Nora's party moved from 2 pm to 4 pm, May 8, our garden", "Nora's party moved from 2 pm to 4 pm"]]) {
    const { record: { content }, left } = await pageOf({ template: words.startsWith('Inv') ? 'invite/typed' : 'event/fairground', words, now: NOW }), own = [content.title, content.line, ...(content.what ?? []).map((one) => one.text)]
    assert.ok(own.includes(whole), `${words}: ${JSON.stringify(own)}`)
    assert.ok(![content.day, content.time].some((one) => typeof one === 'string'), `${words}: ${content.day} ${content.time}`)
    assert.deepEqual(left, [], words)
  }
  // (hours that were not changed keep their place)
  const { content } = (await pageOf({ template: 'event/fairground', words: 'Yoga class from 5 pm to 6 pm, Mondays, Room 2', now: NOW })).record
  assert.equal(content.time, '5 pm to 6 pm')
})
test('an agent that fails at a kind we do not make by rule is asked nothing more, and nothing is shown', async () => {
  const names = [], price = { inPerMillion: 0.07, outPerMillion: 0.35 }
  const { shown, state, reason } = await atTheDoor('Menu for Chez Lou: onion soup $7, steak frites $19', { kind: 'menu', routes: { idea: { price } }, ask: async (_, request) => { names.push(request.function_call.name); return null } })
  assert.deepEqual([shown.length, state, reason, names.length], [0, 'none', 'failed', 1])
})
test('no agent: a place that stands on the page as a line is not called unsaid', async () => {
  for (const words of ['Poster for the dog show, Sunday noon, Mill Park', 'Flyer for the book fair, Friday March 5, 9 to 3, library', 'Flyer for the dance, Saturday 8 pm, Hall 2']) {
    const { page, shown } = await atTheDoor(words)
    assert.ok(page.join(' ').toLowerCase().includes(words.split(', ').at(-1).toLowerCase()), page.join(' / '))
    assert.doesNotMatch(shown[0].say, /the place/, `${words}: ${shown[0].say}`)
  }
})
test('no agent: asks of all sorts by somebody else: ours or live\'s own way, and what they said stands on ours', async () => {
  for (const [kind, words] of LIVE) {
    const { shown, begun } = await atTheDoor(words, { kind })
    assert.deepEqual([shown.length, begun], [0, false], words)
  }
  for (const [kind, words, on] of OURS) {
    const { begun, page } = await atTheDoor(words, { kind })
    assert.equal(begun, true, words)
    const text = page.join(' ').replace(/\s+/g, ' ').toLowerCase()
    for (const one of on) assert.ok(text.includes(one), `${words}: ${one} in ${text}`)
  }
})
test('no agent: more than one day and more than one hour is told by their own order alone, in any of our languages', async () => {
  for (const [days, hours, words] of [
    [2, 2, 'Flyer for the book fair, March 5, 9 am, and the plant sale, March 12, 10 am'], [2, 2, 'Bake sale Friday 2 pm, movie night Saturday 7 pm'], [2, 2, 'Book fair Friday 9 to 3 and Saturday 10 to 1, Hill School gym'], [2, 2, 'Fair May 9 from 9 to 3, dance May 10 at 7'],
    [2, 2, 'Flohmarkt am Samstag, 6. März, 9 Uhr, Konzert am 7. März, 17 Uhr'], [2, 2, 'Basar am 21.1., 9 bis 12 Uhr, Konzert am 23.1. um 19'], [2, 2, 'Marché samedi 6 mars 9h, concert dimanche 7 mars 18h30'], [2, 2, 'Feria el sábado a las 10, concierto el domingo a las 8'], [2, 2, 'O bazar sábado 6 de março às 9h e a festa domingo às 18h'],
    [1, 1, 'Sommerfest, Samstag 19. Juni, 14 bis 20 Uhr'], [1, 1, 'Fête, samedi 12 juin, 14h à 18h'], [1, 1, 'Feria sábado 8 de mayo, 10:00 a 14:00, Plaza'], [1, 1, 'Yoga Mondays 6 pm at 12 Oak St'], [1, 2, 'Dog show Sunday June 6, gates 9 am, judging 10 am'], [2, 1, 'Garage sale sat jan 9 and sun jan 10, 9am-3pm both days'], [2, 1, 'Market Sat and Sun, 8 to noon, $5 to $10'],
  ]) assert.deepEqual(timesSaid(words), { days, hours }, words)
})
test('no agent: a name keeps the "The" they wrote, and a plain "the" goes', async () => {
  for (const [words, title] of [
    ['Poster for The Mousetrap play, Friday 7 pm, Town Hall', 'The Mousetrap play'], ['Poster for The Lion King musical, May 7, 7 pm, Hill School', 'The Lion King musical'], ['Flyer for The Big Swap Meet, June 5, 9 am, Lot C', 'The Big Swap Meet'], ['Poster for the Winter Dance, June 5, 8 pm, Hill Hall', 'Winter Dance'],
    ['Make a flyer for the Bake Sale, May 7, 7 pm, Hill School', 'Bake Sale'], ['A Bake Sale flyer, May 7, 2 pm, Hill School', 'Bake Sale'],
  ]) assert.equal((await pageOf({ template: 'event/fairground', words, now: NOW })).record.content.title, title, words)
  for (const [words, title] of [['Poster for A Winter Dance, June 5, 8 pm, Hill Hall', 'A Winter Dance'], ['The bake sale is on May 7, 2 pm. Make a flyer for the bake sale.', 'Bake sale']]) assert.equal((await atTheDoor(words)).page[0].replace(/\s+/g, ' '), title, words)
})
test('a remark to us thirty times over is read once and not in every way', () => {
  for (const one of ['thanks so much ', 'please asap ', 'please make it fun ']) {
    const from = performance.now()
    assert.equal(toldBehind(`flyer for the bake sale friday 2pm ${one.repeat(26)}raffle`, ['Bake sale']) !== null, true)
    assert.ok(performance.now() - from < 1000, `${one}: ${Math.round(performance.now() - from)} ms`)
    assert.equal(toldBehind(`flyer for the bake sale friday 2pm ${one.repeat(26)}`, ['Bake sale']), null)
  }
})
test('a day that was, and a place behind its label, are read as before, in a short message and a long one', () => {
  assert.equal(standing('Bake sale, it was friday but now its saturday, 2 pm').trim(), 'Bake sale, saturday, 2 pm')
  assert.match(standing("Bake sale. It was going to be May 7, it's now May 8"), /May 8/)
  assert.doesNotMatch(standing("Bake sale. It was going to be May 7, it's now May 8"), /May 7/)
  for (const [words, place] of [['Bake sale\nWhere: Hill School', 'Hill School'], ['Bake sale\nplace :   Mill Park, Friday', 'Mill Park'], ['Bake sale\nLugar: Casa Azul.', 'Casa Azul']]) assert.ok(JSON.stringify(surely(words)).includes(place), `${words}: ${JSON.stringify(surely(words))}`)
  for (const [start, more] of [['it was friday ', "its "], ['it was friday ', "it's to "], ['Where:', ' '], ['Where: a', ' '], ['', 'where: a  ']]) for (const long of [1200, 4000]) {
    const words = `${start}${more.repeat(long)}`.slice(0, long - 2) + ' x', from = performance.now()
    standing(words); surely(words)
    assert.ok(performance.now() - from < 1500, `${start}, ${long}: ${Math.round(performance.now() - from)} ms`)
  }
})

test('what was taken back and what they ask for are read as before, in a short message and a long one', () => {
  for (const [words, stands] of [['Bake sale Friday, oh no wait, um, make it Saturday, 2 pm', 'Bake sale Saturday, 2 pm'], ["Bake sale may 7, no, wait, i mean, let's do may 8", 'Bake sale may 8'], ['Tickets $5, sorry, $6', 'Tickets $6'], ['Bake sale friday um saturday', 'Bake sale friday um saturday']]) assert.equal(standing(words), stands)
  for (const [words, asked] of [['Please make me a nice simple flyer for our bake sale on May 2', 'flyer for our bake sale on May 2'], ['Könnt ihr mir bitte eine schöne Einladung für unser Sommerfest machen? Es ist am 5. Juli', 'Einladung für unser Sommerfest? Es ist am 5. Juli']]) assert.equal(withoutOpening(words).words, asked)
  const flyer = (words) => designContext(designOf('flyer'), designBrief([words], designOf('flyer')), null, NOW)
  assert.equal(unwished(flyer('a flyer for our bake sale on May 2 with a dark background')).words, 'a flyer for our bake sale on May 2')
  const quick = (name, read) => { const from = performance.now(); read(); assert.ok(performance.now() - from < 1500, `${name}: ${Math.round(performance.now() - from)} ms`) }
  for (const long of [160, 4000]) {
    for (const fact of ['friday', '6 pm', '$5', '555 0190', '7']) for (const row of ['no wait ', 'um ', 'lets ', 'wait, sorry ', 'oh no wait ']) quick(`${fact} ${row}${long}`, () => standing(`Bake sale ${fact} ${row.repeat(long / row.length)}zq`))
    for (const row of ['simple ', 'eine ', 'bonito ']) quick(`${row}${long}`, () => withoutOpening(`make ${row.repeat(long / row.length)}zq`))
    for (const row of ['use ', 'use the ', 'in ']) quick(`${row}${long}`, () => { unwished(flyer(`a flyer for our bake sale on May 2 ${row.repeat(long / row.length)}a dark background`)) })
  }
})
test('each day keeps its own hour: "Mondays 6pm, Wednesdays 7pm", never two days over two hours', async () => {
  const put = (day, time, words) => { const { day: on, time: at, what } = eachItsHour({ title: 'Class', day, time }, words); return [on ?? null, at ?? null, what?.map(({ text }) => text).join() ?? null] }
  for (const [day, time, words, page] of [
    ['Mondays and Wednesdays', '6pm and 7pm', 'gym class flyer. mondays 6pm and actually also wednesdays 7pm. $9 a class', ['Mondays 6pm, Wednesdays 7pm', null, null]],
    ['Tues and Thurs', '6pm and 7pm', 'zumba tues 6pm and thrs 7pm', ['Tues 6pm, Thursday 7pm', null, null]],
    ['Montag und Mittwoch', '18 Uhr und 19 Uhr', 'Yoga montag um 18 Uhr und mittwoch um 19 Uhr', [null, null, 'Montag 18 Uhr, Mittwoch 19 Uhr']],
    ['Lunes, miércoles y viernes', '6 pm, 7 pm', 'Clases lunes y miércoles a las 6 pm, viernes a las 7 pm', [null, null, 'Lunes y miércoles 6 pm, Viernes 7 pm']],
  ]) assert.deepEqual(put(day, time, words), page, words)
  for (const [day, time, words] of [['Mondays and Wednesdays', '6pm', 'mondays and wednesdays 6pm'], ['Mondays and Wednesdays', '6pm and 7pm', 'mondays and wednesdays, 6pm and 7pm'], ['Friday and Saturday', '7pm and 2pm', 'friday 7pm and saturday 2pm and 7pm'], ['Friday', '7pm', 'concert friday 7pm. rehearsal thursday 6pm'],
    // (what else stands there is told too, and would be gone)
    ['Every Monday and every Wednesday', '6 pm and 7 pm', 'every monday 6 pm and every wednesday 7 pm'], ['Every other Monday and every Wednesday', '6 pm and 7 pm', 'every other monday 6 pm and every wednesday 7 pm'], ['Mondays and Wednesdays', '6 pm (kids) and 7 pm (adults)', 'mondays 6 pm for kids and wednesdays 7 pm for adults'], ['Lunes y miércoles de enero', '18 h y 19 h', 'lunes 18 h y miércoles 19 h, en enero'], ['Mondays and Wednesdays in June', '6 pm and 7 pm', 'mondays 6 pm and wednesdays 7 pm in june'], ['Mondays and Wednesdays', 'Doors 6 pm and 7 pm', 'mondays 6 pm and wednesdays 7 pm']]) assert.deepEqual(put(day, time, words), [day, time, null], words)
  const gym = await made('gym class flyer. mondays 6pm and also wednesdays 7pm. $9 a class', { fill: fill({ title: 'Gym class', day: 'Mondays and Wednesdays', time: '6pm and 7pm', price: '$9 a class' }) })
  assert.match(gym.page, /Mondays 6pm, Wednesdays 7pm/, `${gym.page}\n${JSON.stringify(gym.log)}`)
  assert.doesNotMatch(gym.say ?? '', /\btime\b|\bday\b|which one/i, gym.say)
  const yoga = await made('Yoga flyer, mondays 6pm, wednesdays 7pm, fridays 8:30pm, at the library', { fill: fill({ title: 'Yoga', day: 'Mondays, Wednesdays and Fridays', time: '6pm, 7pm and 8:30pm', place: 'The library' }) })
  assert.match(yoga.page, /Mondays 6pm, Wednesdays 7pm, Fridays 8:30pm/, yoga.page)
  assert.doesNotMatch(yoga.say ?? '', /did not say|which one/i, yoga.say)
})
test('no agent: a fact told off by its name is not printed, and the reply names it', async () => {
  for (const [said, gone, stays] of [
    ['volante para la clase de salsa, viernes 5 de febrero a las 19:00, Casa Azul, $8. Olvida el precio, todavía no lo sé', /\$8|olvida|todavía/i, [/salsa/i, /5 de febrero/, /19:00/, /Casa Azul/]],
    ['Flyer for piano lessons with Ms. Okafor, $35 a lesson, call 612-555-0177. dont put the phone number actually, email okafor@example.org', /0177|dont put/i, [/\$35 a lesson/, /okafor@example\.org/, /Okafor/]],
    ['poster for trivia night thursday feb 4 7pm at Hops. never mind the date, cancelled for now, just say coming soon', /feb 4|thursday|never mind/i, [/trivia night/i, /coming soon/i, /Hops/]],
    ['flyer for yoga, $5 a class, saturdays 9am. forget the price, bring a mat', /\$5|forget/i, [/saturdays/i, /9am/, /bring a mat/i]],
  ]) {
    const out = await made(said)
    assert.doesNotMatch(out.page, gone, said)
    for (const one of stays) assert.match(out.page, one, said)
    // (a number they do not want printed is named in a sentence of its own, first in the reply: design/held.mjs heldSaid)
    if (/0177/.test(said)) assert.match(out.say, /^Kept off the page, as you asked: “612-555-0177”\./, said)
    else assert.match(out.left.join(' ; '), /\$8|feb 4|\$5/i, said)
  }
  // (told off and given anew, or not told off at all: it stands)
  for (const [said, stays] of [['flyer for the salsa class, $8, friday 7pm. don’t forget the price', /\$8/], ['flyer for a party, May 7. forget the date, it is May 8', /May 8/], ['flyer for salsa $8, workshop $20. forget the price', /\$8[^]*\$20/]]) assert.match((await made(said)).page, stays, said)
})
test('a word that is also a name in JavaScript is a word like any other: the page is made', async () => {
  for (const [said, ...all] of [
    ['Make a flyer for an open house at Luis Vega, constructor, Friday March 5, 2 pm, 12 Oak St', /12 Oak St/, /March 5/], ['Make a flyer for our coding class: how a constructor works, Friday March 5, 2 pm, room 4', /room 4/i, /constructor/i],
    ['Haz un volante para Luis Vega, constructor, viernes 5 de marzo, 14 h, Calle Olmo 12', /Calle Olmo 12/, /5 de marzo/], ['Flyer for the constructor sale, saturday jan 30, we take valueOf and toString', /Jan(?:uary)? 30/, /Saturday/],
  ]) { const page = (await made(said)).texts.join('\n'); for (const one of all) assert.match(page, one, `${said}\n${page}`) }
})
