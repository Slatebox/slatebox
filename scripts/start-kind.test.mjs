// A kind they name wins over the topic's words (launch walk, 2026-12-05: on /new, "A mind map for our team offsite: goals,
// agenda, budget, travel and activities" built a kanban board). Real first-minute prompts, each with the kind it names,
// read three ways: the /new routing (first-slate.mjs: textRoute and resolveFirstText), the conversation on the new slate
// (server/start/interview-core.mjs: a plan that builds something else is asked for again, then made to fit), and the start
// page's talk (StartInterview.jsx: a drawing opens a slate). The table reads only what /new and the talk do, so it runs
// against any build; the reading itself (start-kind.mjs) is checked after it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { resolveFirstText, textRoute, firstTextPlan } from '../web/app/imports/api/common/first-slate.mjs'
import { createStartInterview } from '../web/app/server/start/interview-core.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// what /new does with the words: 'drawing' (a slate with their words and Ask Slatebox, which draws it), 'kanban' (the
// team board), 'retro' (the retro board), else the job's key it routes to
function newOutcome(text) {
  const read = resolveFirstText(text)
  if (read.board?.preset === 'team-board' || read.plan === 'week.team') return 'kanban'
  if (read.plan === 'lookback.team') return 'retro'
  if (!read.board && !read.plan && textRoute(text) === 'talk') return 'drawing'
  return read.key
}

const MIND = /\bmind[\s-]?map/i
const ORG = /\borg(?:anizational)? chart/i
const FLOW = /\bflowchart/i
const TIME = /\btimeline/i
const GANTT = /\bgantt/i
const PRES = /\bpresentation/i
const JOURNEY = /\bjourney map/i
const DIAGRAM = /\bdiagram/i
const CONCEPT = /\bconcept map/i

// [their words, what /new does, the board the talk's plan must hold, what a slate board's brief names]
const PROMPTS = [
  ['A mind map for our team offsite: goals, agenda, budget, travel and activities', 'drawing', 'slate', MIND],
  ['Mind map for our team offsite: goals, agenda, budget', 'drawing', 'slate', MIND],
  ['Mind map of our product launch', 'drawing', 'slate', MIND],
  ['mindmap of the sprint backlog', 'drawing', 'slate', MIND],
  ['Create a mind map about customer feedback themes', 'drawing', 'slate', MIND],
  ['Brainstorm mind map: pricing, packaging, channels, partners', 'drawing', 'slate', MIND],
  ['Mind-map our Q3 goals and priorities', 'drawing', 'slate', MIND],
  ['Turn our retro notes into a mind map', 'drawing', 'slate', MIND],
  ['Mind map: hiring, budget, launch', 'drawing', 'slate', MIND],
  ['Not a kanban, a mind map of our weekly tasks', 'drawing', 'slate', MIND],
  ['Mind map of our kanban process', 'drawing', 'slate', MIND],
  ['Concept map of photosynthesis for my biology class', 'drawing', 'slate', CONCEPT],
  ['Org chart for the sales team', 'drawing', 'slate', ORG],
  ['Org chart of our hiring plan for 2027', 'drawing', 'slate', ORG],
  ['Organizational chart: CEO, CTO, CFO, VP Sales', 'drawing', 'slate', ORG],
  ['I need an org chart for the new support queue', 'drawing', 'slate', ORG],
  ['Flowchart of our customer onboarding process', 'drawing', 'slate', FLOW],
  ['Flow chart for handling support tickets', 'drawing', 'slate', FLOW],
  ['Process map for incident response', 'drawing', 'slate', FLOW],
  ['Decision tree for which deals to prioritize', 'drawing', 'slate', FLOW],
  ['Draw a flowchart for approving budget requests', 'drawing', 'slate', FLOW],
  ['Timeline of our product launch', 'drawing', 'slate', TIME],
  ['Project timeline: kickoff, design, build, launch', 'drawing', 'slate', TIME],
  ['Timeline for the semester’s homework and exams', 'drawing', 'slate', TIME],
  ['Show our launch plan as a timeline', 'drawing', 'slate', TIME],
  ['Timeline of our retro actions', 'drawing', 'slate', TIME],
  ['Gantt chart for the website redesign launch', 'drawing', 'slate', GANTT],
  ['Gantt for our Q1 roadmap', 'drawing', 'slate', GANTT],
  ['Gantt chart: research, design, build, test', 'drawing', 'slate', GANTT],
  ['Presentation on our Q3 sales results', 'drawing', 'slate', PRES],
  ['Slides for the onboarding of new hires', 'drawing', 'slate', PRES],
  ['Pitch deck for our seed round: problem, solution, market, team', 'drawing', 'slate', PRES],
  ['Customer journey map for our checkout', 'drawing', 'slate', JOURNEY],
  ['User journey map: discover, sign up, first slate, invite team', 'drawing', 'slate', JOURNEY],
  ['Architecture diagram of our payments system', 'drawing', 'slate', DIAGRAM],
  ['Diagram of our sales pipeline', 'drawing', 'slate', DIAGRAM],
  ['Kanban board for our hiring pipeline', 'kanban', 'component'],
  ['Kanban for the product launch', 'kanban', 'component'],
  ['Kanban for the launch: design, build, test, ship', 'kanban', 'component'],
  ['Sprint board for the mobile app release', 'kanban', 'component'],
  ['Retro for our launch week', 'retro', 'component'],
  ['Retro on the March outage', 'retro', 'component'],
  ['Retro: went well, to improve, actions', 'retro', 'component'],
  ['Retrospective of our hiring sprint', 'retro', 'component'],
]
// no kind named: the topic's words still choose, as before. A request that says what it wants in it is talked through: until
// 2026-12-28 "Plan our team offsite: agenda, ..." was held here as a board of those four words (first-run-start.test.mjs, REQUESTS)
const UNNAMED = [
  ['Plan our team offsite: agenda, budget, travel and activities', 'drawing'],
  ['Plan our product launch for March', 'text.ship.team'],
  ['Hire a designer, Fix billing, Write docs', 'kanban'],
  ['Clean the garage', 'drawing'],
]

