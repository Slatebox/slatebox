// A project's page on a narrow screen, in a real browser: at 390 and 320 the folder tree stood beside the slates and cut off
// the title, the buttons and the cards (2026-12-22). Under 900px one button names the folder and opens the tree over the
// page; from 900px up the tree is where it was, and the choice to show it is kept. No app is needed: the page
// (fixtures/project-page) is the app's own Project.jsx, bundled here with a stand-in for Meteor, and served to the browser alone.
//   npx playwright test -c scripts/playwright.config.mjs project-phone.spec.mjs
// PROJECT_PAGE_BROWSER=webkit runs it in WebKit; PROJECT_PAGE_SHOTS=<folder> keeps pictures.
// Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or SLATEBOXJS_ROOT) or this repo's.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

test.use({ browserName: process.env.PROJECT_PAGE_BROWSER || 'chromium' })

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = resolve(HERE, '../web/app')
const PAGE = join(HERE, 'fixtures/project-page')
const ORIGIN = 'http://project-page.test'
const SHOTS = process.env.PROJECT_PAGE_SHOTS || ''
const HEIGHTS = { 1440: 900, 820: 1124, 390: 788, 320: 640 }

let out = null
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('project-phone.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'project-page-'))
  const stubs = join(PAGE, 'stubs.js')
  await build({
    entryPoints: [join(PAGE, 'page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: stubs }))
      b.onResolve({ filter: /\/SnapSlate$/ }, () => ({ path: join(PAGE, 'snap.jsx') }))
      b.onResolve({ filter: /^stylis\/dist\/umd/ }, () => ({ path: join(APP, 'node_modules/stylis/dist/umd/stylis.js') }))
      // one React for the page and the fixture: the app's
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
      // through the app's package.json, which swaps in the browser's router
      b.onResolve({ filter: /^@app\// }, (one) => b.resolve(`./${one.path.slice(5)}`, { resolveDir: APP, kind: one.kind }))
      b.onResolve({ filter: /^\/imports\// }, (one) => b.resolve(`.${one.path}`, { resolveDir: APP, kind: one.kind }))
    } }],
  })
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
})
test.afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

const slate = (id, name, projectId = 'drive', userId = 'me') => ({ shareId: id, userId, projectId, lastSaved: '2026-12-20T10:00:00.000Z', author: 'Sam Ortiz', options: { id, name, isPublic: false, isUnlisted: false } })
const folder = (projectId, name, parentId = 'drive', depth = 1, counts = {}) => ({ projectId, parentId, name, depth, slateCount: 0, totalCount: 0, ...counts })
const small = (over = {}) => ({
  name: 'Biology 1 · P3 · Fall 2026', role: 'owner', recipes: true, course: null, view: null, learned: false,
  folders: [folder('labs', 'Labs', 'drive', 1, { slateCount: 1, totalCount: 1 }), folder('left', 'Left the class')],
  slates: [slate('a', 'Lab notes'), slate('b', 'Cell model'), slate('c', 'Osmosis lab', 'labs')], ...over,
})
const LONG = 'Quarterly planning for the northern region and every partner school'
const WORD = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'
// long names, and six folders one inside the other, each with a second folder beside it (so no two rows fold into one)
const deep = (over = {}) => {
  const folders = []
  for (let level = 1; level <= 6; level += 1) {
    const parent = level === 1 ? 'drive' : `d${level - 1}`
    folders.push(folder(`d${level}`, level % 2 ? `${LONG}, part ${level}` : `${WORD}${level}`, parent, level, { slateCount: 1, totalCount: 120 }), folder(`s${level}`, `Notes ${level}`, parent, level))
  }
  return small({ name: `${LONG} ${WORD}`, folders, slates: [slate('a', `${LONG}, first draft`), slate('b', WORD, 'drive', 'someone'), slate('c', 'Deepest', 'd6')], ...over })
}

let broken = []
test.beforeEach(() => { broken = [] })
test.afterEach(() => { expect(broken, 'errors on the page').toEqual([]) })

const TYPES = { css: 'text/css', js: 'text/javascript', woff2: 'font/woff2' }
async function open(browser, width, world, { at = '/projects/drive', touch = false, height = HEIGHTS[width] || 800 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, ...(touch && test.info().project.use.browserName !== 'firefox' && { isMobile: true }) })
  const page = await context.newPage()
  page.on('pageerror', (error) => broken.push(error.message))
  await page.addInitScript((one) => { window.world = one }, world)
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url())
    if (!/\.\w+$/.test(pathname)) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fonts/fonts.css"><body style="margin:0"><div id="root"></div><script type="module" src="/page.js"></script>' })
    const file = pathname.startsWith('/fonts/') ? join(APP, 'public', pathname) : join(out, pathname)
    return existsSync(file) ? route.fulfill({ contentType: TYPES[pathname.split('.').pop()] || 'application/octet-stream', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`${ORIGIN}${at}`)
  await page.locator('[data-project-header]').waitFor()
  await settled(page)
  return page
}
async function settled(page) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => !document.querySelector('.MuiSkeleton-root'))
  await page.waitForTimeout(350)
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }) }

