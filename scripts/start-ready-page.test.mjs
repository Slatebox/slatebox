// "What should we make?" with the finished ones of the library beside it, drawn with the app's own JSX under jsdom over stand-in
// reads: when it asks, what stands there, where each goes, and that nothing shows for a library with none or a failed read.
// The page itself in a browser: make-door.spec.mjs. Run: node --test scripts/start-ready-page.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { none } from './dom-assert.mjs'
import { pathToFileURL } from 'node:url'

const STUB = 'start-ready-stub:'
const STUBS = {
  '../../../api/client/library': 'export default { list: (input) => globalThis.__reads.ask("library", input), get: () => new Promise(() => {}) }',
  '../../../api/client/courses': 'export default { catalog: (input) => globalThis.__reads.ask("courses", input) }',
  '../../common/EnterpriseSlot': 'export default function EnterpriseSlot() { return null }',
  './ReadyDesign': 'export default function ReadyDesign() { return null }',
  '../library/gallery/LibraryStill': 'export default function LibraryStill() { return null }',
  '../learn/coursePage/CourseHeroArt': 'export default function CourseHeroArt() { return null }',
}
registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(STUBS, specifier) && /\/imports\/ui\/components\/make\//.test(String(context.parentURL || ''))) return { url: STUB + encodeURIComponent(specifier), shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith(STUB)) return { format: 'module', source: STUBS[decodeURIComponent(url.slice(STUB.length))], shortCircuit: true }
    return next(url, context)
  },
})

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/new', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'localStorage', 'sessionStorage']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
const settings = { public: { design: { on: true }, infographics: { on: true }, startGoals: { infographic: true } } }
globalThis.__paySheetTest = { settings, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { act } = React, h = React.createElement
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const { ThemeProvider, createTheme } = await import('app:@mui/material/styles')
globalThis.Meteor = { ...(globalThis.Meteor ?? {}), settings }
const theme = createTheme()

const kinds = { infographic: ['rag', 'RAG vs fine-tuning'], presentation: ['zero', 'Zero trust, explained'], slate: ['bunday', 'Bunday'], component: ['spectrum', 'Spectrum'] }
const item = (kind) => ({ id: kinds[kind][0], slug: kinds[kind][0], title: kinds[kind][1], summary: 'What it holds.', kind, indexed: true, origin: 'builtin', ...(kind === 'component' && { category: 'learn' }) })
const course = { id: 'c', slug: 'security', title: 'Security awareness basics', summary: '', minutes: 50, badge: { name: 'It' }, palette: null, quickRunUrl: 'https://x.test/library/security/play?run=quick', indexable: true }
const full = (from, input) => Promise.resolve(from === 'courses' ? { courses: [course] } : { items: [{ ...item(input.kind), ...(input.format === 'board' && { slug: 'okrs', id: 'okrs', title: 'OKR health check', category: 'track', tags: ['okr', 'goals'] }) }] })

const clock = Date.now
let later = 0
/** The page as somebody opens it a while after the last one (what was read is kept for minutes only). */
async function draw(answer, props = {}) {
  const asked = []
  globalThis.__reads = { ask: (from, input) => { asked.push({ from, ...input }); return answer(from, input) } }
  later += 60 * 60 * 1000
  Date.now = () => clock() + later
  const { default: DoorPage } = await import('../web/app/imports/ui/components/make/DoorPage.jsx')
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host), page = { host, asked }
  const does = { say() {}, board() {}, hand() {}, empty() {}, design() {} }
  function Page() {
    const [text, setText] = React.useState('')
    page.type = (words) => act(async () => { setText(words) })
    return h(DoorPage, { search: '', text, setText, act: does, live: {}, returning: false, member: false, mine: null, top: null, ...props })
  }
  // the page has drawn when this says so, not when a timer of a busy machine does: until then no frame comes, and what waits for none has its time
  const frames = new Map(), { requestAnimationFrame: next, cancelAnimationFrame: drop } = globalThis
  let frame = 0
  globalThis.requestAnimationFrame = (then) => { frame -= 1; frames.set(frame, then); return frame }
  globalThis.cancelAnimationFrame = (id) => (id < 0 ? frames.delete(id) : drop(id))
  await act(async () => { root.render(h(ThemeProvider, { theme }, h(MemoryRouter, { initialEntries: ['/new'] }, h(Page)))) })
  await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
  page.first = asked.length
  globalThis.requestAnimationFrame = next
  await act(async () => { for (const [id, then] of [...frames]) if (frames.delete(id)) then(performance.now()) })
  page.until = async (yes, what) => { for (let i = 0; i < 100; i += 1) { if (yes()) return; await act(async () => { await new Promise((r) => setTimeout(r, 30)) }) } assert.fail(what) }
  page.rest = () => act(async () => { await new Promise((r) => setTimeout(r, 400)) })
  page.links = (selector) => [...host.querySelectorAll(selector)].map((el) => el.getAttribute('href'))
  page.press = (selector) => act(async () => { host.querySelector(selector).click() })
  page.done = async () => { await act(async () => root.unmount()); host.remove(); Date.now = clock }
  return page
}
const has = (page, selector) => () => Boolean(page.host.querySelector(selector))

