// A page from a finished template as a run (web/app/server/design/runs.mjs): what the person's page is told, what Keep saves, what a
// change on the slate saves, who pays, and three more of it without asking anybody. The meter, the store and the painter are the real
// ones; the model is a stand-in.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { applyPlanToJSON, validatePlan } from 'slateboxjs/operations'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { world as slateWorld } from './fixtures/design-world.mjs'
import { meterWorld } from './fixtures/meter-world.mjs'
import { chargeProviderCall, costApart, holdCharges, installMeter, runAIAction, settleCharges } from '../web/app/server/metering/context.mjs'
import { checkAnswer, isCheck } from './fixtures/design-ready/check.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { createRunStore } from '../web/app/server/design/run-store.mjs'
import { createDesignRuns } from '../web/app/server/design/runs.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { servedAgain, servedBy } from '../web/app/server/design/ready/make.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { createPageRecords } from '../web/app/server/design/ready/records.mjs'
import { readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { layoutOf } from '../web/app/server/design/ready/edit.mjs'
import { createStartInterview } from '../web/app/server/start/interview-core.mjs'

await loadContent()
const PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }, NOW = new Date('2026-12-26T12:00:00Z')
const BOARD = { _id: 'b1', revision: 4, nodes: [{ options: { id: 'mine', text: 'Mine', xPos: 10, yPos: 20, width: 100, height: 60 }, relationships: { associations: [] } }] }
// (the slate has a note of its own, 1, so the request is 2: a writer has to say what the page is made of)
const SAYS = { about: [2], takesFrom: [], noLonger: [], onlyToUs: [] }
const ANSWER = {
  ...SAYS,
  words: { host: '', title: 'Church bake sale', line: 'Pies, bread and good company', day: 'Saturday', time: '10 to 2', place: 'Hollis Hall', address: '', price: '', what: [], act: 'Come hungry', reach: 'Call Rosa 555-0142' },
  thing: 'cake', lang: 'en', choices: [],
}
const ASK = 'flyer for our church bake sale, Saturday 10 to 2 at Hollis Hall. Call Rosa 555-0142'
let made = 0
async function world(answers, more = {}) {
  installMeter(null)
  const w = await meterWorld({}), store = createRunStore(createMemoryCollection('designRuns')), asked = [], records = createPageRecords(createMemoryCollection('designPages'))
  const runs = createDesignRuns({
    store, metered: (opts, fn) => runAIAction({ feature: 'design', kind: 'ai', ...opts }, fn), holdCharges, settleCharges, costApart, overspent: async () => false, picture: pictureOf, pixels: pixelsOf, pages: () => true, beatMs: 5, examples: async () => [],
    ask: async (step, request) => {
      // (the second reading finds nothing here: what it takes off is design-ready-claims.test.mjs's matter)
      const second = isCheck(request)
      if (!second) asked.push(request)
      const next = second ? checkAnswer(request) : answers.shift()
      if (next) await chargeProviderCall({ ref: `c${made}-${asked.length}${second ? 'b' : ''}`, provider: 'x', model: 'm', usage: { inputTokens: 3000, outputTokens: 900 }, costMicros: 525 }).catch(() => {})
      return next && { toolCall: { name: request.function_call.name, arguments: JSON.stringify(next) }, usage: { inputTokens: 3000, outputTokens: 900 } }
    },
    ...more,
  })
  const begin = async (design, { board = BOARD, choose = true, served = servedBy(design, { least: 1 }), message = ASK, ...how } = {}) => {
    made += 1
    const id = `run${String(made).padStart(14, 'abcdefghij')}`, takes = []
    const { done } = await runs.start({ id, userId: 'u1', boardId: board._id, shareId: 's1', message, choose, design: { ...design, page: { ...served.page, x: design.page.x, y: design.page.y, id: design.page.id }, label: 'flyer' }, config: designConfig(), routes: { idea: { own: false, price: PRICE }, draw: null, look: null }, served, ...how })
    let seen = 0, last = null
    const look = async () => { const now = await runs.read({ id, userId: 'u1', seen }); last = now ?? last; for (const take of now?.takes ?? []) { takes.push(take); seen = Math.max(seen, take.n) } if (now?.canvas) { takes.push(now); seen = now.n } }
    const asking = setInterval(() => { look().catch(() => {}) }, 5)
    await done
    clearInterval(asking)
    await look()
    // (what the page has been told by the end, however many times it asked)
    return { id, takes, last: last && { ...last, ...(takes.some(({ canvas, state }) => canvas && !state) && { takes }) } }
  }
  return { w, runs, asked, begin, records }
}
const design = (words = ASK, board = BOARD) => designContext(readyAsk(words, { open: true }), words, board, NOW)
const save = (board, writes) => writes.reduce((now, { input }) => {
  assert.equal(input.expectedRevision, now.revision)
  assert.ok(input.plan.operations.length <= 50)
  assert.deepEqual(validatePlan(structuredClone(input.plan)).errors, [])
  const { slate } = applyPlanToJSON({ options: {}, nodes: structuredClone(now.nodes) }, structuredClone(input.plan))
  return { ...board, revision: now.revision + 1, nodes: slate.nodes }
}, { ...board })