/** What the page draws past its own edges: a scrolling column hides it from a check of the document's width. */
const cutOff = (page, inside = 'main') => page.evaluate((where) => {
  const root = document.querySelector(where)
  const box = root.getBoundingClientRect()
  const pad = where === 'main' ? 24 : 0
  const bad = []
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const style = getComputedStyle(el)
    // (the row of tags is the one part to swipe along, 2026-12-28; the arrow beside it shows them all at once)
    if (el.closest('[data-slate-tags-row]')) continue
    if (['auto', 'scroll'].includes(style.overflowX) && el.scrollWidth > el.clientWidth + 1) bad.push(`${el.tagName} ${el.className} scrolls sideways: ${el.scrollWidth} in ${el.clientWidth}`)
    if (el === root) continue
    const at = el.getBoundingClientRect()
    if (!at.width || !at.height || style.visibility === 'hidden' || el.closest('svg svg, [aria-hidden="true"] input')) continue
    // text that ends in "…" is cut by its own box, on purpose
    let own = el.parentElement
    let cut = false
    while (own && own !== root) { const s = getComputedStyle(own); if (s.textOverflow === 'ellipsis' && s.overflowX === 'hidden') { cut = true; break } own = own.parentElement }
    if (cut) continue
    if (at.right > box.right - pad + 1.5 || at.left < box.left + pad - 4) bad.push(`${el.tagName} ${String(el.className).slice(0, 60)} "${(el.textContent || '').slice(0, 30)}": ${Math.round(at.left)} to ${Math.round(at.right)} in ${Math.round(box.left)} to ${Math.round(box.right)}`)
  }
  return bad
}, inside)
const box = (page, selector) => page.locator(selector).first().boundingBox()
const button = (page) => page.locator('[data-project-folder-button]')
const panel = (page) => page.locator('[data-project-folder-panel]')
// a slate on its card, by the button that is its name (the picture of a slate with nothing on it says the name too: ListPicture)
const slateNamed = (page, name) => page.getByRole('button', { name, exact: true })
const asked = (page, method) => page.evaluate((one) => window.asked.filter(([name]) => name === one).map(([, input]) => input), method)

