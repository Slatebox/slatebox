// The pages asked for are the pages made (2026-12-28). A request for two slides came back with the words of both on the first,
// the second empty, and a reply that counted two. Here: how many pages words ask for, each note on its own page, a second try
// when code cannot put it right, a page nobody could use left out and not counted, a reply that counts what is there, and a talk
// whose agent gives no answer that can be used. The agent is a stand-in that answers as told, no network.
import assert from 'node:assert/strict'
import { doneSummary } from '../web/app/server/agents/teammate.mjs'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { givesWords, opensSlides, pagesAsked, pagesUnsure } from '../web/app/imports/api/common/design/pages-asked.mjs'
import { wantedNow } from '../web/app/imports/api/common/design/start-plan.mjs'
import { DESIGN_LABELS, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { PLAN_TOOL_NAME, START_WORDS, builtWords } from '../web/app/imports/api/common/start-interview.mjs'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { AGENT_FIELD } from '../web/app/server/metering/agent-allowance.mjs'
import { CANVAS_ASK_METER } from '../web/app/server/metering/canvas-ask.mjs'
import { chargeProviderCall, installMeter, paidWhenWhole, runAIAction, secondTry } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'
import { chatUnavailableWords } from '../web/app/imports/api/common/chat-words.mjs'
import { createStartInterview } from '../web/app/server/start/interview-core.mjs'
import { drawBriefOf } from '../web/app/server/start/talk-build.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { pageAdded, pageWords, pagesFound, pagesSaid, speechOf } from '../web/app/server/exec/page-talk.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { DRAFT_MOST_MS, execChat } from '../web/app/server/methods/ai/exec-chat.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

process.env.SLATEBOX_DESIGN = '1'

// ---- how many ---------------------------------------------------------------------------------------------------------

test('a number of pages is read in the words people use for it, and no other number is one', () => {
  for (const [kind, text, count] of [
    ['menu', 'a menu for the lunch room, front and back', 2], ['program', 'a folded program of 4 pages for the spring concert', 4], ['post', 'a carousel of five about composting at home', 5],
    ['post', 'a 6-slide carousel on bike safety', 6], ['program', 'Programm für das Konzert, vier Seiten', 4], ['menu', 'la carta del comedor, por los dos lados', 2], ['menu', 'page 1 is food, page 2 is drinks', 2],
    ['slide', 'slide 1: the budget. slide 2: the calendar. slide 3: who does what', 3], ['slide', 'dos diapositivas para la reunión', 2],
    ['flyer', 'a two-sided flyer for our 8-page zine', 2], ['flyer', 'a 2-page flyer for the clinic', 2], ['menu', 'the lunch menu, print on both sides of the page', 2],
    ['design', 'a 4-page newsletter for the school', 4], ['design', 'an 8-page booklet for our choir', 8], ['design', 'ein Heft mit 8 Seiten', 8], ['design', 'a zine, 8 pages, about bees', 8], ['design', 'a two page resume', 2],
    ['program', 'a program with 8 pages of songs', 8], ['flyer', 'a flyer for the fair with 2 pages', 2], ['slide', 'a couple of slides', 2], ['slide', 'a couple slides about bees', 2],
    ['design', 'to thank everyone, make a 4-page newsletter', 4], ['slide', 'once diapositivas sobre abejas', 10], ['slide', 'elf Folien über Bienen', 10],
  ]) assert.equal(pagesAsked(text, kind)?.count, count, text)
  assert.deepEqual(['a dozen slides', 'fünfzehn Folien', 'two dozen slides about bees'].map((text) => pagesAsked(text, 'slide')?.wanted), [12, 15, 24])
  for (const [kind, text] of [
    ['flyer', 'a flyer for the water park: 3 slides, a pool and a café'], ['flyer', 'a flyer, we build 5 page websites for $300'], ['menu', 'pick two sides for $5'], ['flyer', 'one letter page for the tenants'],
    ['cover', 'a cover for my book, 40 pages'], ['sign', 'front and back doors are locked at 9'], ['flyer', 'read 20 pages a day this summer'], ['program', 'a program for 60 pages of music'],
    ['flyer', 'a flyer for the fair, both sides of the street are closed'], ['flyer', 'a flyer for our 8-page zine'], ['poster', 'a poster for the zine, 8 pages, out Friday'], ['post', 'a post about our new book. It has 90 pages'], ['invitation', 'an invitation to the talk on page 1 and page 2 of our magazine'], ['invitation', 'an invitation for the readers of our magazine, see page 1: the map, page 2: the prices'], ['sign', 'a sign for the tour, 3 pages of rules at the desk'],
    ['flyer', 'our yard work: front and back lawns from $30'], ['flyer', 'a flyer for double-sided tape, half price'], ['sign', 'Schild: beidseitig parken verboten'], ['flyer', 'flyer for the print shop: 100 pages for $5, double sided $8'],
    ['slide', 'make a slide about bees, once slides are ready I print them'], ['flyer', 'a flyer with elf pages for Christmas'], ['slide', 'a slide for the couple, slides are fun'],
  ]) assert.equal(pagesAsked(text, kind), null, text)
  assert.equal(pagesAsked(['a program of 4 pages', 'make it 2 pages'], 'program').count, 2, 'their latest word stands')
  for (const [kind, before, now] of [['program', 'a program of 4 pages', 'no, one page please'], ['slide', 'four slides on the budget', 'just one slide'], ['program', 'Programm, vier Seiten', 'nur eine Seite']]) assert.equal(pagesAsked([before, now], kind), null, now)
  assert.equal(pagesAsked(['four slides on the budget', 'only one slide about costs'], 'slide').count, 4, 'one page among the others')
  // may be this one's or not: one page, and they are told that more can be; what plainly is something else's is not asked about
  assert.deepEqual(['a flyer for the fair, 2 pages', 'a flyer for our 8-page zine', 'a flyer, 100 pages for $5', 'a flyer for the fair'].map((text) => pagesUnsure(text, 'flyer')), [true, false, false, false])
  for (const [kind, text] of [['design', 'can you make our newsletter? 4 pages'], ['design', 'our newsletter, 4 pages, for January'], ['flyer', 'a flyer for the book club with 2 pages'], ['flyer', 'a flyer for the book fair, 2 pages'], ['slide', 'a few slides about bees'], ['slide', 'ein paar Folien über Bienen']]) assert.ok(pagesAsked(text, kind) || pagesUnsure(text, kind), text)
  assert.equal(pagesUnsure('a poster for the book, 200 pages', 'poster'), false)
  assert.deepEqual(pagesAsked('make 12 slides about the harbor', 'slide'), { count: 10, wanted: 12 }, 'any number is read')
})

test('slides asked for outright are slides; a playground’s are not, nor a change to the ones there', () => {
  for (const text of ['make two slides about the budget', 'Necesito dos diapositivas para la junta', 'mach mir drei Folien für das Treffen', 'three slides: the roof, the cost, the vote', 'create a presentation with 5 slides on bike safety']) assert.ok(opensSlides(text), text)
  for (const text of ['draw a park with 3 slides and a pool', 'draw a playground with 2 slides', 'make two slides bigger', 'two slides are too dark', 'add a card: order two slides', 'we need two slides for the new playground', 'I want 2 slides for the pool area']) assert.equal(opensSlides(text), null, text)
  assert.equal(wantedNow(['help me with the meeting', 'slide 1: costs, slide 2: dates']).design.id, 'slide')
  assert.deepEqual(wantedNow(['make two slides about the budget', 'make it a mind map instead']), { named: true, design: null }, 'their latest wish')
  assert.equal(wantedNow(['make two slides about the budget', 'a poster would be better']).design.label, 'poster')
  assert.deepEqual([givesWords(['two slides about photosynthesis']), givesWords(['two slides: the roof costs 38.400 €, we vote on Friday'])], [false, true])
  assert.ok(!DESIGN_LABELS.includes('slide'), 'what agents are offered stays as it is')
})

test('each page asked for has its own place, size and name before anything is drawn', () => {
  const design = designContext(designOf('menu'), 'Draw a menu: lunch menu, front and back')
  assert.deepEqual(design.pages.map(({ id, label, x, width }) => [id, label, x, width]), [['design-page-1', 'menu, front', 0, 816], ['design-page-2', 'menu, back', 896, 816]])
})

// ---- the drawing ------------------------------------------------------------------------------------------------------

const note = (id, text, x, y, width, height, style = {}) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], ...(text && { text }), x, y, width, height, style: { backgroundColor: 'transparent', borderWidth: 0, foregroundColor: '#1b1b1b', fontSize: 60, ...style } })
const sheet = (n, x) => note(`design-page-${n}`, '', x, 0, 1920, 1080, { backgroundColor: '#fff3d6' })
const program = (operations) => `const s = await slatebox.slates.get({ shareId: "demo", limit: 1 });
return await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: s.revision, plan: { message: "Done", operations: ${JSON.stringify(operations)} } });`
const ASK = 'two slides for the residents. One: the elevator costs 38.400 €. Two: 1.600 € for each of the 24 homes'
const TWO = 2000
const first = (x = 0) => [note('a1', 'The elevator', x + 200, 120, 1500, 160, { fontSize: 110 }), note('a2', '38.400 €', x + 200, 420, 1500, 300, { fontSize: 200 })]
const second = (x = 0) => [note('b1', 'For each home', x + 200, 130, 1500, 160, { fontSize: 110 }), note('b2', '1.600 €', x + 200, 430, 1500, 300, { fontSize: 200 })]
const GOOD = [sheet(1, 0), ...first(), sheet(2, TWO), ...second(TWO)]
const LOST = [sheet(1, 0), ...first(), sheet(2, TWO), note('band', '', TWO, 900, 1920, 180, { backgroundColor: '#1133cc' })]

