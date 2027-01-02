// Two things in one request: "a poster for the paddle, and on top of that a shift plan: Ann gate, Ben canoes". The page is for its readers: no word
// of the other thing on it, whatever it is and however it is joined on, and the reply names it. Before this 13 of 20 such pages held it (TEST, 2027-01-01).
import './fixtures/studio-on.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { notMadeYet } from '../web/app/imports/api/common/chat-words.mjs'
import { designContext, fitDesignPlan, pagesContext } from '../web/app/server/exec/design-draft.mjs'
import { readOwnFacts } from '../web/app/server/own-facts.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { marksSaid, takenApart, withoutIts } from '../web/app/server/design/ready/another.mjs'
import { fillTool } from '../web/app/server/design/ready/ask.mjs'
import { makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { checkAnswer } from './fixtures/design-ready/check.mjs'

const NOW = new Date('2027-01-01T12:00:00Z')
const apart = (words, entry, called = 'a plan', more = {}) => takenApart(words, [{ called, words: entry }], more)

test('the words that belong to another thing leave the page with what joined them on, in any language', () => {
  for (const [said, entry, page] of [
    ['Poster for the paddle on October 23, life vests are there, and on top of that a shift plan: Ann gate, Ben canoes', 'and on top of that a shift plan: Ann gate, Ben canoes', 'Poster for the paddle on October 23, life vests are there'],
    ['Poster for the paddle on October 23, life vests are there, and on top of that a shift plan: Ann gate, Ben canoes', 'a shift plan: Ann gate, Ben canoes', 'Poster for the paddle on October 23, life vests are there'],
    ['Flyer für den Töpferkurs, dienstags 18 Uhr, 45 Euro, und obendrein eine Kostentabelle', 'eine Kostentabelle', 'Flyer für den Töpferkurs, dienstags 18 Uhr, 45 Euro'],
    ['Convite para a formatura, 8 de agosto, sem presentes. Queria ainda um cronograma: sexta balões', 'um cronograma: sexta balões', 'Convite para a formatura, 8 de agosto, sem presentes'],
    ['First a phone tree: Ann 555-0111, Joe 555-0122, then a flyer for the school play on April 9', 'First a phone tree: Ann 555-0111, Joe 555-0122', 'a flyer for the school play on April 9'],
    ['flyer for the supper november 12 parish hall five dollars and for the kitchen who cooks what ann soup ben bread', 'and for the kitchen who cooks what ann soup ben bread', 'flyer for the supper november 12 parish hall five dollars'],
  ]) assert.deepEqual(apart(said, entry).words.replace(/^then /, '').replace(/[.]$/, ''), page, said)
})

test('an entry counts only in the very words of the request, and never empties the page', () => {
  const said = 'A flyer for the bake sale on May 8, 9 am, 12 Mill Street'
  for (const entry of ['a seating plan for the hall', '', null, 7, said, 'for the bake sale on May 8, 9 am, 12 Mill Street']) assert.deepEqual(apart(said, entry), { words: said, things: [], gone: [] }, String(entry))
  assert.deepEqual(takenApart(said, 'a plan'), { words: said, things: [], gone: [] })
  assert.deepEqual(takenApart(said, null), { words: said, things: [], gone: [] })
  // a page that is made here anyway is no other thing
  assert.equal(apart(`${said}, and a story of it`, 'and a story of it', 'a story', { made: () => true }).gone.length, 0)
  // where the agent left a word out between them, each piece that stands there goes
  assert.equal(apart(`${said}. Also a rota: Ann gate, then Ben grill`, 'a rota: Ann gate, Ben grill').words.includes('Ben'), false)
})

test('what a reader has to know is never taken off by it: food and allergies, whom to call, what a guest pays, who may come', () => {
  for (const line of ['everything contains nuts', 'tutto contiene noci', 'tudo contém nozes', 'contient des fruits à coque', 'senza glutine', 'sin gluten', 'alles enthält Nüsse', 'allergies to Ann by May 1', 'call Ann 612-555-0142', 'entry $5', 'Eintritt 5 Euro', '8 euros par personne', 'dogs welcome', 'adults only']) {
    const said = `A flyer for the bake sale on May 8 and a task board for the team, ${line}`, its = apart(said, `and a task board for the team, ${line}`)
    assert.ok(its.words.includes(line), `${line}: ${its.words}`); assert.doesNotMatch(its.words, /task board/); assert.equal(its.things.length, 1)
  }
  // a phone list of the helpers and the sums of a budget are the other thing's own
  const own = apart('A flyer for the play on May 8, adults $5, and a phone list: Ann 555-0111, Joe 555-0122', 'and a phone list: Ann 555-0111, Joe 555-0122')
  assert.doesNotMatch(own.words, /555/); assert.match(own.words, /adults \$5/)
})

test('a line the agent made of those words all the same leaves, and the rest of it stays', () => {
  const gone = ['and a shift plan: Ann gate, Ben canoes, Saturday'], rest = 'Poster for the paddle on Saturday, life vests are there'
  const { content, off } = withoutIts({ title: 'Paddle & shift plan', day: 'Saturday', line: 'Ann is at the gate', what: [{ text: 'Life vests are there, Ben canoes' }, { text: 'Ann gate' }] }, 'event', gone, rest)
  assert.equal(content.day, 'Saturday'); assert.equal(content.line ?? null, null); assert.deepEqual(content.what.map(({ text }) => text), ['Life vests are there']); assert.equal(off.length, 4); assert.ok(!/shift/i.test(content.title ?? ''))
  assert.deepEqual(withoutIts(content, 'event', [], rest).off, [])
})

const SAID = 'Poster for the moonlight paddle on October 23 at 6:30 pm, start at Mill Pond dock, life vests are there, and on top of that a shift plan: Ann gate, Ben canoes', ITS = 'and on top of that a shift plan: Ann gate, Ben canoes'
/** A page as it is made: fill and apart are what the agent answers, or null. */
async function made(said, { fill = null, alone = null, none = false, label = 'poster', aloneLate = false, ended = [] } = {}) {
  const design = pagesContext(designOf(label), said, null, NOW), served = servedBy(design, { least: 1 }), shown = [], sent = []
  let came = null
  const answer = (name, value) => ({ toolCall: { name, arguments: JSON.stringify(value) } })
  await makeReady({
    ask: async (_, request, { signal } = {}) => {
      const { name } = request.function_call
      sent.push(name)
      if (name === 'design_check') came?.()
      if (name === 'design_check') return answer(name, checkAnswer(request))
      if (name === 'design_apart' && aloneLate === 'by the check') return new Promise((resolve) => { came = () => resolve(answer(name, { another: alone })) })
      if (name === 'design_apart' && aloneLate) return new Promise((resolve) => { signal.addEventListener('abort', () => { ended.push(name); resolve({ abort: true }) }) })
      if (name === 'design_apart' && alone === 'fails') throw new Error('no answer')
      if (name === 'design_apart') return alone && answer(name, { another: alone })
      return name === 'design_fill' && fill ? answer(name, { another: [], keepOff: [], mayPrint: [], occasion: 'day', onlyToUs: [], thing: '', lang: 'en', choices: [], ...fill }) : null
    },
    picture: async () => null, pixels: async () => null, publish: async (one) => { shown.push(one) }, remember: async () => {},
  }, { design, config: designConfig(), routes: { idea: none ? { own: false, price: null, chosen: null, none: true } : { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } }, served, count: 1, now: NOW })
  const [one] = shown
  return { page: one.words.map(({ text }) => text).join('\n'), reply: [one.say, notMadeYet(one.notYet ?? design.notYet, one.lang)].filter(Boolean).join(' '), left: one.left ?? [], sent, one }
}
const WORDS = { title: 'Moonlight paddle', day: 'October 23', time: '6:30 pm', place: 'Mill Pond dock' }

test('with an agent: nothing of the other thing on the page, whatever it wrote there, and the reply names it', async () => {
  const one = await made(SAID, { fill: { another: [{ called: 'a shift plan', words: ITS }], words: { ...WORDS, what: [{ text: 'Life vests are there' }, { text: 'Shift plan: Ann gate, Ben canoes' }] } } })
  assert.doesNotMatch(one.page, /shift|Ann|Ben|canoes/i); assert.match(one.page, /Life vests are there/); assert.match(one.page, /Mill Pond dock/)
  assert.match(one.reply, /Not made yet: a shift plan/); assert.ok(!one.left.some((text) => /shift|Ann|Ben/.test(text)), 'it is named once')
  // an agent that left it out in silence and says so: it is named all the same
  const silent = await made('Flyer für den Töpferkurs, dienstags 18 Uhr, Werkstatt Lindenhof, 45 Euro, und obendrein eine Kostentabelle', { label: 'flyer', fill: { another: [{ called: 'eine Kostentabelle', words: 'und obendrein eine Kostentabelle' }], lang: 'de', onlyToUs: ['und obendrein eine Kostentabelle'], words: { title: 'Töpferkurs', day: 'dienstags', time: '18 Uhr', place: 'Werkstatt Lindenhof', price: '45 Euro' } } })
  assert.match(silent.reply, /Noch nicht gemacht: Kostentabelle/); assert.doesNotMatch(silent.page, /Kostentabelle/)
})
test('a date of the other thing alone is on no page, and a date the page has too stays', async () => {
  const choir = 'Poster for the choir concert, March 6 at 7 pm, Trinity Hall, tickets $9. I also want a letter to the singers asking who can bake by February 12', words = { title: 'Choir concert', day: 'March 6', time: '7 pm', place: 'Trinity Hall', price: 'Tickets $9' }
  const one = await made(choir, { fill: { another: [{ called: 'a letter to the singers', words: 'I also want a letter to the singers asking who can bake by February 12' }], words } })
  assert.match(one.page, /March 6/); assert.doesNotMatch(one.page, /February|\b12\b/); assert.match(one.reply, /Not made yet: a letter to the singers/)
  const run = 'Flyer: Lauftreff, jeden Montag 18 Uhr, Treffpunkt Brunnen, kostenlos. Hinterher noch wer mich vertritt: 5. Mai Jana, 12. Mai Kemal'
  const two = await made(run, { label: 'flyer', fill: { lang: 'de', another: [{ called: 'ein Vertretungsplan', words: 'Hinterher noch wer mich vertritt: 5. Mai Jana, 12. Mai Kemal' }], words: { title: 'Lauftreff', day: 'jeden Montag', time: '18 Uhr', place: 'Treffpunkt Brunnen', price: 'kostenlos' } } })
  assert.match(two.page, /Montag/); assert.doesNotMatch(two.page, /Mai|Jana|Kemal/); assert.match(two.reply, /Vertretungsplan/)
  // by rule, with the question for the other thing alone
  const ruled = await made('Poster for the spring concert on May 8 at 7 pm, Town Hall, free entry. Also track who said yes by April 20', { alone: [{ called: 'a guest list', words: 'Also track who said yes by April 20' }] })
  assert.match(ruled.page, /May 8/); assert.doesNotMatch(ruled.page, /April|20/)
  const both = await made(`${choir.replace('February 12', 'March 6')}`, { fill: { another: [{ called: 'a letter to the singers', words: 'I also want a letter to the singers asking who can bake by March 6' }], words } })
  assert.match(both.page, /March 6/)
})
test('a request for the page alone is the page it was: no field, nothing said, no call more', async () => {
  const said = 'Poster for the moonlight paddle on October 23 at 6:30 pm, start at Mill Pond dock, life vests are there', one = await made(said, { fill: { words: { ...WORDS, what: [{ text: 'Life vests are there' }] } } })
  assert.match(one.page, /Life vests are there/); assert.doesNotMatch(one.reply, /Not made yet/); assert.ok(!('notYet' in one.one)); assert.ok(!one.sent.includes('design_apart'))
  const keys = Object.keys(fillTool('event').parameters.properties)
  assert.ok(keys.indexOf('another') < keys.indexOf('words'), 'told apart before a word is written')
})
const RULE = 'Poster for the spring concert on May 8 at 7 pm, Town Hall, free entry. Also track who said yes'
test('a page by rule asks for the two fields alone, and only where they say more than it has places for', async () => {
  const one = await made(RULE, { alone: [{ called: 'a guest list', words: 'Also track who said yes' }] })
  assert.equal(one.sent.filter((name) => name === 'design_apart').length, 1); assert.doesNotMatch(one.page, /track|said yes/); assert.match(one.reply, /Not made yet: a guest list/); assert.match(one.page, /free entry/i)
  const plain = await made('Poster for the spring concert on May 8 at 7 pm', {})
  assert.ok(!plain.sent.includes('design_apart'))
})
test('with no agent at all the page keeps every word: by its form a raffle is a shift plan', async () => {
  for (const line of ['There is a raffle: first prize a mountain bike', 'We also have a dress code: all white']) {
    const one = await made(`Poster for the school fair on May 9 at noon, Lincoln gym. ${line}`, { none: true })
    assert.ok(one.page.includes(line.split(': ')[1]), one.page); assert.doesNotMatch(one.reply, /Not made yet/)
  }
})

test('a phone tree, a helper by the name of a duty and the sums of a budget stay with the other thing, also where they sound like a line for guests', () => {
  for (const [entry, off] of [
    ['and a phone tree: call Ann 612-555-0111, then call Joe 612-555-0122', /555/], ['and for the crew who to reach: call Ann 612-555-0111, text Joe 612-555-0122', /555/],
    ['and for us what it all comes to: boats $200, printing tickets $40, snacks $60', /\$|tickets/], ['and a rota: Ben gate, Ann welcome table', /Ann|welcome/],
    ['and a packing list: lids Ben, containers Ann', /Ann|Ben|containers/], ['und eine Telefonkette: Heike anrufen 0171 5550111', /0171/], ['und ein Kassenplan: Jan Tür, Lena Eintritt 5 Euro kassieren', /Lena|Euro/],
  ]) { const its = apart(`Poster for the paddle on October 23, Mill Pond ${entry}`, entry); assert.equal(its.gone.length, 1, entry); assert.doesNotMatch(its.words, off, entry) }
  // between its entries a line is the other thing's, whatever it says; what is in the food is the page's wherever it stands
  const between = apart('Poster for the paddle on October 23, Mill Pond, and a plan: Ann gate, call 612-555-0199, the soup contains nuts, Ben canoes', 'and a plan: Ann gate, call 612-555-0199, the soup contains nuts, Ben canoes').words
  assert.doesNotMatch(between, /0199|Ben/); assert.match(between, /the soup contains nuts/)
  // behind the list, and on the page as the agent wrote it
  assert.match(apart('Poster for the paddle on May 9 and a rota: Ann 612-555-0111, Ben 612-555-0122, call 612-555-0199', 'and a rota: Ann 612-555-0111, Ben 612-555-0122, call 612-555-0199', 'a rota', { printed: ['Call 612-555-0199'] }).words, /0199/)
})
test('a mark that reaches too far leaves the page its own day, hour, place and price', async () => {
  const said = 'Poster for the moonlight paddle, and while you are at it who stands where: Ann gate, Ben canoes. It starts at 6 pm on October 23 at Mill Pond', its = said.slice(said.indexOf('and while'))
  for (const text of [said, said.replace(/[,.:]/g, '').toLowerCase()]) {
    const one = await made(text, { fill: { another: [{ called: 'a plan of who stands where', words: text.slice(text.toLowerCase().indexOf('and while')) }], words: { title: 'Moonlight paddle', day: 'October 23', time: '6 pm', place: 'Mill Pond' } } })
    assert.match(one.page, /October 23[^]*6 pm[^]*Mill Pond/); assert.doesNotMatch(one.page, /Ann|Ben/); assert.doesNotMatch(one.reply, /you did not say/); assert.match(one.reply, /Not made yet: a plan of who stands where/)
  }
  assert.doesNotMatch(apart(said, its).words, /6 pm/, 'only what the page itself has in a line of its own')
})
test('the same day in the page and in the plan: the one of the plan goes, and an hour written in figures stays', () => {
  assert.equal(apart('Flyer for the supper, Saturday, 6 pm, parish hall, and a shfit plan: Saturday, 6 pm, Ann soup', 'and a shift plan: Saturday, 6 pm, Ann soup').words, 'Flyer for the supper, Saturday, 6 pm, parish hall')
  const page = { title: 'Supper', time: '6:30 pm', host: 'Ann Miller' }
  const { time, host } = withoutIts(page, 'event', ['and a rota: 6 pm Ann gate'], 'Supper at half past six with Anne Miller').content
  assert.deepEqual([time, host], [page.time, page.host])
})
test('a line that speaks of a helper in words the request has anyway leaves the page that is made', async () => {
  const one = await made(SAID, { fill: { another: [{ called: 'a shift plan', words: ITS }], words: { ...WORDS, line: 'Canoes wait at the dock', what: [{ text: 'Life vests are there' }] } } })
  assert.doesNotMatch(one.page, /canoes/i); assert.match(one.page, /Life vests are there/)
})

test('a line the agent wrote and also marked is cut and named, and so is nothing of the plan itself', async () => {
  const said = 'Poster for the moonlight paddle on October 23 at 6 pm, Mill Pond, and for the crew who stands where: Ann gate, Ben canoes, no alcohol, bring a flashlight, questions to Kim at 612-555-0199'
  const one = await made(said, { fill: { another: [{ called: 'a plan of who stands where', words: said.slice(said.indexOf('and for the crew')) }], words: { title: 'Moonlight paddle', day: 'October 23', time: '6 pm', place: 'Mill Pond', act: 'Come and paddle', what: [{ text: 'No alcohol' }, { text: 'Bring a flashlight' }] } } })
  const told = `${one.page}\n${one.left.join('\n')}`
  for (const line of [/no alcohol/i, /bring a flashlight/i]) assert.match(told, line)
  assert.match(one.page, /Come and paddle/, '"and" is no word of the plan'); assert.doesNotMatch(told, /Ann|Ben|canoes/)
  // in words of the agent's own it is named all the same, as they wrote it
  const reworded = await made(said, { fill: { another: [{ called: 'a plan of who stands where', words: said.slice(said.indexOf('and for the crew')) }], words: { title: 'Moonlight paddle', day: 'October 23', time: '6 pm', place: 'Mill Pond', what: [{ text: 'Please leave alcohol at home' }, { text: 'Bring your own flashlight' }] } } })
  const all = `${reworded.page}\n${reworded.left.join('\n')}`
  assert.match(all, /alcohol/); assert.match(all, /flashlight/); assert.doesNotMatch(all, /Ann|Ben/)
  // what today's list had cut is named once, by the agent's name
  const twice = await made('Poster for the paddle on October 23 at 6 pm, Mill Pond, and a shift plan: Ann gate, Ben canoes. For the crew also who drives: Joe', { fill: { another: [{ called: 'a shift plan', words: 'For the crew also who drives: Joe' }], words: { title: 'Paddle', day: 'October 23', time: '6 pm', place: 'Mill Pond' } } })
  assert.equal(twice.reply.match(/shift plan/g).length, 1, twice.reply)
})

const add = (id, text, x, y, width, height, style = {}) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], ...(text && { text }), x, y, width, height, style: { backgroundColor: 'transparent', borderWidth: 0, foregroundColor: '#1b1b1b', fontSize: 28, ...style } })
test('what the agent drew beside the page stays beside it, also in words no list knows', () => {
  const drawn = (operations) => applyPlanToJSON({ options: {}, nodes: [] }, { message: 'm', operations }, { requireMatches: false }).slate.nodes
  const PAGE = [add('design-page', '', 0, 0, 480, 672, { backgroundColor: '#fff8ee' }), add('head', 'Battesimo di Sofia', 30, 100, 420, 120, { fontSize: 44 }), add('day', '13 giugno alle 11', 30, 300, 420, 60), add('place', 'Chiesa di Santa Chiara', 30, 400, 420, 60)]
  const fitted = (said, operations, more = {}) => { const fixed = fitDesignPlan(operations, operations.map((op) => op.ids), drawn(operations), { ...designContext(designOf('invitation'), said, null, NOW), ...more }) ?? operations; return Object.fromEntries(drawn(fixed).map(({ options }) => [options.id, options])) }
  const clear = (at, id) => at[id].xPos >= at['design-page'].xPos + at['design-page'].width + 40
  const said = 'Invito al battesimo di Sofia, 13 giugno alle 11, chiesa di Santa Chiara. Ci serve anche un piano dei turni: Marco sabato, Elena domenica', plan = [add('t', 'Piano dei turni', 560, 0, 340, 60), add('a', 'Marco, sabato', 560, 80, 340, 60), add('b', 'Elena, domenica', 560, 160, 340, 60)]
  const alone = fitted(said, PAGE), both = fitted(said, [...PAGE, ...plan], { another: [{ called: 'un piano dei turni', words: 'Ci serve anche un piano dei turni: Marco sabato, Elena domenica' }] })
  for (const id of ['t', 'a', 'b']) assert.ok(clear(both, id), id)
  for (const id of ['head', 'day', 'place']) assert.deepEqual([both[id].xPos, both[id].width, both[id].fontSize], [alone[id].xPos, alone[id].width, alone[id].fontSize], id)
  // a line of the page that ran out beside it comes back onto it, also then
  const ran = fitted(said, [...PAGE, add('gift', 'Senza regali', -400, 300, 340, 60), ...plan], { another: [{ called: 'un piano dei turni', words: 'Ci serve anche un piano dei turni: Marco sabato, Elena domenica' }] })
  assert.ok(ran.gift.xPos >= ran['design-page'].xPos && clear(ran, 't'))
  // drawn under the page it stays under it
  const below = plan.map((op, i) => ({ ...op, x: 30, y: 760 + i * 80 })), low = fitted(said, [...PAGE, ...below], { another: [{ called: 'un piano dei turni', words: 'Ci serve anche un piano dei turni: Marco sabato, Elena domenica' }] })
  for (const id of ['t', 'a', 'b']) assert.ok(low[id].yPos >= low['design-page'].yPos + low['design-page'].height, id)
  // touching the page, and on it: none of it stays there, the ground under it goes with it, and it can be read beside the page
  const another = [{ called: 'un piano dei turni', words: 'Ci serve anche un piano dei turni: Marco sabato, Elena domenica' }], ground = add('ground', '', 20, 480, 440, 170, { backgroundColor: '#2b1a12' })
  const close = fitted(said, [...PAGE, ...plan.map((op) => ({ ...op, x: 495 }))], { another }), onIt = fitted(said, [...PAGE, ground, add('a', 'Marco, sabato', 30, 500, 420, 50, { foregroundColor: '#ffffff' }), add('b', 'Elena, domenica', 30, 560, 420, 50, { foregroundColor: '#ffffff' })], { another })
  for (const id of ['t', 'a', 'b']) assert.ok(clear(close, id), `close: ${id}`)
  for (const id of ['ground', 'a', 'b']) assert.ok(clear(onIt, id), `on it: ${id}`)
  for (const at of [close, onIt]) for (const id of ['head', 'day', 'place']) assert.deepEqual([at[id].xPos, at[id].yPos, at[id].width], [alone[id].xPos, alone[id].yPos, alone[id].width], id)
  // a mark that reaches too far takes nothing off a page that was drawn rightly, and never its day, its hour or its place
  const far = 'Invito al battesimo di Sofia. Ci serve anche un piano dei turni: Marco sabato, Elena domenica. Si comincia il 13 giugno alle 11, chiesa di Santa Chiara', wide = [{ called: 'un piano dei turni', words: far.slice(far.indexOf('Ci serve')) }]
  const two2 = [add('a', 'Marco, sabato', 30, 500, 420, 50), add('b', 'Elena, domenica', 30, 560, 420, 50)]
  for (const extra of [plan, two2]) { const at = fitted(far, [...PAGE, ...extra], { another: wide }); for (const id of ['day', 'place']) assert.ok(!clear(at, id), id); for (const id of ['a', 'b']) assert.ok(clear(at, id), id) }
  // what a reader has to know stays on the page, whatever was marked
  const nuts = fitted(`${said}, tutto contiene noci`, [...PAGE, add('nuts', 'Tutto contiene noci', 30, 560, 420, 50)], { another: [{ called: 'un piano dei turni', words: 'Ci serve anche un piano dei turni: Marco sabato, Elena domenica, tutto contiene noci' }] })
  assert.ok(!clear(nuts, 'nuts'))
  // its word counts only when it stands in the request
  const loose = 'Invito al battesimo di Sofia, 13 giugno alle 11, chiesa di Santa Chiara e chi porta cosa Marco vino Elena pane', two = [add('a', 'Marco vino', 560, 80, 340, 60), add('b', 'Elena pane', 560, 160, 340, 60)]
  const told = fitted(loose, [...PAGE, ...two], { another: [{ called: 'chi porta cosa', words: 'e chi porta cosa Marco vino Elena pane' }] })
  assert.ok(clear(told, 'a') && clear(told, 'b'))
  assert.ok(!clear(fitted(loose, [...PAGE, ...two], { another: [{ called: 'x', words: 'nobody wrote this' }] }), 'a'))
})
test('the word over examples is in the language they write', () => {
  const word = (exampleWord, wrote) => readOwnFacts({ ownFacts: 'examples', exampleWord }, wrote).own.word
  assert.equal(word('Example', 'Das Gleiche als Tabelle'), 'Beispiel'); assert.equal(word('Example', 'The same as a table, please'), 'Example'); assert.equal(word('Beispiel', 'Das Gleiche als Tabelle'), 'Beispiel'); assert.equal(word('Muster', 'Das Gleiche als Tabelle'), 'Muster')
})

