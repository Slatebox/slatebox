// One part beside a slate breaks and it alone goes (2026-12-21: a starter card drew into a missing element, React error
// 299, and the whole app left the page). The app's own components, React and MUI under jsdom: ui/common/Beside.jsx,
// ui/components/AskStopped.jsx, ui/common/ready-part.mjs, and where the canvas page and the app's shell use them.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Chunks that cannot be fetched: what the browser throws for one, for the files named here (the real import(), refused).
const down = new Set()
let asked = []
registerHooks({ resolve: (spec, context, next) => {
  const name = spec.split('/').at(-1)
  if (/^\.{1,2}\//.test(spec) && down.has(name)) { asked.push(name); return { url: `down:${name}?${asked.length}`, shortCircuit: true } }
  return next(spec, context)
}, load: (url, context, next) => (url.startsWith('down:') ? { format: 'module', source: 'throw new TypeError("Failed to fetch")', shortCircuit: true } : next(url, context)) })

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
const { Guarded, lazy, lazyInside, lazyQuiet } = await import('../web/app/imports/ui/common/guarded.jsx')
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
  await page.draw(h('main', null, h(Slate), h(Beside, { onBreak: talk.again, instead: ({ error, tryAgain }) => h(AskStopped, { error, onTryAgain: tryAgain, onClose: () => { closed += 1 } }) },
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

const line = (page) => page.at.querySelector('[data-part-stopped]')
const button = (at, name) => [...at.querySelectorAll('button')].find((one) => (one.getAttribute('aria-label') || one.textContent) === name)
const press = (at, name) => act(async () => button(at, name).click())
const longer = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 300) }) })

test('Facts and sources, its code not to be had: the slate stays, a line says it is the connection, and Try again fetches again', async () => {
  const { default: LazyFactsPanel } = await import('../web/app/imports/ui/components/infographics/LazyFactsPanel.jsx')
  const page = mount()
  down.add('FactsPanel')
  asked = []
  await page.draw(h('main', null, h(Slate), h(LazyFactsPanel, { shareId: 'a1' })))
  await act(async () => page.at.querySelector('[data-facts-open]').click())
  await longer()
  assert.match(page.at.textContent, /^the slate/)
  assert.deepEqual(page.gone, [])
  assert.equal(line(page).getAttribute('role'), 'alert')
  assert.match(line(page).textContent, /^Facts and sources did not load\. Check your connection, then try again\./)
  assert.deepEqual(asked, ['FactsPanel'], 'asked for once, not over and over')
  await press(line(page), 'Try again')
  await longer()
  assert.ok(line(page), 'still offline: it says so again')
  assert.equal(asked.length, 2, 'a fetch of its own, not the failure React.lazy kept')
  // closed, the button opens it again
  await press(line(page), 'Close')
  assert.ok(!line(page))
  assert.equal(page.at.querySelector('[data-facts-open]').getAttribute('aria-pressed'), 'false')
  await act(async () => page.at.querySelector('[data-facts-open]').click())
  await longer()
  assert.ok(asked.length > 2)
  assert.ok(line(page))
  down.clear()
  await page.end()
})

test('a part that loads later: named, asked for again when the connection comes back; in a panel its line stands in its place; a nudge says nothing', async () => {
  let online = false
  const load = async () => { if (!online) throw new TypeError('Load failed'); return { default: ({ word = 'here' }) => h('b', null, word) } }
  const [Export, Style, Nudge] = [lazy(load), lazyInside(load), lazyQuiet(load)]
  Export.what = 'Export'
  Style.what = 'Slate style'
  const page = mount()
  await page.draw(h(React.Suspense, { fallback: null }, h(Slate), h(Export, { word: 'export' }), h('section', null, h(Style, { word: 'style' })), h(Nudge, { word: 'nudge' })))
  await settle()
  const [floats, stands] = page.at.querySelectorAll('[data-part-stopped]')
  assert.match(floats.textContent, /^Export did not load\./)
  assert.ok(button(floats, 'Close'))
  assert.equal(stands.parentElement.tagName, 'SECTION')
  assert.match(stands.textContent, /^Slate style did not load\./)
  assert.equal(button(stands, 'Close'), undefined)
  assert.equal(page.at.querySelectorAll('[data-part-stopped]').length, 2)
  assert.equal(page.noted.length, 3)
  online = true
  await act(async () => win.dispatchEvent(new win.Event('online')))
  await settle()
  assert.equal(page.at.textContent, 'the slateexportstylenudge')
  await page.end()
})