test('one of each stands under the first choices, read after the page has drawn, and each goes where the library sends it', async () => {
  const page = await draw(full)
  assert.equal(page.first, 0, 'nothing is read before the page has drawn')
  assert.deepEqual([...page.host.querySelectorAll('[data-make-group]')].map((el) => el.textContent), ['All', 'Boards', 'Infographics', 'Presentations', 'Designs', 'Courses'])
  await page.until(() => page.host.querySelectorAll('[data-ready-row] [data-ready]').length === 3, 'the row')
  assert.deepEqual(page.links('[data-ready-row] [data-ready]'), ['/library/security/play?run=quick', '/library/rag', '/library/zero'])
  assert.equal(page.asked.length, 5, 'one read for each list and two for the boards, each once')
  none(page.host.querySelector('[data-quick-runs]'), 'the course stands there once')
  none(page.host.querySelector('[data-ready-row] img'), 'no share picture is fetched for a thumbnail')
  none(page.host.querySelector('[data-make-everything]'), 'the filters and All boards already say it')
  // one board of each group beside them, and the way to all, with their number as the library has them
  assert.deepEqual(page.links('[data-board-strip] a[data-board]'), ['/library/okrs?copy=1', '/library/spectrum?copy=1'])
  assert.equal(page.host.querySelector('[data-boards-all]').textContent, 'All 11 boards')
  await page.press('[data-boards-all]')
  await page.until(() => page.host.querySelectorAll('[data-ready-group="boards"] [data-board]').length === 11, 'as many as the button said')
  assert.equal(page.asked.length, 5, 'and nothing is read again')
  await page.done()
})

test('under a filter: one to make, then the finished ones to take or copy, and all of them in the library', async () => {
  const page = await draw(full)
  for (const [group, slug, goes, all, tiles] of [
    ['courses', 'security', '/library/security/play?run=quick', '/library?kind=course', 1], ['infographics', 'rag', '/library/rag?copy=1', '/library?format=infographic', 1],
    ['presentations', 'zero', '/library/zero?copy=1', '/library?kind=presentation', 1], ['designs', 'bunday', '/library/bunday?copy=1', '/library?kind=slate&category=make', 12],
  ]) {
    await page.press(`[data-make-group="${group}"]`)
    const here = `[data-ready-group="${group}"]`
    await page.until(has(page, `${here} [data-ready]`), group)
    assert.equal(page.host.querySelectorAll('[data-make-tiles] [data-make]').length, tiles)
    assert.deepEqual([page.links(`${here} [data-ready-open]`), page.links(`${here} [data-ready-act]`), page.links(`${here} [data-ready-all]`)], [[`/library/${slug}`], [goes], [all]])
    const section = page.host.querySelector(here), title = section.querySelector('h3').textContent
    assert.ok(document.getElementById(section.getAttribute('aria-labelledby')).textContent)
    assert.ok(section.querySelector('[data-ready-act]').getAttribute('aria-label').endsWith(`: ${title}`), 'its button is named for the one it opens')
    none(section.querySelector('a a'))
  }
  await page.done()
})

