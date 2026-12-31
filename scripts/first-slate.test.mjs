import { strict as assert } from 'node:assert'
import test from 'node:test'
import { ruleSentence } from 'slateboxjs/workshops/behaviour'
import { validateWorkshop, encodeWorkshopFragment, workshopCandidate } from 'slateboxjs/workshops/model'
import { catalogAddRequest, catalogEntry } from 'slateboxjs/catalog'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { scheduleLaunch, weekdayAt } from 'slateboxjs/workshops/rules'
import '../web/app/imports/api/common/board-chat.mjs'
import {
  JOBS, STEP_TWO, PLAN_KEYS, BRIEF_OPENER, firstSlatePlan, firstTextPlan, resolveFirstText, hasStarted, worksOnLine, startGroup,
  cardAnswer, keywordPlan, fallbackPlanOf, validWith, textRoute,
} from '../web/app/imports/api/common/first-slate.mjs'
import { firstRunStarters, firstStarterWorks } from '../web/app/imports/api/common/first-slate-starters.mjs'
import { boardSays, whatItDoes } from '../web/app/imports/api/common/board-says.mjs'
import { clearOfHolidays, firstSlateContent, firstWorkshop } from '../web/app/server/first-slate-board.mjs'
import { isoAt } from 'slateboxjs/workshops/rules'
import { businessBoardFromBrief } from '../web/app/imports/api/common/business-board-brief.mjs'
import { launchPlanOpener } from '../web/app/imports/api/common/launch-plan-brief.mjs'
import { pipelineOpener } from '../web/app/imports/api/common/pipeline-brief.mjs'
import { budgetOpener } from '../web/app/imports/api/common/budget-brief.mjs'
import { nativeDiagramSources, readCreationBrief } from '../web/app/imports/api/common/native-diagram-brief.mjs'
import { nativeBriefPaths } from '../web/app/imports/api/common/native-diagram-brief.mjs'

// A Wednesday: next Monday is 2026-11-30.
const today = '2026-11-25'

/** Every one-click answer: each job with each of its chips, or alone, plus Skip. */
const answers = [
  ...JOBS.flatMap(job => STEP_TWO[job.id] ? STEP_TWO[job.id].chips.map(chip => ({ job: job.id, with: chip.id })) : [{ job: job.id }]),
  { job: 'skip-me' },
]
const texts = [
  'Plan a launch for day 20: Design 4 days, Build 8 days after Design, QA 3 days after Build',
  'Make a sales pipeline with Initech 30k, Hooli 50k, target 200k',
  'Split a 500k budget across Design, Build and Support',
  'Make a workshop with Ideas, Pilot and Done',
  'columns: Backlog, This week, Shipped',
  'Request comes in → Triage → Close',
  'Sort our customer interview notes',
  'Write up the outage from Tuesday',
  'Sprint retro for the mobile team',
  'Plan our hiring for next year',
  'Our marketing budget',
  'Onboarding for Acme Corp',
  'Study for the biology exam',
  'Fix login bug\nUpdate the docs\nCall the printer',
  'Groceries, laundry, taxes',
  'Write the quarterly letter',
]
// The things people most often type: each opens a working board, never a one-card toy.
const common = [
  'Plan our product launch for March', 'Launch the new website by Dec 12', 'Sales pipeline for Q4', 'Sprint planning',
  'Weekly team standup', 'Product roadmap', 'Write the quarterly letter', 'Long-term goals for 2027', 'Onboard a new hire',
  'Customer support queue',
]
texts.push(...common)
const plans = [...answers.map(answer => firstSlatePlan(answer)), ...texts.map(text => firstTextPlan(text))]

const sameStarter = (model, item) => {
  if (item.kind === 'brief') return Boolean(businessBoardFromBrief(item.text))
  if (item.kind === 'add') return Boolean(catalogAddRequest(item.text))
  if (item.kind === 'steps') return nativeBriefPaths(item.text.replace(/^add\s+(.+)\s+after\s+(.+)$/i, '$2 → $1')).length > 0
  return firstStarterWorks(model, item)
}

test('every answer, Skip and every own-words route builds a board that passes the model gate', () => {
  // the plan has three: a term, a week, and the team's that the tile "Our plan" opens
  assert.equal(answers.length, 3 + 3 + 1 + 1 + 1 + 3 + 3 + 3 + 1)
  for (const plan of plans) {
    const content = firstSlateContent(plan, { today })
    // nothing on it explains Slatebox (owner, 2026-12-28: "they should never be added"): the board, or their own steps
    assert.doesNotMatch(JSON.stringify(content.nodes), /this (?:board|slate) works|ask slatebox|you can drag/i, plan.key)
    if (plan.board.kind === 'steps') { assert.equal(content.creative, undefined); assert.ok(content.nodes.length >= 2); continue }
    const workshop = validateWorkshop(content.creative.model.workshop)
    assert.ok(workshop.cards.length > 0 || workshop.kind === 'budget' || plan.board.kind === 'lanes', plan.key + ' has cards')
    assert.deepEqual(content.nodes, [], plan.key + ' stands alone')
    assert.deepEqual(content.options.workshopOrigin, { x: 40, y: 40 }, plan.key + ' stands where the slate starts')
    assert.doesNotMatch(workshop.cards.map(card => card.label).join(' | '), /drag me|try a 4th|make a card|first task here/i, plan.key)
    assert.equal(content.options.firstRun.v, 1)
    assert.equal(content.options.firstRun.starters.length, 3)
    assert.ok(new TextEncoder().encode(JSON.stringify(content)).length < 64 * 1024, plan.key + ' is under 64 KB')
    assert.ok(encodeWorkshopFragment(workshop).length < 64 * 1024)
  }
})

test('every plan key is reachable and named in the visitor’s terms', () => {
  const reached = new Set(answers.map(answer => firstSlatePlan(answer).key))
  assert.deepEqual([...reached].sort(), [...PLAN_KEYS].sort())
  assert.equal(firstSlatePlan({ job: 'ship', with: 'team' }).title, 'Launch plan')
  assert.equal(firstWorkshop(firstSlatePlan({ job: 'golive' }), { today }).title, 'Customer go-live')
  assert.equal(firstWorkshop(firstTextPlan('Write up the outage from Tuesday'), { today }).title, 'Write up the outage from Tuesday')
})

test('brief paths parse with the same readers Ask Slatebox uses', () => {
  for (const plan of plans.filter(item => item.board.kind === 'brief')) assert.ok(businessBoardFromBrief(plan.board.brief), plan.key)
  // The page's pattern agrees with the readers' openers.
  for (const text of ['Plan a launch for day 4', 'make a launch plan', 'Make a pipeline', 'Make a sales pipeline with A', 'Make a budget', 'Split the 4k budget across A and B']) {
    assert.equal(BRIEF_OPENER.test(text), launchPlanOpener.test(text) || pipelineOpener.test(text) || budgetOpener.test(text), text)
  }
})