for (const width of [820, 390, 320]) {
  test(`${width}px: one button names the folder, and everything else has the full width`, async ({ browser }) => {
    const page = await open(browser, width, small())
    expect(await cutOff(page), 'cut off').toEqual([])
    await expect(page.locator('[data-project-tree]')).toHaveCount(0)
    await expect(page.getByRole('list', { name: 'Folders here' })).toHaveCount(0)
    await expect(button(page)).toHaveCount(1)
    await expect(button(page)).toHaveText('Folders: Whole project')
    await expect(page.getByText('Drag slates onto a folder')).toHaveCount(0)
    await expect(page.getByLabel('Show the folder tree')).toHaveCount(0)
    const room = width - (48 + 16)
    expect((await box(page, '[data-slates-scroll]')).width).toBeGreaterThanOrEqual(room - 1)
    expect((await box(page, '[data-project-header]')).width).toBeGreaterThanOrEqual(room - 16)
    await shot(page, `project-${width}`)
  })

  test(`${width}px: the folders open over the page, and close when one is chosen`, async ({ browser }) => {
    const page = await open(browser, width, small())
    await button(page).click()
    await expect(panel(page).getByRole('tree')).toBeVisible()
    await settled(page)
    await shot(page, `project-${width}-folders`)
    expect(await cutOff(page, '[data-project-folder-panel]'), 'cut off').toEqual([])
    expect((await panel(page).boundingBox()).width).toBeLessThanOrEqual(width - 48)
    await page.keyboard.press('Escape')
    await expect(panel(page)).toHaveCount(0)
    await expect(button(page)).toBeFocused()
    await button(page).click()
    await panel(page).getByText('Labs', { exact: true }).click()
    await expect(panel(page)).toHaveCount(0)
    await expect(page).toHaveURL(`${ORIGIN}/projects/drive/labs`)
    await expect(button(page)).toHaveText('Folders: Labs')
    await expect(slateNamed(page, 'Osmosis lab')).toBeVisible()
    await expect(page.getByText('In the folder')).toHaveCount(0)
    await settled(page)
    await shot(page, `project-${width}-in-a-folder`)
    expect(await cutOff(page), 'cut off').toEqual([])
    expect(await asked(page, 'projects.view.set'), 'the wide choice is left alone').toEqual([])
  })

  test(`${width}px: long names and deep folders`, async ({ browser }) => {
    const page = await open(browser, width, deep(), { at: '/projects/drive/d5' })
    await shot(page, `long-names-${width}`)
    expect(await cutOff(page), 'cut off').toEqual([])
    await button(page).click()
    await settled(page)
const here = panel(page).locator('[role="treeitem"][aria-selected="true"]')
    await expect(here).toBeInViewport()
    await expect(here).toBeFocused()
    await shot(page, `long-names-${width}-folders`)
    expect(await cutOff(page, '[data-project-folder-panel]'), 'cut off').toEqual([])
  })

  for (const view of ['list', 'large']) {
    test(`${width}px: the ${view} view keeps inside the page`, async ({ browser }) => {
      const page = await open(browser, width, deep({ view: { view, nested: true } }))
      await shot(page, `${view}-${width}`)
      expect(await cutOff(page), 'cut off').toEqual([])
    })
  }

  test(`${width}px: no folders, no folder button`, async ({ browser }) => {
    const page = await open(browser, width, small({ folders: [], slates: [slate('a', 'Lab notes')] }))
    await expect(button(page)).toHaveCount(0)
    await expect(page.getByText('Subfolders')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'New folder' })).toHaveCount(1)
    await shot(page, `no-folders-${width}`)
    expect(await cutOff(page), 'cut off').toEqual([])
  })

  for (const [who, world] of [['viewer', { role: 'viewer', recipes: false }], ['student', { role: 'commenter', recipes: false, course: { title: 'Biology 1' }, slates: [slate('a', 'Lab notes', 'drive', 'teacher'), slate('c', 'Osmosis lab', 'labs', 'teacher')] }]]) {
    test(`${width}px: a ${who} opens folders and is offered nothing they cannot do`, async ({ browser }) => {
      const page = await open(browser, width, small(world))
      if (world.course) await page.getByRole('tab', { name: 'Files' }).click()
      await settled(page)
      await expect(button(page)).toHaveCount(1)
      await expect(page.locator('[data-move-hint]')).toHaveCount(0)
      await shot(page, `${who}-${width}`)
      expect(await cutOff(page), 'cut off').toEqual([])
      await button(page).click()
      await expect(panel(page).getByRole('tree')).toBeVisible()
      await expect(panel(page).getByRole('button', { name: 'New folder' })).toHaveCount(0)
    })
  }
}

test('a touch phone has the same button, and changes nothing', async ({ browser }) => {
  const page = await open(browser, 390, small(), { touch: true })
  await expect(button(page)).toHaveCount(1)
  await expect(page.locator('[data-move-hint]')).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Folders here' })).toHaveCount(0)
  expect((await button(page).boundingBox()).height).toBeGreaterThanOrEqual(44)
  await shot(page, 'touch-390')
  expect(await cutOff(page), 'cut off').toEqual([])
  await button(page).tap()
  for (const row of await panel(page).getByRole('treeitem').all()) expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44)
  await settled(page)
  await shot(page, 'touch-390-folders')
  await page.close()
  // turned on its side it is still a phone: no tree beside the slates
  // (932: wide enough for the tree in a window, so it is the phone that keeps it away)
  const side = await open(browser, 932, small(), { touch: true, height: 430 })
  await expect(side.locator('[data-project-tree]')).toHaveCount(0)
  await expect(button(side)).toHaveCount(1)
})

