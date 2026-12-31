// The agent says what is a design, and its latest answer stands (2026-12-22). What the reviews of "asked for a design, get a
// design" found, each kept from coming back: work that names a flyer became one, an edit of a slate was drawn as a new
// design, a change of mind came undone, a question about the design was dropped, an old time was missed, words nobody gave
// were printed. The lists are in fixtures/design-readings.json; the agent is a stand-in that answers as told, no network.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { DESIGN_LABELS, briefTurns, designBrief, designOf, designRoom, designSpec, plainDesign } from '../web/app/imports/api/common/design/request.mjs'
import { namedKind, planKindProblem } from '../web/app/imports/api/common/start-kind.mjs'
import { designPlan } from '../web/app/imports/api/common/design/start-plan.mjs'
import { ASK_TOOL_NAME, AUTO_GO, PLAN_NOW, PLAN_TOOL_NAME, START_WORDS, planTurnText } from '../web/app/imports/api/common/start-interview.mjs'
import { resolveFirstText, textRoute } from '../web/app/imports/api/common/first-slate.mjs'
import { matchSharePresent } from '../web/app/imports/api/common/chat-intents/share-present.mjs'
import settledDesign from '../web/app/imports/api/common/design/settled.mjs'
import { createStartInterview } from '../web/app/server/start/interview-core.mjs'
import { createTalkBuild, drawBriefOf } from '../web/app/server/start/talk-build.mjs'
import { readGiven } from '../web/app/server/exec/design-words.mjs'
import { createDesigns, designContext as contextOf, designLines, designProblem, designWarning, fitDesignPlan, sizeThatFits } from '../web/app/server/exec/design-draft.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { execChat, infographicCall } from '../web/app/server/methods/ai/exec-chat.mjs'
import { nameCandidates } from '../web/app/server/common/site-guess.mjs'
import { ogCardMeasure } from '../web/app/server/methods/presentationCard.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { PICTURE_LIMITS, slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { illustratedPlan } from '../web/app/imports/api/common/infographics/plate.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { ASKS, costOf, run as askAll } from './design-intent-asks.mjs'

process.env.SLATEBOX_INFOGRAPHICS = '1'
process.env.SLATEBOX_DESIGN = '1'

const LISTS = JSON.parse(readFileSync(new URL('./fixtures/design-readings.json', import.meta.url), 'utf8'))
const DRAWINGS = JSON.parse(readFileSync(new URL('./fixtures/design-drawings.json', import.meta.url), 'utf8'))
const NOW = new Date('2026-12-21T15:00:00Z')
// a drawing's brief as the plan writes it ("Draw a flyer: ..."), with the designs it names
const labelsOf = (brief) => /^Draw ([^:]+):/.exec(brief)[1].split(/, | and /).map((label) => label.replace(/^an? /, ''))
const designContext = (brief, ...rest) => contextOf(designOf(labelsOf(brief)), brief, ...rest)

// ---- what is settled before the agent answers ------------------------------------------------------------------------

// an opening, a design's name, one short subject, and only days, times, prices or a street address after it
const PLAIN = [['make me a flyer for our bake sale on Saturday', 'flyer'], ['Design a logo for my dog walking business', 'logo'], ['a birthday card for my aunt', 'card'], ['I need an invitation for our dinner, May 2 at 7', 'invitation'],
  ['make me a flyer for our church bake sale', 'flyer'], ['a flyer for our yard sale Saturday 8 to 2, 114 Alder St', 'flyer'], ['create a flyer for the spring fair, June 7, 10am to 4pm, free', 'flyer'], ['can you make a flyer for our car wash on Saturday, $5 a car', 'flyer'],
  ['please design a business card for my bakery', 'business card'], ['we need a door hanger for our cleaning service', 'door hanger'], ['make a thank you card for my son\u2019s teacher', 'card'], ['make an Instagram post for our grand opening, 9 January at noon', 'post']]
const WORK = [...LISTS.sixty.not, ...LISTS.sixty.edits, ...LISTS.work, ...LISTS.unread, ...LISTS.changes, ...LISTS.after, ...LISTS.questions, ...LISTS.invites, ...LISTS.tasks, ...LISTS.edits]

test('only a first message that is plainly and only a design is settled without the agent', () => {
  assert.deepEqual(WORK.filter((text) => plainDesign(text)), [])
  for (const [text, label] of PLAIN) assert.equal(plainDesign(text)?.label, label, text)
  // something before it, somebody else, a second thing, an address, a question, nothing to put on it
  for (const text of ['tomorrow make me a flyer for the sale', 'make a flyer for the sale and send it to ana@acme.com', 'make a flyer for the sale and a sign-up sheet', 'ask Ana to design a logo for the club',
    'a flyer for the sale, then plan the day', 'make me a flyer', 'design a logo for whom?', 'a poster about bees', 'a flyer: ask Dana to print it', ...LISTS.more])
    assert.equal(plainDesign(text), null, text)
})

test('a plain first message is planned from its own words, and no agent is asked', async () => {
  for (const [text, label] of PLAIN) {
    const { plan, asked } = await answered(PLAN, text)
    assert.equal(asked, 0, text)
    assert.deepEqual([plan.boards.length, plan.boards[0].design, plan.boards[0].brief], [1, [label], `Draw ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}: ${text}`], text)
  }
})

test('an ordinary list opens its board at once, whatever printed thing a line of it names', () => {
  for (const text of ['call mom 555-0101, buy milk, gym 6pm monday', 'flights friday 7am, hotel $120, dinner 8pm', 'meeting friday 3pm agenda: budget, hiring, office', 'research, design, launch May 5',
    'send the invitations, book the hall, order the cake', 'new sign, paint door, fix gutter', 'update the menu, train staff, reprint price list']) assert.equal(textRoute(text), 'structured', text)
  for (const text of ['Order placed -> Packed -> Shipped', 'draft invitation -> approve -> print -> post']) assert.deepEqual([textRoute(text), resolveFirstText(text).route], ['structured', 'steps'], text)
  for (const text of ['make me a flyer', 'wedding invite for Anna and Marcus', 'jar labels for my honey']) assert.equal(textRoute(text), 'talk', text)
})

test('a very long message is read as fast as a short one', () => {
  const long = `make a flyer ${'story post label sign '.repeat(290)}`.slice(0, 6000)
  const started = performance.now()
  for (let i = 0; i < 5; i += 1) { plainDesign(long); textRoute(long) }
  const took = (performance.now() - started) / 5
  assert.ok(took < 700, `${Math.round(took)} ms`)
})

test('a poster is one of facts or one to hang up: whichever the agent plans stands', () => {
  const poster = { id: 'infographic', label: 'infographic', board: 'infographic', open: true }
  assert.equal(planKindProblem({ title: 'Bees', boards: [{ kind: 'slate', name: 'Bees', brief: 'Draw a poster' }] }, poster), null)
  assert.ok(planKindProblem({ title: 'Bees', boards: [{ kind: 'slate', name: 'Bees', brief: 'Draw bees' }] }, { ...poster, open: false }))
})

test('a size is what they said of the piece, never a street, a sport or a price', () => {
  const page = (text) => { const { width, height, asked } = designSpec([text], designOf(/poster|banner/.exec(text)?.[0] ?? 'flyer'), NOW).page; return [width, height, Boolean(asked)] }
  assert.deepEqual(page('landscape flyer for the fair May 2'), [1056, 816, true])
  assert.deepEqual(page('wide poster for the fair May 2'), [1056, 816, true])
  assert.deepEqual(page('vertical banner 2 x 6 feet for our stand: Welcome'), [1600, 4800, true])
  assert.deepEqual(page('tabloid size poster for the fair'), [1056, 1632, true])
  assert.deepEqual(page('poster 18x24 jazz night'), [1728, 2304, true])
  assert.deepEqual(page('A4 flyer for my landscape gardening business'), [794, 1123, true])
  for (const text of ['flyer for the farmers market in Town Square, Saturday 9 to 1', 'flyer for 1:1 tutoring sessions, $30 an hour', 'flyer for our 5x5 basketball tournament May 2', 'flyer: photo prints, 4x6 for $1, 8x10 for $5'])
    assert.deepEqual(page(text), [816, 1056, false], text)
})

test('a brief holds every word they gave, or they are asked to shorten them: none is cut', () => {
  const flyer = designOf('flyer')
  // Restated (6,000 characters, 2026-12-26): one message holds that many, where it held 1,200
  assert.equal(designBrief([`a flyer for the cleanup. ${'Bring gloves and a rake. '.repeat(260)}Call 555-0164`], flyer), null)
  assert.match(designBrief([`a flyer for the cleanup. ${'Bring gloves. '.repeat(400)}Call 555-0164`], flyer), /555-0164$/)
})