test('a drawn sign has no rota on it, whether the agent marked it, marked it in its own words or marked nothing', async () => {
  const said = 'sign for our fruit cart open thu to sat 9 to 2 cash only then work out who minds it thu Ray fri Pam sat Gus', exact = [{ called: 'who minds it', words: 'who minds it thu Ray fri Pam sat Gus' }]
  const sign = [add('design-page', '', 0, 0, 480, 672, { backgroundColor: '#fff8ee' }), add('head', 'FRUIT CART', 30, 100, 420, 120, { fontSize: 44 }), add('day', 'Open Thursday to Saturday', 30, 300, 420, 60), add('time', '9 to 2', 30, 360, 420, 50)]
  const cards = [["t", "Who's on the cart"], ['a', 'Thursday: Ray'], ['b', 'Friday: Pam'], ['c', 'Saturday: Gus']].map(([id, text], i) => add(id, text, 560, 20 + i * 80, 340, 60))
  const drawn = (operations) => applyPlanToJSON({ options: {}, nodes: [] }, { message: 'm', operations }, { requireMatches: false }).slate.nodes
  const operations = [...sign, ...cards], design = { ...designContext(designOf('sign'), said, null, NOW), another: exact }, log = marksSaid(design)
  assert.match(log, /marked \d, word for word \d/); assert.doesNotMatch(log, /Ray|Pam|Gus|cart/); assert.equal(marksSaid({ ...design, another: undefined }), null)
  const at = Object.fromEntries(drawn(fitDesignPlan(operations, operations.map((op) => op.ids), drawn(operations), design) ?? operations).map(({ options }) => [options.id, options])), page = at['design-page']
  for (const id of ['t', 'a', 'b', 'c']) assert.ok(at[id].xPos >= page.xPos + page.width, `${id} beside the page`)
  for (const id of ['head', 'day', 'time']) assert.ok(at[id].xPos < page.xPos + page.width, `${id} on the page`)
})

