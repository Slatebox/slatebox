// The wait before a library item plays (owner 2026-12-07: "put the Slatebox loading icon in here until the course
// finishes loading. I had to wait about 8 seconds"): /library/<slug>/play, /library/<slug>/slate and the item page's
// live slate show the Slatebox tile mark (SlateLoading.jsx PlayLoading) on the player's ground from the first paint
// until the first step is drawn, as a status with words only a screen reader hears ("Loading course"), still for
// reduced motion. And the cold load's cheap causes: one library.get shared by /play and the presentation player, both
// players' chunks fetched with that read, the course's first slate read while its chunks load, its board kits and
// every weight of its faces asked for at once.
// Rendered here with the app's own JSX, React and MUI under jsdom (pay-sheet-render-hooks.mjs); the engine, the
// router and the players are stand-ins the test drives. The browser walk is library-play-loading.spec.mjs.
// Run: node --test scripts/library-play-loading.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { none } from './dom-assert.mjs'

const stub = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true })
const h = 'globalThis.__playLoad'
// The router is stubbed by what it resolves to, not by who imports it: LibraryPlay's children (LibraryNext,
// LibraryNextSteps, LibraryView) import it too, and each gets the same stand-in, which is the app's router with
// useParams driven by the test.
const ROUTER = /\/imports\/ui\/router(\.browser)?\.js$/
registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL || ''
    if (/router/.test(specifier) && !parent.startsWith('data:')) {
      const resolved = next(specifier, context)
      if (ROUTER.test(resolved.url)) return stub(`export * from ${JSON.stringify(resolved.url)}\nexport const useParams = () => ({ slug: ${h}.slug })`)
      return resolved
    }
    if (parent.endsWith('/LibraryLiveSlate.jsx') && specifier === 'slateboxjs') return stub(`export const Slate = function (canvas, options) { return ${h}.slate(canvas, options) }`)
    if (parent.endsWith('/LibraryLiveSlate.jsx') && specifier === '../workshop/boardRender') return stub('export const drawSlateBoards = async () => {}')
    if (parent.endsWith('/LiveStage.jsx') && specifier === 'slateboxjs') return stub('export const Slatebox = {}')
    if (parent.endsWith('/LiveStage.jsx') && specifier === './liveDeckStack.mjs') return stub(`export const mountPresentation = (options) => ${h}.mount(options)`)
    if (parent.endsWith('/LibraryPlay.jsx')) {
      if (specifier === '../components/library/libraryItemRead') return stub(`export default (slug) => ${h}.read(slug)`)
      if (specifier === './CoursePlayer') return stub(`export default (props) => ${h}.course(props)`)
      if (specifier === './Present') return stub(`export default (props) => ${h}.present(props)`)
    }
    return next(specifier, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://app.slatebox.test/library/gpt-from-scratch/play', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), call: async () => null, watch: () => () => {} }

const React = (await import('app:react')).default
const { act } = React
const { createRoot } = await import('app:react-dom/client')
const ui = (path) => import(pathToFileURL(new URL(`../web/app/imports/ui/${path}`, import.meta.url).pathname).href)
const source = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')
const { PlayLoading } = await ui('components/SlateLoading.jsx')
const { default: LibraryLiveSlate } = await ui('components/library/LibraryLiveSlate.jsx')
const { slateInSight } = await ui('components/library/previewFrame.mjs')
const { default: LibraryPlay } = await ui('pages/LibraryPlay.jsx')
const { default: LiveStage } = await ui('components/presentations/LiveStage.jsx')
const { PLAY_BG, SHARED_READ_MS, loadingLabel, sharedItemRead } = await import('../web/app/imports/ui/components/library/playLoading.mjs')
const { warmSlateFaces, slateFaces } = await import('../web/app/imports/ui/components/presentations/slateFaces.mjs')
const { KIT_CHUNKS, tourHasBoards, warmCourseKits } = await import('../web/app/imports/ui/components/learn/courseKits.js')

async function mount(element) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(element) })
  return { host, root, done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const loaderIn = (host) => host.querySelector('[data-play-loading]')
const later = () => { let settle; const promise = new Promise((resolve) => { settle = resolve }); return { promise, settle } }
const flush = () => act(async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve() })