test('a company of two words is looked up; a person is not', () => {
  for (const [text, name] of [['research plan for the company Dollar General', 'dollar'], ['architecture of the website of Hugging Face', 'hugging'], ['how the company Blue Apron ships', 'blue'], ['compare the companies Goldman Sachs and Capital One', 'goldman'], ['competitor map for our shop Home Depot', 'home']])
    assert.ok(nameCandidates(text).includes(name), text)
  for (const text of ['the page for Ana Ruiz and Tom Okafor', 'a wedding website for Ana Ruiz and Tom Okafor', 'a card for Ifeoma Nwosu']) assert.deepEqual(nameCandidates(text), [], text)
})

// ---- the talk --------------------------------------------------------------------------------------------------------

const PLAN = { title: 'Yard sale', blurb: 'What to do before the sale.', icon: 'plan', summary: 'They want a list for the sale.', read: '', next: 'Anything else to add?', boards: [{ kind: 'grid', name: 'Before the sale', brief: 'A printable list of what to do before the yard sale, with a box to tick.', why: 'To tick off' }] }
function talk({ answers = [], guest = false, refuse = false } = {}) {
  const asked = [], saved = [], fallbacks = [], guesses = []
  const start = createStartInterview({
    loadUser: async (id) => ({ _id: id, isAnonymous: guest }), profile: {}, connectedTools: async () => [], surfaceOff: async () => null, modelMissing: async () => false,
    allowed: async () => { if (refuse) throw Object.assign(new Error('You’ve used today’s free agent turns.'), { status: 402, code: 'ai-today' }) },
    lock: async () => async () => {}, run: (_user, fn) => fn(), tiles: {},
    request: async (req) => { asked.push(req); return answers.shift() ?? { abort: true, shape: true } },
    siteReader: { guess: async (names) => { guesses.push(names); return { sites: [] } }, read: async (host) => ({ ok: false, host }) },
    talk: { canWrite: async () => true, savePlan: async (_user, _share, kept) => { saved.push(kept) }, fallback: async (_user, _share, plan) => { fallbacks.push(plan) } },
  })
  return { asked, saved, fallbacks, guesses, turn: (message, more = {}) => start.turn({ userId: 'u' }, { shareId: 's', message, ...more }) }
}
const FLYER_ASK = 'a flyer for our yard sale Saturday 8 to 2'
const planned = (...words) => words.flatMap((content) => [{ role: 'user', content }, { role: 'assistant', content: 'Here is the plan.' }])
const answer = (plan) => ({ toolCall: { name: PLAN_TOOL_NAME, arguments: plan } })
const DESIGN = (...labels) => ({ ...PLAN, boards: [{ kind: 'slate', name: 'The design', brief: 'Draw it. FREE COFFEE for all, by Dana.', why: 'They asked.', design: labels }] })
// one talk: `words` said so far, the agent answering the last of them with `plan`
async function answered(plan, ...words) {
  const w = talk({ answers: [answer(plan)] })
  const out = await w.turn(words.at(-1), { history: planned(...words.slice(0, -1)) })
  return { ...out, asked: w.asked.length, saved: w.saved }
}

test('the sixty ordinary requests: a design is what the agent says is one, and everything else is what it planned', async () => {
  for (const text of LISTS.sixty.designs) {
    const { plan, asked } = await answered(DESIGN('flyer'), text)
    assert.equal(asked, plainDesign(text) ? 0 : 1, text)
    assert.equal(plan.boards.length, 1, text)
    assert.ok(plan.boards[0].kind === 'slate' && plan.boards[0].design.length === 1, text)
    assert.deepEqual(briefTurns(plan.boards[0].brief).turns, [text.replace(/\s+/g, ' ')], text)
    assert.doesNotMatch(plan.boards[0].brief, /FREE COFFEE/, 'never the retelling')
  }
  for (const text of [...LISTS.sixty.not, ...LISTS.sixty.edits, ...LISTS.work]) {
    const { plan, asked } = await answered({ ...PLAN, boards: [{ ...PLAN.boards[0], kind: 'component', brief: 'Lanes: To do, Doing, Done.' }] }, text)
    assert.equal(asked, 1, text)
    assert.ok(plan.boards.every((board) => !board.design && !/^Draw a (?:flyer|card|menu|invitation|certificate|poster|post)\b/.test(board.brief)), text)
  }
})

test('thirty changes of mind: the agent hears each, its answer stands, and what comes next stays with it', async () => {
  for (const change of LISTS.changes) {
    const { plan, asked } = await answered(PLAN, FLYER_ASK, change)
    assert.equal(asked, 1, change)
    // (a kanban or a timeline they name is made as one, as anywhere on /new)
    const stands = (boards, words) => (namedKind(change) ? assert.ok(boards.every((board) => !board.design && !/flyer:/.test(board.brief)), words) : assert.deepEqual(boards, PLAN.boards, words))
    stands(plan.boards, change)
    for (const next of LISTS.after) stands((await answered(PLAN, FLYER_ASK, change, next)).plan.boards, `${change} / ${next}`)
  }
  // and back again, when the agent says so
  const back = await answered(DESIGN('flyer'), FLYER_ASK, 'make it a to-do list', 'back to the flyer please')
  assert.deepEqual(back.plan.boards[0].design, ['flyer'])
})

test('twenty-four questions about the design: every one is on its brief, whole and in order', async () => {
  for (const question of LISTS.questions) {
    for (const words of [[FLYER_ASK, question], [FLYER_ASK, question, 'add 114 Alder St'], [FLYER_ASK, 'good', question, 'and the title in red']]) {
      const { plan, asked } = await answered(DESIGN('flyer'), ...words)
      assert.equal(asked, 1, question)
      assert.equal(plan.boards[0].brief, `Draw a flyer: ${words.join('\nThen: ')}\n(Later words change earlier ones.)`)
      assert.deepEqual(briefTurns(plan.boards[0].brief).turns, words)
    }
  }
})

test('a later message is the agent\u2019s, even one that is plainly a design on its own', async () => {
  const later = 'make me a flyer for our bake sale on Saturday'
  assert.ok(plainDesign(later))
  const { plan, asked } = await answered(PLAN, 'plan our bake sale', later)
  assert.equal(asked, 1)
  assert.deepEqual(plan.boards, PLAN.boards)
})

test('a design the agent plans is taken as it is, whatever kind of board their words name', async () => {
  const w = talk({ answers: [answer(DESIGN('flyer')), answer(PLAN)] })
  const { plan } = await w.turn('a kanban for the sale, or no: something to hang up about it')
  assert.equal(w.asked[0].validateResponse(answer(DESIGN('flyer'))), null)
  assert.ok(w.asked[0].validateResponse(answer(PLAN)), 'a plan of something else is asked for again')
  assert.deepEqual([w.asked.length, plan.boards[0].design], [1, ['flyer']])
})

test('building the plan keeps on the slate that its drawing is a design', async () => {
  const { plan } = await answered(DESIGN('flyer'), 'something to hang up about the sale')
  const slate = { options: { startTalk: { state: 'planned', plan } } }
  const out = await createTalkBuild({ loadUser: async (id) => ({ _id: id }), talkOf: async () => slate.options.startTalk, setTalk: async (_id, patch) => { Object.assign(slate.options.startTalk, patch) } }).build({ userId: 'u' }, { shareId: 's' })
  assert.deepEqual([out.design, slate.options.startTalk.design], [['flyer'], ['flyer']])
  assert.deepEqual(settledDesign(slate, out.drawBrief), ['flyer'])
})

test('a question about something else is answered by the agent', async () => {
  const w = talk({ answers: [{ toolCall: { name: ASK_TOOL_NAME, arguments: { question: 'It is free to start. Shall I draw the flyer?' } } }] })
  const { reply } = await w.turn('how much does Slatebox cost?', { history: planned(FLYER_ASK) })
  assert.equal(w.asked.length, 1)
  assert.match(reply, /free to start/)
})

test('the page’s own "make the plan" is no word of theirs, and the agent asks what goes on an empty design', async () => {
  for (const go of [PLAN_NOW, AUTO_GO]) {
    const w = talk({ answers: [answer(DESIGN('post'))] })
    const { plan } = await w.turn(go, { history: planned('make me a post', 'bake sale Saturday at 10'), planNow: true })
    assert.deepEqual(briefTurns(plan.boards[0].brief).turns, ['make me a post', 'bake sale Saturday at 10'])
  }
  const w = talk({ answers: [{ toolCall: { name: ASK_TOOL_NAME, arguments: { question: 'What is the post for?' } } }] })
  assert.match((await w.turn('make me a post')).reply, /What is the post for/)
  assert.equal(w.asked.length, 1)
})

test('the design the agent planned is drawn whatever its words are about; a message a person writes is read as on any slate', () => {
  const brief = `Draw a flyer: ${FLYER_ASK}, share it with everyone`
  const board = { options: { startTalk: { drawBrief: brief, design: ['flyer'] } } }
  assert.deepEqual(settledDesign(board, brief), ['flyer'])
  for (const text of [FLYER_ASK, ...LISTS.invites, ...LISTS.tasks]) assert.equal(settledDesign(board, text), null, text)
  assert.equal(settledDesign({ options: { startTalk: { drawBrief: brief } } }, brief), null)
})