test('a sign that tells when they are open is a finished page, and one that forbids or explains is drawn', () => {
  const served = (said, label = 'sign') => servedBy(pagesContext(designOf(label), said, null, NOW), { least: 1 })
  for (const said of ['Sign for our fruit cart, open Thursday to Saturday, 9 to 2, cash only', 'sign for the egg stand, daily 8 to 6, $4 a dozen, honor box', 'Schild für unseren Hofladen, Freitag bis Sonntag 9 bis 13 Uhr, nur Barzahlung', 'Letrero para la frutería, abierto de lunes a sábado de 8 a 14, solo efectivo']) assert.equal(served(said)?.family, 'event', said)
  for (const said of ['Sign for the restroom door', 'A sign with our wifi password: oak-tree-88', 'Sign: 2 to 3 people per boat', 'street sign saying Speed limit 20, school days Monday to Friday 7 to 4', 'wayfinding sign: parking left, entrance right, Mon to Fri 7 to 7', 'Schild: Baustelle, Mo bis Fr 7 bis 17 Uhr, Betreten verboten']) assert.equal(served(said), null, said)
})

test('a list whose jobs stand behind its name is never cut in half: the agent reads all of it, and all of it leaves the page', async () => {
  for (const [said, lang, its, words] of [
    ['Poster for the fair, May 9, noon, Elm Park, and a task list: book tables by May 2, print maps', 'en', 'and a task list: book tables by May 2, print maps', { title: 'The fair', day: 'May 9', time: 'noon', place: 'Elm Park' }],
    ['Cartel para el torneo de ajedrez, 20 de abril, 10 h, Casa de Cultura, y una lista de tareas: reservar mesas antes del 2 de abril', 'es', 'y una lista de tareas: reservar mesas antes del 2 de abril', { title: 'Torneo de ajedrez', day: '20 de abril', time: '10 h', place: 'Casa de Cultura' }],
    ['Plakat für das Straßenfest, 9. Mai, 12 Uhr, Lindenplatz, und eine Aufgabenliste: Tische bis 2. Mai bestellen, Karten drucken', 'de', 'und eine Aufgabenliste: Tische bis 2. Mai bestellen, Karten drucken', { title: 'Straßenfest', day: '9. Mai', time: '12 Uhr', place: 'Lindenplatz' }],
  ]) {
    assert.ok(pagesContext(designOf('poster'), said, null, NOW).words.includes(its), said)
    const called = its.replace(/^(?:and|y|und) /, '').split(':')[0], one = await made(said, { fill: { lang, another: [{ called, words: its }], words } })
    assert.doesNotMatch(one.page, /tables|maps|mesas|Tische|drucken|2 de abril|2\. Mai|May 2/); assert.equal(one.reply.split(called.replace(/^(?:a|una|eine) /, '')).length, 2, one.reply)
  }
})

