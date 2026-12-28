// My slates and Team slates in a real browser: the tags over the list, what is chosen in the address, selecting, and For
// you as one line, for a person with 400 slates of every kind, one with none and one with one. No app is needed: the page
// (fixtures/slates-page) is the app's own DisplaySlates with a stand-in for Meteor (as project-phone.spec.mjs has it); what
// the server lists and counts is held by slate-kinds.test.mjs.
//   npx playwright test -c scripts/playwright.config.mjs slates-list.spec.mjs
// SLATES_PAGE_BROWSER=webkit runs it in WebKit; SLATES_PAGE_SHOTS=<folder> keeps pictures.
// Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or SLATEBOXJS_ROOT) or this repo's.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

test.use({ browserName: process.env.SLATES_PAGE_BROWSER || 'chromium' })

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = resolve(HERE, '../web/app')
const PAGE = join(HERE, 'fixtures/slates-page')
const ORIGIN = 'http://slates-page.test'
const SHOTS = process.env.SLATES_PAGE_SHOTS || ''

let out = null
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('slates-list.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'slates-page-'))
  const stubs = join(PAGE, 'stubs.js')
  await build({
    entryPoints: [join(PAGE, 'page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: stubs }))
      b.onResolve({ filter: /\/SnapSlate$/ }, () => ({ path: join(HERE, 'fixtures/project-page/snap.jsx') }))
      b.onResolve({ filter: /^stylis\/dist\/umd/ }, () => ({ path: join(APP, 'node_modules/stylis/dist/umd/stylis.js') }))
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
      b.onResolve({ filter: /^@app\// }, (one) => b.resolve(`./${one.path.slice(5)}`, { resolveDir: APP, kind: one.kind }))
      b.onResolve({ filter: /^\/imports\// }, (one) => b.resolve(`.${one.path}`, { resolveDir: APP, kind: one.kind }))
    } }],
  })
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
})
test.afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

// ---------- the people ----------

const board = { model: { kind: 'workshop', workshop: { lanes: [], cards: [] } } }
const NAMES = ['Spring campaign', 'Checkout flow', 'Team retro', 'Biology 1: cells', 'Launch plan', 'Org chart', 'Payments service', 'Welcome flyer', 'Risk map', 'Quarterly review', 'Onboarding steps', 'Site map']
const KINDS = [ // of every hundred
  [22, () => ({ nodes: [{ options: { page: { name: 'Front' } } }] })], [16, () => ({ presented: true })], [14, () => ({ creative: board })], [6, () => ({ libraryOrigin: { kind: 'course' } })],
  [8, () => ({ options: { infographic: { v: 2 } } })], [7, () => ({ importedFrom: { format: 'draw.io' } })], [5, () => ({ nodes: [{ options: { solidDepth: 30 } }] })],
  [6, () => ({ recipe: 'github-architecture' })], [2, () => ({ recipe: 'slack-digest', creative: board })], [14, () => ({})],
]
const slateOf = (i, over = {}, userId = 'me') => ({ shareId: `s${i}`, userId, lastSaved: '2026-12-20T10:00:00.000Z', author: userId === 'me' ? 'Sam Ortiz' : 'Ana Reyes', nodes: [], ...over,
  options: { id: `id${i}`, name: `${NAMES[i % NAMES.length]} ${i + 1}`, isPublic: i % 9 === 4, isUnlisted: i % 7 === 3 && i % 9 !== 4, isPrivate: i % 9 !== 4 && i % 7 !== 3, ...over.options } })
function many(count, userId) {
  const kinds = KINDS.flatMap(([n, make]) => Array.from({ length: n }, () => make))
  return Array.from({ length: count }, (_, i) => slateOf(i, kinds[(i * 37) % kinds.length](), userId))
}
const IDEAS = [['Monday sprint planning', 'You plan sprints every Monday.'], ['Morning bug triage', 'You triage the bug queue every morning.'], ['Design review page', 'Your team reviews screens each week.']]
  .map(([title, why], i) => ({ id: `i${i}`, kind: 'component', title, why, brief: why, tools: [] }))
const busy = (over = {}) => ({ slates: [...many(400), ...many(30, 'ana').map((s) => ({ ...s, shareId: `t${s.shareId}`, options: { ...s.options, id: `t${s.options.id}` } }))], folders: [], forYou: { ideas: IDEAS, stale: true }, ...over })

let broken = []
test.beforeEach(() => { broken = [] })
test.afterEach(() => { expect(broken, 'errors on the page').toEqual([]) })

const TYPES = { css: 'text/css', js: 'text/javascript', woff2: 'font/woff2' }
async function open(browser, width, world, { at = '/', touch = false, wait = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, hasTouch: touch, ...(touch && { isMobile: true }) })
  const page = await context.newPage()
  page.on('pageerror', (error) => broken.push(error.message))
  await page.addInitScript((one) => { window.world = one }, world)
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url())
    if (!/\.\w+$/.test(pathname)) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><meta charset="utf-8"><title>Slates</title><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/page.css"><div id="root"></div><script type="module" src="/page.js"></script></html>' })
    const file = pathname.startsWith('/fonts/') ? join(APP, 'public', pathname) : join(out, pathname)
    return existsSync(file) ? route.fulfill({ contentType: TYPES[pathname.split('.').pop()] || 'application/octet-stream', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`${ORIGIN}${at}`)
  if (wait) await settled(page)
  return page
}
async function settled(page) {
  await page.locator('[data-slates-header]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => !document.querySelector('.MuiSkeleton-root, [data-slate-tags="loading"], [data-for-you="loading"]'))
  await page.waitForTimeout(350)
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }) }
const tag = (page, id) => page.locator(`[data-slate-tag="${id}"]`)
const cards = (page) => page.locator('[data-slate-card]')
const nothingThere = (page) => page.locator('[role="status"]').filter({ has: page.locator('h2') })
const words = (page) => page.locator('[data-list-words] [role="status"]')
const asked = (page, method) => page.evaluate((one) => window.asked.filter(([name]) => name === one).map(([, input]) => input), method)
const top = async (page) => (await cards(page).first().boundingBox()).y
const wide = (page) => page.evaluate(() => { const main = document.querySelector('main'); const right = main.getBoundingClientRect().right - 20
  return [...main.querySelectorAll('*')].filter((el) => { const at = el.getBoundingClientRect(); return at.width && at.right > right && !el.closest('svg, [data-slate-tags-row]') }).map((el) => `${el.tagName} ${(el.textContent || '').slice(0, 30)}`) })

