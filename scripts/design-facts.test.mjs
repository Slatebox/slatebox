// Facts turned round with every word still theirs (web/app/server/design/facts.mjs): a dropped "no", a price beside another
// dish, a day beside the other word, a name left out. Each list of good pages is as long as the bad ones and longer: a
// good page called wrong leaves the person with nothing.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { CONTACT, isSite, sameKind } from '../web/app/imports/api/common/design/facts.mjs'
import { noticesLeftOut, turnedRound } from '../web/app/server/design/facts.mjs'
import { checkWords, factProblem, mendWords } from '../web/app/server/design/words.mjs'
import { REQUESTS, answers } from './design-steps-model.mjs'

const LISTS = JSON.parse(readFileSync(new URL('./fixtures/design-requests.json', import.meta.url), 'utf8'))
const ASKS = new Map([...LISTS.thirty, ...LISTS.twenty].filter((each) => each.goes === 'design').map((each) => [each.id, each.ask]))
const design = (words) => designContext(kindIn(words), words, null, new Date('2026-12-21T12:00:00Z'))
const cut = (texts) => texts.map((text, i) => ({ n: i + 1, text, by: 'them', level: i ? 'small' : 'headline' }))

test('a dropped "no", and a "no" they never said, are wrong', () => {
  for (const [said, page] of [
    ['This is not a free event. No dogs allowed', 'This is a free event'], ['This is not a free event. No dogs allowed', 'Dogs allowed'], ['No dogs. Kids welcome', 'No kids'],
    ["Dogs aren't allowed. Entry free", 'Dogs allowed'], ["We don't take cards", 'We take cards'], ['We cant take cards', 'We take cards'], ['No smoking', 'SMOKING'],
    ['Los perros no son permitidos. Entrada gratis', 'Perros permitidos'], ['Kein Eintritt frei', 'Eintritt frei'],
  ]) assert.ok(turnedRound([page], said).length, `${said} → ${page}`)
})

test('a price, a time or a day beside the wrong thing is wrong, in one piece, in many and in columns', () => {
  const menu = 'A menu for our cafe: latte 4.50, muffin 3.25, soup 7'
  for (const [said, ...pages] of [
    [menu, ['Latte 7', 'Muffin 4.50', 'Soup 3.25'], ['Latte 7\nMuffin 4.50\nSoup 3.25'], ['Latte\n7\nMuffin\n4.50\nSoup\n3.25'], ['Latte', 'Muffin', 'Soup', '7', '4.50', '3.25'], ['Latte\nMuffin\nSoup', '7\n4.50\n3.25']],
    ['our shop hours: open Tuesday 9am to 5pm, closed Monday', ['Open Monday 9 am to 5 pm', 'Closed Tuesday']],
    ['taco truck. al pastor 4 carnitas 4 veggie 3.50 horchata 3 cash only', ['Veggie 3', 'Horchata 3.50']],
    ['Adults $10 kids $5', ['Adults $5, kids $10'], ['Adults $5 kids $10'], ['$5 adults', '$10 kids']],
    ['Opening June 12, closing July 3', ['Opening July 3', 'Closing June 12']],
    ['Mon-Fri 9-5 Sat 10-2', ['Sat 9 to 5']], ['Doors 7, show 8', ['Doors 8', 'Show 7']],
    ['Lunch Saturday 10-2, dinner Sunday 5-9', ['Lunch Sunday 5 to 9', 'Dinner Saturday 10 to 2']],
    ['Tickets: call Ana 555-0101. Food: call Ben 555-0202', ['Ana 555-0202', 'Ben 555-0101']],
  ]) for (const page of pages) assert.ok(turnedRound(page, said).length, `${said} → ${page.join(' / ')}`)
})