test('three pages side by side from one call, each kept as a page of the studio with a record of what it was made of', async () => {
  const { runs, asked, begin, records } = await world([ANSWER]), { id, takes, last } = await begin(design())
  assert.equal(last.state, 'made')
  assert.equal(asked.length, 1)
  assert.equal(takes.length, 3)
  assert.equal(new Set(takes.map(({ name }) => name)).size, 3, 'three different ones')
  const boxes = takes.map(({ canvas }) => canvas.design).sort((a, b) => a.x - b.x)
  for (const [i, box] of boxes.entries()) if (i) assert.ok(box.x >= boxes[i - 1].x + boxes[i - 1].width, 'beside each other')
  for (const { canvas } of takes) { const words = canvas.nodes.map(({ options }) => options.text).join(' ').replace(/\s+/g, ' '); for (const theirs of ['Saturday', '10 to 2', 'Hollis Hall', '555-0142']) assert.ok(words.includes(theirs), theirs) }
  assert.equal(await runs.pick({ id, userId: 'u1', n: 2 }), 'made')
  const kept = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: 2 }), board = save(BOARD, kept.writes)
  assert.ok(board.nodes.find(({ options }) => options.id === kept.pageId)?.options.page)
  assert.ok(board.nodes.filter(({ options }) => options.pageId === kept.pageId).length > 5)
  await records.save({ boardId: 'b1', userId: 'u1', pageId: kept.pageId, record: kept.ready })
  assert.equal((await records.of(board, kept.pageId)).record.template, kept.ready.template)
  assert.equal(await records.of(board, 'mine'), null)
  await records.forget('u1')
  assert.equal(await records.of(board, kept.pageId), null)
})
test('a change is saved on the page where it is, and three more are made without asking anybody', async () => {
  const { runs, asked, begin } = await world([ANSWER]), { id } = await begin(design()), kept = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: 1 }), board = save(BOARD, kept.writes)
  const words = 'the time is 9 to 1, and write No dogs please on it', layout = layoutOf({ record: kept.ready, pageId: kept.pageId }, board.nodes), change = layout.read([{ part: 'time', text: '9 to 1' }, { part: 'what.0.text', text: 'No dogs please' }])
  const again = { ...designContext({ id: 'design', label: 'design' }, words, board, NOW, [{ message: kept.ready.words }]), page: { ...kept.ready.page, x: 2000, y: 0, id: 'unused' }, again: { ...change, nodes: board.nodes.filter(({ options }) => options.id.startsWith(kept.pageId)) } }
  const next = await begin(again, { board, served: servedAgain(kept.ready), message: words })
  assert.equal(next.last.state, 'made')
  assert.equal(next.takes.length, 1)
  assert.equal(next.takes[0].on, kept.pageId)
  const saved = await runs.kept({ id: next.id, userId: 'u1', board, shareId: 's1', n: 1 }), after = save(board, saved.writes), said = after.nodes.map(({ options }) => options.text).join(' ').replace(/\s+/g, ' ')
  assert.equal(saved.pageId, kept.pageId)
  assert.match(said, /9 to 1/)
  assert.match(said, /No dogs please/)
  assert.doesNotMatch(said, /10 to 2/)
  assert.match(saved.ready.words, /bake sale[^]*9 to 1/)
  const was = await runs.asked({ id, userId: 'u1' })
  assert.equal(was.design.again, undefined)
  const before = asked.length, more = await begin({ ...was.design, ready: { ...was.ready, used: Object.values(was.ideas) } })
  assert.equal(asked.length, before, 'the words are there already')
  assert.equal(more.takes.length, 3)
})
test('a list made in large letters keeps them when one price is changed, one from before too', async () => {
  const rows = [['Slow smoked brisket on toasted sourdough with pickles', '$17'], ['Broth', '$5'], ['Cider', '$3']], ask = 'price list for Harbor Kitchen, big letters please: ' + rows.map((one) => one.join(' ')).join(', '), change = 'broth is $6 now'
  const { runs, begin } = await world([{ words: { host: 'Harbor Kitchen', title: 'Prices', line: '', sections: [{ name: '', items: rows.map(([name, price]) => ({ name, price, more: '' })) }], notes: '', reach: '' }, thing: 'none', lang: 'en', choices: [] }])
  const first = await begin(designContext(designOf('menu'), ask, BOARD, NOW), { choose: false, message: ask }), kept = await runs.kept({ id: first.id, userId: 'u1', board: BOARD, shareId: 's1', n: 1 }), board = save(BOARD, kept.writes)
  const sizes = (now) => now.nodes.filter(({ options }) => /brisket|Broth|Cider|\$/.test(options.text ?? '')).map(({ options }) => options.fontSize)
  assert.equal(kept.ready.large, true)
  const { large: _large, ...older } = kept.ready
  for (const record of [kept.ready, older]) {
    const layout = layoutOf({ record, pageId: kept.pageId }, board.nodes), again = { ...designContext(designOf('menu'), change, board, NOW, [{ message: record.words }]), page: { ...record.page, x: 2000, y: 0, id: 'unused' }, again: { ...layout.read([{ part: 'sections.0.items.1.price', text: '$6' }]), nodes: board.nodes.filter(({ options }) => options.id.startsWith(kept.pageId)) } }
    const next = await begin(again, { board, served: servedAgain(record), message: change, choose: false }), after = save(board, (await runs.kept({ id: next.id, userId: 'u1', board, shareId: 's1', n: 1 })).writes)
    assert.ok(after.nodes.some(({ options }) => options.text === '$6'))
    // (a page from before large letters had a layout of their own keeps the older layout: 38 was the most it could have)
    if (record === older) assert.ok(sizes(after).every((size) => size >= 38), `${sizes(after)}`)
    else assert.deepEqual(sizes(after), sizes(board))
  }
})
test('a new price changes no size on a list, whether large letters were asked for or not', async () => {
  const rows = [['Pea soup', '$7'], ['Rye toast', '$9'], ['Pear tart', '$8'], ['Mint tea', '$3']]
  for (const how of ['', ', big letters please']) {
    const ask = `price list for Harbor Kitchen${how}: ` + rows.map((one) => one.join(' ')).join(', '), change = 'mint tea is $4 now'
    const { runs, begin } = await world([{ words: { host: 'Harbor Kitchen', title: 'Prices', line: '', sections: [{ name: '', items: rows.map(([name, price]) => ({ name, price, more: '' })) }], notes: '', reach: '' }, thing: 'none', lang: 'en', choices: [] }])
    const first = await begin(designContext(designOf('menu'), ask, BOARD, NOW), { choose: false, message: ask }), kept = await runs.kept({ id: first.id, userId: 'u1', board: BOARD, shareId: 's1', n: 1 }), made = save(BOARD, kept.writes), sizes = (now) => now.nodes.filter(({ options }) => options.text && options.fontSize).map(({ options }) => options.fontSize)
    const layout = layoutOf({ record: kept.ready, pageId: kept.pageId }, made.nodes), again = { ...designContext(designOf('menu'), change, made, NOW, [{ message: kept.ready.words }]), page: { ...kept.ready.page, x: 2000, y: 0, id: 'unused' }, again: { ...layout.read([{ part: 'sections.0.items.3.price', text: '$4' }]), nodes: made.nodes.filter(({ options }) => options.id.startsWith(kept.pageId)) } }
    const next = await begin(again, { board: made, served: servedAgain(kept.ready), message: change, choose: false }), after = save(made, (await runs.kept({ id: next.id, userId: 'u1', board: made, shareId: 's1', n: 1 })).writes)
    assert.ok(after.nodes.some(({ options }) => options.text === '$4'))
    assert.deepEqual(sizes(after), sizes(made), how)
  }
})
test('another size is laid out anew from the same words, asks nobody, and is one design with the first', async () => {
  const { runs, asked, begin } = await world([ANSWER]), { id } = await begin(design()), kept = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: 1 }), board = save(BOARD, kept.writes), before = asked.length
  const layout = layoutOf({ record: kept.ready, pageId: kept.pageId }, board.nodes)
  assert.equal(layout.sized({ width: 1080, height: 300, said: '1080 x 300 px' }), null, 'no page of that shape')
  const { record, page } = layout.sized({ width: 1080, height: 1920, said: '1080 x 1920 px' }), about = designContext({ id: 'design', label: 'design' }, 'The same in 1080 x 1920 px', board, NOW, [{ message: record.words }])
  const next = await begin({ ...about, kindId: record.kind, page: { ...about.page, ...page, asked: true }, ready: { content: record.content, lang: record.lang, by: record.by, record, mate: { pageId: kept.pageId, set: kept.pageId, index: 1, name: 'Story', stamp: true } } }, { board, served: { ...servedAgain(record), page } })
  assert.equal(asked.length, before)
  assert.equal(next.takes.length, 1)
  assert.deepEqual([next.takes[0].canvas.design.width, next.takes[0].canvas.design.height], [1080, 1920])
  const saved = await runs.kept({ id: next.id, userId: 'u1', board, shareId: 's1', n: 1 }), after = save(board, saved.writes), pages = after.nodes.map(({ options }) => options).filter((one) => one.page)
  assert.equal(saved.ready.template, kept.ready.template)
  assert.equal(pages.length, 2)
  assert.deepEqual(readPages(after.nodes).map(({ set }) => set), [kept.pageId, kept.pageId])
  const words = after.nodes.map(({ options }) => options).filter((one) => one.id.startsWith(saved.pageId)).map(({ text }) => text).join(' ').replace(/\s+/g, ' ')
  for (const theirs of ['Saturday', '10 to 2', 'Hollis Hall', '555-0142']) assert.ok(words.includes(theirs), theirs)
  // said in the conversation: the server is asked first, and the page's own parts are moved only when it has nothing for it
  const sized = (answer) => slateWorld({ nodes: board.nodes, host: { pageInView: () => kept.pageId }, server: { call: async (method, share, id, seen) => (method === 'designSize' ? answer : method === 'designProgress' ? runs.read({ id, userId: 'u1', seen }) : null) } })
  const w = sized({ id: next.id, mode: 'draw', format: 'design', run: true, title: 'flyer' }), told = await w.ask('make it a story')
  const [, share, on, size] = w.calls.find(([method]) => method === 'canvasConversation.designSize')
  assert.deepEqual([share, on, size.width, size.height], ['s1', kept.pageId, 1080, 1920])
  assert.equal(w.state().choice.source, 'run', told.reply)
  assert.equal(w.nodes().length, board.nodes.length, 'nothing lands before they keep it')
  const alone = sized(null)
  await alone.ask('make it a story')
  assert.notEqual(alone.state().choice?.source, 'run')
})
test('a poster and a story asked for at once are both laid out by the template, one call, one Keep, one design', async () => {
  const both = 'poster for our church bake sale, Saturday 10 to 2 at Hollis Hall. Call Rosa 555-0142. I need it as a poster and as an instagram story', asked2 = design(both)
  assert.deepEqual(asked2.pieces.map(({ id }) => id), ['poster', 'story'])
  const { runs, asked, begin, records } = await world([ANSWER]), { id, takes, last } = await begin(asked2, { message: both })
  assert.equal(last.state, 'made')
  assert.equal(asked.length, 1)
  assert.equal(takes.length, 3)
  assert.match(takes[0].say, /The story comes from the same design, beside it/)
  const kept = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: 2 }), board = save(BOARD, kept.writes), pages = readPages(board.nodes)
  assert.deepEqual(pages.map(({ box }) => [box.width, box.height]), [[1728, 2304], [1080, 1920]])
  assert.deepEqual(pages.map(({ set }) => set), [kept.pageId, kept.pageId])
  assert.equal(kept.also.length, 1)
  const story = board.nodes.map(({ options }) => options).filter(({ id: one }) => one.startsWith(kept.also[0].pageId))
  for (const theirs of ['Saturday', '10 to 2', 'Hollis Hall', '555-0142']) assert.ok(story.map(({ text }) => text).join(' ').replace(/\s+/g, ' ').includes(theirs), theirs)
  assert.ok(Math.min(...story.map(({ xPos }) => xPos)) > 0)
  // each is changed by talking as a page of its own
  await records.save({ boardId: 'b1', userId: 'u1', pageId: kept.also[0].pageId, record: kept.also[0].ready })
  assert.equal((await records.of(board, kept.also[0].pageId)).record.page.height, 1920)
  // one thing asked for is one page, as before
  const single = await world([ANSWER]), one = await single.begin(design())
  assert.equal((await single.runs.kept({ id: one.id, userId: 'u1', board: BOARD, shareId: 's1', n: 1 })).also, undefined)
})
test('no agent, or an older page of theirs that shows one at a time: a finished page all the same', async () => {
  const { begin } = await world([]), { takes, last } = await begin(design(), { choose: false })
  assert.equal(last.state, 'made')
  assert.equal(takes.length, 1)
  assert.match(takes[0].say, /could not write/)
  assert.ok(takes[0].canvas.nodes.length > 5)
})