for (const width of [820, 390, 320]) {
  test(`${width}px: the toolbar with a selection and pages`, async ({ browser }) => {
    const many = Array.from({ length: 30 }, (_, i) => slate(`m${i}`, `Slate ${i + 1}`))
    const page = await open(browser, width, small({ slates: many }))
    await expect(page.locator('#search-text')).toBeVisible()
    expect((await box(page, '#search-text')).width).toBeGreaterThan(60)
    await page.getByRole('checkbox', { name: /Select Slate 1$/ }).click()
    await expect(page.getByRole('region', { name: 'Selected slates' })).toBeVisible()
    await page.locator('[data-project-toolbar]').scrollIntoViewIfNeeded()
    await settled(page)
    await shot(page, `selection-${width}`)
    expect(await cutOff(page), 'cut off').toEqual([])
    // no control alone on a row beside empty space: every row of the toolbar but one reaches the right edge (two at 320)
    const [right, rows] = await page.evaluate(() => {
      const bar = document.querySelector('[data-project-toolbar]').getBoundingClientRect()
      const parts = [...document.querySelectorAll('[data-project-toolbar] button, [data-project-toolbar] .MuiInputBase-root, [data-project-toolbar] label')].map((el) => el.getBoundingClientRect()).filter((at) => at.width)
      const by = {}
      for (const at of parts) { const mid = Math.round((at.top + at.height / 2) / 12); const key = Object.keys(by).find((k) => Math.abs(k - mid) <= 1) ?? mid; by[key] = Math.max(by[key] || 0, at.right) }
      return [bar.right, Object.values(by)]
    })
    expect(rows.filter((at) => at < right - 12).length, `rows end at ${rows}, the bar at ${right}`).toBeLessThanOrEqual(width === 320 ? 2 : 1)
  })
}

test('390px: a slate is moved from its menu, as the page says', async ({ browser }) => {
  const page = await open(browser, 390, small())
  await expect(page.locator('[data-move-hint]')).toHaveText('To move a slate, open its menu and choose Move to folder.')
  await page.locator('[data-slates-scroll] li [aria-haspopup]').first().click()
  await expect(page.getByRole('menuitem', { name: /Move to folder/ })).toBeVisible()
  await expect(page.locator('[data-move-drag-note]')).toHaveCount(0)
  await settled(page)
  await shot(page, 'move-menu-390')
  await page.getByRole('menuitem', { name: /Move to folder/ }).click()
  await page.getByRole('dialog').getByText('Labs', { exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Move/ }).click()
  await expect.poll(() => asked(page, 'projects.organize.moveSlates')).toHaveLength(1)
})

test('a new folder is made from the panel', async ({ browser }) => {
  const page = await open(browser, 390, small())
  await button(page).click()
  await panel(page).getByRole('button', { name: 'New folder' }).click()
  await panel(page).getByRole('textbox').fill('Field trip')
  await panel(page).getByRole('textbox').press('Enter')
  await expect(panel(page).getByText('Field trip')).toBeVisible()
  expect(await asked(page, 'projects.create')).toEqual([{ name: 'Field trip', parentId: 'drive' }])
})

test('390px: choosing a folder from the keyboard hands focus to the new page’s button; the folder you are in only closes the panel', async ({ browser }) => {
  const page = await open(browser, 390, small())
  await button(page).press('Enter')
  await panel(page).locator('[data-tree-folder="labs"]').press('Enter')
  await expect(button(page)).toHaveText('Folders: Labs')
  await expect(button(page)).toBeFocused()
  const steps = await page.evaluate(() => window.history.length)
  await button(page).press('Enter')
  await panel(page).locator('[data-tree-folder="labs"]').press('Enter')
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page)).toBeFocused()
  // one step more than before, left ahead of this page: Back is the project, not this folder again
  expect(await page.evaluate(() => window.history.length)).toBeLessThanOrEqual(steps + 1)
  await page.goBack()
  await expect(button(page)).toHaveText('Folders: Whole project')
})