test(`/new: the kind named wins over the topic's words (${PROMPTS.length} prompts)`, () => {
  assert.ok(PROMPTS.length >= 40)
  const wrong = PROMPTS.filter(([text, want]) => newOutcome(text) !== want).map(([text, want]) => `${text} → ${newOutcome(text)}, wanted ${want}`)
  assert.deepEqual(wrong, [])
  for (const [text, want] of UNNAMED) assert.equal(newOutcome(text), want, text)
})

for (const [text, want, board, names] of PROMPTS) {
  test(`/new: ${text}`, () => {
    assert.equal(newOutcome(text), want)
    // a drawing is never a board of their words: the slate opens with them, and the agent draws it
    if (want === 'drawing') assert.equal(textRoute(text), 'talk')
  })
}

test('/new: a kanban of their list is their list, headed by their words before the colon', () => {
  const read = resolveFirstText('Kanban for the launch: design, build, test, ship')
  assert.equal(read.title, 'Kanban for the launch')
  assert.deepEqual(read.board.cards.map((card) => card.label), ['design', 'build', 'test', 'ship'])
  assert.equal(textRoute('Kanban for the launch: design, build, test, ship'), 'structured')
  // a mind map's words open an empty slate (2026-12-26): what they typed is its brief, and no board is built
  const plan = firstTextPlan('A mind map for our team offsite: goals, agenda, budget, travel and activities')
  assert.equal(plan.board, null)
  assert.equal(plan.creationBrief, 'A mind map for our team offsite: goals, agenda, budget, travel and activities')
})

