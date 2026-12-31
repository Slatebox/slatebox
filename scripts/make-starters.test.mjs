// The finished designs in a person's own words (make/said.mjs, make/starters.mjs): what a sentence says, sorted; the designs
// that fit it; and the plans that put one on a slate as real pages, the same from the page, the server and an open slate.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { applyPlanToJSON, validatePlan } from 'slateboxjs/operations'
import { loadContent } from 'slateboxjs/design'
import { lineWidth } from '../web/app/imports/api/common/library-designs/kit.mjs'
import { MAKE } from '../web/app/imports/api/common/make/list.mjs'
import { saidOf } from '../web/app/imports/api/common/make/said.mjs'
import { LOOK_NAMES } from '../web/app/imports/api/common/make/your-words.mjs'
import { hasStarters } from '../web/app/imports/api/common/make/kinds.mjs'
import { isStarter, loadStarter, pagedPlans, starterNames, startersFit, toldOf, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { DESIGN_STARTERS } from '../web/app/imports/api/common/library-designs/index.mjs'

const now = new Date(2026, 11, 22)
await loadContent()
for (const [text, occasion, parts, kind = null] of JSON.parse(readFileSync(new URL('./fixtures/make-door/said.json', import.meta.url), 'utf8'))) test(`said: "${text}"`, () => {
  const said = saidOf(text, now, kind)
  assert.equal(said.occasion, occasion)
  assert.deepEqual(Object.fromEntries(Object.keys(parts).map((id) => [id, said.parts[id]])), parts)
  if (!Object.keys(parts).length) assert.deepEqual(said.parts, {}, 'nothing is made up')
})
test('only designs that are ready are shown, and only for what is in the list', async () => {
  const shown = new Set(DESIGN_STARTERS.map(({ slug }) => slug))
  for (const { id } of MAKE) for (const name of starterNames(id)) { const one = await loadStarter(name); assert.ok(one.plain || shown.has(one.slug), name) }
  for (const { id } of MAKE) assert.equal(hasStarters(id), starterNames(id).length > 0, id)
  assert.equal(isStarter('invitation', 'unzipped'), false)
  assert.equal(await loadStarter('nothing'), null)
})
test('what it is for comes first: a birthday shows no wedding', () => {
  assert.deepEqual(startersFit('invitation', 'Wren and Otis, September 18', now).names, ['reef-knot', 'full-bloom', 'two-brushes'])
  // the drawn ones for it, and looks made of their own words up to three: a fourth card is one drawn for them, so a row is full
  assert.deepEqual(startersFit('invitation', 'Leo is turning 5', now).names, ['toasted', 'hat-dinosaur', 'paper-shapes'])
  assert.deepEqual(startersFit('invitation', 'Ines is turning 40', now).names, ['toasted', 'paper-shapes', 'quiet-frame'], 'no dinosaur for a grown person')
  assert.equal(startersFit('invitation', '', now).names.length, 7)
  for (const { id } of MAKE) if (hasStarters(id)) for (const text of ['', 'a wedding, June 5', 'Lost dog, call 555 0142', 'Ana Ruiz is retiring']) assert.equal(startersFit(id, text, now).names.length % 4, 3, `${id}: ${text}`)
})
const LOOKS = ['big-words', 'paper-shapes', 'quiet-frame', 'evening', 'one-stem']
test('no design drawn for one thing is shown for another: a memorial is quiet, a bake sale is no space night', () => {
  assert.deepEqual(startersFit('invitation', 'A celebration of life for Joe Park, March 4, Grace Chapel', now).names, ['one-stem', 'evening', 'quiet-frame'])
  for (const [kind, text] of [['invitation', 'Ana Ruiz is retiring, June 5'], ['invitation', 'Bat mitzvah for Noa Levi, April 10'], ['invitation', 'New Year’s Eve party at our place'], ['flyer', 'Lost dog, brown, call 555 0142'], ['flyer', 'Bake sale for the food bank, March 5'],
    ['flyer', 'Yoga on Mondays at 6 pm, River Studio'], ['flyer', 'Parent evening at Maple Hill School, September 9'], ['poster', 'Recycling week for class 4B, May 3'], ['card', 'Get well soon, Bill'], ['business-card', 'Ana Ruiz, photographer, 555 0142'], ['post', 'We are open late on Fridays from May 2'], ['story', 'The new menu starts Monday']]) assert.ok(startersFit(kind, text, now).names.every((name) => LOOKS.includes(name)), text)
  assert.equal(startersFit('poster', 'Space night at Maple Hill School, January 22', now).names[0], 'gym-planets')
  assert.equal(startersFit('flyer', 'Alder & Finch is hiring a bookbinder', now).names[0], 'empty-seat')
  assert.equal(startersFit('card', 'Thank you, Beatriz, for the sofa', now).names[0], 'wont-forget')
  assert.equal(startersFit('business-card', 'Juno Park, walks dogs, 555 0142', now).names[0], 'long-leash')
})
const tell = async (kind, text, name = null) => { const { said, names } = startersFit(kind, text, now), made = wordStarter(await loadStarter(name ?? names[0]), kind, said); return { made, told: toldOf(made), on: made.starter.pages.filter(({ shape }) => shape.id === made.page || kind === 'card' || shape.id === 'us_back').flatMap(({ notes }) => notes.map(({ text: words }) => words).filter(Boolean)).join(' | ') } }
test('what of theirs is not on it is said, never "every word you gave me"', async () => {
  const tie = await tell('invitation', 'Wren and Otis are getting married, June 5, 3 pm, in the orchard, reply to 555 0142. Black tie. Parking at the church')
  assert.deepEqual(tie.made.left, ['Black tie', 'Parking at the church'])
  assert.match(tie.told, /^I left off “Black tie” and “Parking at the church”: say add “Black tie” and I will\./)
  assert.doesNotMatch(tie.told, /Every word/)
  const whole = await tell('invitation', 'Wren and Otis, Saturday, September 18 at half past four, in the orchard, reply by August 1 to wren@example.com')
  assert.match(whole.told, /^Every word you gave me is on it\./)
  const dishes = Array.from({ length: 8 }, (_, i) => `dish number ${i + 1} ${i + 5}`).join(', ')
  assert.match((await tell('menu', `Ember Row: ${dishes}`, 'one-skewer')).told, /^I left off/)
  assert.match((await tell('menu', `Ember Row: ${dishes}`)).told, /^Every word/, 'a menu with more dishes than the skewer holds is offered a list that holds them')
})
test('a page made of their own words holds all of them', async () => {
  for (const [kind, text] of [['flyer', 'a flyer for our open day at Alder & Finch, October 8, four to eight, 22 Mill Lane, free coffee, bring your dog'], ['flyer', 'Lost dog, brown, answers to Biscuit, call 555 0142'], ['invitation', 'Wedding of Ana and Luis, June 5 at 4 pm, St Mary’s Church, then dinner at the Rex. RSVP by May 1 to ana@example.com'], ['invitation', 'A celebration of life for Joe Park, March 4 at 2 pm, Grace Chapel, no flowers please'],
    ['business-card', 'Ana Ruiz, photographer, 555 0142, ana@example.com, River North'], ['menu', 'Casa Lupe: birria tacos 14, elote 6, ceviche 16'], ['post', 'We are open late on Fridays from May 2. Come by!'], ['card', 'Congratulations Leo on graduating. We are so proud of you. Love from Aunt May'], ['invitation', 'Quarterly planning day for the design team, January 14, Room 4']]) {
    for (const look of ['big-words', 'quiet-frame']) { const { made, told, on } = await tell(kind, text, look); assert.deepEqual(made.left, [], `${look}: ${on}`); assert.doesNotMatch(told, /left off/) }
  }
})
test('a finished post or story says what they typed, and only one whose picture is about it', async () => {
  const shown = (text, kind = 'post') => startersFit(kind, text).names
  for (const [text, name] of [['Six cinnamon buns for $18. Order by Friday noon. Crumb Lane Bakery', 'bunday'], ['Our ramen shop opens June 4 at 22 Tannery Row', 'first-bowls'], ['Maya graduated! Four years, two jobs, one degree.', 'did-the-thing'], ['Pistachio ice cream is back from June 26', 'pistachio-bar'], ['Happy birthday Leo', 'long-lunch'], ['Do small things with great love', 'a-lot'], ['We are hiring', 'a-lot']]) for (const kind of ['post', 'story']) {
    assert.ok(shown(text, kind).includes(name), `${kind}: ${text}`)
    const { said } = startersFit(kind, text), design = await loadStarter(name), one = wordStarter(design, kind, said), words = (starter) => starter.pages.map(({ notes }) => notes.map((note) => note.text).filter(Boolean))
    assert.deepEqual([one.filled, one.left, one.added], [true, [], []], text)
    // every word of theirs is on every page, and none of the example's
    for (const page of words(one.starter)) {
      const now = ` ${page.join(' ').toLowerCase().replace(/[^\p{L}\p{N}$]+/gu, ' ')} `
      for (const word of text.toLowerCase().match(/[\p{L}\p{N}$]+/gu)) assert.ok(now.includes(` ${word} `), `${name}: ${word} in ${now}`)
      for (const old of words(design).flat()) assert.ok(!page.includes(old), `${name}: ${old}`)
    }
    assert.ok(pagedPlans(one.starter, { first: one.page }).plans.every((plan) => validatePlan(structuredClone(plan)).valid))
  }
  for (const text of ['We are open late on Fridays from May 2. Come by!', 'Mango gelato is here', 'Our choir is looking for tenors']) for (const name of ['bunday', 'first-bowls', 'did-the-thing', 'pistachio-bar', 'long-lunch']) assert.ok(!shown(text).includes(name), `${name}: ${text}`)
  for (const text of ['In loving memory of Ruth', 'We are open late on Fridays', 'Sale 20% off everything', 'Keep going. Email hello@rosies.com']) assert.ok(!shown(text).includes('a-lot'), text)
  // a headline is set by code in a size its box holds, not left for the canvas to shrink
  for (const [name, text] of [['first-bowls', 'Our ramen shop opens at last in the old post office'], ['did-the-thing', 'Congratulations class of 2027'], ['long-lunch', 'Grandma turns 80, lunch Sunday at our place']]) for (const { shape, notes } of wordStarter(await loadStarter(name), 'post', startersFit('post', text).said).starter.pages) {
    const { width, height, style } = notes.find((note) => note.text), lines = Math.ceil((lineWidth(style.fontFamily, text) * style.fontSize) / (width - 16))
    assert.ok(lines * style.fontSize * style.lineHeight <= height, `${name} ${shape.id}: ${lines} lines of ${style.fontSize}`)
  }
  // a saying grows line by line, whatever its words
  for (const text of ['Do small things with great love', 'Keep going', 'We are hiring', 'We are open late on Fridays from May 2', 'Sale 20% off everything this weekend', 'Be kind, rewind, and tell your neighbors about it']) for (const { shape, notes } of wordStarter(await loadStarter('a-lot'), 'post', startersFit('post', text).said).starter.pages) {
    const lines = notes.filter((note) => note.text).sort((a, b) => a.y - b.y), sizes = lines.map((note) => note.style.fontSize)
    assert.ok(sizes.every((size, k) => !k || size > sizes[k - 1]) && sizes[0] >= 30, `${shape.id}: ${text} ${sizes}`)
    assert.ok(lines.every((note) => note.x >= 0 && note.x + note.width <= shape.width && note.y >= 0 && note.y + note.height <= shape.height + 60), `${shape.id}: ${text}`)
    // the "g" of the last line is on the page
    const last = lines.at(-1), foot = last.y + 0.978 * last.style.fontSize
    assert.ok(foot + (/[gjpqy,]/.test(last.text) ? 0.25 : 0) * last.style.fontSize <= shape.height - 25, `${shape.id}: ${text}`)
  }
})
test('a card is signed the way they signed it', async () => {
  const { on, made } = await tell('card', 'Congratulations Leo on graduating. We are so proud of you. Love from Aunt May', 'quiet-frame')
  assert.ok(/of you\.? \| Love, Aunt May$/.test(on), on)
  assert.deepEqual(made.left, [])
})
test('a day that does not add up is said, and only the date goes on', async () => {
  const { told, on } = await tell('invitation', 'Jo and Max, Friday September 18, 4 pm, Oak Barn')
  assert.match(told, /^September 18 is a Saturday, not a Friday\./)
  assert.ok(on.includes('September 18') && !/Friday|Saturday/.test(on), on)
  // May 6 or June 5, nobody but them knows: it stands as they wrote it
  assert.ok((await tell('invitation', 'Jo and Max, 5/6, Oak Barn')).on.split(' | ').includes('5/6'))
})
test('in another language none of our English stands beside their words', async () => {
  for (const [text, joined] of [['Einladung zur Hochzeit von Anna und Ben am 5. Juni, Schloss Berg', 'und Ben'], ['invitación de boda para Ana y Luis, 5 de junio, 4 pm, en la playa', 'y Luis']]) {
    const { on, told, made } = await tell('invitation', text, 'full-bloom')
    assert.ok(on.includes(joined) && !/married|joining|and /i.test(on), on)
    assert.deepEqual(made.added, [])
    assert.doesNotMatch(told, /I kept/)
  }
  assert.ok(startersFit('invitation', 'Свадьба Анны и Ивана, 5 июня', now).names.every((name) => LOOKS.includes(name)))
})
test('their words, nothing of ours left in their place, and what is missing said', async () => {
  const { said } = startersFit('invitation', 'Wren and Otis, September 18, in the orchard', now)
  const made = wordStarter(await loadStarter('reef-knot'), 'invitation', said)
  const words = made.starter.pages[0].notes.map(({ text }) => text).filter(Boolean)
  assert.ok(words.includes('Wren') && words.includes('& Otis') && words.includes('Saturday, September 18') && words.includes('The orchard'))
  assert.ok(!words.some((text) => /Nell|Boathouse|555/.test(text)))
  assert.match(toldOf(made), /^You did not say what time it starts and who to reply to, and by when, so they are not on there\./)
  // (a line of ours stays only where they said it: nobody said the knot)
  assert.doesNotMatch(toldOf(made), /I kept/)
  assert.ok(!words.some((text) => /knot/i.test(text)), words.join(' | '))
  assert.match((await tell('invitation', 'Wren and Otis are tying the knot, September 18, in the orchard', 'reef-knot')).on, /tying the knot/)
  const none = wordStarter(await loadStarter('reef-knot'), 'invitation', saidOf('', now))
  assert.equal(none.filled, false)
})
test('every design opens as real pages at their exact sizes, each part on its page, in one or two steps', async () => {
  for (const { id } of MAKE) for (const name of starterNames(id)) {
    const starter = await loadStarter(name)
    const made = wordStarter(starter, id, saidOf('Wren and Otis, September 18, in the orchard', now))
    const { plans, pages, open } = pagedPlans(made.starter, { first: made.page, prefix: 'a_', at: { x: 40, y: 60 } })
    assert.ok(plans.length <= 2, `${name}: ${plans.length}`)
    const slate = plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: true }).slate, { options: {}, nodes: [], associations: [] })
    const byId = new Map(slate.nodes.map(({ options }) => [options.id, options]))
    assert.equal(open, `a_${made.page}_page`, name)
    assert.deepEqual([byId.get(open).x ?? byId.get(open).xPos, byId.get(open).y ?? byId.get(open).yPos], [40, 60], name)
    for (const page of pages) assert.ok(byId.get(page).page?.w > 0 && byId.get(page).pageName, `${name} ${page}`)
    for (const [key, options] of byId) if (!pages.includes(key)) {
      assert.ok(pages.includes(options.pageId), `${name} ${key} is on a page`)
      assert.equal(options.groupId ?? null, null)
    }
  }
})