function chat(t, { message = `Draw a slide: ${ASK}`, design = ['slide'], programs, tell = null, nodes = [], history = [], called = async () => {}, secondTry: twice = () => {}, named = null, handed = null }) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } })
  t.after(() => world.close())
  world.slate('demo').nodes = structuredClone(nodes)
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec)
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool, secondTry: twice })
  const asked = []
  const model = async (request) => {
    asked.push(request)
    await called(asked.length)
    const operations = programs[asked.length - 1]
    return operations ? { toolCall: { name: 'exec', arguments: { intent: 'Draw', code: operations.code ?? program(operations), ...(tell && { tell }), ...(named && { design: named }) } }, rejected: async () => {} } : { abort: true }
  }
  const run = async () => {
    const preview = await conversation.preview({ principal: sessionPrincipal('owner', 'conn-1'), shareId: 'demo', board: structuredClone(world.slate('demo')), message, design, history, id: 'A'.repeat(17), useAI: true, model, handed })
    if (preview.handed) return { preview }
    await conversation.keep({ principal: sessionPrincipal('owner', 'conn-1'), writes: preview.writes, execId: preview.execId })
    return { preview, nodes: Object.fromEntries(world.slate('demo').nodes.map((node) => [node.options.id, node.options])) }
  }
  return { asked, run }
}
const on = (nodes, id) => { const o = nodes[id], x = o.xPos + o.width / 2, y = o.yPos + o.height / 2; return Object.values(nodes).filter((p) => /^design-page-\d+$/.test(p.id) && x > p.xPos && x < p.xPos + p.width && y > p.yPos && y < p.yPos + p.height).map((p) => p.id).join() }

test('two pages drawn as they should be are left as they are, and the agent’s own words stand', async (t) => {
  const c = chat(t, { programs: [GOOD], tell: 'Two slides, one thought on each.' })
  const { preview, nodes } = await c.run()
  assert.deepEqual([c.asked.length, preview.short, preview.tell], [1, undefined, 'Two slides, one thought on each.'])
  assert.deepEqual(['a1', 'a2', 'b1', 'b2'].map((id) => on(nodes, id)), ['design-page-1', 'design-page-1', 'design-page-2', 'design-page-2'])
  assert.match(JSON.stringify(c.asked[0].prompts), /design-page-2/)
})

const WRONG = {
  'the second page’s words where the first’s are': [sheet(1, 0), ...first(), sheet(2, TWO), note('band', '', TWO, 900, 1920, 180, { backgroundColor: '#1133cc' }), ...second()],
  'both pages drawn before any words': [sheet(1, 0), sheet(2, TWO), ...first(), ...second()],
  'both pages on one spot': [sheet(1, 0), ...first(), sheet(2, 0), ...second()],
}
for (const [name, operations] of Object.entries(WRONG)) test(`${name}: each goes to its own page by code, with nothing asked twice`, async (t) => {
  const c = chat(t, { programs: [operations] })
  const { preview, nodes } = await c.run()
  assert.equal(c.asked.length, 1)
  assert.deepEqual(['a1', 'a2', 'b1', 'b2'].map((id) => on(nodes, id)), ['design-page-1', 'design-page-1', 'design-page-2', 'design-page-2'])
  assert.equal(nodes.b2.xPos - nodes['design-page-2'].xPos, nodes.a2.xPos - nodes['design-page-1'].xPos, 'it stands on its page as it was drawn')
  assert.equal(preview.short, undefined)
})

test('an empty page is asked for again once, with what is wrong and where each page is', async (t) => {
  const c = chat(t, { programs: [LOST, GOOD] })
  const { preview, nodes } = await c.run()
  assert.equal(c.asked.length, 2)
  assert.match(c.asked[1].prompts.at(-1).content, /design-page-2 is empty.*design-page-2 from x 2000 to 3920/s)
  assert.deepEqual([on(nodes, 'b1'), preview.short], ['design-page-2', undefined])
})

test('a page nobody could use is left out, not counted, and the reply says how many there are', async (t) => {
  for (const programs of [[LOST, LOST], [LOST], [[sheet(1, 0), ...first()], [sheet(1, 0), ...first()]]]) {
    const { preview, nodes } = await chat(t, { programs, tell: 'Two large, clear slides.' }).run()
    assert.deepEqual(Object.keys(nodes).sort(), ['a1', 'a2', 'design-page-1'])
    assert.equal(preview.short, true)
    assert.equal(preview.tell, 'I made 1 of the 2 slides. The slide about “1.600 € for each of the 24 homes” didn’t work out; say “add the slide about 1.600 € for each of the 24 homes” and I’ll draw it.')
  }
})

test('what they asked to keep off is asked for once more without it, then taken off, and the reply says so last', async (t) => {
  const WISH = `Draw a slide: ${ASK}. My number is 555-0133, do not print my number`, prints = [...GOOD, note('b3', 'Questions on June 5: 555-0133', TWO + 200, 800, 1500, 120)]
  const texts = (nodes) => Object.values(nodes).map(({ text }) => text ?? '').join('\n')
  let twice = 0
  const again = chat(t, { message: WISH, programs: [prints, GOOD], tell: 'Two slides.', secondTry: () => { twice += 1 } }), better = await again.run()
  assert.deepEqual([again.asked.length, twice], [2, 1])
  assert.match(again.asked[1].prompts.at(-1).content, /it prints 555-0133, which they asked to keep off/); assert.doesNotMatch(texts(better.nodes), /555-0133/)
  const still = await chat(t, { message: WISH, programs: [prints, prints], tell: 'Two slides.' }).run()
  assert.doesNotMatch(texts(still.nodes), /555-0133/); assert.match(texts(still.nodes), /Questions on June 5/, 'the day beside it stays')
  assert.match(still.preview.tell, /Kept off the page, as you asked: “555-0133”\.$/)
  // (a page missing as well: both are said)
  const lost = await chat(t, { message: WISH, programs: [LOST, LOST], tell: 'Two slides.' }).run()
  assert.match(lost.preview.tell, /^I made 1 of the 2 slides\..*Kept off the page, as you asked: “555-0133”\.$/s)
})

test('of two tries the one with more pages right is shown', async (t) => {
  const three = `Draw a slide: three slides. ${ASK}. Three: we vote on Friday`, last = [sheet(3, 4000), note('c1', 'We vote on Friday', 4200, 400, 1500, 200)]
  const { nodes } = await chat(t, { message: three, programs: [[...GOOD, sheet(3, 4000)], [sheet(1, 0), sheet(2, TWO), ...last]] }).run()
  assert.deepEqual([on(nodes, 'a1'), on(nodes, 'b1'), nodes['design-page-3']], ['design-page-1', 'design-page-2', undefined])
})