test('asking to send an invitation opens the share card', () => {
  for (const text of LISTS.invites.filter((each) => each.includes('@'))) {
    assert.equal(matchSharePresent(text, { rooms: true, live: true, places: true })?.intent, 'share.email', text)
    assert.equal(settledDesign({ options: {} }, text), null, text)
  }
})

test('words too long for a flyer are asked to be shortened, and only what they send then is used', async () => {
  // Restated (6,000 characters, 2026-12-26): one message holds that many now, so only words said over two turns are too long
  const history = [{ role: 'user', content: `make me a flyer. ${'It is for our street. '.repeat(40)}` }, { role: 'assistant', content: 'What is the flyer for?' }]
  const long = `The street cleanup. ${'Bring gloves and a rake. '.repeat(230)}Thanks all. Call 555-0164`
  const first = await talk({ answers: [answer(DESIGN('flyer'))] }).turn(long, { history })
  assert.equal(first.plan, undefined)
  assert.match(first.reply, /6,000/)
  // the length it names is one that fits, for every kind and for four at once
  for (const labels of [...DESIGN_LABELS.map((label) => [label]), ['gift certificate', 'business card', 'photo book page', 't-shirt design']]) {
    const design = designOf(labels), room = designRoom(design)
    assert.ok(room >= 5950 && designBrief(['x'.repeat(room)], design), labels.join())
  }
  const { plan } = await talk({ answers: [answer(DESIGN('flyer'))] }).turn('cleanup, April 10 at 9, call 555-0164', { history: [...history, { role: 'user', content: long }, { role: 'assistant', content: first.reply }] })
  assert.equal(plan.boards[0].brief, 'Draw a flyer: cleanup, April 10 at 9, call 555-0164')
})

test('what they want beside the design is planned too', async () => {
  const ask = 'I need a flyer and a sign-up sheet for the picnic, May 3 at noon in Hill Park'
  const { plan, asked } = await answered({ ...PLAN, boards: [...DESIGN('flyer').boards, PLAN.boards[0]] }, ask)
  assert.equal(asked, 1)
  assert.deepEqual(plan.boards.map((board) => board.kind), ['slate', 'grid'])
  assert.equal(plan.boards[0].brief, `Draw a flyer: ${ask}`)
  assert.deepEqual(plan.boards[1], PLAN.boards[0])
})

test('a flyer, a poster and an invitation are three pages on one slate', () => {
  const ask = 'a flyer, a poster and an invitation for our gala May 2 at 7'
  const { brief } = designPlan([ask], designOf(['flyer', 'poster', 'invitation'])).boards[0]
  assert.match(brief, /^Draw a flyer, a poster and an invitation: /)
  const design = designContext(brief, null, NOW)
  assert.deepEqual(designLines(design).pages.map((page) => page.id), ['design-page-1', 'design-page-2', 'design-page-3'])
  const [first, second, third] = design.pages
  assert.ok(second.x >= first.x + first.width && third.x >= second.x + second.width)
})

test('a guest with no turns left never gets a task board for a flyer; other words still get theirs', async () => {
  const w = talk({ guest: true, refuse: true })
  await assert.rejects(w.turn(FLYER_ASK), (error) => error.details?.fallback === undefined)
  assert.equal(w.fallbacks.length, 0)
  const plain = talk({ guest: true, refuse: true })
  await assert.rejects(plain.turn('plan my week'), (error) => Boolean(error.details?.fallback))
  // work that only mentions a design is work
  for (const text of ['make a logo review checklist for the team', 'a flyer distribution plan: print, fold, hand out', 'we need a flyer drop schedule for saturday', 'create an invitation tracker']) {
    const work = talk({ guest: true, refuse: true })
    await assert.rejects(work.turn(text), (error) => Boolean(error.details?.fallback), text)
  }
  // the agent's latest plan says what the talk is about now
  const said = (...plans) => plans.flatMap((plan, i) => [{ role: 'user', content: i ? 'make it a checklist' : FLYER_ASK }, { role: 'assistant', content: planTurnText(plan) }])
  for (const [history, board] of [[said(DESIGN('flyer')), false], [said(DESIGN('flyer', 'poster'), PLAN), true], [said(DESIGN('flyer'), PLAN, DESIGN('flyer')), false]]) {
    const later = talk({ guest: true, refuse: true })
    await assert.rejects(later.turn('add buy signs', { history }), (error) => Boolean(error.details?.fallback) === board)
  }
})

test('words of a flyer that name a board do not make one of what they ask for after it', async () => {
  const { plan } = await answered(PLAN, 'make a flyer for our retro night', 'a checklist of what to do before it')
  assert.deepEqual(plan.boards, PLAN.boards)
})

test('what they typed reaches the drawing to the letter, < and > included', async () => {
  const ask = 'a flyer for the fair, kids <5 free, adults >12 pay $3, doors 7 -> show 8'
  const { plan } = await answered(DESIGN('flyer'), ask)
  assert.equal(drawBriefOf(plan), `Draw a flyer: ${ask}`)
  assert.equal(settledDesign({ options: { startTalk: { drawBrief: drawBriefOf(plan), design: plan.boards[0].design } } }, drawBriefOf(plan))[0], 'flyer')
  assert.equal(drawBriefOf({ boards: [{ kind: 'slate', brief: 'Draw a <b>map</b>' }] }), 'Draw a bmap/b')
})

test('no site is guessed from the names on a design', async () => {
  const w = talk({ answers: [answer(DESIGN('flyer'))] })
  await w.turn('a flyer and a sign-up sheet for a day out with Bluebird, May 3')
  assert.equal(w.guesses.length, 0)
  const other = talk({ answers: [{ toolCall: { name: ASK_TOOL_NAME, arguments: { question: 'Which part?' } } }] })
  await other.turn('explain how the company Stripe works')
  assert.equal(other.guesses.length, 1)
})

test('when the agent cannot answer, a plain design is still made from their words, and a talk about one never gets a task board', async () => {
  const { plan } = await talk().turn(FLYER_ASK)
  assert.equal(plan.boards[0].brief, `Draw a flyer: ${FLYER_ASK}`)
  // Restated (a design asked for always gets its page, 2026-12-28): one the agent has to read is made from their words too when
  // it gives no answer that can be used; before, the person was told to try again. It is no board of tasks either
  const w = talk(), ask = 'a flyer for our yard sale at yardly.com, Saturday 8 to 2, for our product launch'
  assert.equal((await w.turn(ask)).plan.boards[0].brief, `Draw a flyer: ${ask}`)
  assert.equal(w.asked.length, 1, 'a site they named is read by the agent')
  assert.equal(w.fallbacks.length, 0)
  // words that would open a job's board anywhere else
  const later = talk(), other = talk()
  assert.equal((await later.turn('it is for our product launch', { history: planned(FLYER_ASK) })).plan.boards[0].design[0], 'flyer')
  assert.equal(later.fallbacks.length, 0)
  await other.turn('it is for our product launch', { history: planned('something for Friday') })
  assert.equal(other.fallbacks.length, 1)
})

test('the talk never names a model the person did not choose', async () => {
  const words = 'Acme-9 cannot call tools. Choose another model in your AI settings.'
  const failed = (chosen) => talk({ answers: [{ abort: true, capability: true, abortMessage: words, chosenLabel: 'Acme-9', chosen }] }).turn('explain how our refunds work')
  await assert.rejects(failed('server'), (error) => error.message === START_WORDS.failed)
  await assert.rejects(failed('me:key1'), (error) => error.message === words)
})

test('the forty requests for the real agent: twenty of each, ten changes of mind, a table, and a stop at the set spend', async () => {
  assert.deepEqual([ASKS.length, ASKS.filter((item) => item.design).length, ASKS.filter((item) => item.before).length], [40, 20, 10])
  // the same talk with a stand-in that answers right, but for one
  const wrong = 'postcards from our trip, map them'
  const open = async () => {
    let start
    return { close() {}, slow: async (method, first, message) => {
      if (method === 'canvasConversation.preview') return { canvas: { nodes: [{ options: { id: ASKS.find((item) => item.text === message).design ? 'design-page' : 'n1' } }] } }
      if (method !== 'start.interview.turn') { start = 's'; return start }
      const wants = ASKS.find((item) => item.text === first.message)
      return talk({ answers: [answer(wants.design || first.message === wrong ? DESIGN('flyer') : PLAN)] }).turn(first.message, { history: first.history ?? [] })
    } }
  }
  const said = []
  const all = await askAll({ base: 'http://localhost', open, spend: 1, say: (text) => said.push(text) })
  assert.deepEqual([all.right, all.wrong], [39, 1])
  assert.match(said.find((text) => text.includes(wrong)), /^WRONG \| not +\| flyer/)
  const some = await askAll({ base: 'http://localhost', open, spend: 0.01, say: (text) => said.push(text) })
  assert.ok(some.spent <= 0.01 && some.rows.length < 12 && said.some((text) => /^Stopped/.test(text)))
  assert.equal(costOf(ASKS[0]), 0, 'a plain first message asks no agent')
})