test('390px: Back closes the open folders first, and no closed panel leaves a step behind', async ({ browser }) => {
  const page = await open(browser, 390, small())
  await button(page).click()
  await panel(page).getByText('Labs', { exact: true }).click()
  await expect(button(page)).toHaveText('Folders: Labs')
  // open, then Back: still in the folder
  await button(page).click()
  await expect(panel(page)).toBeVisible()
  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page)).toHaveText('Folders: Labs')
  await expect(button(page)).toBeFocused()
  // closed with two quick Escapes, with the cross, and by the window getting wide: none of them leaves the folder
  await button(page).click()
  await expect(panel(page)).toBeVisible()
  await page.evaluate(() => { for (let i = 0; i < 2; i += 1) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
  await expect(panel(page)).toHaveCount(0)
  await button(page).click()
  await panel(page).getByLabel('Close the folders').click()
  await expect(panel(page)).toHaveCount(0)
  await button(page).click()
  await expect(panel(page)).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('[data-project-tree]')).toBeVisible()
  await settled(page)
  await page.setViewportSize({ width: 390, height: 788 })
  await expect(button(page)).toHaveText('Folders: Labs')
  // so one Back is the project the folder was opened from
  await page.goBack()
  await expect(page).toHaveURL(`${ORIGIN}/projects/drive`)
  await expect(button(page)).toHaveText('Folders: Whole project')
  await expect(panel(page)).toHaveCount(0)
})

for (const where of ['the name', 'Save', 'Cancel']) test(`390px: Escape on ${where} while naming a new folder ends the naming, not the panel`, async ({ browser }) => {
  const page = await open(browser, 390, small())
  await button(page).click()
  await panel(page).getByRole('button', { name: 'New folder' }).click()
  await page.keyboard.type('Field trip')
  if (where !== 'the name') {
    await panel(page).getByRole('button', { name: where, exact: true }).focus()
    await expect(panel(page).getByRole('button', { name: where, exact: true })).toBeFocused()
  }
  await page.keyboard.press('Escape')
  await expect(panel(page).getByRole('textbox')).toHaveCount(0)
  await settled(page)
  await expect(panel(page)).toBeVisible()
  await expect(panel(page).getByRole('button', { name: 'New folder' })).toBeFocused()
  expect(await asked(page, 'projects.create')).toEqual([])
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page)).toBeFocused()
})

for (const [where, width, world, at, menu] of [
  ['the folder you are in, narrow', 390, {}, '/projects/drive/labs', /Options for the folder Labs/],
  ['the folder you are in, wide', 1440, {}, '/projects/drive/labs', 'This folder…'],
  ['a folder’s tile', 1440, { view: { tree: false } }, '/projects/drive', /Options for the folder Labs/],
]) {
  for (const how of ['mouse', 'keyboard']) {
    test(`Rename puts focus in the name field: ${where}, ${how}`, async ({ browser }) => {
      const page = await open(browser, width, small(world), { at })
      const options = page.getByRole('button', { name: menu })
      const rename = page.getByRole('menuitem', { name: 'Rename' })
      if (how === 'mouse') { await options.click(); await rename.click() } else { await options.press('Enter'); await expect(rename).toBeFocused(); await page.keyboard.press('Enter') }
      await expect(page.getByLabel('Folder name')).toBeFocused()
      await settled(page)
      await expect(page.getByLabel('Folder name'), 'and it stays there once the menu is gone').toBeFocused()
      expect(await asked(page, 'projects.update'), 'nothing is saved by opening it').toEqual([])
      await page.keyboard.press('End')
      await page.keyboard.type(' 2')
      await page.keyboard.press('Enter')
      await expect.poll(() => asked(page, 'projects.update')).toEqual([{ projectId: 'labs', name: 'Labs 2' }])
    })
  }
}

const LISTED = Array.from({ length: 9 }, (_, i) => folder(`f${i}`, `${LONG} ${i}`))
for (const [width, view] of [[820, 'grid'], [390, 'grid'], [390, 'list']]) {
  test(`${width}px: a slate dragged with the mouse, far down the ${view} view, drops on a folder in the strip`, async ({ browser }) => {
    const many = Array.from({ length: 30 }, (_, i) => slate(`m${i}`, `Slate ${i + 1}`))
    const page = await open(browser, width, small({ folders: LISTED, slates: many, view: { view } }))
    const row = view === 'grid' ? page.locator('[data-slate-card="m9"]') : page.locator('tr', { hasText: 'Slate 10' })
    await row.scrollIntoViewIfNeeded()
    await settled(page)
    const at = await row.boundingBox()
    const strip = page.locator('[data-drop-strip]')
    await expect(strip).toHaveCount(0)
    await page.mouse.move(at.x + 80, at.y + 12)
    await page.mouse.down()
    await page.mouse.move(at.x + 100, at.y - 5, { steps: 5 })
    await expect(strip).toBeVisible()
    const words = await strip.getByText('Move to…', { exact: true }).getAttribute('title')
    expect(words).toContain('Escape cancels.')
    expect(words, 'no tree is named where none shows').not.toContain('tree')
    await shot(page, `drag-${view}-${width}`)
    const to = await strip.locator('[data-strip-target="f0"]').boundingBox()
    await page.mouse.move(to.x + 6, to.y + 6, { steps: 8 })
    await page.mouse.move(to.x + 9, to.y + 7)
    await page.mouse.up()
    await expect.poll(() => asked(page, 'projects.organize.moveSlates')).toHaveLength(1)
    expect((await asked(page, 'projects.organize.moveSlates'))[0]).toMatchObject({ moves: [{ shareId: 'm9', projectId: 'f0' }] })
    await expect(strip).toHaveCount(0)
  })
}