test('"our logo" on a new design is asked for with the team its page showed, and with none, never left open, when no team was named', async () => {
  const words = `${ASK}, with our logo`
  for (const [how, teamId] of [[{ teamId: 'acme' }, 'acme'], [{ teamId: null }, null], [{}, null]]) {
    const asked = [], { begin } = await world([ANSWER], { teamLogo: async (one) => { asked.push(one); return null } }), { last } = await begin(design(words), { message: words, ...how })
    assert.equal(last.state, 'made'); assert.deepEqual(asked, [{ userId: 'u1', slateId: 'b1', teamId, plate: false }])
  }
})

test('a logo of theirs that no page shows clearly comes on a plate, which is asked for once for all three', async () => {
  const words = `${ASK}, with our logo`, inks = [{ color: '#ffffff', least: 4.5 }, { color: '#808080', least: 4.5 }, { color: '#111111', least: 4.5 }], logo = { name: 'acme.png', url: '/files/acme.png', width: 600, height: 240, inks }, asked = []
  const { begin } = await world([ANSWER], { teamLogo: async (one) => { asked.push(one.plate); return one.plate ? { ...logo, inks: undefined, plate: true, url: '/files/on-plate.png' } : logo } })
  const { takes, last } = await begin(design(words), { message: words, teamId: 'acme' })
  assert.equal(last.state, 'made'); assert.deepEqual(asked, [false, true])
  assert.ok(takes.length > 1 && takes.some((take) => JSON.stringify(take.canvas.nodes).includes('/files/on-plate.png')))
  assert.ok(!takes.some((take) => JSON.stringify(take.canvas.nodes).includes('/files/acme.png')))
})