for (const width of [1440, 390]) {
  test(`${width}px: 400 slates of every kind; the slates come first, For you is one line, the tags say what there is`, async ({ browser }) => {
    const page = await open(browser, width, busy(), { touch: width < 600 })
    await shot(page, `all-${width}`)
    expect((await page.locator('[data-for-you="line"]').boundingBox()).height).toBeLessThanOrEqual(48)
    expect(await asked(page, 'personal.ideas.list'), 'nothing more is asked for a closed line').toEqual([])
    await expect(page.getByRole('button', { name: 'Get new ideas' })).toHaveCount(0)
    // (lead, 2026-12-28: a phone's first slate at 330 or higher, at 400 or higher with filters)
    expect(await top(page)).toBeLessThanOrEqual(330)
    await expect(page.locator('[data-for-you-toggle]')).toContainText('3 ideas for your work')
    if (width < 600) await expect(page.locator('[data-for-you-hint]')).toBeHidden()
    else await expect(page.locator('[data-for-you-hint]')).toHaveText(/Newer ones available/)
    await expect(words(page)).toHaveText('376 slates')
    await expect(tag(page, 'design')).toContainText('88')
    expect(await wide(page), 'past the right edge').toEqual([])
    // press: only these; again: not these; a third time: neither
    await tag(page, 'design').click(); await settled(page)
    await expect(words(page)).toHaveText('88 of 376 slates · Only designs')
    await tag(page, 'presentation').click(); await settled(page)
    await expect(words(page)).toHaveText('152 of 376 slates · Only designs or presentations')
    await tag(page, 'design').click(); await settled(page)
    await expect(words(page)).toHaveText('64 of 376 slates · Only presentations, not designs')
    await expect(tag(page, 'design'), 'what is pressed is whole in sight').toBeInViewport({ ratio: 0.99 })
    await shot(page, `chosen-${width}`)
    expect(await top(page)).toBeLessThanOrEqual(width < 600 ? 400 : 330)
    if (width < 600) await expect(page.locator('[data-slates-bar] .MuiPagination-root')).toHaveCount(0)
    expect(new URL(page.url()).search).toBe('?tags=presentation&not=design')
    expect(await wide(page), 'past the right edge').toEqual([])
    await page.getByRole('button', { name: 'Clear filters' }).click(); await settled(page)
    await expect(words(page)).toHaveText('376 slates')
    expect(new URL(page.url()).search).toBe('')
    // More has the rest, recipes by name
    await page.locator('[data-slate-tags-more]').click()
    await expect(tag(page, 'recipe:github-architecture')).toContainText('Living architecture: code')
    await shot(page, `more-${width}`)
    expect(await page.evaluate(() => [...document.querySelectorAll('main, main *')].filter((el) => el.scrollLeft && !el.closest('[data-slate-tags-row]')).length), 'nothing slid sideways').toBe(0)
    expect(await wide(page), 'past the right edge').toEqual([])
    // courses are kept out until they are asked for, and that tag has no "not"
    await tag(page, 'course').click(); await settled(page)
    await expect(words(page)).toHaveText('24 slates · Only courses')
    await tag(page, 'course').click(); await settled(page)
    await expect(words(page)).toHaveText('376 slates')
  })

  test(`${width}px: For you opens, is remembered, and closes again`, async ({ browser }) => {
    const page = await open(browser, width, busy(), { touch: width < 600 })
    const line = page.locator('[data-for-you-toggle]')
    await expect(line).toHaveAttribute('aria-expanded', 'false')
    await line.focus(); await page.keyboard.press('Enter')
    await expect(line).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('[data-idea]')).toHaveCount(3)
    await expect(page.getByRole('button', { name: 'Get new ideas' })).toBeVisible()
    await page.waitForTimeout(300)
    expect(await line.evaluate((el) => { const s = getComputedStyle(el); return [s.outlineStyle, s.borderTopLeftRadius, s.borderTopRightRadius] }), 'the frame follows the corners').toEqual(['solid', '11px', '11px'])
    await shot(page, `for-you-${width}`)
    expect(await wide(page), 'past the right edge').toEqual([])
    await page.reload(); await settled(page)
    await expect(page.locator('[data-idea]')).toHaveCount(3)
    await line.click()
    await expect(page.locator('[data-idea]')).toHaveCount(0)
    await page.reload(); await settled(page)
    await expect(line).toHaveAttribute('aria-expanded', 'false')
  })

  test(`${width}px: the start of a new account, and a list with nothing under the tags`, async ({ browser }) => {
    const none = await open(browser, width, { slates: [], folders: [], forYou: { empty: { code: 'nothing-known', message: 'Tell Slatebox about your work.' } } }, { touch: width < 600 })
    await expect(none.getByText('No slates yet')).toBeVisible()
    await expect(none.locator('[data-slate-tag]')).toHaveCount(0)
    await expect(none.locator('[data-slates-bar]')).toHaveCount(0)
    await shot(none, `none-${width}`)
    const one = await open(browser, width, { slates: [slateOf(0)], folders: [], forYou: {} }, { touch: width < 600 })
    await expect(cards(one)).toHaveCount(1)
    await expect(one.locator('[data-slate-tag]')).toHaveCount(0)
    await shot(one, `one-${width}`)
    const courses = await open(browser, width, { slates: Array.from({ length: 5 }, (_, i) => slateOf(i, { libraryOrigin: { kind: 'course' } })), folders: [], forYou: {} }, { touch: width < 600 })
    await expect(courses.getByText('Your 5 course slates are under Courses, above.')).toBeVisible()
    await tag(courses, 'course').click(); await settled(courses)
    await expect(cards(courses)).toHaveCount(5)
    const empty = await open(browser, width, busy(), { at: '/?tags=infographic&not=infographic,private,public,unlisted', touch: width < 600 })
    await expect(empty.getByText('No slates match these tags')).toBeVisible()
    await shot(empty, `nothing-${width}`)
    await nothingThere(empty).getByRole('button', { name: 'Clear filters' }).click(); await settled(empty)
    await expect(words(empty)).toHaveText('376 slates')
  })
}