// ---- judging a drawing -----------------------------------------------------------------------------------------------

const ASK = 'Draw a flyer: yard sale, Saturday 8 to 2, 114 Alder St, tools and a couch'
const note = (id, text, x, y, width, height, more = {}) => ({ options: { id, text, xPos: x, yPos: y, width, height, fontSize: 40, backgroundColor: 'transparent', foregroundColor: '#1b1b1b', opacity: 1, ...more } })
const PAGE = note('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffe14d' })
const GOOD = [PAGE, note('a', 'Yard sale', 60, 60, 696, 160), note('b', 'Saturday 8 to 2', 60, 260, 696, 100), note('c', '114 Alder St', 60, 400, 696, 100), note('d', 'Tools and a couch', 60, 540, 696, 100)]

const flyerOf = (turns) => ({ message: designBrief(turns, designOf('flyer')), design: ['flyer'] })
const sheet = (lines) => [add('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffffff' }), ...lines.map((text, i) => add(`w${i}`, text, 60, 60 + i * 160, 690, 140))]
const kept = (nodes) => Object.values(nodes).map(({ options }) => options.text).filter(Boolean)
const checked = (said, lines, workedOut) => {
  const design = { ...designContext(designBrief([said].flat(), designOf('flyer')), null, NOW), workedOut }, nodes = lines.map((text, i) => note(`n${i}`, text, 0, 0, 100, 100))
  return { words: designWarning(nodes, design), again: Boolean(designProblem(nodes, design)) }
}
const checkOf = (preview) => preview.warnings.find((warning) => warning.rule === 'design_check')?.words ?? null

test('a drawing that says it correctly, in any form, is kept to the letter, drawn once, with no warning', async (t) => {
  assert.ok(DRAWINGS.right.length >= 119)
  let world
  for (const [i, [turns, lines, workedOut, words = null]] of DRAWINGS.right.entries()) {
    if (i % 10 === 0) world = newWorld(t) // one person makes so many changes a minute
    const c = chat(t, { world, ...flyerOf(turns), workedOut, programs: [program(sheet(lines))] })
    const { nodes, preview } = await c.run()
    assert.deepEqual([kept(nodes), checkOf(preview), c.asked.length], [lines, words, 1], turns.join(' / '))
  }
})

test('what they say about allergies is named above Keep when the drawing lacks it, though a wish about the look stands beside it', async (t) => {
  const world = newWorld(t), ask = 'Bake sale on Saturday at Town Hall. The letters should be big, no nuts in anything'
  for (const [lines, words] of [[['Bake sale', 'Saturday, Town Hall'], 'Allergies and safety: “no nuts in anything” not on it.'], [['Bake sale', 'Saturday, Town Hall', 'No nuts in anything'], null]]) {
    const c = chat(t, { world, ...flyerOf([ask]), programs: [program(sheet(lines))] })
    const { nodes, preview } = await c.run()
    assert.deepEqual([kept(nodes), checkOf(preview), c.asked.length], [lines, words, 1])
  }
})

test('a contact or a price that is missing is asked for once more, one nobody gave never is, and both are said', async (t) => {
  let world
  for (const [i, [turns, lines, words, again]] of DRAWINGS.wrong.entries()) {
    if (i % 10 === 0) world = newWorld(t)
    const c = chat(t, { world, ...flyerOf(turns), programs: [program(sheet(lines)), program(sheet(lines)), program(sheet(lines))] })
    const { nodes, preview } = await c.run()
    // (a row with a full stop is the whole sentence, in the language they asked in)
    assert.deepEqual([kept(nodes), checkOf(preview), c.asked.length], [lines, words.endsWith('.') ? words : `Check it before you use it: ${words}.`, again ? 2 : 1], turns.join(' / '))
  }
})

test('one contact or price in many forms is the same one, and other numbers are neither', () => {
  for (const [said, lines, workedOut, words = null] of DRAWINGS.same) assert.equal(checked(said, lines, workedOut).words, words, `${said} / ${lines}`)
  for (const [said, lines] of DRAWINGS.other) assert.ok(checked(said, lines).words, `${said} / ${lines}`)
})

test('on a brief with one price every other price is told, however round, and theirs is asked for again', () => {
  let tried = 0
  for (const [brief, right, price] of DRAWINGS.onePrice.briefs) for (const other of DRAWINGS.onePrice.others.map((n) => `${price[0]}${n}`).filter((each) => each !== price)) {
    tried += 1
    // (the one in German is told in German)
    const german = brief.startsWith('Flyer Flohmarkt'), shows = german ? `darauf steht ${other}, das hast du nicht angegeben` : `it shows ${other}, which you did not give`
    assert.equal(checked(brief, [...right, price, `Win ${other}`]).words, `${german ? 'Bitte vor dem Verwenden prüfen' : 'Check it before you use it'}: ${shows}.`, brief)
    const swapped = checked(brief, [...right, other])
    assert.ok(swapped.again && swapped.words.includes(shows) && (german ? /nicht auf der Seite: / : / is not on it/).test(swapped.words), `${brief} / ${other}`)
  }
  assert.equal(tried, 202)
})

test('a price said in words is theirs, that one and no other; a sum left open may be any', () => {
  const said = [['quiz night, a tenner each', '£10'], ['cake stall, five dollars a slice', '$5'], ['cake stall, two fifty a slice', '$2.50'], ['wine night, twelve ninety-nine a bottle', '$12.99'], ['tutoring, twenty five pounds an hour', '£25'],
    ['raffle, a pound a ticket', '£1'], ['raffle, two pounds fifty a ticket', '£2.50'], ['stickers, fifty cents each', '$0.50'], ['our sofa, a hundred and fifty quid', '£150'], ['our car, two thousand five hundred dollars', '$2,500'], ['our car, 5 grand', '$5,000'], ['soup is four dollars, bread is two', '$4'], ['photo day, one fifty a family', '$150'], ['lamps, two and a half euros', '€2.50']]
  for (const [ask, price] of said) {
    const brief = `a flyer for ${ask}`
    assert.equal(checked(brief, ['Come along', price]).words, null, brief)
    assert.equal(checked(brief, ['Come along', `${price[0]}77`]).words, `Check it before you use it: it shows ${price[0]}77, which you did not give.`, brief)
  }
  // a small number standing alone is a price as well, and so are the coins and sums people say without a number
  for (const [ask, ...prices] of [['pool day, kids three, adults eight', '$3', '$8'], ['tea stall, coffee two, tea three', '$2', '$3'], ['lunch, soup two pies four', '$2', '$4'], ['pies at three each', '$3'], ['cones, a buck fifty', '$1.50'], ['cones, a pound twenty', '£1.20'], ['gumballs, a quarter each', '$0.25'],
    ['our drive, half a million raised', '$500,000'], ['our drive, a quarter of a million', '$250,000'], ['feijoada, sete reais', 'R$ 7']]) {
    assert.equal(checked(`a flyer for ${ask}`, ['Come along', ...prices]).words, null, ask)
    if (!/reais/.test(ask)) assert.equal(checked(`a flyer for ${ask}`, ['Come along', ...prices, '$77']).words, 'Check it before you use it: it shows $77, which you did not give.', ask)
  }
  for (const counts of ['three rounds of golf', 'a three-day fair', 'doors at three', 'fun for ages three and up', 'bring all three']) assert.equal(checked(`a flyer for the club, ${counts}`, ['The club', '$3']).words, 'Check it before you use it: it shows $3, which you did not give.', counts)
  // nor does any other number in words that is an age, a count or an hour
  for (const [counts, price] of [['grade five picnic', '$5'], ['games for ages four to eight', '$8'], ['celebrating ten years', '$10'], ['a fair with twenty stalls', '$20'], ['a concert, doors open seven thirty', '$7.30'], ['a trip, meet at gate six', '$6'], ['a pub quiz, for a team of nine', '$9'], ['a shoe sale, half price', '$0.50']])
    assert.equal(checked(`a flyer for ${counts}`, ['Come along', price]).words, `Check it before you use it: it shows ${price}, which you did not give.`, counts)
  // the same words beside a price are one
  for (const [ask, ...prices] of [['the fair, adults ten kids five', '$10', '$5'], ['the fair, entry ten', '$10'], ['the market, stalls twenty dollars', '$20'], ['the fair, family of four twenty', '$20'], ['a concert, tickets seven thirty', '$7.30'], ['a concert, doors ten dollars', '$10'], ['the fair, ages four to eight five dollars', '$5'], ['a picnic, five dollars', '$5'], ['a massage, half an hour thirty', '$30'], ['a match, five ahead, gate ten', '$5', '$10'], ['a match, pay at gate ten dollars', '$10'], ['a trip, ten euros', '€10']])
    assert.equal(checked(`a flyer for ${ask}`, ['Come along', ...prices]).words, null, ask)
  // a number in words about something else hides no price, in what they say or on the slate
  const quiz = 'a flyer for quiz night, £5 a team, teams of up to ten, five rounds, a hundred seats'
  assert.equal(checked(quiz, ['Quiz night', '£5 a team', '£75 prize']).words, 'Check it before you use it: it shows £75, which you did not give.')
  const board = { nodes: [note('n', 'Ask five people about the hundred chairs. It weighs ten pounds.', 0, 0, 100, 100)] }
  assert.equal(designWarning([note('t', 'Quiz night £5, £75 prize', 0, 0, 100, 100)], designContext(designBrief([quiz], designOf('flyer')), board, NOW)), 'Check it before you use it: it shows £75, which you did not give.')
  // one of theirs that is drawn in words is there; another number in words is not it
  assert.equal(checked('a flyer for quiz night, £5 a team', ['Quiz night', 'Five pounds a team']).words, null)
  assert.match(checked('a flyer for quiz night, £5 a team', ['Quiz night', 'Ten rounds']).words, /£5 is not on it/)
  // an open sum, or words in another language, may be any price
  for (const open of ['cake stall, a few quid a slice', 'quiz night, and knock two pounds off a team', 'tapas, cinco euros', 'Kuchen, zehn Euro']) assert.equal(checked(`a flyer for ${open}`, ['Come along', '€77']).words, null, open)
})