test('under Boards all of them stand in their groups, the words in the box narrow them, and one press makes or copies one', async () => {
  const made = [], page = await draw(full, { act: { say: (...a) => made.push(['say', ...a]), board: ({ id }) => made.push(['board', id]), hand: ({ make }) => made.push(['hand', make]), empty() {}, design() {} }, search: '?group=boards' })
  const names = () => [...page.host.querySelectorAll('[data-board]')].map((el) => el.getAttribute('aria-label').split('. ')[0]), said = () => page.host.querySelector('[data-boards-said]').textContent
  await page.until(has(page, 'a[data-board]'), 'the library')
  assert.deepEqual([...page.host.querySelectorAll('[data-make-tiles] [data-make]')].map((el) => el.dataset.make), ['flow', 'picture', 'empty'])
  assert.deepEqual([...page.host.querySelectorAll('[data-board-group] h3')].map((el) => el.textContent), ['Plan the work', 'Decide together', 'Run a meeting', 'Track how it goes', 'Teach and check'], 'a group with nothing is not there')
  assert.deepEqual([names().length, said()], [11, '11 boards'])
  assert.deepEqual(page.links('[data-ready-all]'), ['/library?kind=slate&format=board'])
  // every ready-made one shows its drawing at once, asked for as it comes near
  assert.deepEqual([...page.host.querySelectorAll('a[data-board] img')].map((el) => [el.getAttribute('src'), el.getAttribute('loading'), el.getAttribute('alt')]), [['/library/okrs-still.svg', 'lazy', ''], ['/library/spectrum-still.svg', 'lazy', '']])
  // Tab stops once in each group
  for (const group of page.host.querySelectorAll('[data-board-group]')) assert.equal(group.querySelectorAll('[data-board][tabindex="0"]').length, 1, group.dataset.boardGroup)
  const asked = page.asked.length
  await page.type('our okr goals')
  await page.until(() => names().length === 1, 'narrowed')
  assert.deepEqual([names(), said()], [['OKR health check'], '1 of 11 boards'])
  await page.type('zebra')
  await page.until(() => names().length === 11, 'all of them again')
  assert.equal(said(), 'None by that name. All 11 are here.')
  await page.type('our weekly board')
  await page.until(() => names().length === 1, 'one to make')
  assert.ok(page.host.querySelector('[data-board][data-make="week"][data-make-on]'), 'the one Enter makes')
  await page.press('[data-board][data-make="week"]')
  await page.type('')
  await page.until(() => names().length === 11, 'no words, all of them')
  for (const id of ['golive', 'decision']) await page.press(`[data-board][data-make="${id}"]`)
  assert.deepEqual(made, [['say', 'our weekly board', 'week'], ['board', 'golive'], ['hand', 'decision']])
  assert.equal(page.asked.length, asked, 'typing reads nothing')
  await page.done()
})

test('words that name a finished one show it in one line, and making it stays as it was', async () => {
  const page = await draw(full)
  await page.until(has(page, '[data-ready-row] [data-ready]'), 'the row')
  await page.type('an infographic about RAG')
  await page.until(has(page, '[data-ready-fit]'), 'the one that fits')
  assert.deepEqual(page.links('[data-ready-fit]'), ['/library/rag'])
  assert.ok(page.host.querySelector('[data-make="infographic"][data-make-on]'), 'an infographic is still what Enter makes')
  assert.equal(page.asked.length, 5, 'typing reads nothing')
  await page.type('a wedding invitation for Wren')
  await page.until(() => !page.host.querySelector('[data-ready-fit]'), 'nothing for an invitation')
  await page.done()
})