test('a sign is asked about once more, by name, beside the one who writes it: what the writer overlooks is found, and nobody waits for it', async () => {
  const said = 'sign for the honey stall open sat and sun 10 to 4 jars 9 dollars card or cash and who sells: sat Ivy, sun Otto', its = 'and who sells: sat Ivy, sun Otto'
  const words = { title: 'Honey stall', day: 'Sat and Sun', time: '10 to 4', price: '9 dollars', what: [{ text: 'Card or cash' }, { text: 'Sat Ivy' }, { text: 'Sun Otto' }] }, sign = (more) => made(said, { label: 'sign', fill: { another: [], words }, ...more })
  const asked = (one) => one.sent.filter((name) => name === 'design_apart').length
  const found = await sign({ alone: [{ called: 'a selling rota', words: its }] })
  assert.doesNotMatch(found.page, /Ivy|Otto/); assert.match(found.page, /Card or cash/); assert.match(found.page, /10 to 4/); assert.match(found.reply, /Not made yet: a selling rota/)
  assert.deepEqual(found.sent.slice(0, 2), ['design_fill', 'design_apart']); assert.equal(asked(found), 1)
  // what the writer marked itself goes first
  const first = await made(said, { label: 'sign', fill: { another: [{ called: 'a rota', words: its }], words }, alone: [{ called: 'something else', words: 'card or cash' }] })
  assert.match(first.reply, /Not made yet: a rota/); assert.match(first.page, /Card or cash/); assert.equal(asked(first), 1)
  // nothing found, no answer, a failure, or too late: the page as the writer made it, and a late one is ended
  const ended = []
  for (const more of [{ alone: [] }, { alone: null }, { alone: 'fails' }, { aloneLate: true, ended }]) { const one = await sign(more); assert.match(one.page, /Honey\sstall/); assert.match(one.page, /Ivy/); assert.equal(asked(one), 1) }
  assert.deepEqual(ended, ['design_apart'])
  // one that comes while the page is checked anyway counts all the same
  const late = await sign({ fill: { another: [], words: { ...words, line: 'The best honey of the whole valley' } }, alone: [{ called: 'a selling rota', words: its }], aloneLate: 'by the check' })
  assert.ok(late.sent.includes('design_check')); assert.doesNotMatch(late.page, /Ivy|Otto/); assert.match(late.page, /Card or cash/); assert.match(late.reply, /Not made yet: a selling rota/); assert.deepEqual(late.left, found.left)
  // a sign that is laid out by rule when no writer answers: asked once as well, and its answer is waited for
  const sale = 'Sign for the book fair, Saturday 10 to 4, Town Hall, and who sits at the table: Ann, then Ben'
  const alone = await made(sale, { label: 'sign', alone: [{ called: 'a table rota', words: 'and who sits at the table: Ann, then Ben' }] })
  assert.doesNotMatch(alone.page, /Ann|Ben/); assert.match(alone.page, /Town Hall/); assert.equal(asked(alone), 1)
  // every other kind: no call more
  for (const label of ['poster', 'flyer', 'invitation']) assert.equal(asked(await made('Poster for the moonlight paddle on October 23 at 6:30 pm, start at Mill Pond dock, life vests are there', { label, fill: { words: WORDS } })), 0, label)
})