test('390px: one filter and Clear filters stand on one line; the pages are under the slates, and a page starts at its first slate', async ({ browser }) => {
  const page = await open(browser, 390, busy(), { touch: true })
  await tag(page, 'design').click(); await settled(page)
  const middle = async (locator) => { const at = await locator.boundingBox(); return at.y + at.height / 2 }
  expect(Math.abs(await middle(words(page)) - await middle(page.getByRole('button', { name: 'Clear filters' })))).toBeLessThan(4)
  expect(await top(page)).toBeLessThanOrEqual(400)
  await shot(page, 'one-filter-390')
  const pager = page.locator('[data-project-pager]')
  await pager.scrollIntoViewIfNeeded()
  await shot(page, 'pages-390')
  expect(await wide(page), 'past the right edge').toEqual([])
  const first = await cards(page).first().getAttribute('data-slate-card')
  await pager.getByRole('button', { name: 'Go to page 2' }).click(); await settled(page)
  expect(new URL(page.url()).search).toBe('?tags=design&page=2')
  expect(await cards(page).first().getAttribute('data-slate-card')).not.toBe(first)
  await expect(cards(page).first()).toBeInViewport()
  // a tag chosen by the address is in sight in the row, wherever it stands
  await page.goto(`${ORIGIN}/?tags=public`); await settled(page)
  await expect(tag(page, 'public')).toBeInViewport({ ratio: 0.9 })
})