test('the language of a page goes with it from the run to what is said over it', async () => {
  const { overItems } = await import('../web/app/imports/ui/components/design/choose-words.mjs')
  for (const [ask, lang, choose] of [['Cartel para la fiesta del barrio, sábado 5 de junio a las 18:00', 'es', '¿Cuál prefieres?'], ['Plakat für unser Sommerfest, Samstag 5. Juni um 14 Uhr', 'de', 'Welche soll es sein?'], [ASK, undefined, 'Which one?']]) for (const three of [true, false]) {
    const { begin } = await world([]), { takes } = await begin(design(ask), { message: ask, choose: three })
    assert.ok(takes.length && takes.every((one) => one.lang === lang), `${ask}: ${takes.map((one) => one.lang)}`)
    if (three) assert.ok(overItems(takes).includes(choose), overItems(takes))
  }
})

// ---- the start page -------------------------------------------------------------------------------------------------------------------

function startPage() {
  const sent = [], saved = [], interview = createStartInterview({
    loadUser: async (userId) => ({ _id: userId, isAnonymous: true }), profile: { getSettings: async () => ({}), forPrompt: async () => '' }, connectedTools: async () => [], surfaceOff: async () => null, modelMissing: async () => false,
    allowed: async () => {}, lock: async () => async () => {}, run: (userId, fn) => fn(), request: async (opts) => { sent.push(opts); return { abort: true } },
    talk: { canWrite: async () => true, savePlan: async (user, shareId, kept) => { saved.push(kept.plan) }, event: () => {}, fallback: async () => {} }, tiles: { full: async () => {}, revisable: async () => {}, saveFromTalk: async () => {} }, text: () => '',
    madeReady: (design) => Boolean(servedBy(designContext(design, design.words, { nodes: [] }, NOW))),
  })
  return { sent, saved, turn: (message, history = []) => interview.turn({ userId: 'gus', address: '203.0.113.9' }, { shareId: 'talk1', message, history }) }
}
test('the start page asks one question, once, and then the page is planned from their words with no model asked', async () => {
  const w = startPage(), first = 'a newsletter for my church', asked = await w.turn(first)
  assert.match(asked.reply, /\?$/)
  assert.ok(asked.suggestions.length >= 2 && asked.suggestions.length <= 4)
  const { plan } = await w.turn('the january sledding tournament', [{ role: 'user', content: first }, { role: 'assistant', content: asked.reply }])
  assert.equal(w.sent.length, 0)
  assert.equal(plan.boards.length, 1)
  for (const words of [/newsletter for my church/i, /january sledding tournament/i]) assert.match(plan.boards[0].brief, words)
  // the quick answer that says nothing is not on the page
  const samples = await startPage().turn('Start with samples', [{ role: 'user', content: first }, { role: 'assistant', content: asked.reply }])
  assert.doesNotMatch(samples.plan.boards[0].brief, /start with samples/i)
})
test('a request that says what it is about is planned at once; one that is no page of ours goes the way it went', async () => {
  const w = startPage(), { plan } = await w.turn('a flyer for our bake sale on Saturday at 10 in Hollis Hall')
  assert.equal(w.sent.length, 0)
  assert.match(plan.boards[0].brief, /Saturday at 10 in Hollis Hall/)
  const other = startPage()
  await other.turn('help us plan our sprint').catch(() => null)
  assert.ok(other.sent.length > 0, 'the agent is asked')
  // words that only sound like one are the agent's to read, and a plain ask is not
  for (const [words, plainly] of [['Open rates of our newsletters', false], ['Os convites que voltaram', false], ['Speisekarte für das Sommerfest am 5. Juni', true]]) {
    const page = startPage()
    await page.turn(words).catch(() => null)
    assert.equal(page.sent.length === 0, plainly, words)
  }
})