test('the loader is the Slatebox tile mark, a polite status whose words only a screen reader hears, still for reduced motion', async () => {
  const { host, done } = await mount(React.createElement(PlayLoading, { label: 'Loading course', bg: PLAY_BG, ink: '#f6efe3' }))
  const status = loaderIn(host)
  assert.ok(status, 'drawn')
  assert.equal(status.getAttribute('role'), 'status')
  assert.equal(status.getAttribute('aria-live'), 'polite')
  assert.equal(status.textContent, 'Loading course', 'its only words are the label')
  const mark = status.querySelector('svg')
  assert.equal(mark.getAttribute('aria-hidden'), 'true', 'the mark itself is not read out')
  assert.equal(mark.querySelectorAll('rect').length, 5, 'the five tiles of the Slatebox mark (SlateLoading TileLoader, the canvas boot loader)')
  // the label is in the page for a screen reader, clipped to a pixel for the eye
  const label = status.querySelector('span')
  // emotion's rules, inserted as text or with insertRule
  const css = [...document.querySelectorAll('style')].map((s) => s.textContent)
    .concat([...document.styleSheets].flatMap((sheet) => [...sheet.cssRules].map((r) => r.cssText))).join('\n').replace(/\s+/g, ' ')
  const rule = [...label.classList].map((c) => css.match(new RegExp(`\\.${c} ?\\{([^}]*)\\}`))?.[1]).find(Boolean) || ''
  assert.match(rule, /clip: ?rect\(0 0 0 0\)/)
  assert.match(rule, /width: ?1px/)
  assert.match(css, /prefers-reduced-motion: ?reduce\)? ?\{[^{}]*\{[^}]*animation: ?none ?!important/, 'still for reduced motion')
  await done()
})

test('loadingLabel says what is loading: a course, an infographic, a presentation or a slate', () => {
  assert.equal(loadingLabel({ kind: 'course' }), 'Loading course')
  assert.equal(loadingLabel({ kind: 'presentation' }), 'Loading presentation')
  assert.equal(loadingLabel({ kind: 'infographic' }), 'Loading infographic')
  assert.equal(loadingLabel({ kind: 'slate', format: 'infographic' }), 'Loading infographic')
  assert.equal(loadingLabel({ kind: 'slate' }), 'Loading slate')
  assert.equal(loadingLabel(null), 'Loading')
})

test('/library/<slug>/play: the mark from the first paint while the item is read and its player loads, and both players\' chunks are asked for with the read', async () => {
  const read = later()
  const reads = []
  globalThis.__playLoad = {
    slug: 'gpt-from-scratch',
    read: (slug) => { reads.push(slug); return read.promise },
    course: () => React.createElement('div', { 'data-course-stub': '' }, 'the course slate'),
    present: () => React.createElement('div', { 'data-present-stub': '' }),
  }
  const { host, done } = await mount(React.createElement(LibraryPlay))
  assert.ok(loaderIn(host), 'the mark is up before the item answers')
  assert.equal(loaderIn(host).textContent, 'Loading')
  assert.deepEqual(reads, ['gpt-from-scratch'], 'one read')
  none(host.querySelector('[data-course-stub]'))
  await act(async () => { read.settle({ item: { kind: 'course', slug: 'gpt-from-scratch' } }) })
  for (let i = 0; i < 20 && !host.querySelector('[data-course-stub]'); i += 1) await flush()
  assert.ok(host.querySelector('[data-course-stub]'), 'the course player took over (it keeps the mark up until its first stop is drawn)')
  assert.equal(loaderIn(host), null, 'the page\'s own mark is gone once its player is in')
  await done()
  // the players' chunks are fetched with the read, not after it
  const page = source('pages/LibraryPlay.jsx')
  assert.match(page, /loadCoursePlayer\(\)\.catch[\s\S]*loadPresent\(\)\.catch[\s\S]*readLibraryItem\(slug\)\.then/)
})