// the conversation on the new slate, with a model that plans what the topic suggests instead of what they named
function talkWorld(answer) {
  const sent = []
  const saved = []
  const interview = createStartInterview({
    loadUser: async (userId) => ({ _id: userId, isAnonymous: true }),
    profile: { getSettings: async () => ({}), forPrompt: async () => '' },
    connectedTools: async () => [],
    surfaceOff: async () => null,
    modelMissing: async () => false,
    allowed: async () => {},
    lock: async () => async () => {},
    run: (userId, fn) => fn(),
    request: async (opts) => { sent.push(opts); return answer },
    siteReader: { read: async (host) => ({ ok: false, host, pages: [], text: '', reason: 'timeout' }) },
    talk: { canWrite: async () => true, savePlan: async (user, shareId, kept) => { saved.push(kept) }, event: () => {} },
    tiles: { full: async () => false, revisable: async () => {}, saveFromTalk: async () => { throw new Error('never a tile') } },
    text: promptText,
  })
  return { sent, saved, turn: (input) => interview.turn({ userId: 'gus', address: '203.0.113.9' }, input) }
}
const plan = (boards) => ({ toolCall: { name: 'propose_plan', arguments: { title: 'Team offsite', blurb: 'What the offsite holds.', icon: 'plan', summary: 'They want this for the team.', boards } } })
// what the clip's agent planned for the offsite mind map: two boards of lanes and cards
const LANES = [
  { kind: 'component', name: 'Goals and agenda', brief: 'Lanes Goals, Day 1 agenda and Day 2 agenda, with a card for each goal and session.', why: 'They named goals and an agenda.' },
  { kind: 'component', name: 'Budget and travel', brief: 'Lanes Budget, Travel and Activities, with a card for each thing to book.', why: 'They named budget, travel and activities.' },
]
const DRAWING = [{ kind: 'slate', name: 'The offsite', brief: 'Draw the parts of it as notes and connectors, each with its role.', why: 'They want to see it.' }]
const history = (text) => [{ role: 'user', content: text }, { role: 'assistant', content: 'Who is it for?' }]

for (const [text, , board, names] of PROMPTS) {
  test(`the new slate's talk builds what they named: ${text}`, async () => {
    const misfit = board === 'slate' ? LANES : DRAWING
    const w = talkWorld(plan(misfit))
    const out = await w.turn({ shareId: 'talk1', message: 'The whole team', history: history(text), planNow: true })
    // the plan kept on the slate holds the kind they named
    assert.ok(out.plan.boards.some((item) => item.kind === board), JSON.stringify(out.plan.boards))
    assert.deepEqual(w.saved.at(-1).plan, out.plan)
    if (board === 'slate') {
      assert.equal(out.plan.boards.length, 1, 'the lanes the topic suggested are not built instead')
      assert.match(out.plan.boards[0].brief, /^Draw /)
      assert.match(out.plan.boards[0].brief, names)
    }
    // and the model is asked again before that, in words that name the kind
    const retry = w.sent.at(-1).validateResponse({ toolCall: plan(misfit).toolCall })
    assert.equal(retry?.code, 'invalid-start-turn')
    assert.match(retry.retryPrompt, /They asked for a/)
  })
}

test('the new slate’s talk: a plan that fits what they named is kept as the agent made it; no kind named, no change', async () => {
  const mind = [{ kind: 'slate', name: 'Offsite mind map', brief: 'Draw a mind map of the team offsite: goals, agenda, budget, travel, activities.', why: 'They asked for a mind map.' }]
  const fits = talkWorld(plan(mind))
  const out = await fits.turn({ shareId: 'talk1', message: 'The whole team', history: history('A mind map for our team offsite: goals, agenda, budget'), planNow: true })
  assert.deepEqual(out.plan.boards, mind)
  assert.equal(fits.sent.at(-1).validateResponse({ toolCall: plan(mind).toolCall }), null)
  // a slate board whose brief does not name it is told to, and made to
  const plain = talkWorld(plan(DRAWING))
  const drawn = await plain.turn({ shareId: 'talk1', message: 'The whole team', history: history('Mind map of our team offsite'), planNow: true })
  assert.match(drawn.plan.boards[0].brief, /^Draw a mind map: /)
  // nothing named: the agent's lanes stay
  const none = talkWorld(plan(LANES))
  const kept = await none.turn({ shareId: 'talk1', message: 'The whole team', history: history('Plan our team offsite: agenda, budget, travel and activities'), planNow: true })
  assert.deepEqual(kept.plan.boards, LANES)
  // they change their mind: the latest kind they name is the one
  const changed = talkWorld(plan(LANES))
  const later = await changed.turn({ shareId: 'talk1', message: 'Actually make it a kanban', history: history('A mind map of our launch'), planNow: true })
  assert.deepEqual(later.plan.boards, LANES)
})