// ---- a card with a back, a resume over two pages ---------------------------------------------------------------------------------------

const wordsOf = (nodes) => nodes.map(({ options }) => options.text).join(' ').replace(/\s+/g, ' ')
/** One made, kept on the slate, changed by a sentence and kept again. */
async function whole(ask, answer, words, changes) {
  const { runs, asked, begin } = await world([{ ...SAYS, ...answer }]), { id, takes, last } = await begin(design(ask), { message: ask })
  assert.equal(last.state, 'made')
  assert.equal(asked.length, 1)
  assert.equal(takes.length, 3)
  assert.equal(new Set(takes.map(({ name }) => name)).size, 3, 'three different ones')
  const kept = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: 1 }), board = save(BOARD, kept.writes), layout = layoutOf({ record: kept.ready, pageId: kept.pageId }, board.nodes)
  const about = { ...designContext({ id: 'design', label: 'design' }, words, board, NOW, [{ message: kept.ready.words }]), page: { ...kept.ready.page, x: 2000, y: 0, id: 'unused' }, again: { ...layout.read(changes), nodes: board.nodes.filter(({ options }) => options.id.startsWith(kept.pageId)) } }
  const next = await begin(about, { board, served: servedAgain(kept.ready), message: words }), saved = await runs.kept({ id: next.id, userId: 'u1', board, shareId: 's1', n: 1 }), after = save(board, saved.writes)
  assert.equal(saved.pageId, kept.pageId)
  return { takes, first: wordsOf(board.nodes), then: wordsOf(after.nodes), pages: board.nodes.filter(({ options }) => options.page), after: after.nodes.filter(({ options }) => options.page), last }
}
test('a business card is made with its back, and a change by talking keeps both', async () => {
  const made = await whole('A business card for Nadia Bell, dog walker, 555-0142', { words: { who: 'Nadia Bell', role: 'Dog walker', host: '', line: '', offers: [], phone: '555-0142', email: '', web: '', address: '', also: '' }, thing: 'dog', lang: 'en', choices: [] }, 'the phone is 555-0163, and add nadia@bell.example', [{ part: 'phone', text: '555-0163' }, { part: 'email', text: 'nadia@bell.example' }])
  assert.equal(made.pages.length, 2, 'a front and a back')
  for (const theirs of ['Nadia Bell', 'Dog walker', '555-0142']) assert.ok(made.first.includes(theirs), theirs)
  assert.doesNotMatch(made.first, /Your (?:phone|email|name)/)
  for (const theirs of ['Nadia Bell', '555-0163', 'nadia@bell.example']) assert.ok(made.then.includes(theirs), theirs)
  assert.doesNotMatch(made.then, /555-0142/)
  assert.equal(made.after.length, 2)
})
test('a resume holds what they told, goes on over a second page, and a change by talking finds its job', async () => {
  const jobs = [['Head of maintenance', 'Port of Ashby', '2017 to today'], ['Senior engineer', 'Hollis River Navigation', '2011 to 2017'], ['Crew leader', 'City of Dunmore', '2006 to 2011'], ['Fitter', 'Lindqvist Crane Works', '2002 to 2006'], ['Apprentice', 'Eastlake Boat Yard', '1999 to 2002'], ['Dock hand', 'Ashby Railway', '1997 to 1999'], ['Porter', 'Dunmore Station', '1996'], ['Paper round', 'Ashby Post', '1994']], skills = ['Steel inspection', 'Welding', 'Hydraulics', 'Budget planning', 'Work at height'], about = 'Twenty-six years in the care of bridges, lock gates and cranes. I began with a wrench in my hand and still go out with every new crew in their first week. I am looking for a post with a city or a port that wants to repair before it has to replace.'
  const did = ['ran the yearly maintenance of the bridges and the lock gates together with three outside companies and the harbor office', 'trained the new fitters and wrote the winter handbook that every crew carries in the truck', 'kept the stores, the tools and the yearly budget for the whole yard', 'planned the night shifts with the city, the railway and the fire brigade', 'wrote the yearly report for the council and the people who live by the water']
  const ask = `A resume for Theodora Vasquez, head of maintenance, 555-0142.\n${about}\nSkills: ${skills.join(', ')}.\n${jobs.map(([title, at, when]) => `${title} at ${at}, ${when}: ${did.join('; ')}.`).join('\n')}`
  const made = await whole(ask, { words: { name: 'Theodora Vasquez', role: 'Head of maintenance', about, phone: '555-0142', email: '', place: '', link: '', jobs: jobs.map(([title, at, when]) => ({ title, at, when, did: did.map((text) => ({ text: text[0].toUpperCase() + text.slice(1) })) })), school: [], skills: skills.map((text) => ({ text })), languages: [], more: [] }, thing: '', lang: 'en', choices: [] }, 'I was at Dunmore Station from 1995 to 1996', [{ part: 'jobs.6.when', text: '1995 to 1996' }])
  assert.equal(made.pages.length, 2, 'two pages')
  assert.doesNotMatch(made.first, /A skill|Degree or training|From, to/, 'no stand-ins between a page of their own words')
  for (const theirs of [...jobs.flat(), ...skills, 'Theodora Vasquez', '555-0142']) assert.ok(made.first.includes(theirs), theirs)
  assert.ok(made.then.includes('1995 to 1996'))
  assert.ok(made.then.includes('Port of Ashby'))
})
test('a resume that begins as a form is filled by telling, a job and then another', async () => {
  const empty = { name: '', role: 'Nurse', about: '', phone: '', email: '', place: '', link: '', jobs: [], school: [], skills: [], languages: [], more: [] }
  const made = await whole('A resume for a nurse', { words: empty, thing: '', lang: 'en', choices: [] }, 'My name is Ana Ruiz. I am a charge nurse at Mercy Hospital since 2019 and was a staff nurse at Ashby Clinic, 2015 to 2019', [{ part: 'name', text: 'Ana Ruiz' }, { part: 'jobs.0.title', text: 'Charge nurse' }, { part: 'jobs.0.at', text: 'Mercy Hospital' }, { part: 'jobs.0.when', text: 'since 2019' }, { part: 'jobs.1.title', text: 'Staff nurse' }, { part: 'jobs.1.at', text: 'Ashby Clinic' }, { part: 'jobs.1.when', text: '2015 to 2019' }])
  assert.match(made.first, /Your name.*Nurse.*Job title.*Employer, town/)
  for (const theirs of ['Ana Ruiz', 'Charge nurse', 'Mercy Hospital', 'since 2019', 'Staff nurse', 'Ashby Clinic', '2015 to 2019']) assert.ok(made.then.toLowerCase().includes(theirs.toLowerCase()), theirs)
  assert.doesNotMatch(made.then, /Your name|Job title|Employer, town/)
})

