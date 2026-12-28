// The first run on /new (fun 12-14 P1-1 and P1-2).
// - Their own words: a sentence with commas is talked through; only a clear list builds a board at once (textRoute and
//   resolveFirstText in first-slate.mjs).
// - On a phone the page reads top to bottom as the served shell does: the heading, their own words, the eight jobs,
//   then Learn something / Make a presentation and the quick runs (the quick runs first only for ?ref=courses). Drawn
//   with the app's own JSX under jsdom; the page's heavy children are stand-ins.
// Run: node --test scripts/first-run-start.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { JOBS, firstTextPlan, resolveFirstText, textRoute } from '../web/app/imports/api/common/first-slate.mjs'

// ---------- their own words ----------

const PLACEHOLDER = 'Plan a launch for day 20: Design 4 days, Build 8 days after Design, QA 3 days after Build'
const ROUTES = [
  // sentences, with commas: talked through (the site named is read, the plan is asked about), never cards of fragments
  ['Explain how k12.io works, read their site', 'talk'],
  ['Help me plan a team offsite in March, budget 5k, 12 people', 'talk'],
  ['onboarding for new hires, IT setup, first week', 'talk'],
  ['compare Miro, FigJam and Slatebox', 'talk'],
  ['Read https://example.com/pricing, then summarize it, briefly', 'talk'],
  ['Pricing, packaging, launch date?', 'talk'],
  ['We need hiring, budget, roadmap', 'talk'],
  ['Explain our stack: web, API, worker at acme.dev', 'talk'],
  ['I want pricing, packaging, docs', 'talk'],
  // clear lists: built at once
  ['Design, Build, QA, Launch', 'structured'],
  ['Kanban for the launch: design, build, ship', 'structured'],
  ['- Design\n- Build\n- Ship', 'structured'],
  ['Customer calls\nBudget review', 'structured'],
  ['Hire a designer, Fix billing, Write docs', 'structured'],
  ['US launch, EU launch, APAC launch', 'structured'],
  // column names that open on a linking word, and numerals that read as "I": still lists (review 12-14)
  ['To do, Doing, Done', 'structured'],
  ['Backlog, In progress, In review, Done', 'structured'],
  ['Phase I, Phase II, Phase III', 'structured'],
  [PLACEHOLDER, 'structured'],
]

test('their own words: a sentence with commas is talked through; a clear list (lines, "heading: a, b", short noun phrases) builds at once', () => {
  for (const [text, route] of ROUTES) assert.equal(textRoute(text), route, text)
})

test('resolveFirstText agrees: a talked-through sentence is never a board of its comma fragments', () => {
  for (const [text, route] of ROUTES) {
    const read = resolveFirstText(text)
    if (route === 'talk') {
      assert.notEqual(read.route, 'list', text)
      assert.ok(!(read.board?.cards ?? []).some((card) => text.includes(card.label) && card.label !== text), text)
    }
  }
  assert.deepEqual(resolveFirstText('Design, Build, QA, Launch').board.cards.map((card) => card.label), ['Design', 'Build', 'QA', 'Launch'])
  const headed = resolveFirstText('Kanban for the launch: design, build, ship')
  assert.equal(headed.title, 'Kanban for the launch')
  assert.deepEqual(headed.board.cards.map((card) => card.label), ['design', 'build', 'ship'])
  assert.equal(resolveFirstText(PLACEHOLDER).route, 'brief')
  // the k12 case: their words open an empty slate (2026-12-26), for Ask Slatebox to read the site
  const k12 = firstTextPlan('Explain how k12.io works, read their site')
  assert.equal(k12.board, null)
  assert.equal(k12.creationBrief, 'Explain how k12.io works, read their site')
})

// ---------- the page, drawn at a phone's width ----------