for (const width of [1440, 900]) {
  test(`${width}px: the tree is beside the slates, and hiding it is kept`, async ({ browser }) => {
    const page = await open(browser, width, small())
    await expect(page.locator('[data-project-tree]')).toBeVisible()
    await expect(button(page)).toHaveCount(0)
    await expect(page.getByText('Drag slates onto a folder to move them')).toBeVisible()
    await expect(page.locator('[data-move-hint]')).toHaveCount(0)
    await shot(page, `project-${width}`)
    // narrow and back: still there, nothing saved
    await page.setViewportSize({ width: 390, height: 788 })
    await button(page).click()
    await expect(panel(page)).toBeVisible()
    await page.setViewportSize({ width, height: 900 })
    await expect(panel(page)).toHaveCount(0)
    await expect(page.locator('[data-project-tree]')).toBeVisible()
    await settled(page)
    // the panel was closed, not only out of sight: narrow again, it does not open by itself
    await page.setViewportSize({ width: 390, height: 788 })
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false')
    await settled(page)
    await expect(panel(page)).toHaveCount(0)
    await page.setViewportSize({ width, height: 900 })
    await expect(page.locator('[data-project-tree]')).toBeVisible()
    expect(await asked(page, 'projects.view.set')).toEqual([])
    await page.getByLabel('Hide the folder tree').click()
    await expect(page.locator('[data-project-tree]')).toHaveCount(0)
    await expect.poll(() => asked(page, 'projects.view.set').then((all) => all.at(-1)?.tree)).toBe(false)
    await expect(page.getByRole('list', { name: 'Folders here' })).toHaveCount(1)
    await page.setViewportSize({ width: 390, height: 788 })
    await expect(button(page)).toHaveCount(1)
    await page.setViewportSize({ width, height: 900 })
    await expect(page.locator('[data-project-tree]')).toHaveCount(0)
    await page.getByLabel('Show the folder tree').click()
    await expect(page.locator('[data-project-tree]')).toBeVisible()
  })
}

// Someone who has only the project's link (/p/<key>, which lands on ?p=<key>): the server gives them their role from the
// key alone, and every folder's address dropped it, so no folder opened for them (2026-12-22). The page's stand-in for
// the server refuses a question without the key, as the real one does (project-link-slates.test.mjs).
const KEY = 'LinkKey0123456789abcdefg'
const byLink = (over = {}) => small({
  role: 'viewer', recipes: false, linkKey: KEY,
  folders: [folder('labs', 'Labs', 'drive', 1, { slateCount: 30, totalCount: 31 }), folder('week1', 'Week 1', 'labs', 2, { slateCount: 1, totalCount: 1 }), folder('left', 'Readings')],
  slates: [slate('a', 'Lab notes', 'drive', 'teacher'), slate('w', 'Osmosis lab', 'week1', 'teacher'),
    ...Array.from({ length: 30 }, (_, i) => slate(`l${i}`, `Lab ${i + 1}`, 'labs', 'teacher'))], ...over,
})
const PROJECT = ['Add a slate', 'New folder', 'Share', 'Project options', 'This folder…'].map((one) => `button:text-is("${one}"), [aria-label="${one}"]`).join(', ')
const CHANGES = PROJECT + ', [aria-label^="Options for"]'
/** What a slate's own menu offers. */
async function menuOf(page, name) {
  await page.getByRole('button', { name: `Options for ${name}` }).click()
  await expect(page.getByRole('menuitem').first()).toBeVisible()
  const items = (await page.getByRole('menuitem').allInnerTexts()).map((one) => one.trim())
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitem')).toHaveCount(0)
  return items
}
const place = (page) => { const { pathname, search } = new URL(page.url()); return pathname + search }
const missing = (page) => page.getByRole('heading', { name: 'This project isn’t here', exact: true })
/** Presses a folder in the tree, opening the closed ones first when it is inside one. */
async function pressRow(tree, name) {
  await expect(tree.getByRole('tree')).toBeVisible()
  const closed = tree.locator('[role="treeitem"][aria-expanded="false"] button').first()
  while (!await tree.getByText(name, { exact: true }).count() && await closed.count()) await closed.click()
  await tree.getByText(name, { exact: true }).click()
}
/** Goes to a folder as a person does: in the tree beside the slates, or on a phone in the panel. */
async function goTo(page, width, name) {
  if (width >= 900) return pressRow(page.locator('[data-project-tree]'), name)
  await button(page).click()
  await pressRow(panel(page), name)
  return expect(panel(page)).toHaveCount(0)
}

