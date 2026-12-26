// The line over a slate opened from a course (its title, "Step 7 of 8", Back, Next, Leave), in a real browser: on a phone
// a long title was cut at both ends ("omware tabl") and Back ran into Next. Now the title gives way first and ends in "…",
// the buttons keep their whole words, and where one line has no room Back and Next go under the title together, the X stays at
// the top right, and the exercise's strip moves down with it.
// No app is needed: the page (fixtures/course-line-page) is the app's own component, bundled here with a stand-in for Meteor.
//   npx playwright test -c scripts/playwright.config.mjs learn-course-line.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps pictures. Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or
// SLATEBOXJS_ROOT) or this repo's.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = resolve(HERE, '../web/app')
const PAGE = join(HERE, 'fixtures/course-line-page')
const ORIGIN = 'http://course-line.test'
const SHOTS = process.env.SLATEBOX_SHOTS || ''

let out = null
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('learn-course-line.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'course-line-'))
  await build({
    entryPoints: [join(PAGE, 'page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: join(HERE, 'fixtures/project-page/stubs.js') }))
      b.onResolve({ filter: /^stylis\/dist\/umd/ }, () => ({ path: join(APP, 'node_modules/stylis/dist/umd/stylis.js') }))
      // one React for the page and the fixture: the app's
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
      b.onResolve({ filter: /^@app\// }, (one) => b.resolve(`./${one.path.slice(5)}`, { resolveDir: APP, kind: one.kind }))
      b.onResolve({ filter: /^\/imports\// }, (one) => b.resolve(`.${one.path}`, { resolveDir: APP, kind: one.kind }))
    } }],
  })
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
})
test.afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

const LONG = 'Tabletop: ransomware on a Monday morning, for the whole incident team'
const TYPES = { css: 'text/css', js: 'text/javascript', woff2: 'font/woff2' }
/** The line at step 7 of 8, a group exercise already done, as the server answers for it. `text`: the reader's text size. */
async function open(browser, { width, text = 100, title = LONG, mayEdit = false }) {
  const context = await browser.newContext({ viewport: { width, height: 844 } })
  const page = await context.newPage()
  const broken = []
  page.on('pageerror', (error) => broken.push(error.message))
  const path = Array.from({ length: 8 }, (_, i) => ({ stepId: `s${i}`, kind: i === 6 ? 'exercise' : 'read', shareId: i === 6 ? 'here' : `slate${i}`, title: `Part ${i + 1}` }))
  await page.addInitScript((one) => { window.world = one }, { mayEdit, folders: [], slates: [], answers: {
    'learn.progress': { course: { projectId: 'course', title, canEdit: true, path }, progress: { steps: [{ stepId: 's6', done: true }] } },
    'learn.markSeen': { progress: { steps: [{ stepId: 's6', done: true }] } },
    'learn.exercise.get': { session: null },
  } })
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url())
    if (!/\.\w+$/.test(pathname)) return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en" style="font-size:${text}%"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fonts/fonts.css"><body style="margin:0"><div id="root"></div><script type="module" src="/page.js"></script></html>` })
    const file = pathname.startsWith('/fonts/') ? join(APP, 'public', pathname) : join(out, pathname)
    return existsSync(file) ? route.fulfill({ contentType: TYPES[pathname.split('.').pop()] || 'application/octet-stream', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`${ORIGIN}/canvas/here?learn=course`)
  await page.locator('[data-learn-next]').waitFor()
  await page.locator('[data-exercise-bar]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(200)
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `line-${width}-${text}${title === LONG ? '' : '-short'}${mayEdit ? '-edit' : ''}.png`), clip: { x: 0, y: 0, width, height: 420 } })
  expect(broken, 'errors on the page').toEqual([])
  return page
}

/** What a reader sees of the line: where each part's words and box are, and which part a press on its middle reaches. */
const seen = (page) => page.evaluate(() => {
  const box = (r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height })
  const bar = document.querySelector('[data-learn-bar]')
  const named = { title: '[title="The course path"]', place: '[data-learn-place]', back: '[data-learn-back]', next: '[data-learn-next]', edit: '[data-learn-edit]', leave: '[aria-label="Leave the course"]' }
  const parts = {}
  for (const [name, at] of Object.entries(named)) {
    const el = bar.querySelector(at)
    if (!el) continue
    const words = document.createRange(); words.selectNodeContents(el)
    const own = box(el.getBoundingClientRect()), hit = document.elementFromPoint((own.left + own.right) / 2, (own.top + own.bottom) / 2)
    // the words' own start: the first letter, wherever its box begins
    const first = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()
    let start = null, dots = false
    if (first) { const one = document.createRange(); one.setStart(first, 0); one.setEnd(first, 1); start = one.getBoundingClientRect().left; const s = getComputedStyle(first.parentElement); dots = s.textOverflow === 'ellipsis' && s.overflowX === 'hidden' && s.display !== 'inline-flex' && s.display !== 'flex' }
    parts[name] = { ...own, start, dots, cut: [el, ...el.querySelectorAll('*')].some((one) => getComputedStyle(one).overflowX === 'hidden' && getComputedStyle(one).position !== 'absolute' && one.scrollWidth > one.clientWidth + 1), pressed: el.contains(hit) }
  }
  return { bar: box(bar.getBoundingClientRect()), strip: box(document.querySelector('[data-exercise-bar]').getBoundingClientRect()), parts, wide: document.documentElement.scrollWidth, said: bar.textContent, done: Boolean(bar.querySelector('[data-learn-place] [aria-label="Done"]')) }
})
const over = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5

function readable({ bar, strip, parts, wide, said, done }, width) {
  expect(bar.left >= 0 && bar.right <= width && wide <= width, `the line stays on the screen: ${bar.left} to ${bar.right} of ${width}`).toBe(true)
  for (const [name, part] of Object.entries(parts)) {
    expect(part.left >= bar.left && part.right <= bar.right + 0.5 && part.top >= bar.top && part.bottom <= bar.bottom + 0.5, `${name} is inside the line`).toBe(true)
    expect(part.pressed, `a press on ${name} reaches it`).toBe(true)
    if (name !== 'title') expect(part.cut, `${name} is whole`).toBe(false)
    if (part.start !== null) expect(part.start, `${name} begins with its first letter`).toBeGreaterThanOrEqual(part.left - 0.5)
    for (const [other, two] of Object.entries(parts)) if (other !== name) expect(over(part, two), `${name} lies over ${other}`).toBe(false)
  }
  if (parts.title.cut) expect(parts.title.dots, 'a cut title ends in "…"').toBe(true)
  expect(parts.title.right - parts.title.left, 'enough of the title to know it by').toBeGreaterThanOrEqual(64)
  // the X is at the top right, beside the title, and Back and Next stand together
  expect(Math.abs((parts.leave.top + parts.leave.bottom) / 2 - (parts.title.top + Math.min(parts.title.height, 40) / 2)), 'the X is beside the title').toBeLessThanOrEqual(10)
  expect(bar.right - parts.leave.right, 'the X is at the right edge').toBeLessThanOrEqual(8)
  expect(Math.abs(parts.back.top - parts.next.top), 'Back and Next on one line').toBeLessThanOrEqual(1)
  expect(strip.top - bar.bottom, 'the strip under the line keeps its distance').toBeGreaterThanOrEqual(6)
  expect(done, 'the check mark of a step that is done').toBe(true)
  expect(said, 'a screen reader hears the kind of step').toContain('Group exercise')
}

for (const width of [320, 390]) for (const text of [100, 200]) for (const mayEdit of [false, true]) {
  test(`${width}px, text at ${text} %${mayEdit ? ', with Edit slate' : ''}: a long title gives way, Back and Next are whole`, async ({ browser }) => {
    const page = await open(browser, { width, text, mayEdit })
    const now = await seen(page)
    readable(now, width)
    expect(Object.keys(now.parts)).toEqual(['title', 'place', 'back', 'next', ...(mayEdit ? ['edit'] : []), 'leave'])
    if (width === 390 && text === 100 && !mayEdit) expect(now.bar.height, 'one line on a phone').toBeLessThanOrEqual(32)
  })
}

test('a short title stands whole on a phone', async ({ browser }) => {
  const now = await seen(await open(browser, { width: 390, title: 'First aid' }))
  readable(now, 390)
  expect(now.parts.title.cut).toBe(false)
})

test('on a wide screen the line is one line, 32 px high, and the strip 8 px under it', async ({ browser }) => {
  const now = await seen(await open(browser, { width: 1280, title: 'Ransomware tabletop', mayEdit: true }))
  readable(now, 1280)
  expect([now.bar.height, now.strip.top - now.bar.bottom]).toEqual([32, 8])
  expect(now.parts.title.cut).toBe(false)
  expect(now.parts.title.right, 'the title first, then the step').toBeLessThanOrEqual(now.parts.place.left)
})