test('a link to a filter: its room is kept, and what stands under it comes once its finished ones are known', async () => {
  const under = (page) => getComputedStyle(page.host.querySelector('[data-under-ready]')).display
  for (const answer of [full, () => Promise.reject(new Error('no')), () => Promise.resolve({ items: [], courses: [] })]) {
    let go
    const open = new Promise((resolve) => { go = resolve })
    const page = await draw((from, input) => open.then(() => answer(from, input)), { search: '?group=infographics' })
    assert.equal(under(page), 'none', 'from the first paint')
    await page.until(() => page.asked.length, 'the read')
    assert.equal(under(page), 'none', 'while it is on its way')
    go()
    await page.until(() => under(page) !== 'none', 'it comes')
    assert.ok(page.host.querySelector('[data-under-ready] [data-start-picture]'))
    await page.done()
  }
  // a read that never answers holds it back for a moment only
  const page = await draw(() => new Promise(() => {}), { search: '?group=courses' })
  await act(async () => { await new Promise((r) => setTimeout(r, 3300)) })
  assert.notEqual(under(page), 'none')
  await page.done()
  const all = await draw(() => new Promise(() => {}))
  assert.notEqual(under(all), 'none', 'the first page holds nothing back')
  await all.done()
})

test('lists that come after the words were typed push nothing in above the choices', async () => {
  let go
  const open = new Promise((resolve) => { go = resolve }), page = await draw((from, input) => open.then(() => full(from, input)))
  await page.until(() => page.asked.length >= 3, 'the reads')
  await page.type('an infographic about RAG')
  await page.rest()
  go()
  await page.until(has(page, '[data-ready-row] [data-ready]'), 'the row')
  await page.rest()
  none(page.host.querySelector('[data-ready-fit]'))
  await page.type('an infographic about RAG and')
  await page.until(has(page, '[data-ready-fit]'), 'with the next word')
  await page.done()
})

test('a library that cannot be read, or holds nothing, leaves the page as it is: nothing to press, no empty box', async () => {
  for (const answer of [() => Promise.reject(new Error('no')), (from) => Promise.resolve(from === 'courses' ? { courses: [] } : { items: [] })]) {
    const page = await draw(answer)
    await page.until(() => page.asked.length >= 3, 'the reads')
    await page.rest()
    assert.equal(page.host.querySelectorAll('[data-make-tiles] [data-make]').length, 8)
    none(page.host.querySelector('[data-ready-row], [data-ready]'))
    assert.ok(page.host.querySelectorAll('[data-board-strip] button[data-board]').length >= 3, 'boards to make, none that stands above already')
    for (const group of ['courses', 'infographics', 'presentations', 'designs', 'boards']) {
      await page.press(`[data-make-group="${group}"]`)
      await page.rest()
      assert.ok(page.host.querySelector('[data-make-tiles] [data-make]'), 'making one is still there')
      if (group !== 'boards') none(page.host.querySelector('[data-ready-group]'), group)
      else assert.deepEqual([page.host.querySelectorAll('[data-board]').length, page.host.querySelectorAll('button[data-board]').length], [9, 9], 'those this page makes itself')
    }
    await page.done()
  }
})

test('a server without infographics shows no filter for them, and a link to it opens all', async () => {
  settings.public.infographics = { on: false }
  const page = await draw((from, input) => (input.kind === 'infographic' ? Promise.resolve({ items: [] }) : full(from, input)), { search: '?group=infographics' })
  await page.until(() => page.host.querySelectorAll('[data-ready-row] [data-ready]').length === 2, 'the row')
  none(page.host.querySelector('[data-make-group="infographics"], [data-make="infographic"]'))
  assert.equal(page.host.querySelector('[data-make-group="all"]').getAttribute('aria-pressed'), 'true')
  await page.done()
  settings.public.infographics = { on: true }
  const old = await draw(full, { search: '?group=talks' })
  assert.equal(old.host.querySelector('[data-make-group="presentations"]').getAttribute('aria-pressed'), 'true')
  await old.done()
})