test('a sum written short, or a price under one, is theirs when it is drawn in full, and no other is', () => {
  for (const [ask, price] of [['a poker night, prize pool 10k', '$10,000'], ['our school, raised 2.5k', '$2,500'], ['new homes from 350k', '$350,000'], ['a lottery, 1.2m prize', '£1,200,000'], ['a lottery, 3 million to win', '$3,000,000'], ['a race, ten k prize', '$10,000'], ['a grill night, burgers .99', '$0.99'], ['a grill night, burgers .99', '99¢']]) {
    assert.equal(checked(`a flyer for ${ask}`, ['Come along', price]).words, null, ask)
    assert.equal(checked(`a flyer for ${ask}`, ['Come along', '$77']).words, 'Check it before you use it: it shows $77, which you did not give.', ask)
  }
  // drawn short, one given in full is there
  assert.equal(checked('a flyer for a poker night, prize pool $10,000', ['Poker night', 'Prize pool 10k']).words, null)
  assert.equal(checked('a flyer for a poker night, prize pool 10k', ['Poker night', '$10']).words, 'Check it before you use it: it shows $10, which you did not give.')
})

test('a price the agent lists as worked out is no fault and always said; listing any other hides nothing', () => {
  const menu = 'soup £6, pie £9, cake £4, and say what all three come to'
  // a wrong sum is there to be seen, and one that is not on the drawing, or that they gave themselves, is no sum
  assert.deepEqual(checked(menu, ['Soup £6', 'Pie £9', 'Cake £4', 'All three £21'], ['£21']), { words: 'Worked out: £21.', again: false })
  assert.deepEqual(checked(menu, ['Soup £6', 'Pie £9', 'Cake £4'], ['£19']), { words: null, again: false })
  assert.deepEqual(checked(menu, ['Soup £6', 'Pie £9', 'Cake'], ['£6', '£9', '£4']), { words: 'Check it before you use it: £4 is not on it.', again: true })
  assert.deepEqual(checked(menu, ['Soup £6', 'Pie £9', 'All three £19', 'Tea £3'], ['£19']), { words: 'Check it before you use it: it shows £3, which you did not give. Worked out: £19 (£4 not shown).', again: false })
  // a contact is missing whatever was worked out, and what is no price at all is nothing
  assert.match(checked(`${menu}, 555-0100`, ['£19'], ['£19']).words, /^Check it before you use it: 555-0100 is not on it\. Worked out: £19/)
  for (const odd of [[''], [null], [{}], ['the total'], 'x']) assert.equal(checked(menu, ['Soup £6', 'Pie £9', 'Cake £4', '£19'], odd).words, 'Check it before you use it: it shows £19, which you did not give.')
})

test('only a contact and a price are compared: no day, time, age, number, sum or color is', () => {
  const design = designContext(ASK, null, NOW)
  for (const text of ['Doors open at three', 'Noon', 'Free coffee', 'June 4', 'Sunday', '9 am to 2 pm', 'Lot 77', 'Up to fifty percent off', 'Source: Your words', 'Tools and a couch', '09.00-17.00', '1990-2020', '14.03.2027', '1,240,000 records', '[phone number]'])
    assert.deepEqual([designProblem([...GOOD, note('x', text, 60, 800, 600, 90)], design), designWarning([...GOOD, note('x', text, 60, 800, 600, 90)], design)], [null, null], text)
  assert.equal(designWarning([PAGE], designContext(`${ASK}, "Back at three", blue background, ages 5-12`, null, NOW)), null)
})

test('an older contact or price is never missing, nor one they name again to have it gone; what the slate says was given too', () => {
  const said = 'a flyer for our yard sale, call 555-0100, coffee $2', warned = (turns, drawn, ...rest) => designWarning([note('t', drawn, 60, 60, 600, 100)], designContext(designBrief(turns, designOf('flyer')), ...rest))
  for (const later of ['make it blue', 'leave out the phone number', 'don\u2019t put 555-0100 on it', 'coffee is no longer $2', ...LISTS.corrections.filter((text) => !/[$@]|555/.test(text))]) assert.equal(warned([said, later], 'Yard sale'), null, later)
  assert.match(warned([said, 'my number is 555-0199 now'], 'Yard sale, 555-0100'), /555-0199 is not on it/)
  assert.match(warned(['a flyer for our yard sale'], 'Coffee $2'), /it shows \$2, which you did not give/)
  assert.equal(warned(['a flyer for our yard sale'], 'Coffee $2', null, NOW, [{ message: 'coffee is $2' }]), null)
  assert.equal(warned(['a flyer for our yard sale'], 'Coffee $2', { nodes: [note('n', 'Coffee: $2', 0, 0, 100, 100)] }, NOW), null)
})

test('words are compared quickly against a slate that says tens of thousands of things', () => {
  const design = designContext('Draw a flyer: church bake sale, $5, 555-0100', null, NOW)
  for (const known of [Array.from({ length: 30000 }, (_, i) => `wo${i.toString(36)}rd`).join(' '), 'a'.repeat(20000), 'a.'.repeat(10000), '1 '.repeat(10000), '12'.repeat(10000), 'a-'.repeat(10000)]) {
    const started = performance.now()
    designWarning([note('a', '$6, 555-0199, fox.com, ana@fox.com', 0, 0, 100, 100)], { ...design, known })
    const took = performance.now() - started
    assert.ok(took < 900, `${Math.round(took)} ms`)
  }
})

test('a menu of 45 prices on a slate that says 2 MB never holds the server for long', async () => {
  const drawn = Array.from({ length: 45 }, (_, i) => note(`n${i}`, `Dish ${i} $1${i}.33`, 0, 0, 100, 100))
  for (const line of ['Lorem ipsum dolor sit amet 12 34 (56) 78. ', 'Item costs $4.50, call 555-0100, ana@fox.com, fox.com/menu\n']) {
    const design = designContext('Draw a flyer: menu for lunch', { nodes: Array.from({ length: 500 }, (_, i) => note(`b${i}`, `${i} ${line.repeat(Math.ceil(4000 / line.length))}`, 0, 0, 10, 10)) }, NOW)
    assert.ok(design.known.length > 2e6)
    const longest = async () => {
      const fresh = { ...design }, stretches = []
      let from = performance.now(), on = true
      const tick = () => { stretches.push(performance.now() - from); from = performance.now(); if (on) setImmediate(tick) }
      setImmediate(tick)
      // (the clock stops whatever comes of it: one left ticking keeps a failing run from ever ending)
      try {
        await readGiven(fresh)
        assert.match(designWarning(drawn, fresh), /\$10\.33, \$11\.33/)
        assert.equal(designProblem(drawn, fresh), null)
      } finally { on = false }
      await new Promise((go) => { setTimeout(go, 5) })
      return Math.max(...stretches)
    }
    // the quietest of three: another program on this machine is not what is measured
    const held = [await longest(), await longest(), await longest()]
    assert.ok(Math.min(...held) < 50, held.map(Math.round).join(' '))
  }
})

// ---- putting a drawing right -----------------------------------------------------------------------------------------