for (const [who, guest] of [['a guest', true], ['someone signed in who is not a member', false]]) for (const width of [1440, 390]) {
  test(`${width}px, by the link, ${who}: folders open, and the key stays wherever they go in the project`, async ({ browser }) => {
    const page = await open(browser, width, byLink({ guest }), { at: `/projects/drive?p=${KEY}` })
    await goTo(page, width, 'Labs')
    await expect(page).toHaveURL(`${ORIGIN}/projects/drive/labs?p=${KEY}`)
    await expect(slateNamed(page, 'Lab 1')).toBeVisible()
    await expect(missing(page)).toHaveCount(0)
    await shot(page, `by-link-${width}${guest ? '-guest' : ''}`)
    // a reload, and the address sent to someone else with the link's key in it
    await page.reload()
    await expect(slateNamed(page, 'Lab 1')).toBeVisible()
    // the second page stays in the folder
    await page.getByRole('button', { name: 'Go to page 2' }).click()
    await expect(slateNamed(page, 'Lab 13')).toBeVisible()
    // (the page is in the address since 2026-12-28, after the key: a reload stays on it)
    expect(place(page)).toBe(`/projects/drive/labs?p=${KEY}&page=2`)
    await page.getByRole('button', { name: 'Go to page 1' }).click()
    await expect(slateNamed(page, 'Lab 1')).toBeVisible()
    // a slate opens with the key, and Back is the folder again
    await slateNamed(page, 'Lab 2').click()
    await expect.poll(() => place(page)).toBe(`/canvas/l1?p=${KEY}`)
    await page.goBack()
    await expect(slateNamed(page, 'Lab 1')).toBeVisible()
    // a folder in the folder, then up by the breadcrumb (a phone: the panel's first row), then Back
    await goTo(page, width, 'Week 1')
    await expect(slateNamed(page, 'Osmosis lab')).toBeVisible()
    if (width >= 900) {
      await page.locator('[data-crumb="labs"]').click()
      await expect(page).toHaveURL(`${ORIGIN}/projects/drive/labs?p=${KEY}`)
      await page.locator('[data-crumb="drive"]').click()
    } else await goTo(page, width, 'Biology 1 · P3 · Fall 2026')
    await expect(page).toHaveURL(`${ORIGIN}/projects/drive?p=${KEY}`)
    await expect(slateNamed(page, 'Lab notes')).toBeVisible()
    await page.goBack()
    await expect(page.getByText(width >= 900 ? 'Lab 1' : 'Osmosis lab', { exact: true })).toBeVisible()
    await expect(missing(page)).toHaveCount(0)
    // every list of slates named the key, and it went nowhere else (projects.get is asked once more without it: what they may
    // do of their own accord)
    const all = await page.evaluate(() => window.asked)
    // (slates.kinds, the list's tags, since 2026-12-28: read by the same key, checked as the list is)
    expect(all.filter(([method, input]) => ['slates.open', 'slates.kinds'].includes(method) && input.linkKey !== KEY)).toEqual([])
    // nothing on the page changes the project for them
    await expect(page.locator(CHANGES)).toHaveCount(0)
    expect(all.filter(([method, input]) => !['projects.get', 'slates.open', 'slates.kinds'].includes(method) && JSON.stringify(input ?? null).includes(KEY))).toEqual([])
  })
}

