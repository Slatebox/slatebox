// The last look at a page from a template (web/app/server/design/ready/held.mjs): what is put right by code, what a finished page
// still owes, and a page that owes something is never shown: the run says so, nobody pays, and the request goes the usual way.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { meterWorld } from './fixtures/meter-world.mjs'
import { checkAnswer, isCheck } from './fixtures/design-ready/check.mjs'
import { chargeProviderCall, holdCharges, installMeter, runAIAction, settleCharges } from '../web/app/server/metering/context.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { createRunStore } from '../web/app/server/design/run-store.mjs'
import { createDesignRuns } from '../web/app/server/design/runs.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { servedBy } from '../web/app/server/design/ready/make.mjs'
import { heldTo, owedOn, unreadable } from '../web/app/server/design/ready/held.mjs'
import { onlyBig, wantsBig } from '../web/app/server/design/ready/choose.mjs'
import { complete } from '../web/app/server/design/ready/complete.mjs'
import { kindById } from '../web/app/server/design/ready/kinds.mjs'
import { costsAll, onePrice, setNameIn } from '../web/app/server/design/ready/one-price.mjs'
import { placedIn } from '../web/app/server/design/ready/guard.mjs'
import { sizeAsked } from '../web/app/imports/api/common/design/request.mjs'
import { matchOf } from '../web/app/server/design/things/match.mjs'
import { turnedRound } from '../web/app/server/design/facts.mjs'
import { readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { IN_USE } from '../web/app/server/design/ready/in-use.mjs'

await loadContent()
const NOW = new Date('2026-12-26T12:00:00Z'), BOARD = { _id: 'b1', revision: 1, nodes: [] }
const design = (words) => designContext(readyAsk(words, { open: true }), words, BOARD, NOW)
const held = (words, content, family, lang = 'en') => heldTo(content, family, { design: { words }, lang })

test('two dishes to choose from are one course, in their words', () => {
  const names = (words, items) => held(words, { sections: [{ name: 'Lunch', items: items.map((one) => (typeof one === 'string' ? { name: one } : one)) }] }, 'list').sections[0].items.map(({ name }) => name)
  assert.deepEqual(names('sopa de fideos o gazpacho, trucha o albóndigas, 11 euros', ['Sopa de fideos', 'Gazpacho', 'Trucha', 'Albóndigas']), ['Sopa de fideos o gazpacho', 'Trucha o albóndigas'])
  assert.deepEqual(names('tomato soup or green salad, then lasagna', ['Tomato soup', 'Green salad', 'Lasagna']), ['Tomato soup or green salad', 'Lasagna'])
  // two prices are two dishes, and what is not said to be a choice is none
  assert.deepEqual(names('soup 4 or salad 5', [{ name: 'Soup', price: '4' }, { name: 'Salad', price: '5' }]), ['Soup', 'Salad'])
  assert.deepEqual(names('soup, salad, lasagna', ['Soup', 'Salad', 'Lasagna']), ['Soup', 'Salad', 'Lasagna'])
})

test('the day something ends never stands there as the day it is', () => {
  const day = (words, value, lang) => held(words, { title: 'Closed', facts: [{ value }] }, 'post', lang).facts[0].value
  assert.equal(day('the pool is closed until friday march 5', 'March 5'), 'Until March 5')
  assert.equal(day('sale through January 31', 'January 31'), 'Through January 31')
  assert.equal(day('cerrado hasta el 8 de marzo', '8 de marzo', 'es'), 'Hasta el 8 de marzo')
  assert.equal(day('geschlossen bis 9. März', '9. März', 'de'), 'Bis 9. März')
  assert.equal(day('the pool opens on friday march 5', 'March 5'), 'March 5')
  assert.equal(day('closed until friday march 5', 'Until March 5'), 'Until March 5')
})

test('a certificate is never named for a number; the number is what it is for', () => {
  const one = held('certificate for Ida Brandt, 25 years as a crossing guard', { title: 'Certificate of 25 Years', who: 'Ida Brandt' }, 'certificate')
  assert.equal(one.title, 'Certificate of Achievement')
  assert.equal(one.why, '25 Years')
  assert.equal(held('certificate of thanks for Ida Brandt', { title: 'Certificate of Thanks', who: 'Ida Brandt' }, 'certificate').title, 'Certificate of Thanks')
})

test('no question of ours under thanks or a closed door; theirs stays', () => {
  assert.equal(held('post to thank all who helped at the river cleanup', { title: 'Thank you', line: 'Were you there?' }, 'post').line, undefined)
  assert.equal(held('post for our sunrise yoga on the pier', { title: 'Sunrise yoga', line: 'Coming along?' }, 'post').line, 'Coming along?')
  assert.equal(held('lost cat. have you seen him?', { title: 'Lost cat', line: 'Have you seen him?' }, 'post').line, 'Have you seen him?')
})

test('accents a phone left off come back, never on a name or in an address, never where they typed some', () => {
  const title = (words, text, lang) => held(words, { title: text }, 'post', lang).title
  assert.equal(title('cartel, sabado paella y jamon, inscripcion en la barra', 'Sabado, jamon e inscripcion', 'es'), 'Sábado, jamón e inscripción')
  assert.equal(title('taller de Ramon Sabado el lunes', 'Taller de Ramon Sabado', 'es'), 'Taller de Ramon Sabado')
  assert.equal(title('mañana jamon', 'Jamon', 'es'), 'Jamon')
  assert.equal(title('escribe a cafe@barsol.es', 'cafe@barsol.es', 'es'), 'cafe@barsol.es')
  assert.equal(title('promocao de cafe', 'Promocao de cafe', 'pt'), 'Promoção de café')
  assert.equal(title('jamon festival', 'Jamon festival', 'en'), 'Jamon festival')
})

test('a finished page owes every number, phone, day and name they gave, and no turn of phrase', () => {
  const words = 'flyer for our plant swap, Sunday April 18 at 2 pm, 40 Alder Street. Text Noor 555-0177'
  const all = ['Plant swap', 'Sunday, April 18', '2 pm', '40 Alder Street', 'Text Noor 555-0177']
  assert.deepEqual(owedOn(all, design(words)), [])
  for (const [i, gone] of [[1, /18/], [3, /40/], [4, /555-?0177|Noor/]]) assert.match(owedOn(all.filter((_, at) => at !== i), design(words)).join(' | '), gone, all[i])
  // where it hangs is said to whoever hangs it
  // (a name never refuses a page, the reply names it: design-ready-ordinary.test.mjs)
  for (const [said, on] of [['Flyer für den Trödelmarkt am 6. Juni am Rathaus, nur Barzahlung', ['Trödelmarkt', '6. Juni', 'Rathaus']], ['flyer for dog walking, weekdays. Text 555-0177', ['Dog walking', 'Weekdays', '555-0177']], ['flyer for dog walking, weekdays, ask for Imani', ['Dog walking', 'Weekdays']], ['Flyer für den Trödelmarkt am 6. Juni, mit Musik von Lena Brandt', ['Trödelmarkt', '6. Juni']]]) assert.deepEqual(owedOn(on, design(said)), [], said)
  assert.match(owedOn(['Trödelmarkt', '6. Juni'], design('Flyer für den Trödelmarkt am 6. Juni um 10 Uhr')).join(' | '), /10/)
  assert.deepEqual(owedOn(['Boathouse', 'Canoe', '$12', 'Kayak', '$15'], design('Price list for the boathouse: canoe $12, kayak $15. It hangs in the Quayside hall')), [])
})

test('what is half on the page already is not set there once more in one piece', () => {
  const { content, left } = placedIn({ title: 'Topping out', day: 'Friday, May 7', time: '3 pm' }, 'invite', [{ said: 'may 7 from 3 pm birch road 12 in elmsford', why: 'a number of theirs' }])
  assert.equal(content.notes, undefined)
  assert.equal(left.length, 1)
})

const ASK = 'square post for instagram: the Marigold Street library is open again. 212 neighbors carried the books back in from the gym of the school, one armful each. Call 555-0181'
const SHORT = { words: { title: 'Open again', line: '', facts: [], act: '', host: 'Marigold Street library' }, thing: 'books', lang: 'en', choices: [] }
async function run(answers, words = ASK) {
  installMeter(null)
  const w = await meterWorld({}), store = createRunStore(createMemoryCollection('designRuns')), asked = []
  const runs = createDesignRuns({
    store, metered: (opts, fn) => runAIAction({ feature: 'design', kind: 'ai', ...opts }, fn), holdCharges, settleCharges, overspent: async () => false, picture: pictureOf, pixels: pixelsOf, pages: () => true, beatMs: 5, examples: async () => [],
    ask: async (step, request) => {
      const second = isCheck(request), next = second ? checkAnswer(request) : answers.shift()
      if (!second) asked.push(request)
      if (next) await chargeProviderCall({ ref: `h${asked.length}${second}`, provider: 'x', model: 'm', usage: { inputTokens: 3000, outputTokens: 900 }, costMicros: 525 }).catch(() => {})
      return next && { toolCall: { name: request.function_call.name, arguments: JSON.stringify(next) }, usage: { inputTokens: 3000, outputTokens: 900 } }
    },
  })
  const asks = design(words), served = servedBy(asks, { least: 1 }), id = 'held0000000000001'
  const { done } = await runs.start({ id, userId: 'u1', boardId: 'b1', shareId: 's1', message: words, choose: false, design: { ...asks, page: { ...served.page, x: 0, y: 0, id: asks.page.id }, label: 'post' }, config: designConfig(), routes: { idea: { own: false, price: { inPerMillion: 0.07, outPerMillion: 0.35 }, chosen: null }, draw: null, look: null }, served })
  let last = null
  const look = async () => { const now = await runs.read({ id, userId: 'u1', seen: last?.n ?? 0 }); if (now) last = { ...last, ...now } }
  const beat = setInterval(() => { look().catch(() => {}) }, 5)
  await done
  clearInterval(beat)
  await look()
  return { w, runs, id, last, asked }
}

test('a day they misspelled is not taken for half said because its hour stands on the page', () => {
  const content = placedIn({ title: 'Chess club', time: '3:15 to 4:30' }, 'event', [{ said: 'wendsday 3:15 to 4:30', why: 'a day of theirs' }])
  assert.match(JSON.stringify(content), /wendsday/i)
})
test('a page that still owes a number and a phone is never shown: the run says why, once, and nobody pays for it', async () => {
  const { w, runs, id, last, asked } = await run([SHORT, null, null])
  assert.equal(last.state, 'none')
  assert.equal(last.reason, 'unfit')
  assert.equal(last.canvas, undefined)
  assert.ok(asked.length >= 2, 'it was asked for once more first')
  assert.deepEqual([...w.stores.counters.values()].map(({ aiActions = 0 }) => aiActions).filter(Boolean), [])
  assert.equal(await runs.unfit({ id, userId: 'somebody else' }), false)
  assert.equal(await runs.unfit({ id, userId: 'u1' }), true)
  assert.equal(await runs.unfit({ id, userId: 'u1' }), false)
})

test('with every fact on it the same request is a page', async () => {
  const { last } = await run([{ ...SHORT, words: { ...SHORT.words, facts: [{ value: '212 neighbors carried the books' }], act: 'Call 555-0181' } }, null, null])
  assert.equal(last.state, 'made')
})

const served = (words) => { const one = servedBy(design(words), { least: 1 }); return one && [one.family, one.page.width > one.page.height ? 'wide' : one.page.width === one.page.height ? 'square' : 'tall'].join(' ') }

test('the size they asked for decides who makes it: a phone, a square, a certificate on its side', () => {
  for (const words of ['bus times, they have to fit on a phone screen', 'a phone wallpaper with our bus times', 'horario de autobuses, que se lea bien en el móvil', 'Fahrplan, soll aufs Handy passen']) assert.deepEqual([sizeAsked(words)?.width, sizeAsked(words)?.height], [1080, 1920], words)
  for (const words of ['flyer for phone repairs on Main Street', 'call my phone for a quote', 'poster about the phone tower']) assert.equal(sizeAsked(words), null, words)
  assert.equal(served('certificate on letter paper for Ida Brandt, 25 years as a crossing guard'), 'certificate wide')
  assert.equal(sizeAsked('certificate on letter paper for Ida Brandt').height, 1056)
  // no menu of ours is as tall as a phone: it is not offered, and the page is made the usual way
  assert.equal(served('menu that fits on a phone screen: soup 4, salad 5'), null)
})

test('a list of prices is one however it begins, and a poster that names prices is a poster', () => {
  for (const words of ['Nuestros precios: corte 18, tinte 35', 'Unsere Preise: Schnitt 18 €, Farbe 35 €']) assert.equal(readyAsk(words, { open: true })?.kindId, 'price-list', words)
  assert.notEqual(readyAsk('cartel con precios de verano, corte 18', { open: true })?.kindId, 'price-list')
  assert.equal(readyAsk('our prices went up 5 percent', { open: true }), null)
})

test('a picture of another thing with the same name is none', () => {
  const keys = (words, thing = null) => { const one = matchOf(design(words), thing); return JSON.stringify(one) }
  assert.doesNotMatch(keys('flyer for the climbing gym open day', 'dumbbell'), /dumbbell/)
  assert.match(keys('flyer for the weights room of our gym: new dumbbells', 'dumbbell'), /dumbbell/)
  assert.doesNotMatch(keys('Flyer: unser Verein hat 40 neue Mitglieder', 'hat'), /"hat"/)
  // a birthday cake belongs to a birthday, not to every bakery
  assert.doesNotMatch(keys('flyer for the opening of our bookshop', 'cake'), /cake/)
  assert.match(keys('flyer for a cake sale', 'cake'), /cake/)
})

test('letters too small to read and a page half empty are no page to give', () => {
  const page = { width: 816, height: 1056, unit: 'in' }, note = (size, more) => ({ words: true, text: 'Soup', style: { fontSize: size }, ...more }), built = (sizes, { on = page, field = null } = {}) => ({ made: { page: on }, sheets: [{ field, sheet: { notes: sizes.map((one) => (typeof one === 'number' ? note(one) : one)) } }] })
  assert.equal(unreadable(built([60, 16, 14]), { family: 'list' }), null)
  assert.match(unreadable(built([60, 16, 8]), { family: 'list' }), /letters of 8/)
  assert.match(unreadable(built([60, 16, 14]), { family: 'list', big: true }), /afar/)
  assert.equal(unreadable(built([60, 26, 24]), { family: 'list', big: true }), null)
  assert.match(unreadable(built([60, 20], { on: { width: 1080, height: 1920, unit: 'px' } }), { family: 'post' }), /letters of 20/)
  assert.equal(unreadable(built([90, 24], { on: { width: 1920, height: 1080, unit: 'px' } }), { family: 'cover' }), null)
  assert.match(unreadable(built([60, 20], { field: { w: 1, h: 0.5 } }), { family: 'event' }), /empty/)
  assert.equal(unreadable(built([60, 20], { field: { w: 1, h: 0.5 } }), { family: 'cover' }), null)
  // (a stand-in is not held to it: it is theirs to replace)
  assert.equal(unreadable(built([60, note(8, { sample: true })]), { family: 'list' }), null)
})

test('the number of a house is part of its street, and a number that changed its place is still found', () => {
  assert.deepEqual(turnedRound(['Saturday, May 8', 'from 3 pm', 'Lindenweg 12', 'Elmsford'], 'topping out, saturday may 8 from 3 pm lindenweg 12 in elmsford'), [])
  assert.ok(turnedRound(['Soup 5', 'Salad 4'], 'soup 4, salad 5').length > 0)
})

test('what they want kept off a page, and what was set aside and told, is owed by no page', () => {
  const asked = { ...design('flyer for the book swap, June 3 at 5 pm. Call Lena at 555-0142'), page: { width: 816, height: 1056 } }, on = ['Book swap', 'June 3', '5 pm']
  const owed = owedOn(on, asked)
  assert.ok(owed.some((said) => said.includes('555-0142')), 'a phone that stands nowhere is owed')
  assert.ok(!owedOn(on, asked, (list) => list.filter((said) => !said.includes('555-0142'))).some((said) => said.includes('555-0142')))
  assert.ok(!owedOn(on, asked, undefined, ['Call Lena at 555-0142']).some((said) => said.includes('555-0142')))
})

test('a plan of a week that lost an hour goes the usual way: the run says so once, nobody pays, and with every hour it is a page', async () => {
  const words = 'class schedule for Room 4: monday 8:15 math and 9:00 reading, tuesday 8:15 art', was = IN_USE.timetable
  const answer = (last) => ({ words: { host: 'Room 4', title: 'Class schedule', line: '', when: '', place: '', days: [{ day: 'Monday', more: '', items: [{ time: '8:15', name: 'Math', who: '', where: '' }, { time: last, name: 'Reading', who: '', where: '' }] }, { day: 'Tuesday', more: '', items: [{ time: '8:15', name: 'Art', who: '', where: '' }] }], notes: '', reach: '' }, thing: 'none', lang: 'en', choices: [] })
  try {
    IN_USE.timetable = true
    const { w, runs, id, last } = await run([answer(''), null, null], words)
    assert.deepEqual([last.state, last.reason, last.canvas], ['none', 'unfit', undefined])
    assert.deepEqual([...w.stores.counters.values()].map(({ aiActions = 0 }) => aiActions).filter(Boolean), [])
    assert.equal(await runs.unfit({ id, userId: 'u1' }), true)
    assert.equal(await runs.unfit({ id, userId: 'u1' }), false)
    assert.equal((await run([answer('9:00'), null, null], words)).last.state, 'made')
  } finally { IN_USE.timetable = was }
})

test('asked once more the usual way, a request goes under a name of its own, so the first answer is not given again', async () => {
  const page = await readFile(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  assert.match(page, /const askUsual=unfit=>ask\(\{\.\.\.seen,\.\.\.\(lands && \{lands:Random\.id\(\)\}\),unfit\}\)/)
  assert.equal(page.match(/res=await askUsual\(out\.unfit\)/g)?.length, 2)
  const { createArrivals } = await import('../web/app/server/exec/landing.mjs'), arrivals = createArrivals(), given = []
  const once = (name, answer) => arrivals.once({ userId: 'u1', shareId: 's1', name }, async () => { given.push(answer); return { shown: { said: answer }, p: { id: `p${given.length}`, uid: 'u1' } } })
  await once('first', 'a run'); const again = await once('first', 'the usual way'), other = await once('second', 'the usual way')
  assert.deepEqual([again.shown.said, other.shown.said, given], ['a run', 'the usual way', ['a run', 'the usual way']])
})

const { fill } = await import('../web/app/server/design/ready/lib/fill.mjs'), { BIGGER, largest } = await import('../web/app/server/design/ready/held.mjs')
const LISTS = [
  ['two long names', [['Buttermilk waffles', '$11'], ['Tea', '$3'], ['Rhubarb crumble', '$8'], ['Lemonade', '$4']]], ['prices of other lengths', [['Half a day', '$45'], ['A whole week', '$1,250']]], ['three short ones', [['Suppe', '7 €'], ['Brot', '3 €'], ['Käsekuchen', '5 €']]],
  ['one long price', [['Dog walk', '$14'], ['Bath and brush', '$60 to $95'], ['Nails', '$9']]], ['a very long price', [['Dog walk', '$14'], ['A week with us', 'from $1,150 per dog'], ['Nails', '$9']]], ['a very long name', [['Slow roasted squash with brown butter and sage', '$17'], ['Soup', '$6']]],
]
const laidOut = async (id, items, size) => { const template = (await import(`../web/app/server/design/ready/templates/list/${id}.mjs`)).default, content = { host: 'Harbor Kitchen', line: null, sections: [{ name: null, items: items.map(([text, price]) => ({ name: text, price })) }], notes: null, reach: null }; return (big, prices) => fill(template, content, { size, big, prices }) }
const LOOKS = ['bistro', 'chalk-cart', 'diner', 'services', 'set-menu'], partsOf = (made, end) => made.pages.flatMap(({ notes }) => notes).filter((note) => note.words && end.test(note.id)), sizesOf = (made, end) => partsOf(made, end).map(({ size }) => size), one = (sizes) => Math.max(...sizes) - Math.min(...sizes) < 0.6
test('a short list grows only as far as it looks better: one size of price, no name broken for it, nothing smaller than it was', async () => {
  for (const id of LOOKS) for (const size of ['letter', 'a4']) for (const [name, items] of LISTS) {
    const laid = await laidOut(id, items, size), first = laid(1), made = largest(laid), at = `${id} ${size}, ${name}`, was = new Map(partsOf(first, /_(?:name|price)$/).map((note) => [note.id, note]))
    for (const [, price] of items) assert.ok(made.pages.some(({ notes }) => notes.some((note) => String(note.text ?? '').replace(/\s+/g, ' ').includes(price))), `${at}: ${price}`)
    for (const note of partsOf(made, /_(?:name|price)$/)) {
      assert.ok(note.size >= was.get(note.id).size - 0.6, `${at}: ${note.text} ${was.get(note.id).size} -> ${note.size}`)
      assert.ok((note.rows?.length ?? 1) <= (was.get(note.id).rows?.length ?? 1), `${at}: ${note.text} is broken`)
    }
    assert.ok(one(sizesOf(made, /_name$/)), `${at}: names of ${sizesOf(made, /_name$/)}`)
    // (a price that has no room at the list's own size either is the only one that may be smaller)
    const prices = sizesOf(made, /_price$/); if (prices.length && one(sizesOf(first, /_price$/))) assert.ok(one(prices), `${at}: prices of ${prices}`)
  }
})
test('what a dish of a set menu costs is read as easily as its name, and stands clear of it', async () => {
  const food = ['Beet salad', 'Leek soup', 'Trout toast', 'Roast chicken', 'Mushroom risotto', 'Short rib', 'Sea bass', 'Apple tart', 'Chocolate mousse', 'Cheese plate', 'Lemon sorbet', 'Espresso', 'Mint tea', 'Sparkling water']
  const { default: template } = await import('../web/app/server/design/ready/templates/list/set-menu.mjs')
  for (const size of ['letter', 'a4']) for (const many of [2, 4, 5, 8, 14]) for (const more of [null, 'thyme, new potatoes']) for (const pair of Object.keys(template.pairs)) {
    const content = { host: 'Harbor Kitchen', line: null, sections: [{ name: 'Supper', items: food.slice(0, many).map((name, i) => ({ name, price: `$${i + 7}`, more })) }], notes: null, reach: null }
    const laid = (big, prices) => fill(template, content, { size, pair, big, prices }), made = many <= 10 ? largest(laid) : laid(1), at = `${size} ${pair} ${many} ${more ?? ''}`
    const names = partsOf(made, /_name$/), prices = partsOf(made, /_price$/)
    assert.deepEqual([made.pages.length, Boolean(made.pages[0].over), prices.length], [1, false, many], at)
    for (const [i, price] of prices.entries()) {
      assert.ok(price.size >= names[i].size * 0.6, `${at}: ${price.size} of ${names[i].size}`)
      const under = price.ink.y - (names[i].ink.y + names[i].ink.h), beside = price.ink.x - (names[i].ink.x + names[i].ink.w)
      assert.ok(under >= price.size * 0.2 || beside >= price.size, `${at}: ${under} under it, ${beside} beside it`)
    }
    assert.ok(Math.max(...sizesOf(made, /^host$/)) >= Math.max(...sizesOf(made, /_name$/)) * 1.25, at)
  }
})
test('a heading stands nearer to its own dishes than to those over it, and no dish fills its line from end to end', async () => {
  for (const id of ['bistro', 'diner', 'set-menu']) for (const size of ['letter', 'a4']) for (const dishes of [['Lentil soup or salad', 'Roast chicken or grilled hake', 'Dessert and coffee'], ['Soup', 'Stew', 'Pie']]) {
    const template = (await import(`../web/app/server/design/ready/templates/list/${id}.mjs`)).default, content = { host: 'Harbor Kitchen', line: '$16', sections: dishes.map((name, i) => ({ name: ['First', 'Second', 'Dessert'][i], items: [{ name }] })), notes: null, reach: null }
    const made = largest((big, prices) => fill(template, content, { size, big, prices })), heads = partsOf(made, /^(?:section|s)\d+$/), names = partsOf(made, /_name$/)
    assert.equal(heads.length, 3, id)
    for (const i of [1, 2]) {
      const over = heads[i].ink.y - names[i - 1].ink.y - names[i - 1].ink.h, under = names[i].ink.y - heads[i].ink.y - heads[i].ink.h
      assert.ok(over >= under * 1.4, `${id} ${size}, ${dishes[i]}: ${over} over it, ${under} under it`)
    }
    for (const name of names) assert.ok(name.ink.w <= (id === 'bistro' ? name.w * 0.9 : made.page.width * 0.8), `${id} ${size}: ${name.text}`)
  }
})
test('who asks for large letters gets them: near the largest there is room for', async () => {
  for (const id of LOOKS) for (const size of ['letter', 'a4']) for (const [name, items] of LISTS) {
    const laid = await laidOut(id, items, size), made = largest(laid, { asked: true }), fits = [1.9, 1.7, 1.5, 1.35, 1.2, 1].map((big) => laid(big)).find(({ pages }) => !pages.some(({ over, notes }) => over || notes.some(({ squeezed, id: own, rows }) => squeezed || (/_price$/.test(own) && rows?.length > 1)))) ?? laid(1)
    assert.ok(Math.max(...sizesOf(made, /_name$/)) >= Math.max(...sizesOf(fits, /_name$/)) * 0.74, `${id} ${size}, ${name}: ${sizesOf(fits, /_name$/)} -> ${sizesOf(made, /_name$/)}`)
  }
})
test('a list asked for in large letters has larger dishes than the same list without that wish, in every look', async () => {
  for (const id of LOOKS) for (const size of ['letter', 'a4']) for (const items of [[['Leek pie', '9 €'], ['Barley soup', '6 €'], ['Plum cake', '5 €']], [['Leek pie', '$9'], ['Barley soup', '$6'], ['Plum cake', '$5'], ['Trout toast', '$12'], ['Beet salad', '$8'], ['Mint tea', '$3']]]) {
    const template = (await import(`../web/app/server/design/ready/templates/list/${id}.mjs`)).default, content = { host: 'Harbor Kitchen', line: null, sections: [{ name: null, items: items.map(([name, price]) => ({ name, price })) }], notes: null, reach: null }
    const usual = largest((big, prices) => fill(template, content, { size, big, prices }), { list: true }), asked = largest((big, prices) => fill(template, content, { size, big, prices, large: true }), { asked: true, list: true }), at = `${id} ${size} ${items.length}`
    const [before, after] = [usual, asked].map((made) => Math.min(...sizesOf(made, /_name$/)))
    assert.ok(after >= before * 1.08, `${at}: ${before} -> ${after}`)
    assert.deepEqual([asked.pages.length, Boolean(asked.pages[0].over)], [1, false], at)
    // (one size for all of them, and the name of the place over them stays the largest)
    assert.ok(Math.max(...sizesOf(asked, /_name$/)) - after < 0.6 && Math.max(...sizesOf(asked, /^host$/)) > after * 1.1, at)
  }
})
test('large letters asked for in a sentence of its own are heard, in five languages', () => {
  for (const words of ['menu for Harbor Kitchen: Chowder $9. The letters should be big, my guests are old', 'menu for Harbor Kitchen: Chowder $9. Text very large please', 'Speisekarte für den Hafen: Suppe 6 €. Die Schrift muss groß sein', 'Speisekarte für den Hafen: Suppe 6 €. Buchstaben sehr groß, bitte', 'menú para el puerto: Sopa 6 €. La letra grande, por favor', 'cardápio para o porto: Sopa 6 €. As letras bem grandes', 'menu pour le port : Soupe 6 €. Écris en gros, merci']) assert.equal(wantsBig(design(words)), true, words)
  for (const words of ['menu for Harbor Kitchen: Chowder $9. The text is by my son', 'price list for Harbor Prints: Text large $20, Text small $8', 'Speisekarte für den Hafen: Suppe groß 6 €, Suppe klein 4 €', 'menú para el puerto: Sopa grande 6 €', 'menu pour le port : Grande soupe 6 €']) assert.equal(wantsBig(design(words)), false, words)
})
test('the line with the one price costs the dishes nothing: they are at least as large as without it, in every look', async () => {
  for (const id of LOOKS) for (const size of ['letter', 'a4']) for (const dishes of [['Lentil soup or salad', 'Roast chicken or grilled hake', 'Dessert and coffee'], ['Leek soup', 'Trout', 'Plum cake']]) {
    const template = (await import(`../web/app/server/design/ready/templates/list/${id}.mjs`)).default, content = { host: 'Elm Tavern', line: null, sections: dishes.map((name, i) => ({ name: ['First', 'Second', 'Dessert'][i], items: [{ name }] })), notes: null, reach: null }
    const made = (more) => largest((big, prices) => fill(template, { ...content, ...more }, { size, big, prices }), { list: true, oneprice: more.oneprice === true }), [without, plainLine, set] = [made({}), made({ line: '$16' }), made({ line: 'Lunch menu · $16', oneprice: true })], at = `${id} ${size}, ${dishes[1]}`
    const dish = (one) => Math.min(...sizesOf(one, /_name$/))
    assert.ok(dish(set) >= dish(without) * 0.99 && dish(set) >= dish(plainLine) * 0.99, `${at}: ${dish(without)} without a line, ${dish(plainLine)} with a plain one, ${dish(set)} with the price`)
    assert.ok(Math.max(...sizesOf(set, /^line$/)) >= dish(set) * 0.98, at)
  }
})
test('a picture keeps clear of the name over it: half a small letter at the least, for names of one line and of two', async () => {
  const { opsOf } = await import('../web/app/server/design/ready/lib/check.mjs'), { default: template } = await import('../web/app/server/design/ready/templates/list/bistro.mjs')
  const food = [['Leek pie', '$9'], ['Barley soup', '$6'], ['Plum cake', '$5'], ['Trout toast', '$12'], ['Beet salad', '$8'], ['Mint tea', '$3'], ['Rye bread', '$2'], ['Cider', '$4']].map(([name, price]) => ({ name, price }))
  for (const host of ['Elm Tavern', 'Harbor Kitchen and Bakery']) for (const many of [3, 6, 8]) for (const large of [false, true]) for (const line of [null, 'Open until ten']) {
    const made = largest((big, prices) => fill(template, { host, line, sections: [{ name: null, items: food.slice(0, many) }], notes: null, reach: null }, { size: 'letter', big, prices, large }), { asked: large, list: true }), { notes } = made.pages[0], at = `${host}, ${many}, large ${large}, ${line}`
    const over = notes.filter((note) => note.words && ['host', 'line'].includes(note.id)), end = Math.max(...over.map(({ ink }) => ink.y + ink.h)), last = over.find(({ ink }) => ink.y + ink.h === end)
    const png = await (await pictureOf(opsOf(notes, made.page), made.page))({ width: Math.round(made.page.width), hide: notes.filter((note) => note.words).map(({ id }) => id) }), { data, width } = await pixelsOf(png), scale = width / made.page.width
    const row = (y) => data.subarray(y * width * 3, (y + 1) * width * 3), ground = [...row(4).subarray(0, 3)], differs = (y) => { const one = row(y); for (let x = 0; x < one.length; x += 3) if (Math.abs(one[x] - ground[0]) + Math.abs(one[x + 1] - ground[1]) + Math.abs(one[x + 2] - ground[2]) > 24) return true; return false }
    let y = 4; while (!differs(y)) y += 1
    assert.ok(y / scale - end >= last.size * 0.25, `${at}: ${Math.round(y / scale - end)} between them, letters of ${last.size}`)
  }
})
test('only the price of all of it stands large under the name: what something beside the menu costs does not', () => {
  for (const text of ['13 €', '$16 per person', '16 € p. P.', 'Menú del día · 13 €', 'Set lunch $18', '3 courses $24', '$32 per person, coffee included', 'nur 12 €', 'por persona 15 €']) assert.equal(onePrice(text), true, text)
  for (const text of ['Cover charge $5', 'Glass of cider $6', 'Kids plate $7', 'Happy hour ale $4', 'Card from $10', 'Terraza 1 €', 'Pan 1 €', 'Brot 2 €', '2 courses $14, 3 courses $18', '$15 to $20', 'Refill $1', 'Open at 6', 'Delivery $3']) assert.equal(onePrice(text), false, text)
  const page = (words, content) => { const { line, notes, oneprice } = complete({ host: 'Alder House', sections: [{ name: null, items: [{ name: 'Leek pie' }, { name: 'Trout' }] }], ...content }, { design: design(words), kind: kindById('menu'), family: 'list', lang: 'en', now: new Date('2026-12-30T12:00:00Z') }); return [line ?? null, notes ?? null, oneprice] }
  assert.deepEqual(page('menu for Alder House: leek pie, trout. Cover charge $5', { notes: 'Cover charge $5' }), [null, 'Cover charge $5', false])
  assert.deepEqual(page('set lunch menu for Alder House: leek pie, trout. Cover charge $5', { notes: 'Cover charge $5' }), ['Set lunch', 'Cover charge $5', false])
  assert.deepEqual(page('set lunch menu for Alder House: leek pie, trout. Cover charge $5', { line: 'Cover charge $5' }), ['Set lunch', 'Cover charge $5', false])
  assert.deepEqual(page('set lunch menu for Alder House: leek pie, trout, $17. Cover charge $5', { line: '$17', notes: 'Cover charge $5' }), ['Set lunch · $17', 'Cover charge $5', true])
  assert.deepEqual(page('menu for Alder House: leek pie, trout, $17', { line: '$17' }), ['$17', null, true])
})
test('a menu is called a set menu or a lunch menu only where they ask for one', () => {
  for (const [words, name] of [['set lunch for Alder House: leek pie', 'set lunch'], ['Hi there, please make a lunch menu for Alder House: leek pie', 'lunch menu'], ['Menú del día para la Casa Aliso: trucha', 'Menú del día'], ['Speisekarte für unser Mittagsmenü: Forelle', 'Mittagsmenü'], ['Carte pour notre menu du jour : truite', 'menu du jour']]) assert.equal(setNameIn(words), name, words)
  for (const words of ['menu for Alder House: leek pie', 'menu for Alder House, no set menu: leek pie', 'This is not a set menu. Leek pie', 'menu for Alder House that hangs next to the lunch menu: leek pie', 'menu for Alder House: leek pie. The lunch menu is printed already', 'Speisekarte für Haus Erle, kein Tagesmenü: Forelle', 'carta para la Casa Aliso junto al menú del día: trucha']) assert.equal(setNameIn(words), null, words)
})
test('the price of a set menu stays under its name when something further on has a price too', () => {
  const words = 'set lunch for Alder House: leek pie, trout, plum cake, $17. Bread $2'
  assert.equal(costsAll('$17', words), true)
  for (const [line, said] of [['$2', words], ['$17', 'menu for Alder House: leek pie, trout, plum cake $17. Bread $2'], ['$17', 'set lunch for Alder House: leek pie $6, trout $17']]) assert.equal(costsAll(line, said), false, said)
})
// (known, for later: nothing by rule tells the price of an extra from that of the whole when an agent puts it on the line)
test('the price of an extra, put on the line by the agent, is not taken for that of the menu', { todo: 'known since 2026-12-30' }, () => {
  assert.equal(costsAll('$4', 'set lunch for Alder House: leek pie, trout, plum cake, extra bread $4'), false)
  for (const text of ['$6 each course', 'un plato 9 €', 'per course $6']) assert.equal(onePrice(text), false, text)
})
test('who asks for large letters never gets smaller ones than without asking, nor dishes larger than the name of the place', async () => {
  const rows = (...names) => names.map((name, i) => ({ name, price: `$${i + 4}` })), CONTENT = {
    'details and a line': { line: 'Open until nine', sections: [{ name: null, items: rows('Latte', 'Mocha', 'Chai', 'Cocoa', 'Matcha', 'Iced tea').map((one) => ({ ...one, more: 'with almond milk' })) }] },
    'three courses': { line: 'Open until nine', sections: [{ name: 'Starters', items: rows('Pea soup', 'Rye toast') }, { name: 'Mains', items: rows('Pike', 'Roast hen') }, { name: 'Dessert', items: rows('Pear tart') }] },
    'fourteen in courses': { line: null, sections: [{ name: 'Starters', items: rows('Pea soup', 'Rye toast', 'Pickles', 'Beet salad', 'Leek pie') }, { name: 'Mains', items: rows('Pike', 'Roast hen', 'Short rib', 'Dumplings', 'Trout') }, { name: 'Dessert', items: rows('Pear tart', 'Flan', 'Sorbet', 'Cheese') }] },
    'one long name': { line: 'Open until nine', sections: [{ name: null, items: rows('Slow roasted lamb with white beans and rosemary', 'Soup', 'Tea') }] },
  }
  for (const id of LOOKS) for (const size of ['letter', 'a4']) for (const [name, more] of Object.entries(CONTENT)) {
    const template = (await import(`../web/app/server/design/ready/templates/list/${id}.mjs`)).default, laid = (large) => (big, prices) => fill(template, { host: 'Alder House', notes: null, reach: null, ...more }, { size, big, prices, large }), least = (made, end = /_name$/) => Math.min(...sizesOf(made, end))
    const usual = largest(laid(false), { list: true }), asked = largest(laid(true), { asked: true, list: true, usual: laid(false) }), at = `${id} ${size}, ${name}`
    // (and near the largest there is room for as the list stands without the wish)
    const room = BIGGER.map((big) => laid(false)(big)).find(({ pages }) => !pages.some(({ over, notes }) => over || notes.some(({ squeezed, id: own, rows }) => squeezed || (/_price$/.test(own) && rows?.length > 1))))
    assert.ok(least(asked) >= least(usual) * 0.98, `${at}: ${least(usual)} without asking, ${least(asked)} asked for`)
    assert.ok(least(asked) >= least(room) * 0.9, `${at}: room for ${least(room)}, ${least(asked)} made`)
    assert.ok(least(asked, /^host$/) > Math.max(...sizesOf(asked, /_name$/)), `${at}: the name of the place is the largest`)
    if (name !== 'one long name') assert.ok(asked.pages.every(({ notes }) => notes.every((note) => !/_name$/.test(note.id) || (note.rows?.length ?? 1) < 2)), `${at}: no short name is broken`)
  }
})
test('a list whose words change stays as large as it is, when there is room', async () => {
  const items = ['Pea soup', 'Rye toast', 'Pike', 'Pear tart'].map((name, i) => ({ name, price: `$${i + 5}` }))
  for (const id of LOOKS) {
    const template = (await import(`../web/app/server/design/ready/templates/list/${id}.mjs`)).default, laid = (big, prices) => fill(template, { host: 'Alder House', line: null, sections: [{ name: null, items }], notes: null, reach: null }, { size: 'letter', big, prices }), free = Math.min(...sizesOf(largest(laid, { list: true }), /_name$/)), was = sizesOf(laid(1.2), /_name$/)
    assert.ok(free > was[0] * 1.1, `${id}: ${was[0]} and ${free}`)
    assert.deepEqual(sizesOf(largest(laid, { list: true, was }), /_name$/), was, id)
    // (another number of dishes is another list)
    assert.equal(Math.min(...sizesOf(largest(laid, { list: true, was: was.slice(1) }), /_name$/)), free, id)
  }
})
test('the dishes of an everyday menu with courses are no smaller than half their room allows, in every look', async () => {
  const courses = [['Starters', ['Pea soup', '$7'], ['Rye toast', '$9']], ['Mains', ['Pike', '$19'], ['Roast hen', '$24']], ['Dessert', ['Pear tart', '$8']]].map(([name, ...items]) => ({ name, items: items.map(([dish, price]) => ({ name: dish, price })) }))
  for (const id of LOOKS) for (const size of ['letter', 'a4']) for (const line of [null, 'Open until nine']) {
    const template = (await import(`../web/app/server/design/ready/templates/list/${id}.mjs`)).default, made = largest((big, prices) => fill(template, { host: 'Alder House', line, sections: courses, notes: null, reach: null }, { size, big, prices }), { list: true }), dish = Math.min(...sizesOf(made, /_name$/))
    assert.ok(dish >= 34, `${id} ${size} ${line}: dishes of ${dish}`)
  }
})
test('only a wish for large letters and its reason count as done: what else stands in the sentence is still named', () => {
  for (const text of ['The letters should be big, my guests are old', 'Schrift sehr groß, wir haben viele Senioren', 'Text large please']) assert.equal(onlyBig(text), true, text)
  for (const text of ['The letters should be big, no nuts in anything', 'Schrift sehr groß, montags geschlossen', 'Text large please, from $8', 'My guests are old']) assert.equal(onlyBig(text), false, text)
  // (an age or a pair of glasses in the sentence is no reason by itself: these are facts, and the reply names them)
  for (const text of ['Text large please, seniors get a second cup', 'The letters should be big, glasses can be borrowed at the bar', 'Schrift sehr groß, Senioren zahlen die Hälfte', 'La letra grande, los mayores comen gratis', 'La letra grande, mesas con vista al río', 'As letras bem grandes, idosos entram de graça', 'Gros caractères svp, les aînés mangent gratuitement', 'Prestamos libros en letra grande', 'Bücher in großer Schrift gibt es im Keller', 'Text large please, there are reading glasses here', 'Text large please, we have reading glasses', 'Text large please, only seniors', 'Text large please, for seniors', 'Text large please, no glasses', 'Text large please, reading with grandparents', 'Schrift sehr groß, wir haben Brillen', 'Schrift sehr groß, nur Senioren', 'Schrift sehr groß, Oma und Opa lesen', 'La letra grande, tenemos gafas', 'La letra grande, solo mayores', 'As letras grandes, só idosos', 'Gros caractères svp, nous avons des lunettes', 'Text large please, no seniors before noon']) assert.equal(onlyBig(text), false, text)
  for (const text of ['Make the letters big so older people can read it', 'Große Schrift bitte', 'Gros caractères s’il vous plaît', 'Large type, my father can hardly see', 'La letra grande para que la lean los mayores', 'As letras grandes, muitos hóspedes são idosos', 'Große Buchstaben, damit Opa es lesen kann']) assert.deepEqual([onlyBig(text), wantsBig(design(`menu for Harbor Kitchen: Chowder $9. ${text}`))], [true, true], text)
  for (const words of ['price list for Harbor Prints: frames, large print for old pictures', 'price list for Harbor Prints: Large print $20, for seniors $15']) assert.equal(wantsBig(design(words)), false, words)
})
test('large letters are heard in the request itself, and never in a thing on the list', () => {
  const wants = (words) => wantsBig(design(words))
  for (const words of ['price list in big letters for Harbor Kitchen: Chowder $9, Roll $4', 'menu in large print for Harbor Kitchen: Chowder $9', 'price list with large text for Harbor Kitchen: Chowder $9', 'Speisekarte in großer Schrift für den Hafen: Suppe 6 €', 'menú con letras grandes para el puerto: Sopa 6 €', 'cardápio com letras grandes para o porto: Sopa 6 €', 'menu for Harbor Kitchen: Chowder $9. Make the letters large', 'menu for Harbor Kitchen, big letters please: Chowder $9']) assert.equal(wants(words), true, words)
  for (const words of ['price list for Harbor Prints: Large print $20, Small print $8', 'price list for Harbor Prints: banner with large text $40, card $3', 'price list for Harbor Prints, banner in big letters $40, card $3', 'menu for Harbor Kitchen: Chowder $9']) assert.equal(wants(words), false, words)
})