const add = (id, text, x, y, width, height, style = {}, more = {}) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], ...(text && { text }), x, y, width, height, style: { backgroundColor: 'transparent', borderWidth: 0, foregroundColor: '#1b1b1b', fontSize: 40, ...style }, ...more })
const drawn = (operations) => applyPlanToJSON({ options: {}, nodes: [] }, { message: 'm', operations }, { requireMatches: false }).slate.nodes
function putRight(message, operations) {
  const fixed = fitDesignPlan(operations, operations.map((op) => (op.kind === 'add_nodes' ? op.ids : [])), drawn(operations), designContext(message, null, NOW))
  return { fixed, nodes: Object.fromEntries(drawn(fixed ?? operations).map(({ options }) => [options.id, options])) }
}
const page = (style = {}, more = [0, 0, 816, 1056]) => add('design-page', '', ...more, { backgroundColor: '#fff3d6', ...style })

test('a shape that only decorates is brought back onto the page', () => {
  const { nodes } = putRight(ASK, [page(), add('a', 'Yard sale', 60, 60, 600, 100), add('dot', '', 700, -80, 200, 200, { backgroundColor: '#ee5533' })])
  assert.ok(nodes.dot.xPos + nodes.dot.width <= 817 && nodes.dot.yPos >= -1)
})

test('a band drawn to the page’s edge still reaches it when the page takes its size', () => {
  const { nodes } = putRight('Draw a story: open late', [page({}, [0, 0, 400, 960]), add('band', '', 0, 0, 400, 200, { backgroundColor: '#1133cc' }), add('t', 'Open late', 40, 300, 320, 120)])
  assert.deepEqual([nodes.band.xPos, nodes.band.width], [nodes['design-page'].xPos, nodes['design-page'].width])
})

test('pages on top of each other move apart, with what is on them', () => {
  const badge = (id, name, x) => [add(id, '', x, 0, 384, 288, { backgroundColor: '#ec7a1c' }), add(`n-${id}`, name, x + 30, 60, 320, 150)]
  const { nodes } = putRight('Draw a badge: name badges for Maya and Tom', [...badge('design-page', 'Maya', 0), ...badge('design-page-b', 'Tom', 300)])
  const [a, b] = [nodes['design-page'], nodes['design-page-b']]
  assert.ok(b.xPos >= a.xPos + a.width || b.yPos >= a.yPos + a.height)
  assert.ok(nodes['n-design-page-b'].xPos >= b.xPos)
})

test('a page has no line round it, a white one neither: the canvas shows its edge, and in a file the line was a gray strip', () => {
  assert.equal(putRight('Draw a sign: open late', [page({ backgroundColor: '#ffffff' }), add('t', 'Open late', 60, 60, 600, 100)]).nodes['design-page'].borderWidth, 0)
  assert.ok(!(putRight('Draw a sign: open late', [page(), add('t', 'Open late', 60, 60, 600, 100)]).nodes['design-page'].borderWidth > 0))
})

test('white words hanging over the edge of their band move onto it', () => {
  const { nodes } = putRight('Draw a business card: Ana Ruiz, ana@example.com, 555-0133', [page({ backgroundColor: '#ffffff' }, [0, 0, 336, 192]), add('band', '', 0, 117, 336, 75, { backgroundColor: '#2f7d4f' }),
    add('name', 'Ana Ruiz', 45, 14, 247, 45, { fontSize: 22 }), add('contact', 'ana@example.com\n555-0133', 45, 103, 247, 48, { fontSize: 12, foregroundColor: '#ffffff' })])
  assert.ok(nodes.contact.yPos >= nodes.band.yPos && nodes.contact.yPos + nodes.contact.height <= nodes.band.yPos + nodes.band.height)
})

test('a word fits its note in the face it is set in, not only in a narrow one', () => {
  for (const fontFamily of ['Fraunces', 'Lora', 'Anton', 'Inter']) for (const word of ['Noon', 'Mom', 'WOW', 'Homemade']) {
    const { nodes } = putRight(`Draw a sign: ${word}`, [page(), add('t', word, 60, 60, 190, 90, { fontFamily, fontSize: 90, fontWeight: 700 })])
    const width = ogCardMeasure({ text: word, size: nodes.t.fontSize, family: fontFamily, weight: 700 })
    assert.ok(width <= nodes.t.width - 16, `${word} in ${fontFamily}: ${width} in ${nodes.t.width}`)
  }
})

test('a file someone downloads holds every word of a long note', async () => {
  const words = `${'Meet at the corner by the mailboxes. '.repeat(30)}Questions: call Joan at 555-0164.`
  const slate = { options: {}, nodes: [note('a', words, 0, 0, 700, 900)] }
  assert.equal((await slatePicture(slate)).nodes[0].text, words)
  assert.ok(PICTURE_LIMITS.text >= 8000)
  assert.equal(slateViewModel(slate).nodes[0].text.length, 600, 'the view in a conversation keeps its size')
})

// ---- Ask Slatebox ----------------------------------------------------------------------------------------------------

const program = (operations) => `const s = await slatebox.slates.get({ shareId: "demo", limit: 1 });
return await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: s.revision, plan: { message: "Done", operations: ${JSON.stringify(operations)} } });`
// says: the design the agent names in every call, or a function of the call's number
const newWorld = (t) => { const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } }); t.after(() => world.close()); return world }
// workedOut: the prices it lists, or a function of the call's number. answers: what the agent does instead of a program, by call
function chat(t, { nodes = [], message, programs, design = null, says = null, workedOut = null, answers = {}, world = newWorld(t) }) {
  world.slate('demo').nodes = structuredClone(nodes)
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec)
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool })
  const principal = sessionPrincipal('owner', 'conn-1')
  const asked = []
  const model = async (request) => {
    asked.push(request)
    if (answers[asked.length]) return answers[asked.length]()
    const by = (it) => (typeof it === 'function' ? it(asked.length) : it), code = programs[asked.length - 1], named = by(says), sums = by(workedOut)
    return code ? { toolCall: { name: 'exec', arguments: { intent: 'Draw', code, ...(named && { design: named }), ...(sums && { workedOut: sums }) } }, rejected: async () => {} } : { abort: true }
  }
  return {
    asked,
    async run() {
      const preview = await conversation.preview({ principal, shareId: 'demo', board: structuredClone(world.slate('demo')), message, design, id: 'A'.repeat(17), useAI: true, model })
      await conversation.keep({ principal, writes: preview.writes, execId: preview.execId })
      return { preview, nodes: Object.fromEntries(world.slate('demo').nodes.map((node) => [node.options.id, node])) }
    },
  }
}
const stored = (id, text, x, y, width, height, more = {}) => ({ options: { ...note(id, text, x, y, width, height).options, shapeHint: 'rectangle', borderWidth: 0, ...more } })

test('an edit on a slate with work on it is kept as it was drawn: its line, its size, no page', async (t) => {
  const wire = [stored('header', 'Header', 0, 0, 400, 80, { backgroundColor: '#dbeafe' }), stored('body', 'Page body', 0, 140, 400, 300, { backgroundColor: '#f1f5f9' })]
  const box = chat(t, { nodes: wire, message: 'draw a menu box connected to the header', programs: [program([add('menu', 'Menu', 480, 0, 160, 80, { backgroundColor: '#fde68a' }), { kind: 'connect_nodes', from: { ids: ['header'] }, to: { ids: ['menu'] } }])] })
  const { nodes } = await box.run()
  assert.equal(box.asked.length, 1)
  assert.deepEqual(Object.keys(nodes).sort(), ['body', 'header', 'menu'])
  assert.ok(JSON.stringify(nodes).includes('associations') && nodes.header.relationships.associations.length === 1)
  const cards = chat(t, { nodes: wire, message: 'create cards for our customers: Acme, Globex, Initech', programs: [program(['Acme', 'Globex', 'Initech'].map((name, i) => add(`c${i}`, name, 480, i * 100, 200, 80, { backgroundColor: '#fde68a' })))] })
  const kept = (await cards.run()).nodes
  assert.deepEqual([kept.c1.options.width, kept.c1.options.height, Object.keys(kept).length], [200, 80, 5])
})

test('a phone number added to a flyer is a note on that flyer, never a second one', async (t) => {
  const c = chat(t, { nodes: GOOD.map(({ options: o }) => stored(o.id, o.text, o.xPos, o.yPos, o.width, o.height, { backgroundColor: o.backgroundColor })), message: 'the flyer needs a phone number 555-0100', programs: [program([add('phone', '555-0100', 60, 720, 696, 100)])] })
  const { nodes } = await c.run()
  assert.equal(c.asked.length, 1)
  assert.equal(Object.keys(nodes).length, GOOD.length + 1)
  assert.deepEqual([nodes.phone.options.width, nodes.phone.options.yPos], [696, 720])
})