test('every page left out is named, and pages with nothing to call them by are numbered', async (t) => {
  const three = 'Draw a slide: three slides. One: the elevator costs 38.400 €. Two: the garden party. Three: we vote on Friday', p = [sheet(1, 0), ...first(), sheet(2, TWO), sheet(3, 4000)]
  assert.match((await chat(t, { message: three, programs: [p, p] }).run()).preview.tell, /^I made 1 of the 3 slides\. The slide about “the garden party” and the slide about “we vote on Friday” didn’t work out; say “add the missing slides”/)
  const news = [note('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffffff' }), note('w', 'Bake sale', 60, 300, 690, 200)]
  assert.match((await chat(t, { message: 'Draw a design: a 4-page newsletter for our school', design: ['design'], programs: [news, news], tell: 'Here is your newsletter.' }).run()).preview.tell, /^I made 1 of the 4 pages\. Pages 2–4 didn’t/)
})

test('an empty page made in one step with another is taken away too, and one more than they asked for is never spoken of', async (t) => {
  const both = [{ ...sheet(1, 0), count: 2, ids: ['design-page-1', 'design-page-2'] }, ...first()], one = await chat(t, { programs: [both, both] }).run()
  assert.deepEqual([Object.keys(one.nodes).sort(), one.preview.short], [['a1', 'a2', 'design-page-1'], true])
  assert.deepEqual([one.nodes['design-page-1'].width, one.nodes['design-page-1'].backgroundColor], [1920, '#fff3d6'])
  const c = chat(t, { programs: [[...GOOD, sheet(3, 4000)]], tell: 'Two slides.' }), more = await c.run()
  assert.deepEqual([c.asked.length, more.nodes['design-page-3'], more.preview.tell, more.preview.short], [1, undefined, 'Two slides.', undefined])
})