for (const width of [1440, 390]) {
  test(`${width}px, by a link that lets people edit: no button that the server would refuse`, async ({ browser }) => {
    const page = await open(browser, width, byLink({ role: 'editor', recipes: true }), { at: `/projects/drive?p=${KEY}` })
    await expect(slateNamed(page, 'Lab notes')).toBeVisible()
    await expect(page.locator(PROJECT)).toHaveCount(0)
    // a slate's menu has the one thing an edit link lets them do
    expect(await menuOf(page, 'Lab notes')).toEqual(['Make a copy'])
    await expect(page.getByRole('tab', { name: 'Recipes' })).toHaveCount(0)
    await shot(page, `by-link-editor-${width}`)
    await goTo(page, width, 'Readings')
    await expect(page.getByText('Nothing in this folder yet')).toBeVisible()
    await expect(page.locator(CHANGES)).toHaveCount(0)
    await shot(page, `by-link-editor-empty-${width}`)
  })
}

for (const role of ['editor', 'owner']) {
  test(`a member who is ${role} of the project: Delete in the menu of someone else's slate only for the owner`, async ({ browser }) => {
    const page = await open(browser, 1440, small({ role, slates: [slate('a', 'Lab notes', 'drive', 'teacher'), slate('b', 'My own', 'drive', 'me')] }))
    await expect(slateNamed(page, 'Lab notes')).toBeVisible()
    expect((await menuOf(page, 'Lab notes')).includes('Delete')).toBe(role === 'owner')
    expect(await menuOf(page, 'My own')).toContain('Delete')
  })
}

test('by the link: folder tiles (the tree hidden) keep the key too', async ({ browser }) => {
  const page = await open(browser, 1440, byLink({ view: { view: 'grid', sort: 'updated', dir: 'desc', tree: false } }), { at: `/projects/drive?p=${KEY}` })
  await page.locator('[data-folder-tile="labs"] a').click()
  await expect(page).toHaveURL(`${ORIGIN}/projects/drive/labs?p=${KEY}`)
  await expect(slateNamed(page, 'Lab 1')).toBeVisible()
})

test('by the link: once it is changed or turned off, the next step is refused', async ({ browser }) => {
  const page = await open(browser, 1440, byLink(), { at: `/projects/drive?p=${KEY}` })
  await page.evaluate(() => { window.world.linkKey = 'AnotherKey0123456789abcd' })
  await goTo(page, 1440, 'Labs')
  await expect(missing(page)).toBeVisible()
  await expect(page.getByText('Lab 1', { exact: true })).toHaveCount(0)
})

test('a member of the project gets no key in the address', async ({ browser }) => {
  const page = await open(browser, 1440, small())
  await goTo(page, 1440, 'Labs')
  await expect(page).toHaveURL(`${ORIGIN}/projects/drive/labs`)
})

// The tags over a project's slates (2026-12-28, slates-list.spec.mjs): under its toolbar, asked for with the link's key, and
// what is chosen goes no further than the folder it was chosen in.
for (const width of [1440, 390]) {
  test(`${width}px: the tags over a project's slates`, async ({ browser }) => {
    const tags = [{ id: 'design', label: 'Designs', count: 9 }, { id: 'recipe:github-architecture', label: 'Living architecture: code', count: 4 }, { id: 'board', label: 'Smart components', count: 3 }, { id: 'private', label: 'Private', count: 12 }]
    const page = await open(browser, width, { ...byLink({ guest: false }), tags }, { at: `/projects/drive?p=${KEY}` })
    const design = page.locator('[data-slate-tag="design"]')
    await expect(design).toBeVisible()
    if (width < 600) {
      const every = page.locator('[data-slate-tags-more]')
      await every.click()
      for (const { id } of tags) await expect(page.locator(`[data-slate-tag="${id}"]`)).toBeInViewport({ ratio: 0.99 })
      await every.click()
    }
    await shot(page, `project-tags-${width}`)
    expect(await cutOff(page), 'cut off').toEqual([])
    await design.click()
    await settled(page)
    expect(place(page)).toBe(`/projects/drive?p=${KEY}&tags=design`)
    await expect(page.locator('[data-list-words]')).toContainText('Only designs')
    const [last] = (await asked(page, 'slates.open')).slice(-1)
    expect([last.only, last.linkKey, last.projectId]).toEqual([['design'], KEY, 'drive'])
    expect((await asked(page, 'slates.kinds')).every((input) => input.linkKey === KEY && input.type === 'project')).toBe(true)
    await shot(page, `project-tags-chosen-${width}`)
    expect(await cutOff(page), 'cut off').toEqual([])
    await goTo(page, width, 'Labs')
    await expect(page).toHaveURL(`${ORIGIN}/projects/drive/labs?p=${KEY}`)
  })
}