test('dated plans start next Monday and run on workdays, with their launch line clear of the tasks', () => {
  for (const key of ['ship.team', 'ship.me', 'ship.client', 'golive', 'money.hires']) {
    const [job, withId] = key.split('.')
    const workshop = firstWorkshop(firstSlatePlan({ job, with: withId }), { today })
    assert.equal(workshop.clock.origin, '2026-11-30', key)
    if (workshop.kind !== 'launch-plan') continue
    assert.ok(workshop.behaviour.rules.some(rule => rule.kind === 'workdays'), key + ' counts workdays')
    for (const task of scheduleLaunch(workshop).values()) {
      assert.ok(task.to <= workshop.launch.day, key + ' ends by launch')
      assert.ok(![0, 6].includes(weekdayAt(workshop.clock.origin, task.from)), key + ' starts on a workday')
    }
  }
  // Injected today moves the plan: a Monday counts from itself.
  assert.equal(firstWorkshop(firstSlatePlan({ job: 'ship', with: 'me' }), { today: '2026-12-07' }).clock.origin, '2026-12-07')
})

test('every seeded starter can be sent on its board', () => {
  for (const plan of plans) {
    const content = firstSlateContent(plan, { today })
    if (!content.creative) continue
    const model = content.creative.model.workshop
    for (const item of plan.starters) assert.ok(sameStarter(model, item), plan.key + ': ' + item.text)
    const offered = firstRunStarters(model, plan.starters)
    assert.equal(offered.length, 3, plan.key)
    assert.equal(offered[0].text, plan.starters[0].text)
  }
  // A selected part is the words a person swaps for their own.
  const ship = firstSlatePlan({ job: 'ship', with: 'team' })
  const [from, to] = ship.starters[0].select
  assert.equal(ship.starters[0].text.slice(from, to), 'Design 4 days on Product, Build 6 days after Design on Engineering, QA 2 days after Build on Engineering')
})

test('starter 2 falls back to the board’s own move once the planned one no longer works', () => {
  const plan = firstSlatePlan({ job: 'week', with: 'team' })
  const model = firstWorkshop(plan, { today })
  // The card was renamed: the planned move names nothing now.
  const renamed = { ...model, cards: model.cards.map(card => card.label === 'Prep the demo' ? { ...card, label: 'Demo day' } : card) }
  const offered = firstRunStarters(validateWorkshop(renamed), plan.starters)
  assert.notEqual(offered[1].text, 'Move Prep the demo to Doing')
  assert.equal(offered.length, 3)
  // Doing full: a move the rules refuse is not offered.
  const full = { ...model, cards: [...model.cards, ...['a', 'b'].map(id => ({ id, label: 'Busy ' + id, laneId: 'doing' }))] }
  assert.ok(!firstRunStarters(validateWorkshop(full), plan.starters).some(item => item.text === 'Move Prep the demo to Doing'))
})

test('Skip opens This week, with Doing holding 3', () => {
  const plan = firstSlatePlan({})
  assert.equal(plan.key, 'skip')
  const model = firstWorkshop(plan, { today })
  assert.equal(model.title, 'This week')
  assert.equal(model.cards.length, 4)
  assert.ok(model.behaviour.rules.some(rule => rule.kind === 'capacity' && rule.where === 'doing' && rule.max === 3))
  assert.equal(firstSlatePlan({ job: 'nope' }).key, 'skip')
  assert.equal(firstSlatePlan({ job: 'ship', with: 'aliens' }).key, 'skip')
})

test('own words route first-match-wins', () => {
  const route = text => resolveFirstText(text)
  assert.equal(route('Plan a launch for day 20: Design 4 days').route, 'brief')
  assert.equal(route('Make a workshop with Ideas and Done').route, 'lanes')
  assert.equal(route('A -> B -> C').route, 'steps')
  assert.equal(route('Interview notes from Friday').key, 'text.feedback')
  assert.equal(route('The site broke at 2am').key, 'text.lookback.broke')
  assert.equal(route('Retro for sprint 12').key, 'text.lookback.team')
  assert.equal(route('Runway after two hires').key, 'text.money.hires')
  assert.equal(route('Q3 budget').key, 'text.money.team')
  assert.equal(route('Customer onboarding').key, 'text.golive')
  assert.equal(route('Homework this week').key, 'text.plan.school')
  assert.equal(route('one\ntwo').route, 'list')
  assert.equal(route('a, b, c').route, 'list')
  assert.equal(route('Clean the garage').route, 'phrase')
  assert.equal(route('x'.repeat(80)).title.length <= 60, true)
  assert.throws(() => route(''))
  assert.equal(route('x'.repeat(6000)).route, 'phrase') // Restated (6,000 characters, 2026-12-26)
  assert.throws(() => route('x'.repeat(6001)))
  assert.equal(firstTextPlan('Sort our customer interview notes').creationBrief, 'Sort our customer interview notes')
})

test('copy: no all-caps tokens, American spelling', () => {
  const words = JSON.stringify([JOBS, STEP_TWO, plans])
  assert.doesNotMatch(words, /[A-Z]{3,}(\s[A-Z]{3,})+/)
  assert.doesNotMatch(words, /\b(?:colour|behaviour|organis|favourite|analys(?:e|ing)|centre|cancelled|labelled|prioritis|realis|catalogue)\w*/i)
})

test('remembering the answer', () => {
  assert.equal(hasStarted(null, null), false)
  assert.equal(hasStarted(null, JSON.stringify({ job: 'ship', v: 1 })), true)
  assert.equal(hasStarted(null, 'not json'), false)
  assert.equal(hasStarted({ job: 'week' }, null), true)
  assert.equal(worksOnLine({ job: 'deals' }), 'Works on: tracking deals')
  assert.equal(worksOnLine({}), null)
  assert.equal(startGroup({ job: 'lookback' }), 'meetings')
})

test('catalogue ids the plans use exist in the engine', () => {
  for (const id of ['team-board', 'retro', 'now-next-later', 'customer-go-live', 'hiring-plan', 'sort-evidence', 'incident-review', 'break-down-problem']) {
    assert.ok(catalogEntry(id), id)
  }
  for (const sample of ['go-live', 'hiring-plan', 'sort-evidence', 'incident-review', 'break-down']) assert.equal(typeof catalogSamples[sample], 'function', sample)
})

test('the Friday launch seed is gone', () => {
  assert.ok(!nativeDiagramSources.includes('friday-launch'))
  assert.throws(() => readCreationBrief('#brief=x&source=friday-launch'))
})

test('routing: what /new opens', async () => {
  const { creationRoute } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  assert.equal(creationRoute({ hash: '#brief=x&source=friday-launch' }), 'retired')
  assert.equal(creationRoute({ hash: '#brief=x&source=sign-in-outage' }), 'brief')
  assert.equal(creationRoute({ hash: '#brief=Draw%20a%20flow' }), 'brief')
  assert.equal(creationRoute({ hash: '#build' }), 'brief')
  assert.equal(creationRoute({}), 'first')
  assert.equal(creationRoute({ profileStart: { job: 'ship', v: 1 } }), 'blank')
  assert.equal(creationRoute({ stored: JSON.stringify({ job: 'ship', v: 1 }) }), 'blank')
  assert.equal(creationRoute({ search: '?again=1', profileStart: { job: 'ship', v: 1 } }), 'first')
  assert.equal(creationRoute({ search: '?job=ship&with=team', profileStart: { job: 'week', v: 1 } }), 'first')
  assert.equal(creationRoute({ member: true }), 'blank')
  assert.equal(creationRoute({ member: true, search: '?again=1' }), 'first')
  assert.equal(creationRoute({ search: '?empty=1' }), 'blank')
  assert.equal(creationRoute({ search: '?template=proConScaffold' }), 'blank')
  assert.equal(creationRoute({ search: '?templateId=tplprocon001&topic=x' }), 'blank')
})