// what each try cost, as the meter's own books have it: the first 20,000, the second 30,000
// spent: this person has had all the second tries of the day
async function charged(t, { programs, wallet = null, pro = false, spent = false, ...more }) {
  const person = pro ? { included: true, pro: true, anonymous: false, emailVerified: true } : { included: false, anonymous: true, emailVerified: false }
  t.after(() => installMeter(null))
  const w = await meterWorld({ ...(!wallet && { person }), wallet, address: '203.0.113.9', settings: { ...structuredClone(DEFAULT_METERING), ...(wallet ? { ownKeys: true } : {}), free: { ...DEFAULT_METERING.free, ...(wallet ? { aiMicrosPerMonth: 0 } : { proRequiredFrom: 'now' }) } } })
  if (spent) w.stores.counters.set(`user:u1:${dayKey(NOW)}`, { givenBack: 20 })
  let calls = 0
  const c = chat(t, { ...more, programs, secondTry, called: () => chargeProviderCall({ ref: `pages-${calls += 1}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: calls === 1 ? 20_000 : 30_000 }) })
  const out = await runAIAction(CANVAS_ASK_METER, () => paidWhenWhole(async () => (await c.run()).preview)).catch((error) => error)
  return { out, w, events: [...w.events.values()].map(({ costMicros, route }) => [costMicros, route]), uses: w.stores.counters.get(`user:u1:${dayKey(NOW)}`)?.[AGENT_FIELD] ?? 0 }
}
test('a page left out costs nothing, and a second try never does: a paying person', async (t) => {
  const wallet = { balanceMicros: 5_000_000, refundableMicros: 5_000_000, firstTopUpAt: NOW - 90 * 86_400_000 }, left = (w) => 5_000_000 - w.wallet().balanceMicros
  const plain = await charged(t, { programs: [GOOD], wallet })
  assert.deepEqual([plain.events, plain.out.free], [[[20_000, 'balance']], undefined])
  const again = await charged(t, { programs: [LOST, GOOD], wallet })
  assert.deepEqual([again.events, left(again.w)], [[[20_000, 'balance'], [30_000, 'absorbed']], left(plain.w)], 'they pay for one drawing')
  const short = await charged(t, { programs: [LOST, LOST], wallet })
  assert.deepEqual([short.events, left(short.w), short.out.free, short.w.wallet().heldMicros || 0], [[[20_000, 'absorbed'], [30_000, 'absorbed']], 0, true, 0])
  const none = [sheet(1, 0), sheet(2, TWO)], failed = await charged(t, { programs: [none, none], wallet })
  assert.deepEqual([failed.out.unusable, left(failed.w)], [true, 0])
})
// asked for three, drew four, and nobody can use the second of theirs (empty, or words on words): three stand, and one of them nobody asked for
const THREE = 'Draw a slide: three slides. One: the elevator costs 38.400 €. Two: the garden party. Three: we vote on Friday'
const line = (id, text, x, more = {}) => note(id, text, x + 200, 120, 1500, 160, { fontSize: 110, ...more }), PAINTED = { backgroundColor: '#ffffff' }
const four = (...theirs) => [sheet(1, 0), ...first(), sheet(2, TWO), ...theirs, sheet(3, 2 * TWO), line('c1', 'We vote on Friday', 2 * TWO), sheet(4, 3 * TWO), line('d1', 'Any questions?', 3 * TWO)]
for (const [name, theirs] of Object.entries({ empty: [], 'words on words': [line('b1', 'The garden party', TWO, PAINTED), line('b2', 'Bring your own cups', TWO, PAINTED)] })) {
  test(`a page of theirs left out (${name}) is missing, named and costs nothing, also when one nobody asked for stands`, async (t) => {
    const wallet = { balanceMicros: 5_000_000, refundableMicros: 5_000_000, firstTopUpAt: NOW - 90 * 86_400_000 }, given = { message: THREE, programs: [four(...theirs), four(...theirs)], tell: 'Three slides, one for each point.' }
    const { out, w, events } = await charged(t, { ...given, wallet })
    assert.deepEqual([out.short, out.free, 5_000_000 - w.wallet().balanceMicros, events.map(([, route]) => route)], [true, true, 0, ['absorbed', 'absorbed']])
    assert.equal(out.tell, 'I made 2 of the 3 slides. The slide about “the garden party” didn’t work out; say “add the slide about the garden party” and I’ll draw it.')
    const c = chat(t, given), { nodes } = await c.run()
    assert.match(c.asked[1].prompts.at(-1).content, name === 'empty' ? /design-page-2 is empty/ : /words lie on other words on design-page-2/, 'it is asked for again once')
    assert.deepEqual([nodes['design-page-2'], nodes.b1], [undefined, undefined])
  })
}
// a cover before them, an agenda, or two pages for one thing: the numbers move, so it is read from the words which one is gone
const POINTS = {
  en: [THREE, ['The elevator costs 38.400 €', 'The garden party', 'We vote on Friday'], ['Residents meeting', 'Any questions?']],
  de: ['Draw a slide: Mach mir drei Folien. Folie 1: der Aufzug kostet 38.400 €. Folie 2: das Gartenfest im Juni. Folie 3: wir stimmen am Freitag ab', ['Der Aufzug kostet 38.400 €', 'Das Gartenfest im Juni', 'Wir stimmen am Freitag ab'], ['Hausversammlung', 'Noch Fragen?']],
  es: ['Draw a slide: Necesito tres diapositivas. Diapositiva 1: el ascensor cuesta 38.400 €. Diapositiva 2: la fiesta del jardín. Diapositiva 3: votamos el viernes', ['El ascensor cuesta 38.400 €', 'La fiesta del jardín', 'Votamos el viernes'], ['Reunión de vecinos', '¿Preguntas?']],
  fr: ['Draw a slide: Fais trois diapositives. Diapositive 1 : l’ascenseur coûte 38 400 €. Diapositive 2 : la fête du jardin. Diapositive 3 : nous votons vendredi', ['L’ascenseur coûte 38 400 €', 'La fête du jardin', 'Nous votons vendredi'], ['Réunion des résidents', 'Des questions ?']],
  pt: ['Draw a slide: Faz três slides. Slide 1: o elevador custa 38.400 €. Slide 2: a festa do jardim. Slide 3: votamos na sexta', ['O elevador custa 38.400 €', 'A festa do jardim', 'Votamos na sexta'], ['Reunião de moradores', 'Perguntas?']],
}
// what is drawn on each page, null for one nobody can use; then the point that is gone; and whether it is said to be so, or asked to be looked for
const MOVED = ([a, b, c], [cover, end]) => ({
  'extra last, the second gone': [[a, null, c, end], b, true], 'extra last, the third gone': [[a, b, null, end], c, false],
  'cover first, the first gone': [[cover, null, b, c], a, false], 'cover first, the second gone': [[cover, a, null, c], b, true], 'cover first, the third gone': [[cover, a, b, null], c, true],
  'cover first, the third never drawn': [[cover, a, b], c, false], 'the second never drawn': [[a, undefined, c, end], b, false],
  'one on two pages': [[a, `${a} 2`, null, c], b, true], 'summary last': [[a, null, c, `${a}, ${b}, ${c}`], b, true], 'agenda first': [[`${a}, ${b}, ${c}`, a, null, c], b, true],
  'cover first, all there': [[cover, a, b, c]], 'all there': [[a, b, c]],
})
for (const [code, [message, points, more]] of Object.entries(POINTS)) test(`a page of theirs that is gone is told by its words wherever the others stand (${code})`, async (t) => {
  for (const [name, [drawn, gone, sure]] of Object.entries(MOVED(points, more))) for (const words of drawn.includes(null) ? [[], [PAINTED, PAINTED]] : [[]]) {
    const ops = drawn.flatMap((text, i) => (text === undefined ? [] : [sheet(i + 1, i * TWO), ...(text === null ? words.map((look, n) => line(`p${i}${n}`, n ? 'Bring your own cups' : gone, i * TWO, look)) : [line(`w${i}`, text, i * TWO)])]))
    const { nodes, preview } = await chat(t, { message, programs: [ops, ops], tell: 'TELL.' }).run()
    // (a summary beside words on words: the server moves the words apart, and the page stands)
    if (gone && Object.values(nodes).filter(({ text }) => text === gone).length) { assert.equal(preview.short, undefined, name); continue }
    assert.equal(preview.short, gone ? true : undefined, name)
    if (!gone) { assert.equal(preview.tell, 'TELL.', name); continue }
    const subject = pageWords([message], 3)[points.indexOf(gone)].subject, said = (one, made) => pagesSaid({ turns: [message], noun: 'slide', made, asked: 3, missing: [{ subject, sure: one }] })
    // (words on words that are plainly theirs leave no doubt)
    assert.ok([said(sure || words.length > 0, 2), said(sure, drawn.filter(Boolean).length)].includes(preview.tell), `${name}: ${preview.tell}`)
    assert.ok(points.every((point) => point === gone || !preview.tell.toLowerCase().includes(point.toLowerCase())), `${name}: ${preview.tell}`)
  }
})
// points that share most of their words: only what one of them alone has tells its page
const LIKE = {
  en: ['Draw a slide: three slides. One: prices for adults. Two: prices for children. Three: prices for groups', ['Prices for adults', 'Prices for children', 'Prices for groups'], 'City pool', 'Any questions?'],
  'en, figures': ['Draw a slide: three slides. One: the north shop made $41,000. Two: the south shop made $38,500. Three: the east shop made $22,900', ['The north shop made $41,000', 'The south shop made $38,500', 'The east shop made $22,900'], 'Our year', 'Any questions?'],
  'en, short': ['Draw a slide: three slides. One: Q1 sales. Two: Q2 sales. Three: Q3 sales', ['Q1 sales', 'Q2 sales', 'Q3 sales'], 'Our year', 'Any questions?'],
  de: ['Draw a slide: Mach mir drei Folien. Folie 1: Preise für Erwachsene. Folie 2: Preise für Kinder. Folie 3: Preise für Gruppen', ['Preise für Erwachsene', 'Preise für Kinder', 'Preise für Gruppen'], 'Stadtbad', 'Noch Fragen?'],
  es: ['Draw a slide: Necesito tres diapositivas. Diapositiva 1: horario de lunes. Diapositiva 2: horario de martes. Diapositiva 3: horario de sábado', ['Horario de lunes', 'Horario de martes', 'Horario de sábado'], 'Biblioteca', '¿Preguntas?'],
  fr: ['Draw a slide: Fais trois diapositives. Diapositive 1 : équipe de Lyon. Diapositive 2 : équipe de Paris. Diapositive 3 : équipe de Lille', ['Équipe de Lyon', 'Équipe de Paris', 'Équipe de Lille'], 'Nos équipes', 'Des questions ?'],
  pt: ['Draw a slide: Faz três slides. Slide 1: plano básico a 10 €. Slide 2: plano família a 18 €. Slide 3: plano escola a 25 €', ['Plano básico a 10 €', 'Plano família a 18 €', 'Plano escola a 25 €'], 'Escola de música', 'Perguntas?'],
}
for (const [code, [message, points, cover, end]] of Object.entries(LIKE)) test(`points that resemble each other are told apart (${code})`, async (t) => {
  const [a, b, c] = points
  for (const [drawn, gone] of [[[cover, null, b, c], a], [[cover, a, null, c], b], [[cover, a, b, null], c], [[cover, a, b], c], [[null, b, c, end], a], [[a, b, null, end], c], [[a, c, end], b], [[cover, a, b, c]], [points]]) {
    const ops = drawn.flatMap((text, i) => [sheet(i + 1, i * TWO), ...(text ? [line(`w${i}`, text, i * TWO)] : [])]), what = JSON.stringify(drawn)
    const { out } = await charged(t, { message, programs: [ops, ops], tell: 'TELL.', pro: true }), told = out.tell.toLowerCase()
    if (!gone) { assert.deepEqual([out.tell, Boolean(out.free)], ['TELL.', false], what); continue }
    assert.deepEqual([out.free, points.filter((point) => told.includes(point.toLowerCase()))], [true, [gone]], `${what}: ${out.tell}`)
  }
})
test('a page left blank is never passed over: with the others in other words, or with a number of its own on every page', async (t) => {
  const steps = 'Draw a slide: three slides. One: step 1: wash the rice. Two: step 2: cook the rice. Three: step 3: serve the rice', weeks = 'Draw a slide: Mach mir drei Folien. Folie 1: Woche 1: Beete planen. Folie 2: Woche 2: Beete graben. Folie 3: Woche 3: Beete bepflanzen'
  for (const [message, drawn, gone] of [
    [THREE, ['Residents meeting', 'Lift: 38K', 'Fun outdoors', null], 'we vote on Friday'], [THREE, [null, 'Fun outdoors', 'Ballots', 'Any questions?'], 'the elevator costs 38.400 €'], [THREE, ['Residents meeting', 'Lift: 38K', 'Fun outdoors', 'Ballots']],
    [steps, ['Rice 1', 'Step 1: wash the rice 2', 'Step 2: cook the rice 3', null], 'step 3'], [steps, ['Rice 1', 'Step 1: wash the rice 2', null, 'Step 3: serve the rice 4'], 'step 2'], [steps, ['Rice 1', 'Step 1: wash the rice 2', 'Step 2: cook the rice 3', 'Step 3: serve the rice 4']],
    [weeks, ['Beete 1 / 4', 'Woche 1: Beete planen 2 / 4', 'Woche 2: Beete graben 3 / 4', null], 'Woche 3'], [weeks, ['Beete 1 / 4', 'Woche 1: Beete planen 2 / 4', 'Woche 2: Beete graben 3 / 4', 'Woche 3: Beete bepflanzen 4 / 4']],
  ]) {
    const ops = drawn.flatMap((text, i) => [sheet(i + 1, i * TWO), ...(text ? [line(`w${i}`, text, i * TWO)] : [])]), { out } = await charged(t, { message, programs: [ops, ops], tell: 'TELL.', pro: true })
    assert.deepEqual([Boolean(out.free), gone ? out.tell.includes(gone) : out.tell === 'TELL.'], [Boolean(gone), true], `${JSON.stringify(drawn)}: ${out.tell}`)
  }
})
test('one page of two in other words: it is sure that one is gone, and asked which', async (t) => {
  const { preview } = await chat(t, { message: 'Draw a slide: two slides. One: the garden party. Two: we vote on Friday', programs: [[sheet(1, 0), line('w', 'Ballots at noon', 0)]], tell: 'Two slides.' }).run()
  assert.deepEqual([preview.short, preview.tell], [true, 'I made 1 of the 2 slides. I couldn’t find a slide about “we vote on Friday”; please check. If it isn’t there, say “add the slide about we vote on Friday” and I’ll draw it.'])
})
test('a page nobody found is asked to be looked for, costs nothing, and their own sentence draws it on a place that is free', async (t) => {
  const [, [a, b, c], [cover]] = POINTS.en, drawn = (...texts) => texts.flatMap((text, i) => [sheet(i + 1, i * TWO), ...(text ? [line(`w${i}`, text, i * TWO)] : [])])
  const { out } = await charged(t, { message: THREE, programs: [drawn(cover, a, b)], tell: 'Three slides, one for each point.', pro: true })
  assert.deepEqual([out.free, out.tell], [true, 'Here are 3 slides. I couldn’t find a slide about “we vote on Friday”; please check. If it isn’t there, say “add the slide about we vote on Friday” and I’ll draw it.'])
  const two = pagesSaid({ turns: [THREE], noun: 'slide', made: 2, asked: 3, missing: [{ subject: 'the garden party', sure: false }, { subject: 'we vote on Friday', sure: false }] })
  assert.equal(two, 'Here are 2 slides. I couldn’t find a slide for each of these: “the garden party” and “we vote on Friday”; please check. If they aren’t there, say “add the missing slides” and I’ll draw them.')
  // a cover on the first, the garden left out of the third: that one, on the third
  const { nodes, preview } = await chat(t, { message: THREE, programs: [drawn(cover, a, '', c), drawn(cover, a, '', c)] }).run(), board = { nodes: Object.values(nodes).map((options) => ({ options })) }, history = [{ message: THREE, reply: preview.tell }]
  for (const message of [/say “([^”]+)”/.exec(preview.tell)[1], 'yes', 'add the missing slide']) assert.deepEqual(pageAdded({ message, history, board })?.pages.map(({ id, about, x }) => [id, about, x]), [['design-page-3', 'the garden party', 2 * TWO]], message)
  assert.equal(pageAdded({ message: `add the slide about ${a}`, history, board }), null, 'that one stands, behind the cover')
})
test('every way three points can be drawn: what stands in their words is never called missing, and one that is empty is never passed over', () => {
  const words = ['the elevator costs 38.400 €', 'the garden party', 'we vote on Friday'], other = ['Lift: price 40k', 'Fun outdoors in June', 'Ballots'], ways = ['own words', 'other words', 'empty', 'words on words', 'never drawn']
  const more = { none: null, cover: ['Residents meeting', true], agenda: [words.join(', '), true], 'the first again': [`${words[0]} 2`, true], 'the last again': [`${words[2]} 2`, true], empty: ['', false] }
  let played = 0
  for (const a of ways) for (const b of ways) for (const c of ways) for (const [name, extra] of Object.entries(more)) for (let place = 0; place < (extra ? 4 : 1); place += 1) for (const byPlace of [true, false]) {
    const kinds = [a, b, c], drawn = kinds.flatMap((kind, i) => (kind === 'never drawn' ? [] : [{ id: i + 1, text: { 'own words': words[i], 'other words': other[i], empty: '', 'words on words': `${words[i]} Bring cups` }[kind], ok: kind.startsWith('o') }]))
    if (extra && place > drawn.length) continue
    if (extra) drawn.splice(place, 0, { id: 4, text: extra[0], ok: extra[1] })
    if (!drawn.some(({ ok }) => ok)) continue
    const got = pagesFound(drawn.map((sheet, i) => ({ ...sheet, id: `p-${byPlace ? i + 1 : sheet.id}` })), words.map((_, i) => ({ id: `p-${i + 1}` })), words), what = `${kinds} and ${name} at ${place}: ${JSON.stringify(got)}`
    played += 1
    for (const { i } of got) assert.notEqual(kinds[i], 'own words', what)
    if (!name.endsWith('again') && kinds.some((kind) => kind === 'empty' || kind === 'words on words')) assert.ok(got.length, what)
  }
  assert.ok(played > 3500, String(played))
})
test('what they gave for a page and stands on one of another name is not missing', async (t) => {
  const { preview } = await chat(t, { message: THREE, programs: [four().map((op) => (op.ids[0] === 'd1' ? { ...op, text: 'Our garden party' } : op))], tell: 'Three slides.' }).run()
  assert.deepEqual([preview.short, preview.tell], [undefined, 'Three slides.'])
})
test('with no second try left today the first drawing stands: it is charged once, or costs nothing with a page missing', async (t) => {
  const wallet = { balanceMicros: 5_000_000, refundableMicros: 5_000_000, firstTopUpAt: NOW - 90 * 86_400_000 }, left = (w) => 5_000_000 - w.wallet().balanceMicros
  const short = await charged(t, { programs: [LOST, GOOD], wallet, spent: true })
  assert.deepEqual([short.events, left(short.w), short.out.free, short.w.wallet().heldMicros || 0], [[[20_000, 'absorbed']], 0, true, 0])
  assert.match(short.out.tell, /2/)
  // a design the check would only have drawn again for a contact it lacks
  const c = chat(t, { message: 'Draw a flyer: Bake sale, Saturday 9 am, call 555-0133', design: ['flyer'], secondTry: async () => false, tell: 'Here is your flyer.', programs: [[note('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffffff' }), note('head', 'Bake sale', 60, 120, 690, 160), note('when', 'Saturday 9 am', 60, 420, 690, 100)]] }), { preview, nodes } = await c.run()
  assert.deepEqual([c.asked.length, Object.keys(nodes).length], [1, 3])
  assert.ok(preview.canvas.nodes.length)
})
test('what they keep off the page is not on it either way: drawn again without it, or with no second try left taken off the first', async (t) => {
  const page = (...lines) => [note('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffffff' }), note('head', 'Bake sale', 60, 120, 690, 160), ...lines.map((line, i) => note(`line${i}`, line, 60, 420 + i * 140, 690, 100))]
  for (const [may, times] of [[true, 2], [false, 1]]) {
    let twice = 0
    const c = chat(t, { message: 'Draw a flyer: Bake sale, Saturday 9 am. My number is 555-0133, please leave my number off the flyer', design: ['flyer'], secondTry: async () => { twice += 1; return may }, programs: [page('Saturday 9 am', '555-0133'), page('Saturday 9 am')] }), { nodes } = await c.run()
    const words = Object.values(nodes).map(({ text }) => text).join(' | ')
    assert.deepEqual([c.asked.length, twice > 0], [times, true], String(may))
    assert.match(words, /Saturday 9 am/); assert.doesNotMatch(words, /555-0133/)
  }
})
test('a page left out gives the free request back; a whole design keeps it', async (t) => {
  // (of the thirty a day that whoever pays has: one comes back as well)
  const today = async (programs) => (await charged(t, { programs, pro: true })).w.stores.counters.get(`user:u1:${dayKey(NOW)}`)?.aiActions ?? 0
  assert.deepEqual([await today([GOOD]), await today([LOST, LOST])], [1, 0])
  assert.deepEqual([(await charged(t, { programs: [GOOD] })).uses, (await charged(t, { programs: [LOST, GOOD] })).uses, (await charged(t, { programs: [LOST, LOST] })).uses], [1, 1, 0])
})
test('the page and the slate’s own agent both charge a drawing that way, and only then say it was not counted', () => {
  const page = readFileSync(new URL('../web/app/server/methods/canvas-conversation.js', import.meta.url), 'utf8'), agent = readFileSync(new URL('../web/app/server/agents/meteor.js', import.meta.url), 'utf8')
  assert.equal(page.match(/conversation\.preview\(/g).length, page.match(/wholeOrFree\(\(\) => conversation\.preview\(/g).length)
  assert.match(page, /return free \? \{ \.\.\.answer, tell: `\$\{answer\.tell\} \$\{uncounted\}` \} : answer/)
  assert.match(agent, /preview: \(asked\) => paidWhenWhole\(\(\) => conversation\.preview\(asked\)\)/)
  for (const source of [page, agent]) assert.match(source, /createCanvasConversation\(\{[^}]*(?:\}[^}]*)*?\n  secondTry,\n/)
})

test('a frame, a shadow or a second ground of a single design is no page of its own', async (t) => {
  const page = (id, style, at = 0) => note(id, '', at, at, 816, 1056, style), words = [note('head', 'Bake sale', 60, 120, 690, 160), note('when', 'Saturday 9 am', 60, 420, 690, 100)], paper = page('design-page', { backgroundColor: '#ffffff' })
  for (const drawn of [[paper, page('design-page-background', { backgroundColor: '#ffe0b0' })], [page('design-page-shadow', { backgroundColor: '#dddddd' }, 14), paper], [paper, page('design-page-frame', { borderWidth: 6 })]]) {
    const c = chat(t, { message: 'Draw a flyer: Bake sale, Saturday 9 am', design: ['flyer'], programs: [[...drawn, ...words]], tell: 'Here is your flyer.' }), { nodes, preview } = await c.run()
    assert.deepEqual([c.asked.length, Object.keys(nodes).length, preview.tell], [1, 4, 'Here is your flyer.'])
  }
})

test('several pages are drawn page by page also where a finished page of that kind could be had, and one page is made of it', async (t) => {
  const { servedBy } = await import('../web/app/server/design/ready/make.mjs'), handed = (design) => Boolean(servedBy(design))
  const letter = (n, x, words) => [note(`design-page-${n}`, '', x, 0, 816, 1056, { backgroundColor: '#ffffff' }), note(`w${n}`, words, x + 60, 300, 690, 300)]
  const c = chat(t, { message: 'a 2-page newsletter for our garden club: seeds are in, the shed is painted', design: null, named: ['newsletter'], handed, programs: [[...letter(1, 0, 'Seeds are in'), ...letter(2, 896, 'The shed is painted')]] })
  const { preview, nodes } = await c.run()
  assert.deepEqual([preview.handed, c.asked.length, on(nodes, 'w1'), on(nodes, 'w2')], [undefined, 1, 'design-page-1', 'design-page-2'])
  const one = await chat(t, { message: 'a newsletter for our garden club: seeds are in, the shed is painted', design: null, named: ['newsletter'], handed, programs: [letter(1, 0, 'Seeds are in')] }).run()
  assert.deepEqual(one.preview.handed, ['newsletter'])
})

test('one page is drawn where it is not sure how many they want, and they read that more can be', async (t) => {
  const { preview } = await chat(t, { message: 'Draw a flyer: a flyer for the fair, 2 pages', design: ['flyer'], programs: [[note('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffffff' }), note('w', 'The fair', 60, 300, 690, 200)]], tell: 'A flyer.' }).run()
  assert.deepEqual([preview.tell, preview.short], ['A flyer. This is one page; if you want more, tell me how many and what goes on them.', undefined])
  // (the agent drew two by itself: that sentence would not be true)
  const paper = (id, x) => note(id, '', x, 0, 816, 1056, { backgroundColor: '#ffffff' })
  const two = await chat(t, { message: 'Draw a flyer: a flyer for the fair, 2 pages', design: ['flyer'], programs: [[paper('design-page', 0), note('w', 'The fair', 60, 300, 690, 200), paper('design-page-b', 900), note('v', 'The map', 960, 300, 690, 200)]], tell: 'Two pages.' }).run()
  assert.equal(two.preview.tell, 'Two pages.')
})

test('when no page can be used it fails in plain words, and nothing lands', async (t) => {
  const over = (id, text, x) => note(id, text, x + 200, 400, 1500, 300, { fontSize: 110, backgroundColor: '#ffffff' })
  const pile = [sheet(1, 0), over('a', 'The elevator', 0), over('b', 'For each home', 0), sheet(2, TWO), over('c', 'We vote Friday', TWO), over('d', 'Bring the letter', TWO)]
  await assert.rejects(chat(t, { programs: [pile, pile] }).run(), (error) => error.reason === 'no_answer' && error.unusable === true)
})

test('a reply that counts more pages than are there is said again by code, by what each is headed', async (t) => {
  const { preview } = await chat(t, { programs: [GOOD], tell: 'Tres diapositivas grandes y claras.' }).run()
  assert.equal(preview.tell, 'Here are 2 slides: “38.400 €” and “1.600 €”.')
})

test('the sentence that brings the missing page draws that one, in its place, at its size, from what they gave for it', async (t) => {
  const short = await chat(t, { programs: [LOST, LOST] }).run(), add = /say “([^”]+)”/.exec(short.preview.tell)[1]
  const history = [{ message: `Draw a slide: ${ASK}`, reply: short.preview.tell }], kept = Object.values(short.nodes).map((options) => ({ options }))
  const one = [note('design-page-2', '', TWO, 0, 1920, 1080, { backgroundColor: '#fff3d6' }), ...second(TWO)]
  for (const message of [add, 'add the missing page']) {
    const c = chat(t, { message, design: null, nodes: kept, history, programs: [one], tell: 'The second slide.' })
    const { nodes, preview } = await c.run()
    assert.deepEqual([c.asked.length, on(nodes, 'b1'), on(nodes, 'a1'), preview.short, preview.tell], [1, 'design-page-2', 'design-page-1', undefined, 'The second slide.'])
    const { design } = JSON.parse(c.asked[0].prompts.at(-1).content)
    assert.deepEqual([design.page.id, design.page.x, design.page.width, design.page.theirWords], ['design-page-2', TWO, 1920, '1.600 € for each of the 24 homes'])
  }
  // with every page there, or none of ours, the same words are read as any others
  assert.equal(pageAdded({ message: add, history, board: { nodes: [...kept, { options: { id: 'design-page-2', xPos: TWO, yPos: 0, width: 1920, height: 1080 } }] } }), null)
  assert.equal(pageAdded({ message: add, history: [], board: { nodes: kept } }), null)
})

test('more than one drawing holds: the first ten, said so, and "go on" draws the rest beside them', async (t) => {
  const page = (n) => [{ ...sheet(n, (n - 1) * TWO), ids: [`design-page-${n}`] }, note(`w${n}`, `Pier ${n}`, (n - 1) * TWO + 200, 300, 1500, 300)]
  const ask = 'Draw a slide: make 12 slides about the piers of our harbor', ten = Array.from({ length: 10 }, (_, i) => page(i + 1)).flat()
  const c = chat(t, { message: ask, programs: [ten], tell: 'Twelve slides.' }), { nodes, preview } = await c.run()
  assert.match(JSON.stringify(c.asked[0].prompts), /They want 12 pages/)
  assert.deepEqual([preview.tell, preview.short], ['I can make up to 10 slides at a time; here are the first 10. Say “go on with the rest” for the others.', undefined])
  const board = Object.values(nodes).map((options) => ({ options })), history = [{ message: ask, reply: preview.tell }]
  for (const message of ['go on with the rest', 'go on']) {
    const rest = chat(t, { message, design: null, nodes: board, history, programs: [[...page(11), ...page(12)]] }), out = await rest.run()
    assert.deepEqual([rest.asked.length, on(out.nodes, 'w12'), out.preview.tell], [1, 'design-page-12', 'Here are 2 slides: “Pier 11” and “Pier 12”.'])
  }
  assert.equal(pageAdded({ message: 'go on', history: [], board: { nodes: board } }), null)
})

test('pages drawn in calls of their own are counted and held to the same', async (t) => {
  const calls = (...plans) => ({ code: `const s = await slatebox.slates.get({ shareId: "demo", limit: 1 });\n${plans.map((operations) => `await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: s.revision, plan: { message: "Page", operations: ${JSON.stringify(operations)} } });`).join('\n')}\nreturn 1` })
  const right = await chat(t, { programs: [calls([sheet(1, 0), ...first()], [sheet(2, TWO), ...second()])] }).run()
  assert.deepEqual([on(right.nodes, 'b1'), right.preview.short], ['design-page-2', undefined])
  const empty = calls([sheet(1, 0), ...first()], [sheet(2, TWO)]), c = chat(t, { programs: [empty, empty], tell: 'Two slides.' }), { nodes, preview } = await c.run()
  assert.deepEqual([c.asked.length, nodes['design-page-2'], preview.short], [2, undefined, true])
  assert.match(preview.tell, /^I made 1 of the 2 slides\./)
  // more than one plan has room for: read all the same
  const many = [sheet(1, 0), ...Array.from({ length: 49 }, (_, i) => note(`d${i}`, `Home ${i}`, 60 + (i % 8) * 225, 40 + Math.floor(i / 8) * 165, 210, 120, { fontSize: 30 }))]
  const wide = await chat(t, { programs: [calls(many, [sheet(2, TWO)]), calls(many, [sheet(2, TWO)])] }).run()
  assert.deepEqual([wide.nodes['design-page-2'], Object.keys(wide.nodes).length, wide.preview.short], [undefined, 50, true])
})

test('a missing page is asked for as quickly in long text as in short', () => {
  const at = (n) => ({ options: { id: `design-page-${n}`, xPos: (n - 1) * TWO, yPos: 0, width: 1920, height: 1080 } }), board = { nodes: [at(1), at(3), note('w', 'The elevator costs 38.400 €', 200, 200, 400, 90)] }
  const asked = (more = '') => `make three slides. One: the elevator costs 38.400 €. Two: the garden party${more}. Three: we vote on Friday`
  const got = (message, was = asked()) => pageAdded({ message, history: [{ message: was, reply: 'Two slides.' }], board })?.pages.map(({ id }) => id) ?? null
  const long = (unit) => unit.repeat(2000).slice(0, 2000)
  for (const unit of ['a', '1', ' ', 'a ', ', ', '. ', '! ', 'a1', '-']) for (const [message, was] of [['add the missing page', asked(` ${long(unit)}`)], [`add the slide about the garden${long(unit)}party`, asked()]]) {
    got(message, was)
    const ms = Math.min(...[0, 1].map(() => { const began = performance.now(); got(message, was); return performance.now() - began }))
    assert.ok(ms < 100, `${JSON.stringify(unit)}: ${Math.round(ms)} ms`)
  }
  for (const text of ['add the slide about the garden party', 'add the slide  about the   garden party , please !', 'add the missing page', 'add slide 2 please']) assert.deepEqual(got(text), ['design-page-2'], text)
  assert.deepEqual(got('add the missing page', asked(` ${long('a')}`)), ['design-page-2'])
})

test('a change to a page, or a page about something else, never brings the one left out; a yes to the offer does', () => {
  const at = (n) => ({ options: { id: `design-page-${n}`, xPos: (n - 1) * TWO, yPos: 0, width: 1920, height: 1080 } }), ask = 'make three slides. One: the elevator costs 38.400 €. Two: the garden party. Three: we vote on Friday'
  const told = pagesSaid({ turns: [ask], noun: 'slide', made: 2, asked: 3, missing: [{ k: 2, subject: 'the garden party' }] }), history = [{ message: ask, reply: told }], board = { nodes: [at(1), at(3)] }, got = (message, on = board, before = history) => pageAdded({ message, history: before, board: on })?.pages.map(({ id, about }) => [id, about])
  for (const text of ['make the first slide darker', 'make the third slide blue', 'make the slide about the elevator bigger', 'add the page number to each slide', 'draw a border around the first slide', 'make the page background green', 'mach die erste Folie dunkler', 'haz la primera diapositiva más oscura', 'add the slide about the elevator', 'no', 'add the missing comma on slide 1', 'add the missing price to the first slide', 'add the missing phone number to the front page', 'zeichne die fehlende Linie auf Seite 1']) assert.equal(got(text), undefined, text)
  for (const text of ['add the slide about the garden party', 'add the garden party slide', 'add the missing page', 'add the slide that is missing', 'zeichne die fehlende Folie', 'draw slide two', 'add slide 2 please, with the garden party', 'add slide 2', 'add the second slide', 'try the second slide again', 'yes', 'Yes please!', 'añade la diapositiva sobre la fiesta']) assert.deepEqual(got(text), [['design-page-2', 'the garden party']], text)
  assert.deepEqual(got('add the slide about parking'), [['design-page-4', 'parking']])
  assert.deepEqual(got('ja bitte', board, [{ message: ask, reply: pagesSaid({ turns: ['drei Folien für die Nachbarn'], noun: 'slide', made: 2, asked: 3, missing: [{ k: 2, subject: 'the garden party' }] }) }]), [['design-page-2', 'the garden party']])
  assert.equal(pageAdded({ message: 'add the slide about the bake sale prices', history: [{ message: 'make three slides. One: the elevator. Two: the garden party with the bake sale. Three: the bake sale prices, cakes 2 €' }], board }), null, 'the page that stands fits better')
  assert.equal(got('yes', { nodes: [at(1), at(2), at(3)] }), undefined, 'nothing is missing any more')
  assert.equal(got('yes', board, [{ message: ask, reply: 'Shall I make it blue?' }]), undefined, 'a yes to something else')
})

test('a number of pages is not the design’s when they tell of the thing it belongs to and ask for another', () => {
  for (const [kind, text] of [['flyer', 'we make an 8-page zine every month. Make a flyer for it'], ['poster', 'We print a 4-page newsletter, now we need a poster for the launch'], ['flyer', 'I create a 12-page comic. A flyer for my table, please'],
    ['flyer', 'we are going to make a 4-page newsletter next month, make a flyer to find writers'], ['flyer', 'Wir machen ein Heft mit 8 Seiten. Mach einen Flyer dafür'], ['poster', 'hacemos un fanzine de 8 páginas, haz un cartel para la fiesta'], ['flyer', 'Unsere Klasse macht eine Zeitung mit 4 Seiten. Mach einen Flyer dafür'], ['flyer', 'A 12-page zine comes out on Friday. Make a flyer for it'], ['flyer', 'A friend writes an 8-page zine. Make a flyer to sell it'], ['flyer', 'We just finished a 24-page comic! Flyer for the launch party June 5'], ['flyer', 'We’ve printed a 16-page cookbook and would like a flyer for the sale']]) { assert.equal(pagesAsked(text, kind), null, text); assert.equal(pagesUnsure(text, kind), false, text) }
  // told of, and nothing else named: one page, and it is said that more can be had
  for (const text of ['we make a 4-page newsletter every month', 'We just finished a 24-page comic']) assert.deepEqual([pagesAsked(text, 'flyer'), pagesUnsure(text, 'flyer')], [null, true], text)
  // asked for, whoever says it
  for (const text of ['can we make a 4-page newsletter?', 'we need a 4-page newsletter', 'I would like you to make a 4-page newsletter', 'to thank everyone, make a 4-page newsletter', 'wir brauchen eine Zeitung mit 4 Seiten', 'make an 8-page booklet for our cooking class', 'we want to print an 8-page booklet for the parish', 'Make a 4-page newsletter, the flyer for the fair goes on page 2']) assert.ok(pagesAsked(text, 'flyer')?.count >= 4, text)
})

test('a piece that is a part of what they ask for takes no page away', () => {
  for (const [text, count] of [['Make a 4-page newsletter for our school. We need a card on page 3 for volunteers', 4], ['Make a 4-page newsletter. On the back I want a poster for the fair', 4], ['Create an 8-page zine about bees, a poster in the middle', 8], ['fais un journal de 4 pages, une affiche au milieu', 4],
    ['a 4-page newsletter: welcome, bake sale, a menu for the lunch, thanks', 4], ['Make a 12-page booklet for the wedding, I need the menu on page 4', 10], ['haz un boletín de 4 páginas, un cartel en la última', 4], ['Make a 4-page newsletter. Also a flyer for the launch', 4], ['We need a 4-page newsletter. Make a card on page 3 for volunteers', 4],
    ['They have asked us for a 4-page newsletter, make it please', 4], ['We have a 4-page newsletter to make for January', 4], ['we print it ourselves: a 4-page newsletter for January', 4], ['wir wollen ein Heft mit 8 Seiten machen', 8]]) assert.equal(pagesAsked(text, 'design')?.count, count, text)
  // a wish, and then another piece: one page, and it is said that more can be had
  for (const text of ['we want to make an 8-page zine. Make a flyer for it', 'We need an 8-page booklet. Make a flyer for it', 'a 4-page newsletter for our club, and I would like a card in it', '8-page zine about bees please. I want a card at the end', 'wir wollen ein Heft mit 8 Seiten machen. Mach einen Flyer dafür']) assert.deepEqual([pagesAsked(text, 'flyer'), pagesUnsure(text, 'flyer')], [null, true], text)
})

test('dozens are counted in every language, and half of one is six', () => {
  assert.deepEqual(['half a dozen slides', 'media docena de diapositivas', 'une demi-douzaine de diapositives', 'ein halbes Dutzend Folien', 'half-a-dozen slides'].map((text) => pagesAsked(text, 'slide')?.count), [6, 6, 6, 6, 6])
  assert.deepEqual(['two dozen slides', 'dos docenas de diapositivas sobre abejas', 'zwei Dutzend Folien', 'deux douzaines de diapos', 'a dozen slides', 'a dozen or so slides'].map((text) => pagesAsked(text, 'slide')?.wanted), [24, 24, 24, 24, 12, 12])
  for (const text of ['a poster for the reading club: a few pages every night', 'a flyer for several pages of our history walk']) assert.equal(pagesUnsure(text, 'poster'), false, text)
})

test('a task handed to the agent says a page left out as well, by name and in the words of the chat', async (t) => {
  const { preview } = await chat(t, { programs: [LOST, LOST] }).run(), said = doneSummary(preview)
  assert.ok(said.startsWith(preview.tell) && /the slide about/i.test(said), said)
  assert.ok(doneSummary({ ...preview, labels: ['x'.repeat(600)] }).length <= 400 && doneSummary({ ...preview, labels: ['x'.repeat(600)] }).startsWith(preview.tell))
  assert.equal(doneSummary({ labels: ['The elevator'] }), 'The elevator')
})

test('a short request keeps its language, and the agent’s own answer says it where their words do not', () => {
  for (const [code, text] of [['es', 'dos diapositivas sobre abejas'], ['de', 'zwei Folien über Bienen'], ['fr', 'deux diapos sur les abeilles'], ['fr', 'un menu recto verso'], ['pt', 'dois slides sobre abelhas'], ['it', 'due diapositive sulle api'], ['nl', 'twee dia’s over bijen'], ['en', 'two slides about bees']]) assert.equal(speechOf(text), code, text)
  assert.deepEqual([speechOf('Bienen'), speechOf('Bienen', 'Zwei Folien über Bienen, mit einem Bild.')], ['en', 'de'])
})

test('it is said in the language they wrote, and each language’s own sentence brings the page', () => {
  for (const [code, ask, noun, subject] of [
    ['es', 'Una carta para el bar, por los dos lados. Frente: las tapas de la casa, 4 €. Reverso: los vinos', 'page', 'los vinos'], ['fr', 'deux diapositives pour la réunion. Première : le toit est à refaire. Deuxième : le vote du 9 mai', 'slide', 'le vote du 9 mai'],
    ['de', 'zwei Folien für das Treffen. Folie 1: der Aufzug kostet 38.400 €. Folie 2: wir stimmen ab', 'slide', 'wir stimmen ab'], ['pt', 'duas páginas para a festa da escola. Página 1: o programa. Página 2: a lista de quem ajuda', 'page', 'a lista de quem ajuda'],
    ['it', 'un menu per il bar della scuola, 2 pagine. Pagina 1: i panini. Pagina 2: le bibite', 'page', 'le bibite'], ['nl', 'twee dia’s voor de bewoners van het huis. Dia 1: de lift. Dia 2: de stemming', 'slide', 'de stemming'],
  ]) {
    assert.equal(speechOf(ask), code, ask)
    const words = pageWords([ask], 2)
    assert.equal(words[1]?.subject, subject, ask)
    for (const missing of [[{ ...words[1], k: 2 }], [{ k: 2 }], [{ k: 2 }, { k: 3, subject }], [{ k: 2 }, { k: 3 }, { k: 4 }], [{ ...words[1], k: 2, sure: false }], [{ ...words[1], k: 2, sure: false }, { k: 3, subject, sure: false }]]) {
      const told = pagesSaid({ turns: [ask], noun, made: 1, asked: 2, missing }), add = /[“«„‘]\s?((?:add|añade|ajoute|zeichne|adicione|aggiungi|teken) .+?)(?=\s?[”»“’](?!\p{L}))/u.exec(told)[1]
      const board = { nodes: [{ options: { id: 'design-page-1', xPos: 0, yPos: 0, width: 816, height: 1056 } }] }, label = noun === 'slide' ? 'slide' : 'menu'
      assert.equal(pageAdded({ message: add, history: [{ message: `Draw a ${label}: ${ask}`, reply: told }], board })?.pages[0].id, 'design-page-2', told)
    }
  }
})

test('slides typed on a slate are pages too, with no word of the agent for it', async (t) => {
  const c = chat(t, { message: `make ${ASK}`, design: null, programs: [WRONG['both pages on one spot']] })
  assert.equal(on((await c.run()).nodes, 'b1'), 'design-page-2')
})

test('one page is read as before', async (t) => {
  const c = chat(t, { message: 'Draw a sign: open late', design: ['sign'], programs: [[note('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffffff' }), note('w', 'Open late', 60, 300, 690, 200)]], tell: 'A plain sign.' })
  const { preview } = await c.run()
  assert.deepEqual([c.asked.length, preview.tell, preview.short], [1, 'A plain sign.', undefined])
})

test('a draft has an end: past it the best try is shown, or it is said', async () => {
  let clock = 0
  const run = async () => ({ status: 'completed', calls: [], context: { writes: [{ method: 'slates.applyOperations', mode: 'preview', input: { shareId: 'demo', mode: 'preview' }, body: {} }] } })
  const slow = (judge) => execChat({ model: async ({ deadline }) => { assert.equal(deadline, DRAFT_MOST_MS); clock += DRAFT_MOST_MS; return { toolCall: { name: 'exec', arguments: { code: 'x' } } } }, manifest: { methods: [], types: {} }, tool: { name: 'exec', parameters: {} }, shareId: 'demo', board: { nodes: [] }, message: 'draw a plan', run, judge, now: () => clock })
  assert.equal((await slow(() => ({ why: 'again', stands: true }))).writes.length, 1)
  clock = 0
  await assert.rejects(slow(() => 'only placeholders'), (error) => error.reason === 'slow')
  assert.match(chatUnavailableWords({ reason: 'slow' }, { design: 'menu' }), /^The menu took longer than I wait for.*try again/)
})

// ---- the talk ---------------------------------------------------------------------------------------------------------

const PLAN = { title: 'Residents', blurb: 'Two slides.', icon: 'plan', summary: 'They want two slides.', read: '', next: '', boards: [{ kind: 'slate', name: 'Slides', brief: 'Draw two slides: elevator 38,400 euros.', why: 'They asked.' }] }
function talk(answers = []) {
  const fallbacks = []
  const start = createStartInterview({
    loadUser: async (id) => ({ _id: id }), profile: {}, connectedTools: async () => [], surfaceOff: async () => null, modelMissing: async () => false, allowed: async () => {}, lock: async () => async () => {}, run: (_user, fn) => fn(), tiles: {},
    request: async () => answers.shift() ?? { abort: true, shape: true },
    talk: { canWrite: async () => true, savePlan: async () => {}, fallback: async (_user, _share, plan) => { fallbacks.push(plan) } },
  })
  return { fallbacks, turn: (message, history = []) => start.turn({ userId: 'u' }, { shareId: 's', message, history }) }
}
const planned = (plan) => ({ toolCall: { name: PLAN_TOOL_NAME, arguments: plan } })

test('slides asked for by number are drawn from the person’s own words, their figures as they wrote them', async () => {
  const { plan } = await talk([planned(PLAN)]).turn(ASK)
  assert.deepEqual([plan.boards[0].design, drawBriefOf(plan)], [['slide'], `Draw a slide: ${ASK}`])
  // with only a subject given, what the agent thought of goes along
  const thin = (await talk([planned(PLAN)]).turn('two slides about photosynthesis')).plan
  assert.match(drawBriefOf(thin), /^Draw a slide: two slides about photosynthesis\nThen: Draw two slides: elevator/)
})

test('a design asked for gets its page when the agent gives no answer that can be used', async () => {
  for (const [ask, label] of [['a poster for the choir at stmarks.org, Friday at 7', 'poster'], ['our price list for the salon, cut $30, color $80', 'menu'], [ASK, 'slide']]) {
    const w = talk(), { plan } = await w.turn(ask)
    assert.deepEqual([plan.boards[0].design, w.fallbacks.length], [[label], 0], ask)
    assert.ok(drawBriefOf(plan).endsWith(ask))
  }
  // words that name no kind of thing are drawn as what they are; a question is no drawing
  const { plan } = await talk().turn('something for our window that says closed until Monday')
  assert.match(drawBriefOf(plan), /^Draw what this asks for: something for our window/)
  for (const text of ['how do our refunds work?', 'hello there']) await assert.rejects(talk().turn(text), (error) => error.message === START_WORDS.failed, text)
})

test('what was built is said by its name', () => {
  const boards = [{ kind: 'component', name: 'January letter' }, { kind: 'slate', name: 'Map' }, { kind: 'grid', name: 'Sign-up sheet' }]
  assert.equal(builtWords({ boards }, 2), 'January letter and Sign-up sheet are on your slate now. Tell me here what to change.')
  assert.equal(builtWords({ boards }, 1), 'January letter is on your slate now. Tell me here what to change.')
})