test('the looks made of their own words are our own drawings, and credited', async () => {
  const { looks } = JSON.parse(readFileSync(new URL('../web/app/imports/api/common/library-designs/CREDITS.json', import.meta.url)))
  assert.deepEqual(Object.keys(looks.drawings).sort(), [...LOOK_NAMES].sort())
  for (const kind of ['invitation', 'menu', 'card', 'business-card', 'post']) for (const { notes } of (await loadStarter('big-words')).example(kind).pages) for (const { fontFamily } of notes.map((note) => note.style ?? note)) if (fontFamily) assert.ok(looks.fonts.includes(fontFamily), fontFamily)
})
test('what is asked of guests is what they said, never a line of ours', async () => {
  const swim = await tell('invitation', 'birthday party for Max, turning 6, April 3 at 2, 14 Oak St, bring a swimsuit', 'toasted')
  assert.match(swim.on, /^Max \| is 6\. \| Bring a swimsuit\. \|/)
  const dinner = await tell('invitation', 'Birthday dinner for Lou, October 3 at 7 pm, 14 Quince Lane, no gifts', 'toasted')
  assert.match(dinner.on, /^Lou \| Birthday dinner \| No gifts \|/)
  const bare = await tell('invitation', 'birthday party for Ana, turning 9, April 3 at 2, our house', 'toasted')
  for (const { on, told } of [swim, dinner, bare]) assert.doesNotMatch(on + told, /marshmallow|guests should know/i)
  const long = await tell('invitation', 'birthday party for Max, turning 6, April 3 at 2, 14 Oak St, bring a swimsuit and a towel for the pool, park on the street behind the house', 'toasted')
  assert.match(long.told, /^I left off “bring a swimsuit and a towel for the pool” and “park on the street behind the house”/, 'more than its line holds is named')
})
test('a couple is only two names: a Nikkah or a Union of two people is what they called it', async () => {
  for (const text of ['invitation to the Nikkah of Yusuf and Mariam, 27 February 2027, 2pm, Al-Noor Center', 'invitation to the Union of Yusuf and Mariam, 27 February 2027, 2pm, Al-Noor Center']) {
    const { made, on } = await tell('invitation', text)
    assert.match(on, /(?:Nikkah|Union)\s+of\s+Yusuf\s+and\s+Mariam/)
    assert.deepEqual(made.added, [])
  }
})
test('the reply is true: a place that is printed was found, and a dropped weekday is not "every word"', async () => {
  for (const [kind, text] of [['flyer', 'garage sale this saturday 8am to 2pm 1420 Maple Ave rain or shine'], ['invitation', 'Bday party for the twins, Feb 20 at 3, Riverside Park shelter #2, rsvp to Mom 555-0177'], ['flyer', "We're hiring! Two dishwashers, $18/hr, apply at Rosie's Diner, 200 Main St"]]) assert.doesNotMatch((await tell(kind, text)).told, /where/, text)
  const off = await tell('invitation', 'housewarming sat 2 may from 18h30, 3 rue des Lilas, Lyon, code 24B7')
  assert.match(off.told, /^May 2 is a Sunday, not a Saturday\. Every other word you gave me is on it\./)
  assert.doesNotMatch((await tell('invitation', 'team offsite invite, March 3-4 Austin, flights by Feb 10')).told, /“4”/)
  assert.match((await tell('invitation', 'Launch party for Project Falcon v2.0, Friday 29 January, 16:30 CET, rooftop')).told, /^Every word you gave me is on it\./)
})
test('a street and its town stand together, whatever is said before them', async () => {
  for (const [text, place, title] of [
    ['flyer: yard sale at 1420 Maple Ave, Minneapolis, MN 55407, Saturday 9am', '1420 Maple Ave Minneapolis, MN 55407', /^Yard sale /], ['flyer yard sale at 1420 Maple Ave, San Diego, Saturday 9am', '1420 Maple Ave San Diego', /^Yard sale /],
    ['flyer yoga studio first class free Mon Wed Fri 6am 12 Rue de Rivoli, 75001 Paris', '12 Rue de Rivoli 75001 Paris', /^Yoga studio first class free \| Mon Wed Fri \| 6am /],
    ['flyer: drop your coats at 14 High Street, Leeds LS1 4AB by May 5', '14 High Street Leeds LS1 4AB', /By May 5/], ['flyer: concert at 14 Oak St, Ana Ruiz Trio, Saturday 5pm', '14 Oak St', /Ana Ruiz Trio \|/],
  ]) { const on = (await tell('flyer', text)).on.replace(/\s*\n\s*/g, ' '); assert.ok(on.split(' | ').includes(place), `${text}: ${on}`); assert.match(on, title) }
  assert.match((await tell('flyer', 'flyer: bring your old books to 14 High Street, Leeds LS1 4AB, Saturday')).on.replace(/\s+/g, ' '), /^Bring your old books to 14 High Street, Leeds LS1 4AB \| Saturday/)
})
test('two days with hours of their own stand together, never one of them in the headline', async () => {
  const on = async (text, kind = 'flyer') => (await tell(kind, text)).on.replace(/\s+/g, ' ')
  assert.match(await on('flyer: moving sale Sat 9-1, Sun 10-12, 77 Pine St, Apt 2, Reno, NV'), /^Moving sale \| Sat 9-1 Sun 10-12 \| 77 Pine St, Apt 2 Reno, NV$/)
  assert.match(await on('flyer: storytime Tuesdays 10am, Thursdays 4pm, City Library'), /^Storytime \| Tuesdays 10am Thursdays 4pm \| City Library$/)
  assert.match(await on('flyer: practice moved to Sat 9-1, Sun 10-12'), /^Practice moved to Sat 9-1, Sun 10-12$/)
  assert.match(await on('save the date: Mia & Jon, June 5 2027, Lisbon, Portugal', 'invitation'), /Lisbon, Portugal/)
})
test('a number that may be a day or an hour stays in one line with the day, as they wrote it', async () => {
  const on = async (text) => (await tell('flyer', text)).on.replace(/\s+/g, ' ')
  assert.match(await on('flyer: hike May 6, 7, 8 am, Mill Park'), /^Hike \| May 6, 7, 8 am \| Mill Park$/)
  assert.match(await on('flyer: camp June 5, 6, 7 hours a day'), /June 5, 6(?: \||$)/)
  assert.match(await on('flyer: hike June 5, 7 miles'), /7 miles/)
})

