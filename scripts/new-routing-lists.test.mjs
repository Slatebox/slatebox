// /new's "say it in your own words" box, three first-impression misreads from the PROD v2.13.1 walk (2026-12-06):
//   (a) "A roadmap for Q1: research, design, build, launch" made the generic kanban "Our board", its first card
//       "A roadmap for Q1: research". A list "X: a, b, c" is the kind X names with a, b and c as its items.
//   (b) "Draw the architecture of a mobile app with a backend: iOS and Android clients, API gateway, ..." made the same
//       generic kanban. An architecture they ask to see drawn is drawn (Ask Slatebox, role shapes and icons).
//   (c) "Make a retrospective board for our last project: start, stop, continue" put all nine cards in Start. A retro's
//       lanes are kinds of card: the drafting is asked again until each card sits in the lane it belongs to.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { firstTextPlan, resolveFirstText, textRoute } from '../web/app/imports/api/common/first-slate.mjs'
import { fitPlanToKind, kindTopic, namedKind, planKindProblem } from '../web/app/imports/api/common/start-kind.mjs'
import { componentDraftCheck, componentTool, parseComponentDraft } from '../web/app/server/methods/workshop-component-draft.mjs'
import { drawBriefOf } from '../web/app/server/start/talk-build.mjs'

const ROADMAP = 'A roadmap for Q1: research, design, build, launch'
const ARCH = 'Draw the architecture of a mobile app with a backend: iOS and Android clients, API gateway, auth service, payments service, database and push notifications'
const RETRO = 'Make a retrospective board for our last project: start, stop, continue'

const generic = (read) => read.board?.preset === 'team-board' || read.title === 'Our board'

test('(a) "X: a, b, c" naming a roadmap is the roadmap of a, b and c, never the generic kanban of its commas', () => {
  const read = resolveFirstText(ROADMAP)
  assert.equal(generic(read), false)
  assert.equal(read.key, 'text.roadmap')
  assert.equal(textRoute(ROADMAP), 'structured')
  const plan = firstTextPlan(ROADMAP)
  assert.equal(plan.title, 'A roadmap for Q1')
  assert.equal(plan.board.preset, 'now-next-later')
  assert.deepEqual(plan.board.cards, [
    { lane: 'now', label: 'research' }, { lane: 'next', label: 'design' }, { lane: 'next', label: 'build' }, { lane: 'later', label: 'launch' },
  ])
  // no card carries the heading, and no note tells how to use the board (owner 2026-12-27), so none calls their items examples
  assert.ok(plan.board.cards.every((card) => !card.label.includes(':')))
  assert.equal(plan.note, undefined)
  assert.ok(plan.starters.some((starter) => starter.text === 'Move design to Now'))
  // Next holds 3 and opens with 2, so the first card somebody drags there finds room (first-drag.test.mjs): the rest is in Later
  const long = firstTextPlan('Roadmap: research, design, build, test, launch, measure')
  assert.deepEqual(long.board.cards.map((card) => card.lane), ['now', 'next', 'next', 'later', 'later', 'later'])
  // a roadmap with no heading is talked through, never a board of its commas
  assert.equal(textRoute('Roadmap for Q1 with research, design, build and launch'), 'talk')
  assert.equal(generic(resolveFirstText('Roadmap for Q1 with research, design, build and launch')), false)
  // "roadmap" as one of a list's items is not a roadmap
  assert.equal(resolveFirstText('Plan: roadmap, hiring, budget').route, 'list')
  // the plain roadmap keyword is unchanged
  assert.equal(firstTextPlan('Product roadmap').job, 'plan')
})

test('(a) any other "X: a, b, c" list is titled X, and X is never one of its cards', () => {
  const read = resolveFirstText('Launch checklist: design, build, ship')
  assert.equal(read.title, 'Launch checklist')
  assert.deepEqual(read.board.cards.map((card) => card.label), ['design', 'build', 'ship'])
  // a list with no heading is as before
  assert.equal(resolveFirstText('Hire a designer, Fix billing, Write docs').title, 'Our board')
})