test('the address keeps the choice: Back, Forward, a reload, words and pages', async ({ browser }) => {
  const page = await open(browser, 1440, busy())
  await tag(page, 'design').click(); await settled(page)
  await page.getByRole('button', { name: 'Go to page 2' }).click(); await settled(page)
  expect(new URL(page.url()).search).toBe('?tags=design&page=2')
  const second = await cards(page).first().getAttribute('data-slate-card')
  await page.reload(); await settled(page)
  expect(await cards(page).first().getAttribute('data-slate-card')).toBe(second)
  // words with the tags; the first page again
  await page.locator('#search-text').fill('retro'); await page.keyboard.press('Enter'); await settled(page)
  expect(new URL(page.url()).search).toBe('?tags=design&q=retro')
  await expect(words(page)).toHaveText(/^\d+ of 376 slates · Only designs · matching “retro”$/)
  await page.goBack(); await settled(page)
  await expect(page.locator('#search-text')).toHaveValue('')
  expect(await cards(page).first().getAttribute('data-slate-card')).toBe(second)
  await page.goBack(); await page.goBack(); await settled(page)
  await expect(words(page)).toHaveText('376 slates')
  // a card's own tag does the same
  await page.locator('[data-card-tag="design"]').first().click(); await settled(page)
  expect(new URL(page.url()).search).toBe('?tags=design')
  // an address with a page that is not there goes to the last there is
  await page.goto(`${ORIGIN}/?tags=design&page=40`); await settled(page)
  await expect(cards(page)).toHaveCount(4)
  expect(new URL(page.url()).search).toBe('?tags=design&page=8')
})

test('words that match nothing under the chosen tags say so, and one press searches all slates', async ({ browser }) => {
  for (const width of [1440, 390]) {
    const slates = Array.from({ length: 10 }, (_, i) => (i < 6 ? slateOf(i, { nodes: [{ options: { page: { name: 'Front' } } }], options: { name: `Menu ${i + 1}` } }) : slateOf(i, { creative: board, options: { name: `Retro ${i - 5}` } })))
    const page = await open(browser, width, { slates, folders: [], forYou: {} }, { at: '/?tags=design&q=retro', touch: width < 600 })
    await expect(page.getByText('No slates match “retro” with these tags')).toBeVisible()
    await expect(page.getByText('Only designs: the others were not searched.')).toBeVisible()
    await shot(page, `words-and-tag-${width}`)
    expect(await wide(page), 'past the right edge').toEqual([])
    await page.getByRole('button', { name: 'Search all slates' }).click(); await settled(page)
    expect(new URL(page.url()).search).toBe('?q=retro')
    await expect(cards(page)).toHaveCount(4)
  }
})

test('by keyboard, whoever clears the filters goes on at the tags', async ({ browser }) => {
  const page = await open(browser, 1440, busy(), { at: '/?tags=design' })
  await page.locator('[data-clear-filters]').focus(); await page.keyboard.press('Enter'); await settled(page)
  await expect(page.locator('[data-slate-tag]').first()).toBeFocused()
  await page.goto(`${ORIGIN}/?tags=design&q=nothing+is+called+this`); await settled(page)
  await nothingThere(page).getByRole('button', { name: 'Clear filters' }).focus(); await page.keyboard.press('Enter'); await settled(page)
  await expect(page.locator('[data-slate-tag]').first()).toBeFocused()
})