test('on a slate of work, tasks and edits that name a design are kept as the agent drew them, with nothing asked twice', async (t) => {
  const lanes = [stored('todo', 'To do', 0, 0, 300, 600, { backgroundColor: '#f1f5f9' }), stored('done', 'Done', 340, 0, 300, 600, { backgroundColor: '#f1f5f9' })]
  for (const message of [...LISTS.tasks, ...LISTS.edits, ...LISTS.sixty.edits]) {
    const drawn = add('new-card', 'A card from $5, free, at noon', 20, 60, 260, 60, { backgroundColor: '#fde68a' })
    const box = chat(t, { nodes: lanes, message, programs: [program([drawn])] })
    const { nodes, preview } = await box.run()
    assert.equal(box.asked.length, 1, message)
    assert.deepEqual(Object.keys(nodes).sort(), ['done', 'new-card', 'todo'], message)
    assert.deepEqual([nodes['new-card'].options.width, nodes['new-card'].options.text], [260, 'A card from $5, free, at noon'], message)
    assert.ok(!preview.warnings.some((warning) => warning.rule === 'design_check'), message)
  }
})

test('typed in Ask Slatebox, a design is one when the agent says so in its answer: its page, its redraft and its check', async (t) => {
  const work = [stored('todo', 'To do', 0, 0, 300, 600, { backgroundColor: '#f1f5f9' })]
  const at = (ops) => ops.map((op) => ({ ...op, x: op.x + 380 }))
  const c = chat(t, { nodes: work, message: 'make a flyer: yard sale, Saturday 8 to 2, 114 Alder St, tools and a couch, coffee $2', says: ['flyer'], programs: [program(at(FLYER)), program(at([...FLYER, add('x', 'Coffee $2', 60, 800, 600, 90)]))] })
  const { nodes, preview } = await c.run()
  assert.equal(c.asked.length, 2, 'sent back once for the price it left out')
  assert.match(JSON.stringify(c.asked[0].prompts), /newPage/)
  assert.ok(c.asked[0].tool.parameters.properties.design)
  assert.deepEqual([nodes['design-page'].options.width, nodes.todo.options.width], [816, 300])
  assert.equal(checkOf(preview), null)
})

test('the agent has room to list what it worked out, on both roads to a design and nowhere else', async (t) => {
  const { exec } = renderExecTool(makeManifest())
  assert.ok(!('workedOut' in exec.inputSchema.properties) && !('design' in exec.inputSchema.properties), 'the tool other agents are served')
  const lines = ['Coach, lunch and museum', 'Total $48'], message = 'a flyer for the trip: coach $25, lunch $14, museum $9, just show the total'
  for (const road of [{ says: ['flyer'], message }, flyerOf([message])]) {
    // the first call forgets the list: it is sent back with where to put it, and the second gives it
    const c = chat(t, { ...road, workedOut: (n) => (n > 1 ? ['$48'] : null), programs: [program(sheet(lines)), program(sheet(lines))] })
    const { nodes, preview } = await c.run()
    assert.deepEqual([kept(nodes), checkOf(preview), c.asked.length], [lines, 'Worked out: $48 ($25, $14, $9 not shown).', 2])
    const { properties } = c.asked[0].tool.parameters
    assert.deepEqual([Boolean(properties.workedOut), Boolean(properties.design), Boolean(properties.code)], [true, Boolean(road.says), true])
    assert.match(c.asked[1].prompts.at(-1).content, /list that price in workedOut/)
  }
  // what an earlier call listed does not stand for the next one
  const c = chat(t, { ...flyerOf([`${message}, 555-0100`]), workedOut: (n) => (n === 1 ? ['$48'] : null), programs: [program(sheet(lines)), program(sheet([...lines, '555-0100']))] })
  assert.match(checkOf((await c.run()).preview), /^Check it before you use it: \$25, \$14, \$9 are not on it; it shows \$48, which you did not give\.$/)
  assert.match(JSON.stringify(c.asked[1].prompts), /workedOut\\*":\[\\*"\$48/)
})

test('a second try that draws nothing never costs them the first drawing: it is shown with what it lacks', async (t) => {
  const lines = ['Lawn care', 'Saturdays'], first = program(sheet(lines)), broken = 'throw new Error("x")'
  const nothing = {
    'words instead': { answers: { 2: () => ({ toolCall: null, text: 'I left the number off, as you asked.' }) } },
    'no answer': { answers: { 2: () => ({ abort: true }) } },
    'the model is down': { answers: { 2: () => { throw new Error('socket hang up') } } },
    'an empty answer': { answers: { 2: () => ({ toolCall: null, text: '' }) } },
    'programs that fail': { programs: [first, broken, broken, broken] },
    'a program that changes nothing': { programs: [first, 'return 1', 'return 1', 'return 1', 'return 1'] },
  }
  for (const road of [{ says: ['flyer'], message: 'a flyer for lawn care, call 612-555-0142' }, flyerOf(['a flyer for lawn care, call 612-555-0142'])]) for (const [name, how] of Object.entries(nothing)) {
    const c = chat(t, { ...road, programs: [first], ...how })
    const { nodes, preview } = await c.run()
    assert.ok(c.asked.length > 1, name)
    assert.deepEqual([kept(nodes), checkOf(preview), preview.reply], [lines, 'Check it before you use it: 612-555-0142 is not on it.', undefined], name)
  }
  // with no drawing before it, a failure is still one
  await assert.rejects(chat(t, { ...flyerOf(['a flyer for lawn care']), programs: [broken, broken, broken] }).run())
})

test('a note that holds < or > is drawn with it', async (t) => {
  const words = 'Kids <5 free, adults >12 $3'
  const c = chat(t, { message: 'a sign: kids <5 free, adults >12 $3', says: ['sign'], programs: [program([add('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffffff' }), add('w', words, 60, 80, 690, 200, { fontSize: 48 })])] })
  const { nodes } = await c.run()
  assert.equal(nodes.w.options.text, words)
})

test('an agent that takes its design back is heard: what it draws then is kept as it is, with its line', async (t) => {
  const work = [stored('todo', 'To do', 0, 0, 300, 600, { backgroundColor: '#f1f5f9' })]
  const card = [add('c1', 'Dana: print the flyer', 20, 220, 240, 60, { fontSize: 16, backgroundColor: '#fde68a' }), { kind: 'connect_nodes', from: { ids: ['todo'] }, to: { ids: ['c1'] } }]
  // sent back for what its first call drew as a flyer, or for a program that failed
  for (const first of [program(card), 'throw new Error("x")']) for (const then of [undefined, [], ['none']]) {
    const c = chat(t, { nodes: work, message: 'Dana needs to print the flyer, call 555-0100', says: (n) => (n === 1 ? ['flyer'] : then), programs: [first, program(card)] })
    const { nodes, preview } = await c.run()
    assert.equal(c.asked.length, 2)
    assert.match(c.asked[1].prompts.at(-1).content, /leave it out if it is not one/)
    assert.deepEqual(Object.keys(nodes).sort(), ['c1', 'todo'])
    assert.deepEqual([nodes.c1.options.width, nodes.c1.options.height, nodes.todo.relationships.associations.length], [240, 60, 1])
    assert.ok(!preview.warnings.some((warning) => warning.rule === 'design_check'))
  }
})

const FLYER = [add('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffe14d' }), add('t', 'Yard sale', 60, 60, 696, 160), add('w', 'Saturday 8 to 2', 60, 260, 696, 100), add('p', '114 Alder St', 60, 400, 696, 100), add('i', 'Tools and a couch', 60, 540, 696, 100)]
test('the drawing they keep is the one put right, with every word on it, a marked blank too', async (t) => {
  const c = chat(t, { message: ASK, design: ['flyer'], programs: [program([...FLYER, add('call', 'Call [phone number]', 60, 700, 600, 90), add('dot', '', 740, 900, 200, 200, { backgroundColor: '#ee5533' })])] })
  const { nodes, preview } = await c.run()
  const { dot, 'design-page': page1 } = nodes
  assert.ok(dot.options.xPos + dot.options.width <= page1.options.xPos + page1.options.width + 1)
  assert.deepEqual([nodes.call.options.text, checkOf(preview), c.asked.length], ['Call [phone number]', null, 1])
  // and as it stands after the one redraft too
  const still = [...FLYER, add('call', 'Call [phone number]', 60, 700, 600, 90)]
  const second = await chat(t, { message: `${ASK}, 555-0100`, design: ['flyer'], programs: [program(still), program(still)] }).run()
  assert.deepEqual([second.nodes.call.options.text, checkOf(second.preview)], ['Call [phone number]', 'Check it before you use it: 555-0100 is not on it.'])
})

test('a correction said after the first message: the drawing with the new number is kept, one with the old is drawn again', async (t) => {
  const yard = (phone) => [...FLYER, add('call', `Call ${phone}`, 60, 700, 600, 90)]
  const { plan } = await answered(DESIGN('flyer'), 'a flyer for our yard sale, Saturday 8 to 2, 114 Alder St, tools and a couch, 555-0100', 'sorry, it is 555-0199')
  const { brief: message, design } = plan.boards[0]
  for (const [programs, asked] of [[[yard('555-0199')], 1], [[yard('555-0100'), yard('555-0199')], 2]]) {
    const c = chat(t, { message, design, programs: programs.map(program) })
    const { preview } = await c.run()
    assert.deepEqual([c.asked.length, checkOf(preview)], [asked, null])
  }
})