test('a #brief in plain words opens the start conversation; steps, lists, lanes, sources and play draw at once', async () => {
  const { briefTalkWords } = await import('../web/app/imports/api/common/brief-talk.mjs')
  const on = { textTalk: true }
  const link = (brief, extra = '') => '#brief=' + encodeURIComponent(brief).replace(/%20/g, '+') + extra
  // the homepage's own plain-words briefs (slatebox-home index.html), and the owner's 2026-12-02 example
  for (const words of ['Add an impact × effort board. Which of our ideas go in Do now?',
    'Add a hiring plan. Can we hire two engineers this year and keep 12 months of runway?', 'explanation for k12 architecture']) {
    assert.equal(briefTalkWords(link(words), on), words, words)
  }
  // off (the switch, or not strictly true), nothing to talk: every brief draws as before
  assert.equal(briefTalkWords(link('Which ideas go in Do now?'), {}), '')
  assert.equal(briefTalkWords(link('Which ideas go in Do now?'), { textTalk: 'true' }), '')
  for (const hash of ['', '#', '#build', '#build=new', '#brief=', '#brief=a&nope=1', '#brief=a&brief=b', '#brief=%3Cb%3E']) assert.equal(briefTalkWords(hash, on), '', hash)
  // a drawing: steps, a list of steps, lanes, a named source's drawing, an interactive map
  assert.equal(briefTalkWords(link('Refund request → Finance review\nFinance review → Refund issued'), on), '')
  assert.equal(briefTalkWords(link('Sign up -> Verify email -> Open a first slate'), on), '')
  assert.equal(briefTalkWords(link('Make a workshop with Heard today, Rings longest and Fades at once, limit Rings longest to two cards'), on), '')
  assert.equal(briefTalkWords(link('What should we test before customers import their own files?', '&source=interview-notes'), on), '')
  assert.equal(briefTalkWords(link('Explore the gallery', '&play=1'), on), '')
  assert.equal(briefTalkWords(link('Create an interactive map of our onboarding'), on), '')
})

test('Make it yours: a same-kind brief rebuilds an untouched first-run board in place', async () => {
  const { firstRunReplace } = await import('../web/app/server/first-slate-board.mjs')
  const content = firstSlateContent(firstSlatePlan({ job: 'ship', with: 'team' }), { today })
  const slate = { ...content, creative: { ...content.creative } }
  const theirs = businessBoardFromBrief('Plan a launch for day 30: Spec 3 days, Build 9 days after Spec, Ship 1 day after Build')
  const rebuilt = firstRunReplace(slate, theirs)
  assert.equal(rebuilt.title, 'Launch plan')
  assert.deepEqual(rebuilt.cards.map(card => card.label), ['Spec', 'Build', 'Ship'])
  assert.equal(rebuilt.clock.origin, '2026-11-30')
  assert.ok(rebuilt.behaviour.rules.some(rule => rule.kind === 'cascade'))
  // Not once the board has been changed, not for another kind, not on a slate that was not a first run.
  assert.equal(firstRunReplace({ ...slate, creative: { ...slate.creative, revision: 1 } }, theirs), null)
  assert.equal(firstRunReplace(slate, businessBoardFromBrief('Make a sales pipeline with A 1k')), null)
  assert.equal(firstRunReplace({ ...slate, options: { ...slate.options, firstRun: undefined } }, theirs), null)
})

test('the common things people type open a real board, by the right keyword', () => {
  const key = text => resolveFirstText(text).key
  for (const text of common) assert.notEqual(resolveFirstText(text).route, 'phrase', text)
  assert.equal(key('Plan our product launch for March'), 'text.ship.team')
  assert.equal(key('Launch the new website by Dec 12'), 'text.ship.team')
  assert.equal(key('Get the app out by Friday'), 'text.ship.team')
  assert.equal(key('Sales pipeline for Q4'), 'text.deals')
  assert.equal(key('Sprint planning'), 'text.week.team')
  assert.equal(key('Weekly team standup'), 'text.week.team')
  assert.equal(key('Product roadmap'), 'text.roadmap')
  assert.equal(key('Write the quarterly letter'), 'text.ship.me')
  // Their title stays; the board is the job's.
  const launch = firstTextPlan('Plan our product launch for March')
  assert.equal(launch.title, 'Plan our product launch for March')
  assert.equal(firstWorkshop(launch, { today }).kind, 'launch-plan')
  assert.equal(firstTextPlan('Product roadmap').job, 'plan')
})

test('broad words do not send work to the wrong board', () => {
  const key = text => resolveFirstText(text).key
  assert.equal(key('Long-term goals for 2027'), 'text.roadmap')
  assert.notEqual(key('A first-class onboarding plan for hires'), 'text.plan.school')
  assert.notEqual(key('Customer support queue'), 'text.golive')
  assert.equal(key('Customer support queue'), 'text.week.team')
  assert.equal(key('Onboard a new hire'), 'text.onboard')
  assert.notEqual(key('Onboard a new hire'), 'text.money.hires')
  assert.equal(key('Get our new customer live'), 'text.golive')
  assert.equal(key('Study for the biology exam'), 'text.plan.school')
  assert.equal(firstWorkshop(firstTextPlan('Onboard a new hire'), { today }).cards.some(card => /\$/.test(card.label)), false)
})

test('a typed list is their list, whatever words are in it', () => {
  const read = resolveFirstText('Hire a designer, Fix billing, Write docs')
  assert.equal(read.route, 'list')
  assert.deepEqual(firstWorkshop(firstTextPlan('Hire a designer, Fix billing, Write docs'), { today }).cards.map(card => card.label), ['Hire a designer', 'Fix billing', 'Write docs'])
  assert.equal(resolveFirstText('Customer calls\nBudget review').route, 'list')
  // One comma in a sentence is not a list.
  assert.notEqual(resolveFirstText('Plan our product launch for March, with the design team').route, 'list')
})

test('starter 1 on the ship paths rebuilds from that board’s own tasks', () => {
  const me = firstSlatePlan({ job: 'ship', with: 'me' })
  assert.match(me.starters[0].text, /Outline .* Draft .* Publish/)
  assert.doesNotMatch(me.starters[0].text, /Design|Build|QA/)
  const client = firstSlatePlan({ job: 'ship', with: 'client' })
  assert.match(client.starters[0].text, /on Client/)
  const rebuilt = businessBoardFromBrief(client.starters[0].text)
  assert.ok(rebuilt.lanes.some(lane => lane.label === 'Client'))
  assert.ok(rebuilt.cards.some(card => card.label === 'Client review'))
})