test('a price at the end of a line and who comes before what are read as before, in a short message and a long one', () => {
  const dishes = [['Lentil soup ... 6.50', 'Lentil soup', '6.50'], ['- Tomato tart: 9', 'Tomato tart', '9'], ['• Tea – 3 / 4', 'Tea', '3 / 4'], ['Flat white  $4.50', 'Flat white', '$4.50']]
  const menu = saidOf(`Menu\n${dishes.map(([line]) => line).join('\n')}`, now, 'menu').parts
  for (const [line, name, price] of dishes) assert.ok(JSON.stringify(menu).includes(name) && JSON.stringify(menu).includes(price), `${line}: ${JSON.stringify(menu)}`)
  const { title, names } = saidOf('WHO: the Lees\nWHAT: Housewarming\nWHEN: May 2', now, 'invitation').parts
  assert.match(JSON.stringify([title, names]), /Housewarming/)
  for (const kind of ['menu', 'invitation', 'flyer']) for (const start of ['', 'Soup', 'who:€e9.', 'Soup 5']) for (const sign of [' ', '\t', '\n', '\n ', '.', '. ', '-', ' - ', ';']) for (const end of ['', ' a', ' zq', '12345 5']) for (const long of [1200, 4000, 20000]) {
    const words = `${start}${sign.repeat(long)}`.slice(0, long - end.length) + end, began = performance.now()
    saidOf(words, now, kind)
    const took = performance.now() - began
    assert.ok(took < 400, `${kind}, ${long}, ${JSON.stringify(words.slice(0, 24))}: ${Math.round(took)} ms`)
  }
})
test('ways to reach somebody stand in one row as before, however many there are', () => {
  for (const [row, all] of [['call 555-0142 or ana@hill.org', ['555-0142', 'ana@hill.org']], ['Phone: 555-0142, email ana@hill.org and hill.org', ['555-0142', 'ana@hill.org', 'hill.org']]]) {
    const { reply } = saidOf(`Bake sale, Saturday May 2, 2 pm, Hill School, ${row}`, now, 'flyer').parts
    for (const one of all) assert.ok(String(reply).includes(one), `${row}: ${reply}`)
  }
  const quick = (kind, words) => {
    const began = performance.now()
    saidOf(words, now, kind)
    const took = performance.now() - began
    assert.ok(took < 400, `${kind}, ${words.length}, ${JSON.stringify(words.slice(0, 40))}: ${Math.round(took)} ms`)
  }
  const WAYS = [['ana@hill.org'], ['hillschool.org'], ['555-014-2368'], ['ana@hill.org', '555-014-2368', 'hillschool.org']]
  for (const kind of ['flyer', 'business-card', 'menu']) for (const ways of WAYS) for (const join of [' and ', ' or ', ', ', ' / ', ' ', ' and email ', ', or ', ' website ']) for (const many of [5, 20, 28, 60, 400]) for (const end of ['', ' zq', ' and']) {
    const row = Array.from({ length: many }, (_, i) => ways[i % ways.length]).join(join), words = `${join.trim()} ${row}`.slice(0, 1200 - end.length) + end
    quick(kind, words)
  }
  for (const kind of ['flyer', 'business-card', 'menu']) for (const before of ['website ', 'web ', 'email: ', 'or ', 'insta ']) for (const many of [5, 20, 28, 60, 400]) for (const end of ['ana@hill.org zq', 'zq ana@hill.org']) quick(kind, `${before.repeat(many).slice(0, 1180)}${end}`)
})