test('390px: every tag, over the list and on a card, is 44 px to a finger, and a card is as high as it was', async ({ browser }) => {
  const page = await open(browser, 390, busy(), { touch: true })
  await page.locator('[data-card-tag]').first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // what is hit 21 px above and below the middle of each
  const missed = (selector) => page.locator(selector).evaluateAll((all) => all.filter((el) => { const at = el.getBoundingClientRect(); return at.left >= 0 && at.right <= innerWidth && at.top > 80 && at.bottom < innerHeight - 40 })
    .flatMap((el) => { const at = el.getBoundingClientRect(); return [-21, 21].filter((far) => !el.contains(document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2 + far))).map((far) => `${el.textContent} ${far}`) }))
  expect(await page.locator('[data-card-tag]').count()).toBeGreaterThan(4)
  expect(await missed('[data-card-tag]')).toEqual([])
  const drawn = await page.locator('[data-card-tag]').first().boundingBox()
  expect(drawn.height).toBe(24)
  expect(await page.locator('[data-slate-tag]').first().evaluate((el) => { el.scrollIntoView({ block: 'center' }); const at = el.getBoundingClientRect(); return [-21, 21].map((far) => el.contains(document.elementFromPoint(at.left + 30, at.top + at.height / 2 + far))) })).toEqual([true, true])
})

test('Select all takes the page of the filtered list; another choice lets go of it; Delete takes only those', async ({ browser }) => {
  const page = await open(browser, 1440, busy())
  await page.locator('[data-select-all]').check()
  await expect(page.locator('[data-slates-bar]')).toContainText('12 selected')
  await shot(page, 'selected-1440')
  await tag(page, 'board').click(); await settled(page)
  await expect(page.locator('[data-slates-bar]')).toContainText('Select all')
  await expect(page.locator('[data-slates-bar]')).not.toContainText('selected')
  const shown = await cards(page).evaluateAll((all) => all.map((card) => card.dataset.slateCard))
  await page.locator('[data-select-all]').check()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.locator('#btnyes, #btnok, #btnOK').first().click()
  await expect.poll(async () => (await asked(page, 'slates.remove')).length).toBe(1)
  expect((await asked(page, 'slates.remove'))[0].slateIds.sort()).toEqual(shown.map((id) => `id${id.slice(1)}`).sort())
})

for (const width of [1440, 390]) {
  test(`${width}px: nothing moves while the page loads, once it has been open here`, async ({ browser }) => {
    const world = busy({ late: { 'slates.open': 150, 'slates.kinds': 600, 'personal.ideas.line': 900 } })
    const page = await open(browser, width, world, { touch: width < 600 })
    const at = await top(page)
    await page.reload()
    const seen = []
    for (let i = 0; i < 30; i += 1) {
      const y = await page.evaluate(() => document.querySelector('[data-slate-card], .MuiSkeleton-root')?.getBoundingClientRect().y ?? null)
      if (y !== null && !seen.length) await shot(page, `loading-${width}`)
      if (y !== null) seen.push(Math.round(y))
      await page.waitForTimeout(50)
    }
    expect([...new Set(seen)], 'where the first card stood').toEqual([Math.round(at)])
  })
}

test('Team slates: the same tags, no selecting', async ({ browser }) => {
  const page = await open(browser, 1440, busy(), { at: '/team' })
  await shot(page, 'team-1440')
  await expect(page.locator('[data-select-all]')).toHaveCount(0)
  await expect(page.locator('[data-for-you]')).toHaveCount(0)
  const all = await words(page).textContent()
  await tag(page, 'design').click(); await settled(page)
  await expect(words(page)).toHaveText(new RegExp(`of ${all} · Only designs$`))
})

test('dark, chosen', async ({ browser }) => {
  const page = await open(browser, 1440, busy({ mode: 'dark' }), { at: '/?tags=design&not=3d' })
  await expect(tag(page, 'design')).toHaveAttribute('aria-label', 'Designs, 88 slates. Showing only these. Press to leave them out.')
  await expect(tag(page, '3d')).toHaveAttribute('aria-label', '3D, 20 slates. Left out. Press to clear.')
  await shot(page, 'dark-1440')
})