test('a design is drawn by the model, never made as an infographic; an infographic keeps the shape they asked for', async () => {
  const ran = []
  const manifest = makeManifest()
  const ask = async (message, designs = null) => {
    ran.length = 0
    await execChat({
      model: async () => ({ abort: true }), manifest, tool: {}, shareId: 'demo', board: { options: {}, nodes: [] }, message, history: [], designs,
      run: async (_intent, code) => { ran.push(code); return { status: 'failed', error: { code: 'nope', message: 'no' } } },
    }).catch(() => {})
    return ran.some((code) => code.includes('infographics.create'))
  }
  const poster = 'make a poster about our bake sale friday at 3'
  assert.equal(await ask(poster, createDesigns({ message: `Draw a poster: ${poster}`, settled: ['poster'], now: NOW })), false)
  assert.equal(await ask(poster, createDesigns({ message: poster, now: NOW })), false, 'the agent says which it is')
  assert.equal(await ask('make an infographic about bees', createDesigns({ message: 'make an infographic about bees', now: NOW })), true)
  assert.equal(await ask('make an infographic about bees as an Instagram story'), true)
  assert.equal(infographicCall({ shareId: 'demo', message: 'make an infographic about bees as an Instagram story' }).frame, 'story')
  assert.ok(!('frame' in infographicCall({ shareId: 'demo', message: 'make an infographic about bees' })))
})
function makeManifest() { const world = makeExecWorld({}); try { return world.exec.manifest } finally { world.close() } }

// ---- infographics beside it ------------------------------------------------------------------------------------------

test('a picture that is not about the subject is left out of the page, and a fact’s mark is never printed', () => {
  const page = (concept) => compile({ title: 'Candles on sale', sections: [{ id: 'top', kind: 'hero', data: { mode: 'vector', concept } }, { id: 'steps', kind: 'process', heading: 'How to order', data: { steps: [{ label: 'Pick a candle' }, { label: 'Pay' }, { label: 'Collect it' }] } }] }, { styleId: 'editorial', layout: 'stack', frame: 'portrait' })
  const pictures = (out) => JSON.stringify(out).match(/"role":"hero"/g)?.length ?? 0
  assert.equal(pictures(page('zzqx')), 0)
  assert.ok(pictures(page('a home office beside a city office')) > 0)
  const labels = ['60 40 900 90 #111111 LB|CALL: 555-0142 f1', '60 200 900 60 #111111 L|{f1}', '60 300 900 60 #111111 L|Open late']
  const piece = '0 0 100 100|<rect width="100" height="100" fill="#ff0000"/>'
  const plate = illustratedPlan({ hero: { data: { paper: '#ffffff', pieces: [piece, piece, piece], labels } } }, { facts: new Map([['f1', { id: 'f1', status: 'given', display: '555-0142' }]]) })
  assert.ok(plate)
  assert.doesNotMatch(JSON.stringify(plate.labels ?? plate), /\bf1\b/)
})

// ---- the two ends in the app -----------------------------------------------------------------------------------------

test('the page draws the planned design before any card or answer reads its words', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  const ask = page.slice(page.indexOf('const settled=revising ? null : settledDesign(board,message)'), page.indexOf('const drawing=made ? made.draw : message'))
  assert.match(ask, /^const settled=revising \? null : settledDesign\(board,message\)\n[\s\S]*?if\(settled \|\| direct \|\| under\) notFeedback=true/) // Restated (chat that flows, 2026-12-26): files and a waiting preview step aside too
  assert.match(ask, /if\(!notFeedback && isFeedbackRequest\(message\)\)/)
  assert.match(ask, /const made=[^\n]*\|\| \(settled && \{draw:message\}\)\n/)
  // everything that reads the words after it steps aside for a drawing that is settled
  const readers = ask.split('\n').filter((line) => !/^\s*\/\//.test(line) && /(?:match\w+|route\w+|read\w+Request|needsVendors|notOnSlateReply|nativeRequestKind)\(message/.test(line))
  assert.ok(readers.length >= 8, `${readers.length} readers`)
  assert.deepEqual(readers.filter((line) => !/\bmade (?:\|\| revising )?\?|\bsettled (?:\|\| withFiles )?\?|!made &&/.test(line)), [])
  assert.match(ask, /if\(local && !made && !revising\)/)
})

test('the server draws a planned design whatever its words are, and tells the conversation which it is', async () => {
  const root = new URL('../web/app/', import.meta.url).href
  const { register } = await import('node:module')
  register(new URL('./ai-request-golden-hooks.mjs', import.meta.url), { data: { appRoot: fileURLToPath(root), targets: ['server/methods/canvas-conversation.js'] } })
  const anything = () => { const it = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : it), apply: () => it, construct: () => it }); return it }
  const methods = {}, previews = [], qualified = [], message = 'Draw a flyer: play Peter Pan, share it with everyone'
  const slate = { _id: 's', options: { startTalk: { drawBrief: message, design: ['flyer'] } }, nodes: [] }
  const stubs = {
    'meteor/meteor': { Meteor: { methods: (all) => Object.assign(methods, all), Error: class extends Error { constructor(error, reason) { super(reason || error); this.error = error } }, settings: { public: {} }, userAsync: async () => ({ _id: 'ana' }), callAsync: async () => ({ canGenerate: true }), startup() {}, users: { updateAsync: async () => 1, findOneAsync: async () => ({ _id: 'ana' }) } } },
    'server/exec/conversation': { TurnRefused: class extends Error {}, boardDigest: () => 'same', aiQualifies: (asked) => { qualified.push(asked); return true }, sessionPrincipal: () => ({}), sessionAuthorization: () => null, createCanvasConversation: () => ({ preview: async (asked) => { previews.push(asked); return { reply: 'Done.' } } }) },
    'server/methods/ai/exec-chat': { ChatUnavailable: class extends Error {} },
    'server/metering/context': { runAIAction: (_opts, run) => run(), paidWhenWhole: (run) => run(), secondTry() {}, markNothingMade() {} },
    'server/exec/held-meteor': { held: { sealing: (_key, method) => method, find: () => null, bring: () => false, hold() {} } },
    // designs made in steps are off, as they are until an administrator opens them
    'server/design/meteor': { startDesign: async () => null, servedHere: () => null, writesPages: async () => false, designPages: { layout: async () => null, save: async () => {} }, designRuns: { kept: async () => null } },
    'server/methods/ai/ai-settings': { surfaceOffFor: async () => null },
    'server/methods/creative-slates': { resolvePresentationSlate: async () => ({ canEdit: true, slateBase: slate }) },
  }
  stubs['meteor/random'] = { Random: { id: () => 'A'.repeat(17) } }
  globalThis.__aiGoldenStub = (key) => stubs[key.replace(/\.mjs$/, '')] ?? anything()
  await import(`${root}server/methods/canvas-conversation.js`)
  const ask = (words, ...rest) => methods['canvasConversation.preview'].call({ userId: 'ana', connection: { id: 'c' } }, 'share1', words, ...rest)
  assert.equal((await ask(message)).reply, 'Done.')
  assert.deepEqual([previews[0].design, previews[0].useAI], [['flyer'], true])
  await ask('draw a card for Dana')
  assert.equal(previews[1].design, null)
  // a few letters are a change to a page of a design in view, and nothing of the kind on any other slate
  assert.equal(qualified.at(-1).page, false)
  slate.nodes = [{ options: { id: 'p', xPos: 0, yPos: 0, width: 816, height: 1056, page: { v: 1, unit: 'in', w: 8.5, h: 11 } } }, { options: { id: 'a', pageId: 'p', text: 'River day', xPos: 50, yPos: 50, width: 300, height: 60 } }]
  const before = process.env.SLATEBOX_DESIGN
  try {
    for (const [flag, page] of [['0', false], ['1', true]]) {
      process.env.SLATEBOX_DESIGN = flag
      await ask('thinner', [], null, { pageId: 'p' })
      assert.equal(qualified.at(-1).page, page, `studio ${page ? 'on' : 'off'}`)
    }
  } finally {
    if (before === undefined) delete process.env.SLATEBOX_DESIGN
    else process.env.SLATEBOX_DESIGN = before
  }
})

test('names left small on a design are said above Keep, and names in capitals are not', () => {
  const say = (text, style = {}) => designWarning([note('t', text, 0, 0, 100, 100, style)], designContext(designBrief(['a wedding invitation for ana and luis, september 18'], designOf('invitation')), null, NOW))
  assert.equal(say('ana & luis, September 18'), 'I kept ana and luis small, as you typed them.')
  assert.equal(say('Ana & Luis, September 18'), null)
  assert.equal(say('ana & luis, september 18', { textTransform: 'uppercase' }), null)
})