test('a part that breaks while drawing says that it stopped; its line breaking too leaves nothing, never an empty page', async () => {
  let broken = true
  const Pen = () => { if (broken) throw new Error('x'); return h('b', null, 'pen') }
  const page = mount()
  await page.draw(h('main', null, h(Slate), h(Guarded, { what: 'The Pen' }, h(Pen))))
  assert.match(line(page).textContent, /^The Pen stopped working\. Try again, or reload the page\./)
  broken = false
  await press(line(page), 'Try again')
  assert.equal(page.at.textContent, 'the slatepen')
  await page.end()
  broken = true
  const other = mount()
  await other.draw(h('main', null, h(Slate), h(Beside, { instead: () => h(Pen) }, h(Pen))))
  assert.equal(other.at.textContent, 'the slate')
  assert.deepEqual(other.gone, [])
  await other.end()
})

test('the boards row that cannot be fetched leaves Undo and + where they are, and comes back on Try again', async () => {
  let online = false
  const Row = lazyInside(async () => { if (!online) throw new TypeError('Failed to fetch'); return { default: () => h('b', null, 'boards') } })
  const page = mount()
  await page.draw(h('main', null, h('button', null, 'Undo'), h('div', { role: 'menu' }, h(React.Suspense, { fallback: null }, h(Row)), h('button', null, '+'))))
  await settle()
  assert.ok(button(page.at, 'Undo') && button(page.at, '+'))
  online = true
  await press(line(page), 'Try again')
  await settle()
  assert.equal(page.at.textContent, 'Undoboards+')
  await page.end()
})

test('several parts down at once: one line at a time, over no other popup at the foot; one Try again asks for all of them', async () => {
  const { mayShow } = await import('../web/app/imports/api/common/bottom-popups.mjs')
  const { bottomWanting } = await import('../web/app/imports/api/client/bottom-popups.mjs')
  let online = false
  const tried = { Export: 0, Voice: 0, Share: 0 }
  const parts = Object.keys(tried).map((name) => Object.assign(lazy(async () => { tried[name] += 1; if (!online) throw new TypeError('Failed to fetch'); return { default: () => h('b', null, name) } }), { what: name }))
  const page = mount()
  await page.draw(h(React.Suspense, { fallback: null }, h(Slate), parts.map((Part) => h(Part, { key: Part.what }))))
  await settle()
  const lines = () => [...page.at.querySelectorAll('[data-part-stopped]')].map((one) => one.textContent.split(' did ')[0])
  assert.deepEqual(lines(), ['Export'])
  assert.equal(mayShow('cookie', bottomWanting()), false, 'the cookie notice and the offers wait')
  await press(line(page), 'Close')
  assert.deepEqual(lines(), ['Voice'], 'the next one, once the first is closed')
  online = true
  await press(line(page), 'Try again')
  await settle()
  assert.deepEqual(lines(), [])
  assert.match(page.at.textContent, /Voice.*Share/)
  assert.deepEqual([tried.Voice, tried.Share], [2, 2])
  assert.equal(mayShow('cookie', bottomWanting()), true)
  await page.end()
})

test('one press of Close is enough: a part that breaks while it is shut too says nothing, and is tried again when it opens', async () => {
  const Broken = () => { throw new Error('x') }
  let setOpen = null
  function Page() {
    const [open, set] = React.useState(true)
    setOpen = set
    return h(Guarded, { what: 'Version history', again: open, onClose: () => set(false) }, h(Broken))
  }
  const page = mount()
  await page.draw(h('main', null, h(Slate), h(Page)))
  await press(line(page), 'Close')
  assert.ok(!line(page))
  await act(async () => setOpen(true))
  assert.match(line(page).textContent, /^Version history stopped working/)
  await page.end()
})