test('the course player keeps the mark up, on the course\'s own ground, until mountPresentation has drawn the first stop; a failure shows its alert instead', () => {
  const page = source('pages/CoursePlayer.jsx')
  assert.match(page, /if \(!state\) \{[\s\S]{0,200}<PlayLoading label="Loading course" bg=\{PLAY_BG\} ink=\{PLAY_INK\} \/>/)
  assert.doesNotMatch(page, /CircularProgress/, 'no spinner')
  const player = source('components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /\{!mounted && !failed && <PlayLoading label="Loading course" bg=\{palette\.bg\} ink=\{palette\.ink\} fixed=\{false\} \/>\}/)
  // mounted is set only once the presenter has drawn the stop (and the answers were put back), never before
  const effect = player.slice(player.indexOf('const ctl = await mountPresentation({'))
  assert.ok(effect.indexOf('setMounted(ctl)') > effect.indexOf('courseRef.current.attach(ctl)'))
  // the first slate is read with the chunks (one Promise.all), the kits and faces are asked for at once
  // (each chunk evaluated in slices, one load per chunk: courseKits.js)
  assert.match(player, /await Promise\.all\(\[\s*COURSE_CHUNKS\.model\(\), COURSE_CHUNKS\.behaviour\(\), COURSE_CHUNKS\.layout\(\),\s*loadSlate\(first\),\s*\]\)/)
  const chunks = source('components/learn/courseKits.js')
  for (const id of ['slateboxjs/workshops/model', 'slateboxjs/workshops/behaviour', '../../../api/common/learn/course-layout.mjs', 'slateboxjs/boards', 'slateboxjs/boards/axis', 'slateboxjs/boards/nest']) {
    assert.ok(chunks.includes(`slicedOnce('${id}', () => import('${id}'))`), `${id} is loaded in slices, its import() beside it`)
  }
  assert.match(player, /warmCourseKits\(tour\)/)
  assert.match(player, /warmSlateFaces\(json\)/)
})

test('a presentation (an infographic too) keeps the mark up until the stage has drawn (BasePresent onReady)', () => {
  const shared = source('components/PresentPublishedSlate.jsx')
  assert.match(shared, /\{!\(drawn && published\) && !stageFailed && <PlayLoading label=\{loadingLabel\}/)
  // a live deck whose stage could not start: the mark gives way to LiveStage's alert (never covers it for good)
  assert.match(shared, /onFailed=\{\(\) => setStageFailed\(true\)\}/)
  assert.match(shared, /onReady=\{\(\) => setDrawn\(true\)\}/)
  const base = source('components/presentations/BasePresent.jsx')
  assert.match(base, /useEffect\(\(\) => \{ if \(svgHasLoaded\) readyRef\.current\?\.\(\) \}, \[svgHasLoaded\]\)/)
  const present = source('pages/Present.jsx')
  assert.match(present, /const answer = await readLibraryItem\(slug\)/, 'the deck comes from /play\'s own read')
  assert.match(present, /loadingLabel=\{label\}/)
  assert.match(source('pages/LibrarySlateView.jsx'), /\{!answer && !error && <PlayLoading label="Loading slate" fixed=\{false\} \/>\}/)
})

test('a live deck that cannot start tells the page (onFailed) and shows its alert; one that starts says onReady', async () => {
  const base = source('components/presentations/BasePresent.jsx')
  assert.match(base, /<LiveStage[\s\S]{0,400}onFailed=\{\(\) => onFailed\?\.\(\)\}/, 'BasePresent hands the failure on')
  const deck = { steps: [{ id: 's1' }] }
  const slateJSON = { nodes: [] }
  const calls = []
  const quiet = console.error
  console.error = () => {}
  try {
    globalThis.__playLoad = { mount: async () => { throw new Error('no engine') } }
    const failing = await mount(React.createElement(LiveStage, { deck, slateJSON, onReady: () => calls.push('ready'), onFailed: () => calls.push('failed') }))
    await flush()
    assert.deepEqual(calls, ['failed'])
    assert.ok(failing.host.querySelector('[role="alert"]'), 'its own alert says so')
    await failing.done()
  } finally { console.error = quiet }
  calls.length = 0
  globalThis.__playLoad = { mount: async () => ({ setInset() {}, goTo: async () => {}, destroy() {}, index: () => 0 }) }
  const starting = await mount(React.createElement(LiveStage, { deck, slateJSON, onReady: () => calls.push('ready'), onFailed: () => calls.push('failed') }))
  await flush()
  assert.deepEqual(calls, ['ready'])
  await starting.done()
})

test('the live slate (item page, full view): the mark while it draws, gone once the slate is drawn', async () => {
  const drawn = later()
  globalThis.__playLoad = {
    slate: () => ({ loadJSON: () => drawn.promise, enablePanZoom() {}, loadAllFonts: async () => {}, fitToContent() {}, destroy() {}, nodes: { allNodes: [] } }),
  }
  const content = { kind: 'slate', slate: { options: { name: 'T', containerStyle: {} }, nodes: [{ options: { id: 'n1', text: 'One', fontFamily: 'Inter' } }] } }
  const { host, done } = await mount(React.createElement(LibraryLiveSlate, { itemId: 'item-1', content, title: 'T', loadingLabel: 'Loading infographic' }))
  const box = host.querySelector('[data-library-live-slate]')
  assert.equal(box.getAttribute('data-state'), 'drawing')
  assert.ok(loaderIn(host), 'the mark while it draws')
  assert.equal(loaderIn(host).textContent, 'Loading infographic')
  assert.doesNotMatch(box.textContent, /Drawing the slate/, 'no plain caption')
  await act(async () => { drawn.settle() })
  for (let i = 0; i < 20 && box.getAttribute('data-state') !== 'ready'; i += 1) await flush()
  assert.equal(box.getAttribute('data-state'), 'ready')
  assert.equal(loaderIn(host), null, 'gone once drawn')
  await done()
})

// Boot TBT (2026-12-14): the item page's live slate was one loadJSON, a 0.73 s task on a phone (4x) for a 30-note deck,
// and its words were placed again in one more. It now loads in slices (slate-load-slices.mjs, as the canvas does) and
// places the words a few notes a slice, the page getting the thread back between them.
test('the live slate draws in slices, giving the page the thread back, and frames the slate once it is in', async () => {
  const calls = []
  let t = 0
  const yields = []
  const realNow = Object.getOwnPropertyDescriptor(win.performance, 'now') || null
  Object.defineProperty(win.performance, 'now', { value: () => t, configurable: true, writable: true })
  win.scheduler = { yield: async () => { yields.push(t) } }
  const allNodes = Array.from({ length: 12 }, (_, i) => ({ options: { id: `n${i}` }, centerText: () => { t += 8; calls.push(`center n${i}`) } }))
  globalThis.__playLoad = {
    slate: () => ({
      loadJSON: async (json, preserve, skipZoom, _main, load = {}) => {
        t += 15
        if (document.querySelector('[id^="sb-library-live-"]')?.style.visibility !== 'hidden') calls.push('visible while drawing')
        const parsed = typeof json === 'string' ? JSON.parse(json) : json
        calls.push(`load ${parsed.nodes.length}${load.partial ? ' partial' : ''}${load.linesOnly ? ' lines' : ''} skipZoom=${skipZoom}`)
      },
      settleLoad: () => calls.push('settle'),
      enablePanZoom() {}, loadAllFonts: async () => {}, fitToContent: () => calls.push('fit'), destroy() {}, nodes: { allNodes },
    }),
  }
  const nodes = Array.from({ length: 12 }, (_, i) => ({ options: { id: `n${i}`, text: `Note ${i}` }, relationships: { associations: i ? [{ parentId: `n${i - 1}`, childId: `n${i}` }] : [] } }))
  const content = { kind: 'slate', slate: { options: { name: 'T', containerStyle: {} }, nodes } }
  try {
    const { host, done } = await mount(React.createElement(LibraryLiveSlate, { itemId: 'item-sliced', content, title: 'T' }))
    const box = host.querySelector('[data-library-live-slate]')
    for (let i = 0; i < 200 && box.getAttribute('data-state') !== 'ready'; i += 1) await flush()
    assert.equal(box.getAttribute('data-state'), 'ready')
    const loads = calls.filter((c) => c.startsWith('load'))
    assert.ok(!calls.includes('visible while drawing'), 'hidden while it draws in slices')
    assert.ok(loads.length > 1, `in pieces, not one load: ${loads.join(' | ')}`)
    assert.ok(loads.every((c) => c.includes('partial') && c.endsWith('skipZoom=true')), 'every piece partial, the camera left to the page')
    assert.equal(calls.filter((c) => c === 'settle').length, 1, 'settled once, after the last piece')
    assert.ok(calls.indexOf('settle') > calls.lastIndexOf(loads.at(-1)), 'settled after the last piece')
    assert.equal(calls.filter((c) => c.startsWith('center')).length, 12, 'every note\'s words placed again')
    assert.ok(calls.indexOf('fit') > calls.lastIndexOf('center n11'), 'framed once the words are placed')
    assert.ok(yields.length >= 4, `the page got the thread back between slices (${yields.length} times)`)
    const drawnCanvas = host.querySelector('[id^="sb-library-live-"]')
    assert.equal(drawnCanvas.style.visibility, '', 'shown once framed')
    await done()
  } finally {
    delete win.scheduler
    if (realNow) Object.defineProperty(win.performance, 'now', realNow)
    else delete win.performance.now
  }
})

// 2026-12-30: /library/passkeys-explained, told anew, took 235 to 310 ms of a phone's thread (160 to 215 before): the page
// drew every note of a slate that holds each step twice over, to show the first step in a box nobody can move around in.
test('on a phone the item page draws the notes in sight only, and what a turned phone brings into sight; a mouse and the full view have the whole slate', async () => {
  const note = (id, xPos = 0, yPos = 0, lines = []) => ({ options: { id, xPos, yPos, width: 400, height: 200, text: id }, relationships: { associations: lines.map((childId) => ({ parentId: id, childId })) } })
  const nodes = [note('first'), note('under', 0, 260), note('beside', 560, 0, ['far']), ...Array.from({ length: 40 }, (_, i) => note(`later-${i}`, 6000 + i * 500)), note('left', -5000, 0, ['far']), note('far', 5000)]
  const content = { kind: 'presentation', slate: { options: { name: 'T', containerStyle: {} }, nodes }, deck: { viewpoints: [{ nodeIds: ['first'], kicker: 'Two locks' }, { nodeIds: ['later-1'], narrative: 'Then the key.\nAnd more.' }] } }
  const was = win.matchMedia, size = { clientWidth: 360, clientHeight: 300 }, resized = []
  for (const key of Object.keys(size)) Object.defineProperty(win.HTMLElement.prototype, key, { get: () => size[key], configurable: true })
  globalThis.ResizeObserver = class { constructor(tell) { this.tell = tell } observe() { resized.push(this.tell); this.tell() } disconnect() {} }
  const draw = async (coarse, props = {}, during = () => {}) => {
    win.matchMedia = (query) => ({ ...was(query), matches: coarse && /coarse/.test(query) })
    const drawn = [], framed = []
    globalThis.__playLoad = { slate: () => {
      const all = []
      drawn.push(all)
      return { loadJSON: async (json) => { during(); for (const one of JSON.parse(json).nodes) if (!all.some((has) => has.options.id === one.options.id)) all.push(one) }, settleLoad() {}, enablePanZoom() {}, loadAllFonts: async () => {}, resize() {}, fitToWidth: (region) => framed.push(region), fitToContent() {}, destroy() {}, nodes: { allNodes: all } }
    } }
    const { host, done } = await mount(React.createElement(LibraryLiveSlate, { itemId: 'item-sight', content, title: 'T', frame: ['first'], ...props }))
    const box = host.querySelector('[data-library-live-slate]'), ready = async () => { for (let i = 0; i < 400 && box.getAttribute('data-state') !== 'ready'; i += 1) await flush(); assert.equal(box.getAttribute('data-state'), 'ready') }
    await ready()
    return { drawn, framed, ready, done, said: box.getAttribute('aria-label'), steps: [...box.querySelectorAll('[data-library-steps] li')].map((one) => one.textContent), ids: () => drawn.at(-1).map((one) => one.options.id) }
  }
  try {
    const phone = await draw(true)
    // 'left' and 'far' hold a line that runs through the picture
    assert.deepEqual(phone.ids().sort(), ['far', 'first', 'left', 'under'])
    assert.match(phone.said, /^The slate: T\. One step of it is shown here\. All of its steps are in Play and in Open full view\.$/, 'a screen reader hears where the others are')
    assert.deepEqual(phone.steps, ['Two locks', 'Then the key.'], 'and what each is about')
    size.clientWidth = 1000
    await act(async () => { resized[0](); await new Promise((resolve) => { win.requestAnimationFrame(resolve) }) })
    for (let i = 0; i < 40 && phone.drawn.length < 2; i += 1) await flush()
    await phone.ready()
    assert.deepEqual(phone.ids().sort(), ['beside', 'far', 'first', 'left', 'under'])
    assert.equal(phone.drawn.length, 2, 'drawn anew once')
    size.clientWidth = 360
    await phone.done()
    // turned while it draws
    const turning = await draw(true, {}, () => { size.clientWidth = 1000 })
    assert.deepEqual([turning.ids().sort(), turning.drawn.length], [['beside', 'far', 'first', 'left', 'under'], 2])
    size.clientWidth = 360
    await turning.done()
    const mouse = await draw(false)
    assert.equal(mouse.ids().length, nodes.length, 'with a mouse one can go anywhere')
    assert.deepEqual(mouse.steps, [], 'the notes themselves are there')
    assert.deepEqual(phone.framed[0], mouse.framed[0], 'the same picture')
    await mouse.done()
    const full = await draw(true, { fill: true })
    assert.equal(full.ids().length, nodes.length, 'the full view has it all')
    await full.done()
  } finally {
    win.matchMedia = was
    delete globalThis.ResizeObserver
    for (const key of Object.keys(size)) delete win.HTMLElement.prototype[key]
  }
})

test('what is in sight of a slate: its notes, a turned one by its reach, both ends of a line; a slate with a board stays whole', () => {
  const at = (id, xPos, more = {}, lines) => ({ options: { id, xPos, yPos: 0, width: 200, height: 20, ...more }, ...(lines && { relationships: { associations: lines } }) })
  const region = { x: 0, y: 0, width: 300, height: 200 }, ids = (slate) => slate.nodes.map((one) => one.options.id)
  const slate = { options: { a: 1 }, nodes: [at('in', 0, {}, [{ parentId: 'in', childId: 'out' }, { parentId: 'in', childId: 'gone' }]), at('out', 900), at('away', 1200, {}, [{ parentId: 'away', childId: 'more' }]), at('more', 1500), at('level', 0, { yPos: -80 }), at('turned', 0, { yPos: -80, rotate: { rotationAngle: 90 } })] }
  const seen = slateInSight(slate, region)
  assert.deepEqual(ids(seen), ['in', 'out', 'turned'], 'in the slate\'s own order')
  assert.deepEqual(seen.nodes[0].relationships.associations, [{ parentId: 'in', childId: 'out' }], 'no line to a note that is not there')
  assert.equal(slate.nodes[0].relationships.associations.length, 2, 'the slate itself is as it was')
  assert.equal(seen.options, slate.options)
  for (const whole of [{ ...slate, creative: { model: {} } }, { ...slate, boards: [{}] }]) assert.equal(slateInSight(whole, region), whole)
  assert.equal(slateInSight(slate, null), slate)
})

// Review (2026-12-14): the box closed between two slices (the reader moved on while it drew) stops the load there: no
// piece lands on the destroyed slate, and nothing is reported as a failed draw.
test('the live slate closed while it draws in slices loads no more pieces and reports nothing', async () => {
  const calls = []
  let t = 0
  const realNow = Object.getOwnPropertyDescriptor(win.performance, 'now') || null
  Object.defineProperty(win.performance, 'now', { value: () => t, configurable: true, writable: true })
  let release
  const held = new Promise((resolve) => { release = resolve })
  win.scheduler = { yield: () => held }
  const errors = []
  const realError = console.error
  console.error = (...args) => { errors.push(args.join(' ')) }
  globalThis.__playLoad = {
    slate: () => ({
      loadJSON: async () => { t += 20; calls.push(destroyed ? 'load after destroy' : 'load') },
      settleLoad: () => calls.push('settle'),
      enablePanZoom() {}, loadAllFonts: async () => {}, fitToContent() {}, destroy() { destroyed = true }, nodes: { allNodes: [] },
    }),
  }
  let destroyed = false
  const nodes = Array.from({ length: 12 }, (_, i) => ({ options: { id: `n${i}`, text: `Note ${i}` }, relationships: { associations: [] } }))
  const content = { kind: 'slate', slate: { options: { name: 'T', containerStyle: {} }, nodes } }
  try {
    const { host, done } = await mount(React.createElement(LibraryLiveSlate, { itemId: 'item-closed', content, title: 'T' }))
    for (let i = 0; i < 200 && !calls.includes('load'); i += 1) await flush()
    assert.ok(calls.includes('load'), 'the first piece loaded')
    await done()
    release()
    for (let i = 0; i < 20; i += 1) await flush()
    assert.ok(destroyed, 'the slate was destroyed on close')
    assert.ok(!calls.includes('load after destroy'), `no piece after the close: ${calls.join(' | ')}`)
    assert.ok(!calls.includes('settle'), 'not settled after the close')
    assert.deepEqual(errors.filter((e) => /could not be drawn/.test(e)), [], 'no failed draw reported')
  } finally {
    console.error = realError
    delete win.scheduler
    if (realNow) Object.defineProperty(win.performance, 'now', realNow)
    else delete win.performance.now
  }
})

test('one library.get per item: /play and the presentation player share it; a failed read is not kept; it is read again after a while', async () => {
  let clock = 0
  const calls = []
  let fail = false
  const read = sharedItemRead(async (input) => { calls.push(input); if (fail) throw new Error('down'); return { item: { slug: input.itemId } } }, { now: () => clock })
  const [a, b] = await Promise.all([read('zero-trust-explained'), read('zero-trust-explained')])
  assert.equal(a, b)
  assert.deepEqual(calls, [{ itemId: 'zero-trust-explained' }])
  await read('other')
  assert.equal(calls.length, 2, 'another item is its own read')
  clock = SHARED_READ_MS + 1
  await read('zero-trust-explained')
  assert.equal(calls.length, 3, 'read again after a while')
  fail = true
  clock += SHARED_READ_MS + 1
  await assert.rejects(read('zero-trust-explained'))
  fail = false
  await read('zero-trust-explained')
  assert.equal(calls.length, 5, 'a failed read is tried again, not kept')
})

test('a course with boards has its board kits asked for with the first slate; one without asks for none', async () => {
  const asked = []
  const chunks = { boards: async () => asked.push('boards'), axis: async () => asked.push('axis'), nest: async () => asked.push('nest') }
  assert.equal(warmCourseKits({ steps: [{ id: 'a' }, { id: 'b' }] }, chunks), false)
  await Promise.resolve(); await Promise.resolve()
  assert.deepEqual(asked, [])
  assert.equal(tourHasBoards({ steps: [{ id: 'a', gate: { component: 'c1', need: 'answered' } }] }), true)
  assert.equal(tourHasBoards({ steps: [{ id: 'a', boards: ['c2'] }] }), true)
  assert.equal(warmCourseKits({ steps: [{ id: 'a', gate: { component: 'c1' } }] }, chunks), true)
  for (let i = 0; i < 5; i += 1) await Promise.resolve()
  assert.deepEqual(asked.sort(), ['axis', 'boards', 'nest'])
  assert.deepEqual(Object.keys(KIT_CHUNKS).sort(), ['axis', 'nest'], 'every kit kitsFor loads is warmed')
  // a failing chunk is left for kitsFor to try again (no unhandled rejection)
  assert.equal(warmCourseKits({ steps: [{ boards: ['x'] }] }, { boards: () => Promise.reject(new Error('offline')) }), true)
})

test('every weight of the slate\'s faces is asked for at once, only for faces the page declares', async () => {
  const loads = []
  const doc = { fonts: { load: async (font) => { loads.push(font) }, forEach: (fn) => ['Inter', 'Space Grotesk', 'IBM Plex Mono'].forEach((family) => fn({ family })) } }
  const json = { nodes: [
    { options: { fontFamily: 'Inter' } }, { options: { fontFamily: '"Space Grotesk", sans-serif', fontWeight: 'bold' } },
    { options: { fontFamily: 'Inter', fontStyle: 'italic' } }, { options: { fontFamily: 'Comic Sans' } },
  ] }
  const asked = warmSlateFaces(json, { doc })
  assert.deepEqual(asked.sort(), [
    '16px "Inter"', '600 16px "Inter"', 'bold 16px "Inter"',
    '16px "Space Grotesk"', '600 16px "Space Grotesk"', 'bold 16px "Space Grotesk"',
    'italic 16px "Inter"', 'italic 600 16px "Inter"', 'italic bold 16px "Inter"',
  ].sort())
  for (let i = 0; i < 5; i += 1) await Promise.resolve()
  assert.equal(loads.length, asked.length, 'asked without waiting')
  // the presenter's own wait asks for a subset of these
  const declared = new Set(['inter', 'space grotesk', 'ibm plex mono'])
  for (const font of slateFaces(json, declared)) assert.ok(asked.includes(font), font)
  assert.deepEqual(warmSlateFaces(json, { doc: {} }), [], 'no font loading API: nothing')
})