const GOOD = {
  '01-bakery-post': ['Free croissants', 'Grand opening', 'Saturday, January 9, 8 am', 'For the first 50 people'],
  '02-candle-story': ['20% off', 'All candles', 'Until Sunday night', 'Code GLOW20'],
  '03-yard-sale': ['Yard sale', 'Saturday, 8 to 2', '114 Alder St', 'Tools\nBaby stuff\nA couch'],
  '04-wedding-exact': ['Ana Ruiz and Tom Okafor', 'Saturday, June 19, 2027', "Four o'clock", 'The Boathouse, Lake Road', 'Dinner and dancing after'],
  '05-cafe-menu': ['Menu', 'Coffee 3\nLatte 4.50\nTea 2.75', 'Toast with jam 4\nEgg sandwich 7.25\nSoup of the day 6'],
  '12-mermaid-invite': ['Turning 6', 'January 30, 2 to 4 pm', 'At our house', 'RSVP to Carla, 555-0119'],
  '13-taco-truck': ['Taco truck', 'Al pastor 4', 'Carnitas 4', 'Veggie 3.50', 'Horchata 3', 'Cash only'],
  '15-hiring-post': ["We're hiring", '2 line cooks', '$19/hr', 'Nights', 'Come in and ask for Dee'],
  '16-school-play': ['Peter Pan', 'The school play', 'February 12, 13, 14 at 7 pm', '$5 at the door', 'Made by the kids'],
  '19-speaker-badge': ['Dr. Ifeoma Nwosu', 'Speaker', 'Rivertown Nurses Day 2027'],
  '22-food-drive-thanks': ['Thank you', '1,240 cans', 'To everyone who came to our food drive Saturday'],
  '26-chili-cookoff': ['Chili cookoff', 'Sunday, January 24, noon', 'Grace Hall', 'Bring a pot', 'Winner gets a silly trophy'],
  '27-baby-shower': ['Baby shower for Priya', 'Sunday, February 14, 1 pm', "Nonna's"],
  'a-yoga-es': ['Clase de yoga', 'Martes y jueves, 6 pm', 'Parque Central', 'Trae tu tapete'],
}
test('good pages for the requests people really typed are not called wrong, and no name on them is called missing', () => {
  for (const [id, page] of Object.entries(GOOD)) { const { wrong, left } = checkWords(cut(page), design(ASKS.get(id))); assert.deepEqual([wrong, left], [[], []], id) }
  for (const [id, words] of Object.entries(answers.WORDS)) { const { wrong, left } = checkWords(words, design(REQUESTS[id])); assert.deepEqual([wrong, left], [[], []], id) }
})

test('their own words, cut anywhere, are never turned round', () => {
  for (const ask of [...ASKS.values(), ...Object.values(REQUESTS)]) {
    const parts = ask.split(/[,;.!?\n]\s+/).filter(Boolean)
    for (const page of [parts, [ask], [parts.join('\n')], parts.flatMap((part) => part.split(/ (?:at|on|for|and|by|with) /)), parts.slice(0, -1).map((part, i) => `${part}, ${parts[i + 1]}`)]) assert.deepEqual(turnedRound(page, ask), [], ask)
  }
  for (const [said, page] of [
    ['Yoga class: beginners 9am, advanced 11am', ['Yoga', 'Beginners 9 am', 'Advanced 11 am']], ['Come 7pm for dinner 8pm for dancing', ['Dinner 7 pm', 'Dancing 8 pm']],
    ['Doors at 7, show at 8. Bar open until 11pm, no entry after 9', ['Doors 7', 'Show 8', 'Bar until 11 pm', 'No entry after 9']],
    ['Open Mon-Fri 9-5, Sat 10-2, closed Sunday', ['Mon to Fri 9 to 5\nSat 10 to 2\nClosed Sunday']], ['Tacos 3 for $9, burritos 2 for $12', ['Tacos 3 for $9', 'Burritos 2 for $12']],
    ['Free entry, no booking needed, just turn up', ['Free entry', 'No booking needed', 'Just turn up']], ['Dogs welcome! No smoking. No. 5 Elm Street', ['Dogs welcome', 'No smoking', '5 Elm Street']],
    ['Not your average bake sale, Friday', ['Not your average\nbake sale', 'Friday']], ['No dogs or cats please', ['NO\nDOGS\nOR CATS']], ["Don't miss the show, doors 7", ['The show', 'Doors 7']],
    ['Opening June 12, closing July 3', ['June 12 to July 3']], ['Buffet $15 (kids $7), drinks $3', ['Buffet $15, kids $7', 'Drinks $3']], ['Hot dogs $4, no dogs allowed inside', ['Hot dogs $4', 'No dogs allowed inside']],
    ['5 burgers for $20, 3 shakes for $9', ['5 burgers, $20', '3 shakes, $9']], ['Small pizza $8, large pizza $12, delivery $2', ['Pizza', 'Small $8', 'Large $12', 'Delivery $2']],
    ["If you can't come, drop off bags", ['Drop off bags']], ['coffee - 3\ntea - 2\ncake - 5.50', ['Coffee 3', 'Tea 2', 'Cake 5.50']],
    // the 70th is the birthday's and the year the date's, whatever else stands beside them (two right pages refused, 2026-12-25)
    ['invitation to my moms 70th birthday, saturday january 30 at 5pm', ["My mom's 70th birthday", "Gloria's 70th birthday", '70th birthday', 'Saturday, January 30']],
    ['The science fair on Thursday, February 25, 2027 from 5:30 to 7:30 pm in the gym', ['Thursday, February 25, 2027', '5:30 to 7:30 pm in the gym']],
  ]) assert.deepEqual(turnedRound(page, said), [], said)
  assert.ok(turnedRound(['Their 5th anniversary', 'Her 70th birthday'], 'party for her 5th birthday and their 70th anniversary').length, 'and one put beside the other word is still found')
})