test('in the + menu, dark in both modes, the line and its button can be read: the app\'s own theme, light and dark', async () => {
  const source = read('components/node/QuickNodeActions.jsx')
  assert.match(source, /<Box sx=\{\{ display: 'contents', color: \(theme\) => dockInk\(theme\)\.text\.primary \}\}><React\.Suspense fallback=\{null\}><BoardsDock /)
  const [, dock] = /const DOCK = '(#\w{6})'/.exec(source)
  const [, inkFrom] = /const dockInk = (.*)\n/.exec(source)
  const dockInk = new Function(`return ${inkFrom}`)()
  const { contrast } = await import('../web/app/imports/ui/common/canvasTheme.mjs')
  const { default: PartStopped } = await import('../web/app/imports/ui/common/PartStopped.jsx')
  const { ThemeProvider } = await import('app:@mui/material/styles')
  const { default: Box } = await import('app:@mui/material/Box')
  const { default: theme } = await import('../web/app/imports/ui/common/muiThemes.js')
  // (jsdom leaves an inherited colour to the reader)
  const inkOf = (one) => { const own = win.getComputedStyle(one).color; return /^rgb|^#/.test(own) ? own : inkOf(one.parentElement) }
  const hex = (color) => (color[0] === '#' ? color : `#${color.match(/\d+/g).slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`)
  const modes = new Set()
  for (const mode of ['light', 'dark']) {
    const page = mount()
    await page.draw(h(ThemeProvider, { theme, defaultMode: mode, storageManager: null, disableNestedContext: true }, h(Box, { sx: { display: 'contents', color: (now) => { modes.add(now.palette.mode); return dockInk(now).text.primary } } }, h(PartStopped, { what: 'Boards and starters', inside: true, onTryAgain() {} }))))
    for (const part of [line(page), button(page.at, 'Try again')]) {
      const ratio = contrast(hex(inkOf(part)), dock)
      assert.ok(ratio >= 4.5, `${mode}: ${part.tagName} ${inkOf(part)} on ${dock}: ${ratio.toFixed(2)}`)
    }
    await page.end()
  }
  assert.deepEqual([...modes], ['light', 'dark'], 'both were drawn')
})

const ui = fileURLToPath(new URL('../web/app/imports/ui/', import.meta.url))
const enterprise = fileURLToPath(new URL('../enterprise/client/', import.meta.url))
const files = [ui, enterprise].flatMap((dir) => readdirSync(dir, { recursive: true }).filter((name) => /\.(?:jsx?|mjs)$/.test(name)).map((name) => [name, readFileSync(dir + name, 'utf8')]))

test('no part of the app that loads later is without a guard: React.lazy is only the routes\' own', () => {
  // a page's own code: without it there is no page, and the page says so itself (client/main.html)
  const ROUTES = new Set(['SBRoutes.jsx', 'pages/LibraryPlay.jsx', 'common/guarded.jsx', 'common/ready-part.mjs'])
  // The payment window is as it was, unguarded: a guard that shut a broken one would let the same thing be paid twice, until
  // the server allows one open payment per purchase (fix/one-payment-1221). One part in each file, and no other.
  const UNGUARDED = { 'App.jsx': 'PaySheetHost', 'components/billing/pay/PaySheetHost.jsx': 'PaySheet' }
  let guardedParts = 0
  for (const [name, source] of files) {
    const code = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')
    if (!/\blazy\b/i.test(code) || ROUTES.has(name)) continue
    if (UNGUARDED[name]) {
      assert.deepEqual([...code.matchAll(/const (\w+) ?= ?lazy\w*\(/g)].map((m) => m[1]), [UNGUARDED[name]], name)
      continue
    }
    assert.doesNotMatch(code, /import React,? ?\{[^}]*\blazy\b[^}]*\} from ['"]react['"]/, `${name} takes lazy from React: take it from common/guarded`)
    // (Canvas's three conversations go through readyPart, and stand in Ask Slatebox's own guard, below)
    const bare = code.split('\n').filter((row) => /React\.lazy\b/.test(row) && !(name === 'pages/Canvas.jsx' && /^const (?:nativeTalk|workshopTalk|startTalk) = readyPart\(/.test(row)))
    assert.deepEqual(bare, [], name)
    const made = [...code.matchAll(/const (\w+) ?= ?lazy(?:Inside|Quiet)?\(/g)].map((m) => m[1])
    if (made.length) assert.match(code, /import \{[^}]*\blazy[^}]*\} from ['"][./\w]*common\/guarded['"]/, name)
    for (const part of made) {
      guardedParts += 1
      const quiet = new RegExp(`const ${part} = lazyQuiet\\(`).test(code) || /lazyQuiet as lazy/.test(code)
      // one that says so says what it is
      if (!quiet) assert.match(code, new RegExp(`^${part}\\.what = `, 'm'), `${name}: ${part} has no name to say`)
    }
  }
  assert.ok(guardedParts > 45, `${guardedParts}`)
})

test('where the guards are: every part of the canvas page and the app\'s shell that is not the slate itself', () => {
  // the outermost guard of each part, by where the tags open and close: 'says' (Guarded), 'quiet' (Beside), or none
  const guard = (source, part) => {
    const at = source.indexOf(part)
    assert.ok(at > 0, part)
    const open = []
    for (const [tag, close, name] of source.slice(0, at).matchAll(/<(\/?)(Beside|GuardedOpen|Guarded)\b/g)) {
      if (close) { assert.equal(open.pop(), name, `${part}: ${tag}`) } else open.push(name)
    }
    return open.length ? (open.includes('Beside') && !open.some((name) => name !== 'Beside') ? 'quiet' : 'says') : null
  }
  const canvas = read('pages/Canvas.jsx')
  for (const part of ['<SlateWelcome slate', '<SlateTrail trail', '<StyleBar slate', '<MadeWithSlatebox surface', '<ViewerCopyCard key', '<OwnSlateCard key', '<JoinerKeepCard key',
    '<SharedArrivalLine key', '<AgentStarters shareId', '<ArchitectureViewerBar share', '<DrillHint canvas', '<LazyFactsPanel share', '<CanvasCornerDock hidden']) assert.equal(guard(canvas, part), 'quiet', part)
  // Ask Slatebox has words of its own (AskStopped)
  for (const part of ['<StartTalkPanel key', '<WorkshopConversation key', '<NativeCanvasConversation key']) assert.ok(guard(canvas, part), part)
  // what a person asked for, or needs, never goes without a word
  for (const part of ['<SlateLinkSheet target', '<VotingBar shareId', '<IdeasBar shareId', '<InkTools engine', '<WorkshopStatus board', '<WorkshopStatus docked', '<GridPrintButton key', '<WorkshopOutcomes workshop',
    '<SlateDrawer updateSlate', '<CanvasBottomBar conversation', '<QuickNodeActions\n', 'load={loadComments}', '<AdHocAINodes\n', '<SlateSharing slate', '<SlateOutputDialog\n', '<SlateAIRunner\n',
    '<SlateSnapshots\n', '<PresentSlateDialogue slate', '<AIContentListener\n', 'part="AgentPresenceListener"', 'part="CornerPresence"', 'name="canvas.agents"', 'name="canvas.recipes"', 'name="canvas.live"']) {
    assert.equal(guard(canvas, part), 'says', part)
  }
  // each on its own: one that breaks takes no other with it
  const alone = (part) => { const at = canvas.indexOf(part); return canvas.lastIndexOf('<Guarded', at) }
  assert.equal(new Set(['<QuickNodeActions\n', 'load={loadComments}', 'part="CornerPresence"', 'name="canvas.agents"', 'name="canvas.recipes"', 'name="canvas.live"', 'part="AgentPresenceListener"'].map(alone)).size, 7)
  assert.equal(guard(canvas, '<UndoRedoControls key'), null, 'its own (guarded.jsx lazy), apart from the + menu')
  // the slate's own work: without it the page is not to be trusted, and the page itself says that it stopped
  for (const part of ['<SlateOperationListener slate', '<CreativeSlate key']) assert.equal(guard(canvas, part), null, part)
  // the corner: who's here and the agents menu (Pause all agents) are apart
  const corner = read('components/presence/CornerPresence.jsx')
  assert.equal(guard(corner, '<PeopleStack people={model.people} colors={colors} /></Beside>'), 'quiet')
  for (const part of ['<AgentStack ref', '<AgentsMenu id', '<PeopleList anchorEl', '<AgentDetails agent', '<AgentTasksPanel shareId']) assert.equal(guard(corner, part), 'says', part)
  for (const part of ['<GuestSaveNudge', '<TeammateNudge', '<FoundUsCard']) assert.equal(guard(read('components/MainPaper.jsx'), part), 'quiet', part)
  for (const part of ['<MovedBanner />}', '<CookieNotice sx']) assert.equal(guard(read('Main.jsx'), part), 'quiet', part)
  // Send feedback and Connect your agent: each its own, and shut by its Close, so it opens again
  for (const part of ['FeedbackDialogChunk', 'ConnectAgentSheetChunk']) assert.match(read('Main.jsx'), new RegExp(`<${part} again=\\{Boolean\\(opened\\)\\} onClose=\\{\\(\\) => setOpened\\(`))
})

test('Listen to a call that breaks says that listening stopped, and Listen again starts over', async () => {
  const { default: ListenStopped } = await import('../enterprise/client/live/ListenStopped.jsx')
  const page = mount()
  let again = 0
  const props = { onAgain: () => { again += 1 }, onClose() {} }
  await page.draw(h(ListenStopped, { kind: 'listening', ...props }))
  const says = () => page.at.querySelector('[role="alert"]').textContent
  assert.match(says(), /^Listening stopped, because something in Slatebox broke\. Nothing more from the call reaches this slate\./)
  await press(page.at, 'Listen again')
  assert.equal(again, 1)
  // inside Zoom the call is heard on the server, whatever this page does
  await page.draw(h(ListenStopped, { kind: 'zoom', ...props }))
  assert.match(says(), /The agent may still be listening to the call\./)
  await page.draw(h(ListenStopped, { kind: 'button', ...props }))
  assert.match(says(), /^Listen to a call stopped working\./)
  await page.end()
  const slot = readFileSync(enterprise + 'live/ListenButton.jsx', 'utf8')
  assert.match(slot, /<Beside again=\{slate\?\.shareId\} instead=\{\(\{ tryAgain, close \}\) => \(\n\s+<CornerDockItem/)
  assert.match(slot, /onAgain=\{\(\) => \{ if \(hearing\.current\) askOnNextSlate\('dock'\); tryAgain\(\) \}\}/)
  assert.match(slot, /hearing\.current = \['opening', 'connecting', 'live', 'reconnecting'\]\.includes\(state\.phase\)/)
})