test('“What can this do?” says what each board does by itself, about the board as it is now', () => {
  const plan = businessBoardFromBrief('Plan a launch for day 18: Spec 2 days, Build 4 days after Spec, Ship 1 day after Build')
  assert.deepEqual(boardSays(plan).slice(0, 2), ['Drag Spec later and Build and Ship move with it.', 'The red line is launch day.'])
  assert.doesNotMatch(boardSays(businessBoardFromBrief('Split a 1.2M budget across Product, Sales and Marketing')).join(' '), /400k/)
  assert.match(boardSays(businessBoardFromBrief('Split a 1.2M budget across Product, Sales; Product at least 400k')).join(' '), /The total stays fixed.*Product can’t drop below 400k/)
  // the weekly board: every line the note beside it had (its limit, its bin, how to move and rename a card)
  const week = whatItDoes(firstWorkshop(firstSlatePlan({ job: 'week', with: 'team' }), { today }))
  for (const said of [/Doing holds 3\./, /Won['’]t do archives cards/, /Drag a card across/, /Type on a card or a name to change it\./]) assert.match(week, said)
  // the client's: which way is closed, by the names of its own columns
  assert.match(whatItDoes(firstWorkshop(firstSlatePlan({ job: 'week', with: 'client' }), { today })), /From In progress, cards go only to Requested or With client\./)
  // and every one-click board says how it works, then how to rename
  for (const answer of answers) {
    const says = boardSays(firstWorkshop(firstSlatePlan(answer), { today }))
    assert.ok(says.length >= 2 && new Set(says).size === says.length, JSON.stringify([answer, says]))
  }
})

// Whether a card may go straight to the end (ruling, 2026-12-31): everywhere, as in life, but past a lane that somebody else must pass.
// Every one-click board stands here: free, or the lane that is its gate, or what it is instead of columns a card walks through.
const STRAIGHT = { 'week.team': 'free', 'week.me': 'free', 'week.client': 'With client', skip: 'free', 'plan.team': 'free', 'plan.school': 'free', 'plan.life': 'free', 'lookback.team': 'free',
  'ship.team': 'launch-plan', 'ship.me': 'launch-plan', 'ship.client': 'launch-plan', golive: 'launch-plan', deals: 'pipeline', feedback: 'nest', 'lookback.broke': 'nest', 'lookback.me': 'nest',
  'money.team': 'budget', 'money.personal': 'budget', 'money.hires': 'hiring-plan' }
test('a card goes straight to the end on every one-click board but one with a gate, which says so by its own columns', () => {
  assert.deepEqual(Object.keys(STRAIGHT).sort(), [...PLAN_KEYS].sort(), 'a new one-click board says here which it is')
  for (const key of PLAN_KEYS) {
    const [job, withId] = key.split('.'), board = firstWorkshop(key === 'skip' ? firstSlatePlan({}) : firstSlatePlan({ job, with: withId }), { today }), means = STRAIGHT[key], paths = (board.behaviour?.rules ?? []).filter(rule => rule.kind === 'path')
    if (board.kind) { assert.deepEqual([board.kind, paths.length], [means, 0], key); continue }
    const labels = board.lanes.map(lane => lane.label), end = board.lanes.findLast(lane => !(board.behaviour?.rules ?? []).some(rule => rule.kind === 'bin' && rule.lane === lane.id)), at = labels.indexOf(means)
    const goes = (from, to) => Boolean(workshopCandidate(validateWorkshop({ ...board, behaviour: { ...board.behaviour, rules: board.behaviour.rules.filter(rule => rule.kind !== 'capacity') }, cards: [{ id: 'a', label: 'A', laneId: from.id }] }), 'a', to.id))
    if (means === 'free') { assert.equal(paths.length, 0, key); assert.equal(goes(board.lanes[0], end), true, key); continue }
    assert.ok(at > 0 && at < labels.length - 1, key)
    // past the gate only from the gate; every other way is open, back and forth
    for (const [i, from] of board.lanes.entries()) for (const [j, to] of board.lanes.entries()) if (i !== j) assert.equal(goes(from, to), !(i < at && j > at), `${key}: ${from.label} to ${to.label}`)
    assert.equal(paths.filter(rule => ruleSentence(rule, board).includes(means)).length, at, 'each names the gate')
  }
})

test('no starter says workshop, asks for a stand-in such as your first task, sets cash, or names a joke company', () => {
  const words = JSON.stringify([...answers.map(answer => firstSlatePlan(answer)), ...common.map(text => firstTextPlan(text))].map(plan => [plan.starters, plan.board.brief ?? null, plan.board.cards ?? null]))
  assert.doesNotMatch(words, /called your|a step of your own|in a few words|with your customer|paste a customer quote|Rename the workshop|cash and burn|Acme|Globex|Initech|Hooli|Umbrella/)
  const feedback = firstWorkshop(firstSlatePlan({ job: 'feedback' }), { today })
  assert.ok(feedback.cards.filter(card => card.source).every(card => !/Acme|Globex|Initech|Hooli|Umbrella/.test(card.source)))
  assert.ok(new Set(feedback.cards.map(card => card.source).filter(Boolean)).size >= 5)
})

test('a launch day never falls on a weekend or between Dec 24 and Jan 1', () => {
  for (const day of ['2026-11-25', '2026-11-30', '2026-12-02', '2027-11-24', '2026-12-14']) {
    for (const key of ['ship.team', 'ship.me', 'ship.client', 'golive']) {
      const [job, withId] = key.split('.')
      const board = firstWorkshop(firstSlatePlan({ job, with: withId }), { today: day })
      const at = isoAt(board.clock.origin, board.launch.day)
      assert.ok(!(at.slice(5) >= '12-24' || at.slice(5) <= '01-01'), key + ' from ' + day + ' launches ' + at)
      assert.ok(![0, 6].includes(new Date(at).getUTCDay()), key + ' launches on a weekend ' + at)
      for (const task of scheduleLaunch(board).values()) assert.ok(task.to <= board.launch.day, key + ' fits by launch')
    }
  }
  // From 2026-11-25, Launch plan's day 25 (Dec 25) moves to the last workday before Dec 24.
  const team = firstWorkshop(firstSlatePlan({ job: 'ship', with: 'team' }), { today })
  assert.equal(isoAt(team.clock.origin, team.launch.day), '2026-12-23')
  assert.equal(clearOfHolidays({ kind: 'budget' }).kind, 'budget')
})

test('Skip names no one to invite; the share label stays short on a narrow header', async () => {
  const { firstShareLabel } = await import('../web/app/imports/api/common/first-slate.mjs')
  assert.equal(firstSlatePlan({}).share, null)
  assert.equal(firstShareLabel({ share: 'team' }), 'Invite your team')
  assert.equal(firstShareLabel({ share: 'team' }, { short: true }), 'Invite')
  assert.equal(firstShareLabel({ share: 'client' }, { short: true }), 'Share')
  assert.equal(firstShareLabel({ share: 'team', shareSeen: true }), 'Share')
})

test('typed steps stand alone, from the corner of the slate', () => {
  const content = firstSlateContent(firstTextPlan('Request comes in → Triage → Close'), { today })
  assert.deepEqual(content.nodes.map(node => node.options.text), ['Request comes in', 'Triage', 'Close'])
  assert.ok(Math.min(...content.nodes.map(node => node.options.xPos)) < 200)
})

test('how the answer was given is read on the server, not taken from the page', async () => {
  const { viaOfAnswer } = await import('../web/app/imports/api/common/first-slate.mjs')
  assert.equal(viaOfAnswer({ via: 'card', text: 'Fix billing, Write docs' }), 'text')
  assert.equal(viaOfAnswer({ via: 'deeplink', text: 'Q3 budget' }), 'text')
  assert.equal(viaOfAnswer({ via: 'text', text: '  ' }), 'card')
  assert.equal(viaOfAnswer({ via: 'skip', text: 'x' }), 'skip')
  assert.equal(viaOfAnswer({ via: 'deeplink' }), 'deeplink')
})

test('a preview says what Keep does: rebuilt in place, beside the board, or a route', async () => {
  const { drawingHeading, previewKeepSentence } = await import('../web/app/imports/api/common/conversation-preview.mjs')
  assert.equal(drawingHeading({ mode: 'play', replace: true, labels: [] }), 'This board, rebuilt from your words')
  assert.equal(drawingHeading({ mode: 'play', beside: true, title: '$1.2M budget', labels: [] }), '$1.2M budget, beside the board')
  assert.equal(drawingHeading({ mode: 'play', component: 'retro', title: 'Retro', labels: [] }), 'Retro, beside the board')
  // Restated (chat that flows, 2026-12-26): the card says in plain words what was made.
  assert.equal(drawingHeading({ mode: 'play', labels: ['A', 'B'] }), 'A route you can play: A → B')
  assert.equal(drawingHeading({ labels: ['A'] }), '1 note')
  assert.match(previewKeepSentence({ replace: true, canvas: { workshop: { kind: 'launch-plan', clock: { origin: '2026-11-30' } } } }), /rebuild this board/)
})

test('a ?say= link that ends in a space keeps one, so typing straight on starts a new word', async () => {
  const { linkedWords } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  // slatebox.com/product/infographics: "Make an infographic" opens /new?say=Make%20an%20infographic%20about%20; the
  // field was filled with "...about" and typing "how" gave "abouthow"
  const said = linkedWords('?say=Make%20an%20infographic%20about%20')
  assert.equal(said, 'Make an infographic about ')
  assert.equal(said + 'how teams plan', 'Make an infographic about how teams plan')
  // several trailing spaces, a trailing line break or a trailing tab: still exactly one space
  assert.equal(linkedWords('?say=plan%20a%20retro%20%20%20'), 'plan a retro ')
  assert.equal(linkedWords('?say=plan%20a%20retro%0A'), 'plan a retro ')
  assert.equal(linkedWords('?q=plan+a+retro+'), 'plan a retro ')
  // leading space still goes; no trailing space means none is added; whitespace alone is still nothing
  assert.equal(linkedWords('?say=%20%20plan%20a%20retro'), 'plan a retro')
  assert.equal(linkedWords('?say=%20%20'), '')
  // a long link is not cut: the field holds all of it and says when it is too long (words-limit.mjs)
  assert.equal(linkedWords('?say=' + 'x '.repeat(4000)), 'x '.repeat(4000))
})

test('a link that says what they want (?say=) opens the first run with their words filled in, never sent', async () => {
  const { creationRoute, linkedWords } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  // the words: ?say=, else ?q=; trimmed; a line break stays, other control characters go; none are cut
  assert.equal(linkedWords('?say=plan%20our%20team%20retro'), 'plan our team retro')
  assert.equal(linkedWords('say=Plan+a+launch'), 'Plan a launch')
  assert.equal(linkedWords('?q=mind%20map%20of%20my%20thesis&utm_source=chatgpt.com'), 'mind map of my thesis')
  assert.equal(linkedWords('?say=first&q=second'), 'first')
  // ?prompt=, as other tools' links name it: the same field, the same rules, and never before the two of ours
  assert.equal(linkedWords('?prompt=how%20orders%20ship'), 'how orders ship')
  assert.equal(linkedWords('?q=first&prompt=second'), 'first')
  assert.equal(creationRoute({ search: '?prompt=how%20orders%20ship', member: true }), 'first')
  assert.equal(linkedWords('?say=a%0D%0Ab%00c%09d'), 'a\nb c d')
  assert.equal(linkedWords('?say=%20%20'), '')
  assert.equal(linkedWords(''), '')
  assert.equal(linkedWords(), '')
  assert.equal(linkedWords('?say=' + 'x'.repeat(7000)).length, 7000)
  // the route: the first run, even for a member or someone who answered before (their words are the point)
  assert.equal(creationRoute({ search: '?say=plan%20a%20retro' }), 'first')
  assert.equal(creationRoute({ search: '?say=plan%20a%20retro', member: true }), 'first')
  assert.equal(creationRoute({ search: '?q=retro', profileStart: { job: 'ship', v: 1 } }), 'first')
  // empty words change nothing; an explicit empty slate, a template or a brief in the hash still win
  assert.equal(creationRoute({ search: '?say=', member: true }), 'blank')
  assert.equal(creationRoute({ search: '?say=retro&empty=1' }), 'blank')
  assert.equal(creationRoute({ search: '?say=retro&template=proConScaffold' }), 'blank')
  assert.equal(creationRoute({ search: '?say=retro', hash: '#brief=Draw%20a%20flow' }), 'brief')
  // the page fills the field from the link and focuses it, and only Make it sends (no create on load from it)
  const { readFileSync } = await import('node:fs')
  const page = readFileSync(new URL('../web/app/imports/ui/pages/FirstSlate.jsx', import.meta.url), 'utf8')
  // (else the words typed into the served page's field before the app took over: new-shell.mjs, fun 12-14 P1-2)
  assert.match(page, /const \[said\] = useState\(\(\) => linkedWords\(params\.toString\(\)\) \|\| shellWords\(\)\)/)
  assert.match(page, /const \[text, setText\] = useState\(said\)/)
  // the focus only for words from the link: words from the served page's field come with its own cursor, and only for
  // someone who was in it (shellHandover.mjs), so the cursor is never put back to the start of what they typed
  assert.match(page, /const \[fromLink\] = useState\(\(\) => Boolean\(linkedWords\(params\.toString\(\)\)\)\)/)
  assert.match(page, /autoFocus=\{fromLink\}/)
  // (words kept from before a "Try again" reload go into the served page's own field first, so they arrive like typed ones)
  // (pages/useShell.mjs takes the served page over for both start pages: this one and "What should we make?")
  assert.match(readFileSync(new URL('../web/app/imports/ui/pages/useShell.mjs', import.meta.url), 'utf8'), /keepWords\(served, said\)/)
  assert.equal((page.match(/\bsaid\b/g) || []).length, 5, 'said is only read into the field, here or on the page of choices')
})

test('launch-day welcome: Show HN and Product Hunt arrivals are greeted by name, and named no slate', async () => {
  const { creationRoute, launchWelcome, WELCOME_KEYS } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  const { firstRunGreeting, FIRST_RUN_GREETING } = await import('../web/app/imports/api/common/first-slate-starters.mjs')
  // our own tags, any case, and the sites as referrers
  for (const search of ['?ref=hn', '?ref=HN', '?ref=show-hn', '?ref=hn&probe=1']) assert.equal(launchWelcome({ search })?.key, 'hn', search)
  for (const search of ['?ref=producthunt', '?ref=product-hunt']) assert.equal(launchWelcome({ search })?.key, 'producthunt', search)
  assert.equal(launchWelcome({ referrer: 'https://news.ycombinator.com/item?id=1' })?.key, 'hn')
  assert.equal(launchWelcome({ referrer: 'https://www.producthunt.com/posts/slatebox' })?.key, 'producthunt')
  // the site passes a visit from HN on as ref=news.ycombinator.com
  assert.equal(launchWelcome({ search: '?ref=news.ycombinator.com&utm_campaign=site-home' })?.key, 'hn')
  assert.equal(launchWelcome({ search: '?ref=producthunt.com' })?.key, 'producthunt')
  // who it is and nothing more: they are asked like everyone else
  const hn = launchWelcome({ search: '?ref=hn' })
  assert.deepEqual(hn, { key: 'hn', name: 'Hacker News' })
  assert.deepEqual(launchWelcome({ search: '?ref=producthunt' }), { key: 'producthunt', name: 'Product Hunt' })
  // nobody else: other tags, other referrers, a tag that is not ours beats the referrer, members, a tab already welcomed
  assert.equal(launchWelcome({}), null)
  assert.equal(launchWelcome({ search: '?ref=github' }), null)
  assert.equal(launchWelcome({ search: '?utm_source=hn' }), null)
  assert.equal(launchWelcome({ search: '?ref=chatgpt.com', referrer: 'https://news.ycombinator.com/' }), null)
  assert.equal(launchWelcome({ referrer: 'https://evil.example/news.ycombinator.com' }), null)
  assert.equal(launchWelcome({ referrer: 'not a url' }), null)
  assert.equal(launchWelcome({ search: '?ref=hn', member: true }), null)
  assert.equal(launchWelcome({ search: '?ref=hn', welcomed: true }), null)
  // a link with their own words fills the field instead (?say=), and builds nothing
  assert.equal(launchWelcome({ search: '?ref=hn&say=plan%20our%20retro' }), null)
  assert.deepEqual([...WELCOME_KEYS], ['hn', 'producthunt'])
  // /new: a guest who answered before still gets it once; members, a brief, a template, a job link keep their routes
  const started = { profileStart: { job: 'week', v: 1 } }
  assert.equal(creationRoute({ search: '?ref=hn', ...started }), 'first')
  assert.equal(creationRoute({ referrer: 'https://news.ycombinator.com/', ...started }), 'first')
  assert.equal(creationRoute({ search: '?ref=hn', ...started, welcomed: true }), 'blank')
  assert.equal(creationRoute({ search: '?ref=hn', member: true }), 'blank')
  assert.equal(creationRoute({ search: '?ref=hn&empty=1' }), 'blank')
  assert.equal(creationRoute({ search: '?ref=hn', hash: '#brief=Draw%20a%20flow' }), 'brief')
  assert.equal(creationRoute({ search: '?ref=github', ...started }), 'blank')
  // its first line on the slate says hello; every other first-run slate keeps the usual line
  assert.equal(firstRunGreeting({ welcome: 'hn' }), 'Welcome, Hacker News. This slate is live and yours, no sign-up needed. Try a starter, or just say what to change.')
  assert.match(firstRunGreeting({ welcome: 'producthunt' }), /^Welcome, Product Hunt\. /)
  // the ecosystem page: a starter here fills the box (it does not draw by itself), so the line says to press Send (Restated, chat that flows, 2026-12-26: the box's button is Send)
  assert.equal(firstRunGreeting({ welcome: 'hn', key: 'welcome.ecosystem' }), 'Welcome, Hacker News. This slate is live and yours, no sign-up needed. Click a chip on the page and the agent draws it beside the page, or pick a starter here and press Send.')
  assert.equal(firstRunGreeting({ key: 'ship.team' }), FIRST_RUN_GREETING)
  assert.equal(firstRunGreeting({ welcome: 'other' }), FIRST_RUN_GREETING)
  assert.equal(firstRunGreeting(null), FIRST_RUN_GREETING)
  // copy: no "AI", no all-caps tokens
  for (const line of [firstRunGreeting({ welcome: 'hn' })]) {
    assert.doesNotMatch(line, /\bAI\b/)
    assert.doesNotMatch(line, /[A-Z]{3,}/)
  }
})

test('launch-day welcome: the server keeps only the welcome key on the first-run slate', async () => {
  const fs = await import('node:fs')
  const method = fs.readFileSync(new URL('../web/app/server/methods/first-slate.js', import.meta.url), 'utf8')
  assert.match(method, /welcome: Match\.Optional\(Match\.OneOf\(null, \.\.\.WELCOME_KEYS\)\)/)
  // a page of an older bundle that still asks for the welcome's own slate gets the example board, and none about Slatebox
  assert.match(method, /const plan = planOfAnswer\(answer\.welcome \? \{ via: 'skip' \} : answer\)/)
  assert.doesNotMatch(method, /welcomeSlateContent/)
  const content = firstSlateContent(firstSlatePlan({ job: 'ship', with: 'team' }))
  assert.ok(content.options.firstRun, 'the launch plan carries options.firstRun for the greeting')
  const page = fs.readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  assert.match(page, /firstRunGreeting\(firstRun, \{ own: isOwner \}\)/)
})

// posture 12-11 (W1-5): a job card is instant, whether or not the start conversation is on
test('a job card opens its working board at once: the plan’s lanes and rules, no agent, no step two', async () => {
  const fs = await import('node:fs')
  const page = fs.readFileSync(new URL('../web/app/imports/ui/pages/FirstSlate.jsx', import.meta.url), 'utf8')
  const pick = page.slice(page.indexOf('const pick = job =>'), page.indexOf('const openTalk'))
  // with textTalk on (or off), pick(job) is the card: never the talk, never step two
  assert.match(pick, /create\(\{ \.\.\.cardAnswer\(job\.id\), via: 'card' \}\)/)
  assert.doesNotMatch(pick, /textTalk|via: 'talk'|setParams/)
  // the card's plan is a real one (never Skip): the job, and the first chip of a job that asks a second question
  for (const job of JOBS) {
    const answer = cardAnswer(job.id)
    assert.equal(answer.job, job.id)
    assert.ok(validWith(job.id, answer.with), job.id)
    assert.notEqual(firstSlatePlan(answer).key, 'skip', job.id)
    if (STEP_TWO[job.id]) assert.equal(answer.with, STEP_TWO[job.id].chips[0].id)
  }
  assert.equal(cardAnswer('nope'), null)
  // Run our week: the team board, Doing holds 3
  const week = firstSlateContent(firstSlatePlan(cardAnswer('week')), { today })
  const board = week.creative.model.workshop
  assert.deepEqual(board.lanes.map(lane => lane.id), ['todo', 'doing', 'review', 'done', 'wont'])
  assert.ok(board.behaviour.rules.some(rule => rule.kind === 'capacity' && rule.where === 'doing' && rule.max === 3))
  assert.equal(week.options.firstRun.job, 'week')
  // Track deals: the pipeline with its weighted forecast (each open stage's odds, and the target)
  const deals = firstSlateContent(firstSlatePlan(cardAnswer('deals')), { today }).creative.model.workshop
  assert.equal(deals.kind, 'pipeline')
  assert.deepEqual(deals.lanes.filter(lane => lane.probability).map(lane => [lane.id, lane.probability]), [['lead', 0.1], ['qualified', 0.3], ['proposal', 0.6]])
  assert.equal(deals.forecast.target, 250000)
  // the server takes the card as it always has (a card answer, no agent call, nothing metered)
  const method = fs.readFileSync(new URL('../web/app/server/methods/first-slate.js', import.meta.url), 'utf8')
  assert.match(method, /const VIA = \['card', 'text', 'skip', 'deeplink', 'fallback'\]/)
  // a deep link still asks step two; the talk card is still there for their own words
  assert.match(page, /return withId && validWith\(job, withId\) \? \{ job, with: withId \} : \{ job, ask: true \}/)
  // Ask Slatebox opens beside the board and offers to fit it; its changes come as previews to Keep
  const { FIRST_RUN_GREETING } = await import('../web/app/imports/api/common/first-slate-starters.mjs')
  assert.match(FIRST_RUN_GREETING, /Want me to fit it to your team\? Tell me about it/)
  assert.doesNotMatch(FIRST_RUN_GREETING, /\bAI\b/)
  const canvas = fs.readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /Boolean\(sBase\.options\?\.firstRun && !sBase\.creative\.revision\)/, 'a first-run board opens with its conversation')
})

test('a fallback board: the job their words name, titled with their words, built with no agent', () => {
  assert.equal(keywordPlan('Track our sales pipeline').key, 'fallback.deals')
  assert.equal(keywordPlan('Track our sales pipeline').title, 'Track our sales pipeline')
  assert.equal(keywordPlan('Onboard our new hire').key, 'fallback.onboard')
  assert.equal(keywordPlan('Retro for sprint 12\nwith the mobile team', { title: 'Our retro' }).title, 'Our retro')
  assert.equal(keywordPlan('hello there'), null)
  assert.equal(keywordPlan('hello there', { orTeam: true }).key, 'fallback.week.team')
  assert.equal(keywordPlan('', { orTeam: true }).title, 'Our week')
  for (const key of ['fallback.deals', 'fallback.week.team', 'fallback.onboard', 'fallback.roadmap', 'fallback.lookback.broke', 'fallback.ship.team']) {
    const plan = fallbackPlanOf({ key, title: 'From their words' })
    assert.equal(plan.title, 'From their words')
    const content = firstSlateContent(plan, { today })
    assert.ok(validateWorkshop(content.creative.model.workshop).cards.length > 0, key)
    assert.equal(firstWorkshop(plan, { today }).title, 'From their words')
  }
  assert.equal(fallbackPlanOf({ key: 'deals' }), null)
  assert.equal(fallbackPlanOf({ key: 'fallback.nope' }), null)
  assert.equal(fallbackPlanOf({ key: 'fallback.__proto__' }), null)
})

// posture 2026-12-13, fun P2-3: slatebox.com sends only its origin (strict-origin-when-cross-origin), so the start page
// reads its ?ref= tag and never a referrer path; the Make a presentation tile opens its goal's question directly
const readSource = async (path) => (await import('node:fs')).readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('arrivals: ?ref=presentations puts Make a presentation first, a referrer path never does', async () => {
  const { startExtras } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  assert.deepEqual(startExtras({ search: '?ref=presentations' }), ['present', 'learn'])
  assert.deepEqual(startExtras({ search: '?ref=courses' }), ['learn', 'present'])
  // what the browser hands over from the site: its origin only; and even a full path (another site) is not read
  for (const referrer of ['https://slatebox.com/', 'https://slatebox.com/gallery/presentations/', 'https://slatebox.com/presentations/']) {
    assert.deepEqual(startExtras({ search: '', referrer }), ['learn', 'present'], referrer)
  }
  const route = await readSource('web/app/imports/api/common/first-slate-route.mjs')
  const body = route.slice(route.indexOf('export function startExtras'), route.indexOf('export const LINKED_GOALS'))
  assert.doesNotMatch(body, /referrer|pathname/, 'no referrer branch')
})

test('a goal link (/new?empty=1&goal=presentation) makes a blank slate whose Ask Slatebox opens on the goal\'s question', async () => {
  const { goalLink, LINKED_GOALS, creationRoute, START_EXTRAS } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  const { startGoal } = await import('../web/app/imports/api/common/start-goals.mjs')
  assert.equal(goalLink('?empty=1&goal=presentation'), 'presentation')
  assert.equal(goalLink('?goal=Course'), 'course')
  for (const bad of ['', '?goal=', '?goal=infographic', '?goal=own', '?goal=%%%', '?goal=presentation2']) assert.equal(goalLink(bad), null, bad)
  // every linked goal is an ask goal the first turn knows (its question is Slatebox's turn)
  for (const id of LINKED_GOALS) assert.equal(startGoal(id)?.kind, 'ask', id)
  // the tile's link is a blank slate, for a first visitor and a member alike, and names the presentation goal
  const tile = START_EXTRAS.present.to.slice(START_EXTRAS.present.to.indexOf('?'))
  assert.equal(creationRoute({ search: tile }), 'blank')
  assert.equal(creationRoute({ search: tile, member: true }), 'blank')
  assert.equal(goalLink(tile), 'presentation')
  // wired: GetStarted hands the goal to the canvas, the canvas asks the conversation, the conversation opens its question
  const started = await readSource('web/app/imports/ui/pages/GetStarted.jsx')
  assert.match(started, /const goal = goalLink\(`\?\$\{params\.toString\(\)\}`\)/)
  assert.match(started, /goal \? \{ openGoal: goal \}/)
  const canvas = await readSource('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const goal = routeLocation\.state\?\.openGoal/)
  assert.match(canvas, /setLibraryRequest\(goal \? \{ goal, nonce: Date\.now\(\) \}/)
  const talk = await readSource('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(talk, /const linked=library\.goal \? startGoal\(library\.goal\) : null\n\s*if\(linked\?\.kind==='ask'\) \{ setView\(null\); askGoal\(linked\) \}/)
})

// posture 2026-12-11, fun P2-1, P2-2 and P2-6: one text door, Skip says what it makes, and courses and presentations on
// the start page, the one a visitor came for first.
test('the start page: one text entry, an example board instead of Skip, and Learn something / Make a presentation', async () => {
  const { readFileSync } = await import('node:fs')
  const { START_EXTRAS, startExtras } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  const page = readFileSync(new URL('../web/app/imports/ui/pages/FirstSlate.jsx', import.meta.url), 'utf8')
  assert.equal((page.match(/<TextField /g) || []).length, 1, 'exactly one text entry')
  assert.match(page, /label="Tell Slatebox what you need"/)
  assert.match(page, /const oneDoor = Meteor\.settings\.public\?\.start\?\.textTalk === true && !talkNeedsAccount/)
  assert.match(page, /\{!oneDoor && <ButtonBase data-start-talk=""/, 'no second door to the same talk when the field opens it')
  assert.match(page, /\.\.\.\(oneDoor && \{ 'data-start-talk': '' \}\)/, 'the field keeps the talk marker (first-load, focus return)')
  assert.doesNotMatch(page, />Skip</)
  assert.match(page, /data-start-example="">Show me an example board<\/Button>/)
  assert.ok(page.indexOf('{JOBS.map(') < page.indexOf('<EnterpriseSlot name="start.live"'), 'Live folded into More ways to start')
  // the extras: ref-aware order
  assert.deepEqual(startExtras({}), ['learn', 'present'])
  assert.deepEqual(startExtras({ search: '?ref=courses' }), ['learn', 'present'])
  assert.deepEqual(startExtras({ search: '?ref=presentations' }), ['present', 'learn'])
  assert.deepEqual(startExtras({ search: '?ref=Presentations' }), ['present', 'learn'], 'any case')
  assert.deepEqual(startExtras({ search: '%%%' }), ['learn', 'present'])
  assert.equal(START_EXTRAS.learn.to, '/library?kind=course')
  assert.equal(START_EXTRAS.present.to, '/new?empty=1&goal=presentation', 'the empty slate, opened on Make a presentation')
  assert.equal(START_EXTRAS.present.line, 'Name a topic and Slatebox makes the slides.')
  const { startGoal } = await import('../web/app/imports/api/common/start-goals.mjs')
  assert.equal(startGoal('presentation')?.label, 'Make a presentation', 'the tile names the goal the empty slate offers')
  for (const extra of Object.values(START_EXTRAS)) assert.doesNotMatch(`${extra.title} ${extra.line}`, /\bAI\b|[A-Z]{4,}/)
  assert.match(page, /data-start-extra=\{extra\.id\} onClick=\{\(\) => openExtra\(extra\)\}/)
  // starters above the jobs at most 10: the field's Make it, the talk card or not, the two extras, the empty slate at the top
  const aboveJobs = page.slice(page.indexOf('<Typography component="h1"'), page.indexOf('<YourTiles '))
  assert.ok((aboveJobs.match(/<Button |<ButtonBase /g) || []).length + 1 <= 10)
})

// growth/funnel-dropoffs-1216: on PROD (7 days to 2026-12-16) the 18 people whose first slate was the launch-day welcome
// page, opened for them before they chose anything (17 from Product Hunt), built nothing of their own but 1, and none
// activated or signed up; the 38 who answered "What should your first slate do?" built 13, activated 6, signed up 5.
// So a welcome arrival is asked like everyone else, greeted by name.
test('launch-day welcome: the start page asks first, and no slate about Slatebox is made', async () => {
  const { readFileSync } = await import('node:fs')
  const { launchWelcome, creationRoute } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  // the start page's words for them live in welcome-start.mjs, read only by the start page's own chunk (r26-1216)
  const { welcomeLine } = await import('../web/app/imports/api/common/welcome-start.mjs')
  const ph = launchWelcome({ search: '?ref=producthunt' })
  const phLine = welcomeLine(ph.name)
  assert.equal(phLine, 'Welcome, Product Hunt. Say what you need, or pick a job below. No account needed.')
  assert.equal(welcomeLine(launchWelcome({ referrer: 'https://news.ycombinator.com/item?id=1' }).name), 'Welcome, Hacker News. Say what you need, or pick a job below. No account needed.')
  const route = readFileSync(new URL('../web/app/imports/api/common/first-slate-route.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(route, /See where Slatebox fits|No account needed/, 'the start page\'s welcome words stay out of the first download')
  for (const line of [phLine]) { assert.doesNotMatch(line, /\bAI\b/); assert.doesNotMatch(line, /[A-Z]{3,}/) }
  // the start page, not a blank slate: the route is still 'first'
  assert.equal(creationRoute({ search: '?ref=producthunt' }), 'first')
  const page = readFileSync(new URL('../web/app/imports/ui/pages/FirstSlate.jsx', import.meta.url), 'utf8')
  // nothing is built on arrival: the effect that runs on load builds only a deep link's answer
  const onLoad = page.slice(page.indexOf('useEffect(() => {\n    if (ran.current) return'), page.indexOf('}, [])', page.indexOf('if (ran.current) return')))
  assert.ok(onLoad.length > 20, 'the on-load effect is found')
  assert.doesNotMatch(onLoad, /welcome/)
  assert.match(onLoad, /create\(\{ \.\.\.linked, via: 'deeplink' \}\)/)
  // the example button opens the same example board for everybody
  assert.match(page, /const skip = \(\) => create\(\{ via: 'skip' \}\)/)
  assert.match(page, /data-start-example="">Show me an example board<\/Button>/)
  // and the line under the question greets them by name
  assert.match(page, /import \{ welcomeLine \} from '\.\.\/\.\.\/api\/common\/welcome-start\.mjs'/)
  assert.match(page, /\{returning \? 'Say what you need, or pick a job below\.' : welcome \? welcomeLine\(welcome\.name\) : 'Say what you need, or pick a job below\. No account needed\.'\}/)
})

test('the tile "Our plan" opens a team\'s plan, on the page and as served; the job card opens what it did', async () => {
  const { tileAnswer } = await import('../web/app/imports/api/common/first-slate.mjs')
  const { doorHref } = await import('../web/app/server/first-load/new-shell.mjs')
  const { makeOf } = await import('../web/app/imports/api/common/make/list.mjs')
  const plan = firstSlatePlan(tileAnswer('plan'))
  assert.equal(plan.title, 'Our plan')
  assert.doesNotMatch(JSON.stringify(plan.board), /chapter|problem set|essay/i)
  assert.equal(doorHref(makeOf('plan')), '/new?job=plan&with=team')
  assert.equal(cardAnswer('plan').with, 'school')
  for (const { id } of JOBS) if (id !== 'plan') assert.deepEqual(tileAnswer(id), cardAnswer(id))
})

test('prices, and a day with a time or a price, are words to print and never cards of a board', () => {
  for (const text of ['Drinks: lemonade 3, iced tea 2.50, coffee 2', 'Cookie decorating class: December 12, 2 pm, the library, $5', 'ice cream menu: vanilla 3, chocolate 3.50, mango 4', 'Haircuts: kids $12, adults $20, beard trim $8', 'lunch menu: soup 8, bread 4, tea 2']) assert.equal(textRoute(text), 'talk', text)
  // work with a date, a sum or a count in it is a board as before (three days or three times are talked through since 2026-12-28)
  for (const text of ['Groceries: milk, eggs, bread', 'Budget: rent $1200, food $400, fun $100', 'Quarterly plan: hire 2, ship 3, fix 40', 'Launch: scope June 3, design June 10, build June 20, ship July 1', 'Sprint planning: frontend, backend, bugs, docs', 'Restaurant opening: hire staff, menu, permits, marketing']) assert.equal(textRoute(text), 'structured', text)
})