test('a name or a notice that is not on the page is known, and what they said about the job is not one', () => {
  const left = (said, ...page) => checkWords(cut(page), design(said)).left
  assert.deepEqual(left('Make a poster for our talk "Boring is fast" by Dana Reyes, June 12, 6 pm, room 204', 'Boring is fast', 'June 12, 6 pm', 'Room 204'), ['Dana Reyes'])
  assert.deepEqual(left('A flyer for the record swap: Sunday March 14, 11am to 4pm, Union Hall. No dogs allowed. Free entry', 'Record swap', 'Sunday, March 14', '11 am to 4 pm', 'Free entry'), ['Union Hall', 'No dogs allowed'])
  assert.deepEqual(noticesLeftOut(['Our fair', 'Saturday'], 'A poster for our fair, Saturday, no pictures, not too funny, no blue'), [])
  assert.deepEqual(left(REQUESTS.pumpkin, 'Pumpkins are here'), [], 'a color they asked for is on the page as a color')
})

test('what is turned round fails the gate every version goes through', () => {
  const at = design('A flyer for our swim club open day, Sunday June 7. This is not a free event. No dogs allowed')
  assert.match(factProblem(cut(['Swim club open day', 'Sunday, June 7', 'Dogs allowed']), at), /No dogs allowed|no dogs allowed/)
  assert.equal(factProblem(cut(['Swim club open day', 'Sunday, June 7', 'No dogs allowed']), at), null)
})

test('odd and very long words are read quickly and never throw', () => {
  const from = Date.now()
  const long = 'no latte 4.50, not a muffin 3.25 - '.repeat(120)
  for (const text of ['', '\n\n', '...', '7', 'no', 'no no no', '$$$ 9', '5'.repeat(3000), 'a'.repeat(3000), long, '١٢ ٣٤', '😀 no 😀']) assert.doesNotThrow(() => { turnedRound([text, long.slice(0, 200)], text); noticesLeftOut([text], long) })
  assert.ok(Date.now() - from < 3000)
})

test('words cut wrongly twice are put right from what they wrote, and a fact turned round never is', () => {
  const mended = (said, ...page) => { const words = checkWords(cut(page), design(said)).words, after = mendWords(words, design(said)); return after && { texts: after.map(({ text }) => text), wrong: checkWords(after, design(said)).wrong } }
  const menu = 'A menu for our cafe: latte 4.50, muffin 3.25, soup 7'
  for (const [said, page, texts] of [
    [menu, ['Cafe menu', 'Latte', '4.50', 'Muffin', '3.25', 'Soup', '7'], ['Cafe menu', 'Latte 4.50', 'Muffin 3.25', 'Soup 7']],
    [menu, ['Cafe menu', '4.50', '3.25', '7'], ['Cafe menu', 'Latte 4.50', 'Muffin 3.25', 'Soup 7']],
    ['A flyer for our bake sale, March 5, 2027, 9 to 2. Call Ana 555-0101', ['Bake sale', 'March 5'], ['Bake sale', 'March 5, 2027', '9 to 2', 'Call Ana 555-0101']],
    ['A flyer for guitar lessons, $40 for one, $150 for four', ['Guitar lessons', '$40', '$150'], ['Guitar lessons', '$40 for one', '$150 for four']],
  ]) assert.deepEqual(mended(said, ...page), { texts, wrong: [] }, said)
  assert.ok(!mended(menu, 'Cafe menu', 'Latte 7', 'Muffin 4.50', 'Soup 3.25')?.texts, 'prices at the wrong things are not guessed at')
  assert.equal(mended('A flyer for our bake sale, March 5', 'Bake sale', 'Free cakes', 'March 5'), null)
})

test('an address is found wherever it stands, and long text without one is read at once', () => {
  const found = (text) => [...text.matchAll(new RegExp(CONTACT.source, 'giu'))].map(([all]) => all)
  for (const [text, all] of [
    ['Write to ana@example.org, or call 555 0142', ['ana@example.org', '555 0142']], ['mailto:ana.b+c@mail.example.org', ['ana.b+c@mail.example.org']], ['<ana@b.com>(leo@b.de)', ['ana@b.com', 'leo@b.de']],
    ['555 0142ana@b.com', ['555 0142', 'ana@b.com']], ['https://b.co@ana@b.com', ['https://b.co', '@ana@b.com']], ['a@b@c.de', ['a@b@c.de']], ['meet @ noon', []], ['ana@home', []],
  ]) assert.deepEqual(found(text), all, text)
  for (const unit of ['a@', '@', 'a@a.', ':a@', '1@', 'a.', 'a-', '1']) {
    const text = `${unit.repeat(3000).slice(0, 3000)}!`, read = () => { const began = performance.now(); isSite(text); sameKind(text, 'ana@b.com'); return performance.now() - began }
    const ms = Math.min(read(), read())
    assert.ok(ms < 100, `${unit}: ${Math.round(ms)} ms`)
  }
})
