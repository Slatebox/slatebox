// One part beside a slate breaks and it alone goes (2026-12-21: a starter card drew into a missing element, React error
// 299, and the whole app left the page). The app's own components, React and MUI under jsdom: ui/common/Beside.jsx,
// ui/components/AskStopped.jsx, ui/common/ready-part.mjs, and where the canvas page and the app's shell use them.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const read = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} } }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createPortal } = await import('app:react-dom')
const { createRoot } = await import('app:react-dom/client')
const { default: Beside } = await import('../web/app/imports/ui/common/Beside.jsx')
const { default: AskStopped } = await import('../web/app/imports/ui/components/AskStopped.jsx')
const { readyPart } = await import('../web/app/imports/ui/common/ready-part.mjs')
const h = React.createElement
const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 5) }) })

function mount() {
  const noted = []
  const gone = []
  win.sbPage = { note: (how, error, stack) => noted.push({ how, error, stack }) }
  const at = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(at, { onCaughtError: () => {}, onUncaughtError: (error) => gone.push(error) })
  return { at, noted, gone, draw: (element) => act(async () => root.render(element)), end: () => act(async () => root.unmount()) }
}
// what happened that day: a portal into a slot that is not there for a moment
const Starters = ({ slot }) => createPortal(h('b', null, 'starters'), slot)
const Slate = () => h('i', null, 'the slate')

test.after(() => win.close())

test('a nudge that breaks goes quietly: the slate stays, and what broke is noted for us', async () => {
  const page = mount()
  await page.draw(h('main', null, h(Slate), h(Beside, null, h(Starters, { slot: null }), h('u', null, 'another card'))))
  assert.equal(page.at.textContent, 'the slate')
  assert.deepEqual(page.gone, [])
  assert.equal(page.noted.length, 1)
  assert.equal(page.noted[0].how, 'part')
  assert.match(page.noted[0].stack, /Starters/)
  await page.end()
  // and without it, the page is empty (what this guards against)
  const bare = mount()
  await assert.rejects(async () => { await bare.draw(h('main', null, h(Slate), h(Starters, { slot: null }))) }, /not a DOM element/)
  assert.equal(bare.at.textContent, '')
})

test('a part gets another try when its slate or selection changes, not before', async () => {
  const page = mount()
  let slot = null
  const at = (again) => h(Beside, { again }, h(() => h(Starters, { slot })))
  await page.draw(at('one'))
  slot = page.at
  await page.draw(at('one'))
  assert.equal(page.at.textContent, '')
  await page.draw(at('two'))
  assert.equal(page.at.textContent, 'starters')
  await page.end()
})

test('Ask Slatebox says so beside the slate, and Try again brings it back; its code that could not be fetched is asked for again', async () => {
  const page = mount()
  let online = false
  let closed = 0
  let fetches = 0
  const talk = readyPart(async () => { fetches += 1; if (!online) throw new Error('offline'); return { default: () => h('p', null, 'What are you working on?') } }, React.lazy)
  const Talk = () => { const [Part] = React.useState(() => talk.now() ?? talk.lazy); return h(Part) }
  await page.draw(h('main', null, h(Slate), h(Beside, { onBreak: talk.again, instead: (tryAgain) => h(AskStopped, { onTryAgain: tryAgain, onClose: () => { closed += 1 } }) },
    h(React.Suspense, { fallback: null }, h(Talk)))))
  await settle()
  assert.equal(fetches, 1, 'asked for once, not over and over')
  const panel = () => page.at.querySelector('[data-ask-stopped]')
  assert.equal(panel().getAttribute('aria-label'), 'Ask Slatebox')
  assert.equal(panel().querySelector('[role="alert"]').textContent, 'Ask Slatebox stopped working. Your slate is still open.')
  assert.match(page.at.textContent, /^the slate/)
  const press = (name) => act(async () => [...panel().querySelectorAll('button')].find((one) => (one.getAttribute('aria-label') || one.textContent) === name).click())
  await press('Close Ask Slatebox')
  assert.equal(closed, 1)
  await press('Try again')
  await settle()
  assert.ok(panel(), 'still offline: it says so again')
  online = true
  await press('Try again')
  await settle()
  assert.equal(panel(), null)
  assert.match(page.at.textContent, /What are you working on\?/)
  assert.deepEqual(page.gone, [])
  await page.end()
})

test('where they are: the cards beside a slate, the corner, the bar over a selection, Ask Slatebox, and the shell\'s nudges', () => {
  // the outermost Beside of each part, by where the tags open and close
  const guarded = (source, part) => {
    const at = source.indexOf(part)
    assert.ok(at > 0, part)
    const before = source.slice(0, at)
    return (before.match(/<Beside\b/g) || []).length > (before.match(/<\/Beside>/g) || []).length
  }
  const canvas = read('pages/Canvas.jsx')
  for (const part of ['<SlateWelcome slate', '<SlateTrail trail', '<StyleBar slate', '<MadeWithSlatebox surface', '<ViewerCopyCard key', '<OwnSlateCard key', '<JoinerKeepCard key',
    '<SharedArrivalLine key', '<AgentStarters shareId', '<ArchitectureViewerBar share', '<UndoRedoControls key', '<QuickNodeActions\n', '<StartTalkPanel key', '<WorkshopConversation key',
    '<NativeCanvasConversation key', '<MermaidDialog\n', '<ImportDiagramDialog\n', '<MarkReviewedDialog\n', 'part="CornerPresence"', '<CanvasCornerDock hidden', 'name="canvas.agents"', 'name="canvas.recipes"', 'name="canvas.live"']) {
    assert.ok(guarded(canvas, part), part)
  }
  // what a person needs to go on never goes without a word: there the page itself says that it stopped
  for (const part of ['<LearnBar shareId', '<CheckBar check', '<VotingBar shareId', '<SlateOperationListener slate', '<SlateDrawer updateSlate']) assert.ok(!guarded(canvas, part), part)
  for (const part of ['<GuestSaveNudge', '<TeammateNudge', '<FoundUsCard']) assert.ok(guarded(read('components/MainPaper.jsx'), part), part)
  for (const part of ['<MovedBanner />}', '<CookieNotice sx']) assert.ok(guarded(read('Main.jsx'), part), part)
  assert.ok(guarded(readFileSync(new URL('../web/app/client/main.jsx', import.meta.url), 'utf8'), '<GrowthBeacon />'))
})