// a picture we have none of, drawn for the page (thing-drawn.mjs): 5,000 a drawing, 700 a look, 525 for the words
const SUBMARINE = '<svg viewBox="0 0 240 240"><title>Submarine</title><g id="back"><rect x="0" y="0" width="240" height="240" fill="second"/></g><g id="main"><ellipse cx="120" cy="140" rx="100" ry="40" fill="main"/><path d="M100 104V70H140V104Z" fill="main-dark"/><path d="M126 70V40H150V48H134V70Z" fill="words"/><circle cx="80" cy="138" r="12" fill="loud"/><circle cx="120" cy="138" r="12" fill="#e8f4ff"/><circle cx="160" cy="138" r="12" fill="page"/></g></svg>'
test('a picture that could not be drawn is not paid with the page that lacks it; one that is there is', async () => {
  const words = 'flyer for our church bake sale with a picture of a submarine, Saturday 10 to 2 at Hollis Hall. Call Rosa 555-0142', PRICES = { fill: 525, draw: 5000, look: 700 }
  for (const [drawings, paid, ours] of [[['no drawing', 'no drawing'], [525], [5000, 5000]], [['no drawing', SUBMARINE], [525, 700, 5000, 5000], []]]) {
    let n = 0
    const w = await world([], { ask: async (step, request) => {
      const kind = step === 'draw' || step === 'look' ? step : 'fill', name = request.function_call?.name
      if (kind === 'fill' && isCheck(request)) return { toolCall: { name, arguments: JSON.stringify(checkAnswer(request)) } }
      await chargeProviderCall({ ref: `pic${made}-${n += 1}`, provider: 'x', model: 'm', usage: { inputTokens: 1, outputTokens: 1 }, costMicros: PRICES[kind] })
      if (kind === 'draw') return { message: { content: drawings.shift() ?? '' } }
      return { toolCall: { name, arguments: JSON.stringify(kind === 'look' ? { first: '', next: '', purpose: '', hard: '', broken: '', drawn: 'a submarine', known: 'anyone', wrong: '' } : { ...ANSWER, thing: '' }) } }
    } })
    const { last } = await w.begin(design(words), { choose: false, message: words, routes: { idea: { own: false, price: PRICE }, draw: { own: false, price: PRICE, sees: true }, look: { own: false, price: PRICE, sees: true } } })
    assert.equal(last.state, 'made')
    const cost = (of) => [...w.w.events.values()].filter(({ route }) => (route === 'absorbed') === of).map(({ costMicros }) => costMicros).toSorted((a, b) => a - b)
    assert.deepEqual([cost(false), cost(true)], [paid, ours])
  }
})