test('an empty library gives the row its room back where that is below the window, and nothing in sight moves', async () => {
  const answer = (from) => Promise.resolve(from === 'courses' ? { courses: [] } : { items: [] }), at = win.HTMLElement.prototype.getBoundingClientRect
  try {
    for (const [top, kept] of [[2000, false], [300, true]]) {
      win.HTMLElement.prototype.getBoundingClientRect = () => ({ top, left: 0, width: 0, height: 0, bottom: top, right: 0 })
      // the lists are on their way until this says so, however busy the machine is
      let come
      const way = new Promise((then) => { come = then })
      const page = await draw((from) => way.then(() => answer(from))), room = () => page.host.querySelector('[data-ready-room]').dataset.readyRoom
      assert.equal(room(), 'kept', 'its room is kept as the page is drawn')
      await page.until(() => page.asked.length >= 3, 'the reads')
      await page.rest()
      assert.equal(room(), 'kept', 'its room is kept while the lists are on their way')
      await act(async () => { come(); await way })
      if (!kept) await page.until(() => room() === 'none', `at ${top}: given back`)
      await page.rest()
      assert.equal(room(), kept ? 'kept' : 'none', `at ${top}`)
      await page.done()
    }
  } finally { win.HTMLElement.prototype.getBoundingClientRect = at }
})

test('a link leaves the filter and the words behind for the way back, and Back opens on them', async () => {
  const left = [], page = await draw(full, { onLeave: (door) => left.push(door) })
  await page.press('[data-make-group="infographics"]')
  await page.until(has(page, '[data-ready-group="infographics"] [data-ready]'), 'the filter')
  await page.type('about RAG')
  await page.press('[data-ready-group="infographics"] [data-ready-open]')
  assert.deepEqual(left, [{ text: 'about RAG', group: 'infographics' }])
  await page.press('[data-make-group="boards"]')
  assert.equal(left.length, 1, 'only a link leaves')
  await page.done()
  const again = await draw(full, { back: left[0] })
  assert.equal(again.host.querySelector('[data-make-group="infographics"]').getAttribute('aria-pressed'), 'true')
  await again.done()
})

test('what a team shared is read again for the next person in this browser', async () => {
  const page = await draw(full)
  await page.until(has(page, '[data-ready-row] [data-ready]'), 'the row')
  const was = globalThis.__paySheetTest.userId
  try {
    globalThis.__paySheetTest.userId = () => 'somebody-else'
    await page.press('[data-make-group="infographics"]')
    await page.until(() => page.asked.length === 6, 'the read is made for them')
  } finally { globalThis.__paySheetTest.userId = was }
  await page.done()
})

test('a read that failed is asked again when its filter opens the next time, and one that was answered is not', async () => {
  let down = true
  const page = await draw((from, input) => (down && input.kind === 'presentation' ? Promise.reject(new Error('no')) : full(from, input)))
  await page.until(() => page.host.querySelectorAll('[data-ready-row] [data-ready]').length === 2, 'the row without it')
  down = false
  await page.press('[data-make-group="presentations"]')
  await page.until(has(page, '[data-ready-group="presentations"] [data-ready]'), 'asked again')
  await page.press('[data-make-group="infographics"]')
  await page.until(has(page, '[data-ready-group="infographics"] [data-ready]'), 'already here')
  assert.equal(page.asked.length, 6)
  await page.done()
})

test('an infographic\'s share picture is fetched when its card comes into sight, not before', async () => {
  const watched = []
  globalThis.IntersectionObserver = class { constructor(tell) { this.tell = tell; watched.push(this) } observe() {} disconnect() {} }
  try {
    const page = await draw(full, { search: '?group=infographics' }), picture = '[data-ready-group="infographics"] img[src$="/og.png"]'
    await page.until(() => watched.length === 1, 'the card watches for it')
    none(page.host.querySelector(picture))
    await act(async () => watched[0].tell([{ isIntersecting: true }]))
    assert.ok(page.host.querySelector(picture))
    await page.done()
  } finally { delete globalThis.IntersectionObserver }
})