test('the start page’s talk opens a slate for a drawing it cannot plan as lanes and cards', () => {
  const page = app('imports/ui/pages/FirstSlate.jsx')
  const talk = app('imports/ui/components/start/StartInterview.jsx')
  assert.match(page, /<StartInterview[\s\S]{0,200}onDrawing=\{words => create\(\{ text: words, via:/)
  // Restated (chat that flows, 2026-12-26): not with files, which stay in the talk with their words.
  assert.match(talk, /if \(onDrawing && !made && answers === 0 && !planNow && !batch && namesDrawing\(words\)\) \{ onDrawing\(words\); return \}/)
  // the talk on a new slate is told the same rule
  assert.match(promptText('start.talk.system', { maxBoards: 3, planBy: 3, icons: '', hasSite: false, hasSiteNote: false, hasGuesses: false }), /A kind they name wins over what the topic suggests/)
})

test('the reading: the kind they ask it to become, else the first they name; turned-down kinds never; a bare diagram last', async () => {
  const { namedKind, namedKindOf, kindTopic, fitPlanToKind, planKindProblem } = await import('../web/app/imports/api/common/start-kind.mjs')
  const id = (text) => namedKind(text)?.id ?? null
  for (const [text, want] of PROMPTS.map(([words, , board, names]) => [words, board === 'slate' ? names : null]).filter(([, names]) => names)) assert.ok(namedKind(text)?.board === 'slate', text)
  assert.equal(id('Turn our retro notes into a mind map'), 'mindmap')
  assert.equal(id('Mind map of our kanban process'), 'mindmap')
  assert.equal(id('Not a kanban, a mind map of our weekly tasks'), 'mindmap')
  assert.equal(id('Architecture diagram as a flowchart'), 'flowchart')
  assert.equal(id('Org chart diagram'), 'orgchart')
  assert.equal(id('Retro-themed party ideas'), null)
  assert.equal(id('Plan our team offsite'), null)
  assert.equal(id('Create an interactive map of our onboarding'), null)
  assert.equal(namedKindOf([{ role: 'user', content: 'A mind map of our launch' }, { role: 'assistant', content: 'A kanban?' }, { role: 'user', content: 'Yes' }]).id, 'mindmap')
  assert.equal(kindTopic('A mind map for our team offsite: goals, agenda', namedKind('A mind map for our team offsite')), 'our team offsite: goals, agenda')
  assert.equal(kindTopic('Please make me an org chart of the support team', namedKind('org chart')), 'the support team')
  // a fitted drawing's brief is plain words: no markup reaches the drawing model
  const kind = namedKind('mind map')
  const { plan: fitted } = fitPlanToKind({ title: 'X', boards: LANES }, kind, 'A mind map of <b>launch</b>')
  assert.doesNotMatch(fitted.boards[0].brief, /[<>]/)
  assert.equal(planKindProblem(fitted, kind), null)
  assert.equal(planKindProblem({ boards: LANES }, null), null)
})

// review, 2026-12-05: the same first minute in other languages, kinds they turn down in other words, two kinds at
// once, and "map" that means a roadmap or a site map (never a mind map)
const ELSEWHERE = [
  ['Un mapa mental para nuestro offsite: metas, agenda, presupuesto, viajes y actividades', 'mindmap'],
  ['Mapa mental da nossa equipe: metas, agenda, orçamento', 'mindmap'],
  ['Une carte mentale pour notre séminaire : objectifs, agenda, budget, voyage', 'mindmap'],
  ['Mappa mentale per il nostro offsite: obiettivi, agenda, budget', 'mindmap'],
  ['チームのオフサイトのマインドマップ：目標、議題、予算、旅行', 'mindmap'],
  ['团队外出的思维导图：目标、议程、预算、旅行', 'mindmap'],
  ['팀 오프사이트 마인드맵: 목표, 일정, 예산', 'mindmap'],
  ['Ein Organigramm für das Vertriebsteam', 'orgchart'],
  ['Organigrama del equipo de ventas: director, gerentes, representantes', 'orgchart'],
  ['Organigramme de l’équipe commerciale', 'orgchart'],
  ['Diagrama de flujo del proceso de onboarding: registro, verificación, activación', 'flowchart'],
  ['Fluxograma do atendimento: triagem, resposta, encerramento', 'flowchart'],
  ['Ablaufdiagramm für Urlaubsanträge', 'flowchart'],
  ['Línea de tiempo del lanzamiento: diseño, construcción, pruebas', 'timeline'],
  ['Frise chronologique de la Révolution française', 'timeline'],
  ['Présentation de nos résultats du troisième trimestre', 'presentation'],
  ["I don't want a kanban, I want a mind map of our offsite: goals, agenda, budget", 'mindmap'],
  ['Not as a kanban, as a mind map: goals, agenda, budget', 'mindmap'],
  ['We do not want a timeline, make an org chart of the team', 'orgchart'],
]
// a roadmap with a list is the roadmap board of those items, never the generic kanban of its commas (PROD v2.13.1 walk,
// 2026-12-06: "A roadmap for Q1: research, design, build, launch" made "Our board" with the heading as its first card)
const NOT_A_MIND_MAP = [
  ['Product roadmap: Q1 auth, Q2 billing, Q3 mobile', 'text.roadmap'],
  ['Roadmap for our mobile app: login, payments, offline mode', 'text.roadmap'],
  ['Site map for our marketing site: home, pricing, docs, blog', 'kanban'],
  ['Story map for checkout: browse, cart, pay, ship', 'kanban'],
]

test('/new: a kind named in another language, or turned down in other words, still wins', async () => {
  const { namedKind } = await import('../web/app/imports/api/common/start-kind.mjs')
  for (const [text, want] of ELSEWHERE) {
    assert.equal(namedKind(text)?.id ?? null, want, text)
    assert.equal(newOutcome(text), 'drawing', text)
    assert.equal(textRoute(text), 'talk', text)
  }
  for (const [text, want] of NOT_A_MIND_MAP) {
    assert.equal(namedKind(text), null, text)
    assert.equal(newOutcome(text), want, text)
  }
  // a Chinese data dashboard (数据看板) is not a kanban
  assert.equal(namedKind('销售数据看板'), null)
})

test('/new: two kinds at once is a mix the agent plans, never a board of their list', () => {
  for (const text of ['Kanban and a mind map for the launch: design, build, test', 'A retro and a timeline of the outage: alert, triage, fix']) {
    assert.equal(textRoute(text), 'talk', text)
    assert.equal(newOutcome(text), 'drawing', text)
  }
  // the start page's talk hands the mix to the slate too
  return import('../web/app/imports/api/common/start-kind.mjs').then(({ namesDrawing }) => {
    assert.equal(namesDrawing('Kanban and a mind map for the launch'), true)
    assert.equal(namesDrawing('Kanban for the launch'), false)
    assert.equal(textRoute('Kanban for the launch: design, build, test, ship'), 'structured')
  })
})

test('the new slate’s talk: a timeline of facts and numbers may be the infographic the prompt offers for it', async () => {
  const { namedKind, planKindProblem, fitPlanToKind } = await import('../web/app/imports/api/common/start-kind.mjs')
  const info = { title: 'Our growth', boards: [{ kind: 'infographic', name: 'Growth', brief: 'Our growth since 2019, for investors.', why: 'Numbers to share.' }] }
  assert.equal(planKindProblem(info, namedKind('Timeline of our growth: 2019 founded, 2021 Series A')), null)
  assert.deepEqual(fitPlanToKind(info, namedKind('Timeline of our growth'), 'Timeline of our growth').plan, info)
  // a mind map is still never an infographic
  assert.match(planKindProblem(info, namedKind('Mind map of our growth')), /They asked for a mind map/)
})

// TEST v2.10.11 (2026-12-05): "Make an infographic comparing open-source whiteboard tools: Excalidraw, tldraw and Slatebox -
// license, self-hosting, and agent (MCP) support" never reached the infographics agent: its commas made it a kanban
// of four cards. An infographic, a one-pager, a poster, a fact sheet or a comparison they ask for is the agent's to make.
const INFOGRAPHIC_ASKS = [
  'Make an infographic comparing open-source whiteboard tools: Excalidraw, tldraw and Slatebox - license, self-hosting, and agent (MCP) support',
  'Compare Excalidraw, tldraw and Slatebox on license, self-hosting and MCP support',
  'Slatebox vs Excalidraw vs tldraw: price, license, hosting',
  'A one-pager on our Q3 results: revenue, churn, NPS and hiring',
  'Poster for the science fair: hypothesis, method, results, conclusion',
  'Fact sheet on remote work: hybrid share, days at home, commute savings',
]

async function withInfographics(on, fn) {
  const before = process.env.SLATEBOX_INFOGRAPHICS
  if (on) process.env.SLATEBOX_INFOGRAPHICS = '1'
  else delete process.env.SLATEBOX_INFOGRAPHICS
  try { return await fn() } finally { if (before === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = before }
}

test('/new: an infographic, one-pager, poster, fact sheet or comparison they ask for goes to the agent, never a board of their commas', () => withInfographics(true, () => {
  for (const text of INFOGRAPHIC_ASKS) {
    assert.equal(textRoute(text), 'talk', text)
    const read = resolveFirstText(text)
    assert.equal(read.route, 'named', text)
    assert.equal(read.board, null, text)
    assert.equal(firstTextPlan(text).creationBrief, text)
  }
  // a kind more specific than a comparison still wins, and a list with no kind named is still their board
  assert.equal(newOutcome('Kanban to compare vendors: Acme, Globex, Initech'), 'kanban')
  assert.equal(resolveFirstText('A flowchart comparing our two signup flows').key, 'text.named.flowchart')
  assert.equal(newOutcome('Hire a designer, Fix billing, Write docs'), 'kanban')
}))

test('the new slate’s talk: an infographic or a comparison they asked for is planned as one, from their words', async () => withInfographics(true, async () => {
  for (const [text, brief] of [
    [INFOGRAPHIC_ASKS[0], /^Make an infographic: Make an infographic comparing open-source whiteboard tools: Excalidraw, tldraw and Slatebox/],
    ['Compare Excalidraw, tldraw and Slatebox on license, self-hosting and MCP support', /^Make a comparison infographic: Compare Excalidraw, tldraw and Slatebox/],
  ]) {
    const w = talkWorld(plan(LANES))
    const out = await w.turn({ shareId: 'talk1', message: 'Open-source teams', history: history(text), planNow: true })
    assert.equal(out.plan.boards.length, 1, JSON.stringify(out.plan.boards))
    assert.equal(out.plan.boards[0].kind, 'infographic')
    assert.match(out.plan.boards[0].brief, brief)
    const retry = w.sent.at(-1).validateResponse({ toolCall: plan(LANES).toolCall })
    assert.equal(retry?.code, 'invalid-start-turn')
    assert.match(retry.retryPrompt, /make it one board of kind infographic/)
  }
  // a plan that is already an infographic is kept as the agent made it
  const made = [{ kind: 'infographic', name: 'Whiteboards compared', brief: 'Make an infographic comparing Excalidraw, tldraw and Slatebox.', why: 'They asked.' }]
  const fits = talkWorld(plan(made))
  const kept = await fits.turn({ shareId: 'talk1', message: 'Open-source teams', history: history(INFOGRAPHIC_ASKS[1]), planNow: true })
  assert.deepEqual(kept.plan.boards, made)
}))

test('/new with infographics off: those words read as before (no infographic kind is named)', async () => withInfographics(false, async () => {
  const { namedKind } = await import('../web/app/imports/api/common/start-kind.mjs')
  assert.equal(namedKind('Make an infographic about whiteboards'), null)
  assert.equal(namedKind('Compare Excalidraw and tldraw'), null)
}))

test('/new: an infographic word that only names the topic, or sits in their list, never takes a board or drawing ask', () => withInfographics(true, () => {
  // review of fix/infographic-keep: these built an infographic (or a mix) instead of what was asked for
  assert.equal(newOutcome('Poster campaign tasks: design, print, hang'), 'kanban')
  assert.equal(newOutcome('Our fact sheet launch plan: draft, review, publish'), 'kanban')
  assert.equal(newOutcome('Brainstorm: posters, flyers, emails, ads'), 'kanban')
  assert.equal(newOutcome('Sprint planning: frontend vs backend, bugs, docs'), 'kanban')
  assert.equal(resolveFirstText('A flowchart for our infographic review process').key, 'text.named.flowchart')
  assert.equal(resolveFirstText('Flowchart of the poster printing process: design, proof, print, ship').key, 'text.named.flowchart')
  assert.equal(resolveFirstText('Org chart for the poster team').key, 'text.named.orgchart')
  // the ask itself still goes to the agent
  for (const text of ['Make a poster for the science fair', 'Compare Excalidraw, tldraw and Slatebox: license, self-hosting, and agent (MCP) support',
    'Excalidraw vs tldraw vs Slatebox: license, self-hosting, MCP', 'Fact sheet: our Q3 numbers, revenue, churn, NPS'])
    assert.equal(resolveFirstText(text).route, 'named', text)
}))
