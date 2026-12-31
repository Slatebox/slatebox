// One part beside a slate breaks and it alone goes (2026-12-21: a starter card drew into a missing element, React error
// 299, and the whole app left the page). The app's own components, React and MUI under jsdom: ui/common/Beside.jsx,
// ui/components/AskStopped.jsx, ui/common/ready-part.mjs, and where the canvas page and the app's shell use them.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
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
const { Guarded, lazy, lazyInside, lazyPage, lazyQuiet } = await import('../web/app/imports/ui/common/guarded.jsx')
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
  none(panel())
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

test('a page that did not load says so in its own place, the menu stays, and it opens by itself; one that breaks is the whole page\'s word', async () => {
  let online = false
  let fetches = 0
  const Page = lazyPage(async () => { fetches += 1; if (!online) throw new TypeError('Failed to fetch'); return { default: () => h('b', null, 'projects') } })
  const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
  const page = mount()
  // (one line until the whole words are here, and both have Try again)
  const lines = new Set()
  new win.MutationObserver(() => { if (line(page)) lines.add(line(page).textContent) }).observe(page.at, { childList: true, subtree: true })
  await page.draw(h(MemoryRouter, null, h('nav', null, 'menu'), h(React.Suspense, { fallback: null }, h(Page))))
  const { default: PageStopped } = await import('../web/app/imports/ui/common/PageStopped.jsx')
  await settle()
  assert.deepEqual([...lines], ['This page did not load. Check your connection, then try again.Try again'])
  const said = () => page.at.querySelector('[data-page-stopped]')
  assert.match(said().textContent, /^This page didn’t load/)
  assert.equal(said().getAttribute('role'), 'alert')
  assert.equal(page.at.querySelector('nav').textContent, 'menu')
  assert.deepEqual([page.gone.length, page.noted.length], [0, 1])
  const before = fetches
  online = true
  await press(said(), 'Try again')
  await settle()
  assert.ok(fetches > before)
  assert.equal(page.at.textContent, 'menuprojects')
  await page.end()
  // by itself, and Try again with a connection that still brings nothing starts the page over
  let tries = 0
  const heard = []
  const alone = mount()
  await alone.draw(h(MemoryRouter, null, h(PageStopped, { waits: [5], load: async () => { tries += 1; if (tries < 3) throw new TypeError('Failed to fetch') }, onHere: () => heard.push('here'), startOver: () => heard.push('over') })))
  // (as long as a busy machine needs; then a moment more, in which nothing else may come)
  await act(async () => {
    for (const since = Date.now(); !heard.length && Date.now() - since < 15_000;) await new Promise((done) => { setTimeout(done, 5) })
    await new Promise((done) => { setTimeout(done, 60) })
  })
  assert.deepEqual([tries, heard], [3, ['here']])
  await alone.end()
  const still = mount()
  await still.draw(h(MemoryRouter, null, h(PageStopped, { waits: [1e6], load: async () => { throw new TypeError('Failed to fetch') }, onHere: () => heard.push('never'), startOver: () => heard.push('over') })))
  await press(still.at, 'Try again')
  await settle()
  assert.deepEqual(heard, ['here', 'over'])
  await still.end()
  const Broken = lazyPage(async () => ({ default: () => { throw new Error('broke') } }))
  const other = mount()
  const element = h('main', null, h(React.Suspense, { fallback: null }, h(Broken)))
  await assert.rejects(async () => { await other.draw(element); await settle() }, /broke/)
  none(other.at.querySelector('[data-page-stopped]'))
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

// The code itself is read, not its text: however lazy is taken from React, and whatever it is called, it is found.
const { parseSync, traverse } = appRequire('@babel/core')
const client = fileURLToPath(new URL('../web/app/client/', import.meta.url))
const pathOf = (call) => /import\(\s*['"]([^'"]+)['"]/.exec(call)?.[1]
/** Every part a file loads later: { by: 'react' (no guard) | 'guarded', of: lazy…, name: the constant it is, path, says }. */
function laterParts(source) {
  const ast = parseSync(source, { babelrc: false, configFile: false, sourceType: 'module', parserOpts: { plugins: ['jsx'] } })
  const lazies = new Map() // local name → { by, of }
  const whole = new Map() // import React, import * as R
  const out = []
  const named = new Set()
  traverse(ast, {
    ImportDeclaration({ node }) {
      const by = node.source.value === 'react' ? 'react' : /(^|\/)guarded$/.test(node.source.value) ? 'guarded' : null
      if (!by) return
      for (const one of node.specifiers) {
        if (one.type !== 'ImportSpecifier') whole.set(one.local.name, by)
        else if (/^lazy/.test(one.imported.name)) lazies.set(one.local.name, { by, of: one.imported.name })
      }
    },
    AssignmentExpression({ node: { left } }) { if (left.type === 'MemberExpression' && left.property.name === 'what') named.add(left.object.name) },
  })
  const found = (path, kind) => {
    const { parentPath: at } = path
    const call = at.isCallExpression() && at.node.callee === path.node ? at : null
    const holder = path.findParent((one) => one.isVariableDeclarator())
    out.push({ ...kind, name: holder?.node.id.name ?? null, own: Boolean(call && holder?.node.init === call.node), path: call ? pathOf(source.slice(call.node.start, call.node.end)) : undefined })
  }
  traverse(ast, {
    Identifier(path) { if (lazies.has(path.node.name) && path.isReferencedIdentifier()) found(path, lazies.get(path.node.name)) },
    MemberExpression(path) {
      const { object, property } = path.node
      if (whole.has(object.name) && /^lazy/.test(property.name ?? property.value ?? '')) found(path, { by: whole.get(object.name), of: property.name ?? property.value })
    },
    VariableDeclarator({ node: { id, init } }) {
      // const { lazy } = React
      if (id.type === 'ObjectPattern' && whole.has(init?.name) && id.properties.some((one) => /^lazy/.test(one.key?.name))) out.push({ by: whole.get(init.name), of: 'lazy', name: null, own: false })
    },
  })
  return out.map((one) => ({ ...one, says: named.has(one.name) }))
}
// The payment forms are as they were, unguarded: a guard's Try again on one that broke would let the same thing be paid
// twice, until the server allows one open payment per purchase (fix/one-payment-1221). These parts and no other.
const PAYMENT = {
  'App.jsx': ['PaySheetHost'], 'components/billing/pay/PaySheetHost.jsx': ['PaySheet'], 'Main.jsx': ['MoveToCloudButtonChunk', 'ReasonsSheetHostChunk'],
  'components/selfhost/MoveToCloudButton.jsx': ['MoveToCloudPanel'], 'components/selfhost/MoveToCloudPanel.jsx': ['UpgradeCheckout'],
  'components/selfhost/ReasonsSheetHost.jsx': ['MoveToCloudPanel', 'ReasonsSheet', 'UpgradeCheckout'],
}
/** What is wrong with the parts a file loads later; [] when each has its guard. */
function unguarded(name, source) {
  if (!/lazy/i.test(source)) return []
  // guards themselves
  if (['common/guarded.jsx', 'common/ready-part.mjs'].includes(name)) return []
  // (the player's two pages; Canvas's three conversations, through readyPart in Ask Slatebox's own guard, below)
  const WHOLE = { 'pages/LibraryPlay.jsx': ['CoursePlayer', 'Present'], 'pages/Canvas.jsx': ['nativeTalk', 'workshopTalk', 'startTalk'] }
  // A page's own code: without it there is no page, and the page says so itself (client/main.html).
  const ROUTES = { 'client/main.jsx': /^\.\.\/imports\/ui\/(pages|lti)\//, 'SBRoutes.jsx': /^\.\/(pages\/|components\/ai\/Unicorn$)/ }
  return laterParts(source).flatMap(({ by, of, name: part, own, path, says }) => {
    if (by === 'react') return PAYMENT[name]?.includes(part) || (path && ROUTES[name]?.test(path)) || WHOLE[name]?.includes(part) ? [] : [`${name}: ${part ?? 'a part'} is React's lazy: take it from common/guarded`]
    if (!own) return [`${name}: a guarded part needs a constant of its own`]
    // (a nudge says nothing, and a page is "This page")
    if (of === 'lazyPage') return ROUTES[name]?.test(path) ? [] : [`${name}: ${part} is no page of its own`]
    return says || of === 'lazyQuiet' ? [] : [`${name}: ${part} has no name to say`]
  })
}

test('no part of the app that loads later is without a guard: React.lazy is only the routes\' own, and the payment forms\'', () => {
  const all = [...files, ...readdirSync(client).filter((name) => /\.jsx?$/.test(name)).map((name) => [`client/${name}`, readFileSync(client + name, 'utf8')])]
  assert.deepEqual(all.flatMap(([name, source]) => unguarded(name, source)), [])
  const guardedParts = all.filter(([name]) => name !== 'common/guarded.jsx').flatMap(([, source]) => (/lazy/.test(source) ? laterParts(source) : [])).filter(({ by }) => by === 'guarded')
  assert.ok(guardedParts.length > 45, `${guardedParts.length}`)
  // and none of them has a guard put back before the server's rule is there
  for (const [name, parts] of Object.entries(PAYMENT)) assert.deepEqual(laterParts(read(name)).filter(({ by }) => by === 'react').map((one) => one.name).sort(), [...parts].sort(), name)
  // the forms that take a payment, each loaded by the parts listed above alone: a new one gets no guard with Try again either
  const holding = (what) => files.filter(([, source]) => what.test(source)).map(([name]) => name).sort()
  assert.deepEqual(holding(/from '@stripe\//), ['components/billing/pay/StripeCheckout.jsx'])
  assert.deepEqual(holding(/['"][./\w]*\/StripeCheckout['"]/), ['components/billing/pay/ManagePane.jsx', 'components/billing/pay/PayArea.jsx', 'components/billing/pay/PaySheetHost.jsx', 'components/selfhost/UpgradeCheckout.jsx'])
})

test('the check above finds one however it is written', () => {
  const load = "() => import('./x')"
  for (const source of [
    `import React from 'react'\nconst A = React.lazy(${load})`,
    `import { lazy } from 'react'\nconst A = lazy(${load})`,
    `import { lazy as later } from 'react'\nconst A = later(${load})`,
    `import * as R from 'react'\nconst A = R.lazy(${load})`,
    `import React from 'react'\nconst A = React['lazy'](${load})`,
    `import React from 'react'\nconst { lazy } = React\nconst A = lazy(${load})`,
    `import { lazy } from 'react'\nexport default lazy(${load})`,
    `import { lazy } from '../common/guarded'\nexport default lazy(${load})`,
    `import { lazy } from '../common/guarded'\nconst A = lazy(${load})`,
  ]) assert.equal(unguarded('components/New.jsx', source).length, 1, source)
  assert.deepEqual(unguarded('components/New.jsx', `import { lazy } from '../common/guarded'\nconst A = lazy(${load})\nA.what = 'A'`), [])
  // in the start file only a page may be React's own
  assert.deepEqual(unguarded('client/main.jsx', "import { lazy } from 'react'\nconst A = lazy(() => import('../imports/ui/pages/A'))"), [])
  assert.equal(unguarded('client/main.jsx', "import { lazy } from 'react'\nconst A = lazy(() => import('../imports/ui/components/A'))").length, 1)
  assert.equal(unguarded('Main.jsx', "import React from 'react'\nconst A = React.lazy(() => import('./components/A'))").length, 1)
})

/** Slatebox's own parts drawn with no guard around them and none of their own, by name. */
function bareParts(source) {
  const ast = parseSync(source, { babelrc: false, configFile: false, sourceType: 'module', parserOpts: { plugins: ['jsx'] } })
  const from = new Map()
  const own = new Set(laterParts(source).filter(({ by }) => by === 'guarded').map(({ name }) => name))
  const GUARD = /^(Guarded|GuardedOpen|Beside)$/
  const bare = new Set()
  traverse(ast, { ImportDeclaration({ node }) { for (const one of node.specifiers) from.set(one.local.name, node.source.value) } })
  traverse(ast, { JSXOpeningElement(path) {
    const { name } = path.node.name
    if (!/^[A-Z]/.test(name || '') || GUARD.test(name) || own.has(name) || !/^\./.test(from.get(name) ?? '.') || /\/router$/.test(from.get(name))) return
    if (!path.findParent((up) => up.isJSXElement() && up.node !== path.parent && GUARD.test(up.node.openingElement.name.name || ''))) bare.add(name)
  } })
  return [...bare].sort()
}

test('a new part of the canvas page has a guard, or is named here: these are drawn with none', () => {
  assert.deepEqual(bareParts(read('pages/Canvas.jsx')), [
    'CollaborationUsers', // the huddle: its part has its own guard
    'CreativeSlate', // the slate itself
    'LibrarySlot', // the build bar and the review panel: each has its own
    'NewerSlate', // a line of words and a button
    'Part', // a conversation, in Ask Slatebox's own guard
    'PhoneModeButton', // handed on as a prop, drawn in the bar
    'SlateLoading', 'SlateOperationListener', // the slate's own work
    'StartStalled', // what is said when a slate does not open
  ])
  assert.deepEqual(bareParts("import LaterPart from '../common/LaterPart'\nconst Page = () => <div>{x && <LaterPart load={y} />}</div>"), ['LaterPart'])
  assert.deepEqual(bareParts("import LaterPart from '../common/LaterPart'\nimport { Guarded } from '../common/guarded'\nconst Page = () => <Guarded what=\"X\"><LaterPart load={y} /></Guarded>"), [])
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
    '<SharedArrivalLine key', '<AgentStarters shareId', '<ArchitectureViewerBar share', '<DrillHint canvas', '<LazyFactsPanel share', '<CanvasCornerDock hidden', '<EmbedOpening key', '<SeeWholeSlate key']) assert.equal(guard(canvas, part), 'quiet', part)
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
  // nor is there a guard around what holds a payment form (unguarded, above)
  for (const [file, part] of [['Main.jsx', '<MoveToCloudButton />}'], ['Main.jsx', '<ReasonsSheetHost />}'], ['App.jsx', '<PaySheetMount />']]) assert.equal(guard(read(file), part), null, part)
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