const STUB = 'first-run-stub:'
const STUBS = {
  'meteor/random': 'export const Random = { id: () => "r" + Math.random().toString(36).slice(2) }',
  'meteor/tracker': 'export const Tracker = { autorun: () => ({ stop() {} }) }',
  '../../api/client/createAnonymousUser': 'export default async function createAnonymousUser() {}',
  '../components/SlateLoading': 'const R = globalThis.__firstRunReact; export default function SlateLoading({ label }) { return R.createElement("p", null, label) }',
  '../common/EnterpriseSlot': 'export default function EnterpriseSlot() { return null }',
  '../components/start/StartInterview': 'export default function StartInterview() { return null }',
  '../components/start/YourTiles': 'export default function YourTiles() { return null }',
  '../components/personal/ForYou': 'export default function ForYou() { return null }',
  '../components/learn/QuickRuns': 'const R = globalThis.__firstRunReact; export default function QuickRuns({ surface }) { return R.createElement("section", { "data-quick-runs": surface }) }',
}
registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(STUBS, specifier) && String(context.parentURL || '').endsWith('/imports/ui/pages/FirstSlate.jsx')) return { url: STUB + encodeURIComponent(specifier), shortCircuit: true }
    if (specifier === 'meteor/random' || specifier === 'meteor/tracker') return { url: STUB + encodeURIComponent(specifier), shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith(STUB)) return { format: 'module', source: STUBS[decodeURIComponent(url.slice(STUB.length))], shortCircuit: true }
    return next(url, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/new', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'localStorage', 'sessionStorage']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
let phone = true
// the theme's xs is "max-width:599.95px": a phone matches it, a wide screen does not
win.matchMedia = (query) => ({ matches: phone && /max-width/.test(query), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
const settings = { public: {} }
globalThis.__paySheetTest = { settings, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
globalThis.__firstRunReact = React
const { act } = React
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const { ThemeProvider, createTheme } = await import('app:@mui/material/styles')
const theme = createTheme()
const { default: FirstSlate } = await import('../web/app/imports/ui/pages/FirstSlate.jsx')
const h = React.createElement

async function draw(path) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(h(ThemeProvider, { theme }, h(MemoryRouter, { initialEntries: [path] }, h(FirstSlate)))) })
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}
/** The page's blocks in document order: the heading, their words, each job, the talk card, the two tiles, the quick runs. */
function order(host) {
  const marks = host.querySelectorAll('h1, [data-first-text], [data-first-job], [data-start-talk]:not([data-first-text]), [data-start-extra], [data-quick-runs]')
  return [...marks].map((el) => {
    if (el.matches('h1')) return 'heading'
    if (el.hasAttribute('data-first-text')) return 'say'
    if (el.hasAttribute('data-first-job')) return 'job'
    if (el.hasAttribute('data-start-extra')) return 'extra:' + el.getAttribute('data-start-extra')
    if (el.hasAttribute('data-quick-runs')) return 'quick'
    return 'talk'
  }).filter((name, i, all) => name !== 'job' || all[i - 1] !== 'job')
}

test('phone: heading, their own words, the eight jobs, then Learn / Present and the quick runs', async () => {
  phone = true
  const { host, done } = await draw('/new')
  assert.deepEqual(order(host), ['heading', 'say', 'job', 'talk', 'extra:learn', 'extra:present', 'quick'])
  assert.equal(host.querySelectorAll('[data-first-job]').length, JOBS.length)
  assert.equal(host.querySelector('h1 + p').textContent, 'Say what you need, or pick a job below. No account needed.')
  await done()
})

test('phone, sent by the site\'s courses (?ref=courses): the tiles and the quick runs come before the jobs', async () => {
  phone = true
  const { host, done } = await draw('/new?ref=courses')
  assert.deepEqual(order(host), ['heading', 'say', 'talk', 'extra:learn', 'extra:present', 'quick', 'job'])
  await done()
})

test('phone, sent by the site\'s presentations: jobs first, Present before Learn, no quick runs', async () => {
  phone = true
  const { host, done } = await draw('/new?ref=presentations')
  assert.deepEqual(order(host), ['heading', 'say', 'job', 'talk', 'extra:present', 'extra:learn'])
  await done()
})

test('phone, where their words open the talk (one door): no talk card, the jobs still right under the field', async () => {
  phone = true
  settings.public = { start: { textTalk: true }, metered: true }
  try {
    const { host, done } = await draw('/new')
    assert.deepEqual(order(host), ['heading', 'say', 'job', 'extra:learn', 'extra:present', 'quick'])
    await done()
  } finally { settings.public = {} }
})

test('a wide screen keeps the tiles above the jobs', async () => {
  phone = false
  const { host, done } = await draw('/new')
  assert.deepEqual(order(host), ['heading', 'say', 'talk', 'extra:learn', 'extra:present', 'quick', 'job'])
  await done()
  phone = true
})

// ---------- a self-hosted server whose agent talks a new slate through (server/start/text-talk.mjs) ----------

/** Types the words, sends them, and answers the calls the page made. */
async function say(words, { as = null, answers = {} } = {}) {
  const bench = globalThis.__paySheetTest
  const kept = { userId: bench.userId, user: bench.user, call: bench.call }
  const calls = []
  Object.assign(bench, {
    userId: () => as?._id ?? null, user: () => as,
    call: async (name, input) => { if (name.startsWith('firstSlate.')) { calls.push([name, input.text, input.via ?? null]); return answers[name]() } return name.startsWith('start.') ? { tiles: [] } : null },
  })
  settings.public = { start: { textTalk: true }, metered: false }
  const { host, done } = await draw('/new')
  try {
    const field = host.querySelector('textarea[data-first-text]')
    await act(async () => { Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(field, words); field.dispatchEvent(new win.Event('input', { bubbles: true })) })
    await act(async () => { host.querySelector('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) })
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 50) }) })
    return { calls, text: host.textContent }
  } finally { await done(); settings.public = {}; Object.assign(bench, kept) }
}
const ANA = { _id: 'ana', isAnonymous: false }
const WORDS = 'Help me plan a team offsite'
const made = { 'firstSlate.open': () => 'S1', 'firstSlate.create': () => 'S2' }

test('no meter here: a member\'s words open the talk, a guest\'s build a board and never meet a talk that refuses them', async () => {
  assert.deepEqual((await say(WORDS, { as: ANA, answers: made })).calls, [['firstSlate.open', WORDS, null]])
  assert.deepEqual((await say(WORDS, { answers: made })).calls, [['firstSlate.create', WORDS, 'text']])
})

test('the talk turned off since the page was opened: their words build a board, with no error to read', async () => {
  const off = () => { throw Object.assign(new Error('off'), { error: 'turned-off', reason: 'Talking a new slate through is off right now.' }) }
  const { calls, text } = await say(WORDS, { as: ANA, answers: { ...made, 'firstSlate.open': off } })
  assert.deepEqual(calls.map(([name]) => name), ['firstSlate.open', 'firstSlate.create'])
  assert.doesNotMatch(text, /off right now/)
})