test('(b) "Draw the architecture of" or "architecture diagram" is always an architecture drawing', () => {
  for (const text of [
    ARCH,
    'Architecture diagram of a web app: browser, CDN, load balancer, API servers, Postgres, Redis cache, and a job queue',
    'Draw a system architecture diagram for an online store: web frontend, API, product catalog service, orders service, payments, and a database',
    'Our system architecture: web, API, worker, Postgres',
    'Sketch the architecture of our data pipeline: ingest, transform, warehouse, dashboards',
  ]) {
    const read = resolveFirstText(text)
    assert.equal(namedKind(text)?.id, 'architecture', text)
    assert.equal(generic(read), false, text)
    assert.equal(read.route, 'named', text)
    assert.equal(read.board, null, text)
    assert.equal(textRoute(text), 'talk', text)
  }
  // a plan that builds lanes is made to fit: the drawing, whose brief names an architecture, so it gets role shapes and icons
  const kind = namedKind(ARCH)
  const lanes = { title: 'Mobile app', boards: [{ kind: 'component', name: 'Board', brief: 'A board of the services', why: 'x' }] }
  assert.match(planKindProblem(lanes, kind), /an architecture diagram/)
  const { plan } = fitPlanToKind(lanes, kind, ARCH)
  assert.equal(planKindProblem(plan, kind), null)
  assert.match(drawBriefOf(plan), /^Draw an architecture diagram of a mobile app with a backend: iOS and Android clients/)
  assert.equal(kindTopic(ARCH, kind).startsWith('a mobile app with a backend'), true)
  // an architecture they only talk about is not a drawing they ask for
  assert.equal(namedKind('Kanban for our architecture review: auth, billing, search')?.id, 'kanban')
  assert.equal(namedKind('Tasks for the architecture review: auth, billing, search'), null)
})

const retroDraft = (laneOf) => ({
  version: 1, title: 'Last project retro',
  lanes: [{ id: 'start', label: 'Start' }, { id: 'stop', label: 'Stop' }, { id: 'continue', label: 'Continue' }],
  cards: ['Write release notes early', 'Pair on risky changes', 'Demo every Friday', 'Late scope changes', 'Skipping code review',
    'Friday deploys', 'Daily standup', 'Shared on-call rota', 'Design reviews'].map((label, index) => ({ id: `c${index}`, label, laneId: laneOf(index) })),
  rules: [{ kind: 'path', from: 'start', to: ['stop', 'continue'] }],
})

test('(c) a retro board with every card in one lane is asked again; one with cards in the right lanes passes', async () => {
  const { retroSpreadProblem } = await import('../web/app/imports/api/common/builder-freeform.mjs')
  const kind = namedKind(RETRO)
  assert.equal(kind.id, 'retro')
  // the brief the drafting gets names their columns, and asks for each card in its own lane
  const { plan } = fitPlanToKind({ title: 'Retro', boards: [{ kind: 'slate', brief: 'Draw it' }] }, kind, RETRO)
  const brief = plan.boards[0].brief
  assert.equal(brief, 'A retro board for our last project: lanes Start, Stop and Continue, with a few starting cards in their words, each in the lane it belongs to.')

  const tool = componentTool()
  const piled = retroDraft(() => 'start')
  assert.match(retroSpreadProblem(parseComponentDraft(piled), { message: brief }), /all 9 are in “Start”/)
  const asked = componentDraftCheck({ name: tool.name, arguments: piled }, { tool, message: brief })
  assert.ok(asked, 'a retro with all its cards in Start is asked again')
  assert.match(asked.retryPrompt, /Put each card in the lane it belongs to/)
  // the lanes alone say it is a retro, whatever the brief's words
  assert.ok(retroSpreadProblem(parseComponentDraft(piled), { message: 'A board for our last project' }))

  // a tray the cards wait in to be sorted may hold them all
  const tray = { ...piled, lanes: [{ id: 'sort', label: 'Notes to sort' }, ...piled.lanes], cards: piled.cards.map((card) => ({ ...card, laneId: 'sort' })), rules: [] }
  assert.equal(retroSpreadProblem(parseComponentDraft({ ...tray, rules: [{ kind: 'one-step' }] }), { message: brief }), null)

  const spread = retroDraft((index) => ['start', 'stop', 'continue'][Math.floor(index / 3)])
  assert.equal(retroSpreadProblem(parseComponentDraft(spread), { message: brief }), null)
  assert.equal(componentDraftCheck({ name: tool.name, arguments: spread }, { tool, message: brief }), null)

  // a pipeline's cards still all start in its first lane
  const pipeline = { version: 1, title: 'Hiring pipeline', lanes: [{ id: 'applied', label: 'Applied' }, { id: 'screen', label: 'Phone screen' }, { id: 'offer', label: 'Offer' }],
    cards: ['Priya Raman', 'Tom Becker', 'Ana Ruiz', 'Lee Park', 'Sam Ortiz'].map((label, index) => ({ id: `p${index}`, label, laneId: 'applied' })), rules: [{ kind: 'one-step' }] }
  assert.equal(retroSpreadProblem(parseComponentDraft(pipeline), { message: 'A hiring pipeline: Applied, Phone screen, Offer' }), null)
})
