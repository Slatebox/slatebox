// Clearing the example cards and taking it back, in a real browser on the real engine, at 1440 and 390, with a second person on
// the same board: every card comes back where it stood with its line, and what the other person did meanwhile stays. No app is
// needed: the page (fixtures/board-examples) is bundled here, and the server is this app's own code over a slate held in memory.
//   npx playwright test -c scripts/playwright.config.mjs board-examples.spec.mjs
// Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or SLATEBOXJS_ROOT) or this repo's.
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = resolve(HERE, '../web/app')
const ORIGIN = 'http://board-examples.test'
const SIZES = { 1440: [1440, 900], 390: [390, 844] }
const SHOTS = process.env.SHOTS || null

test.setTimeout(60000)
test.use({ screenshot: 'only-on-failure' })

let out = null, app = null
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('board-examples.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'board-examples-'))
  const stubs = join(HERE, 'fixtures/board-away/stubs.js')
  await build({
    entryPoints: [join(HERE, 'fixtures/board-examples/page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: stubs }))
      b.onResolve({ filter: /(creativeSlateStates|createAnonymousUser|client\/learn|delight\/cheer|chat-cards\/ConnectCard)$/ }, () => ({ path: stubs }))
      b.onResolve({ filter: /^stylis\/dist\/umd\/stylis\.js$/ }, () => ({ path: join(APP, 'node_modules/stylis/dist/umd/stylis.js') }))
      // one React for the page, the card and the engine: the app's
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
      b.onResolve({ filter: /^@app\// }, (one) => ({ path: join(APP, one.path.slice(5)) }))
      b.onResolve({ filter: /^\/imports\// }, (one) => b.resolve(`.${one.path}`, { resolveDir: APP, kind: one.kind }))
    } }],
  })
  // the server's own code, for a slate in memory; bundled too, as the runner loads this file without the app's packages
  await build({
    stdin: { resolveDir: HERE, contents: `
      export { validateWorkshop } from 'slateboxjs/workshops/model'
      export { createToolBoards } from '../web/app/server/tool-boards/core.mjs'
      export { playWorkshopChanges, readWorkshopChanges } from '../web/app/server/methods/workshop-play.mjs'
      export { recordedUndo, replaceWorkshop } from '../web/app/server/methods/workshop-replace.mjs'
      export { exampleSource } from '../web/app/imports/api/common/tool-boards.mjs'` },
    outfile: join(out, 'server.mjs'), bundle: true, format: 'esm', platform: 'node', logLevel: 'error', nodePaths: [join(APP, 'node_modules')],
  })
  app = await import(join(out, 'server.mjs'))
})
test.afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

let broken = []
test.beforeEach(() => { broken = [] })
test.afterEach(() => { expect(broken, 'errors on the page').toEqual([]) })

const CARDS = [['c1', 'a', 'Mend the gate'], ['c2', 'a', 'Paint the shed'], ['c3', 'b', 'Order the seeds'], ['c4', 'c', 'Oil the hinges']]
/** One slate and whoever has it open. two: it holds a second board (b2), of the same cards. */
function world({ two = false } = {}) {
  const made = app.validateWorkshop({ version: 1, title: 'Garden', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Doing' }, { id: 'c', label: 'Done' }],
    cards: CARDS.map(([id, laneId, label]) => ({ id, laneId, label })), lines: [{ id: 'l1', parentId: 'c1', childId: 'c3' }] })
  const row = { _id: 's1', shareId: 's1', userId: 'mira', revision: 1, options: { name: 'Garden', boardSource: { main: app.exampleSource(made) } }, creative: { revision: 3, model: { kind: 'workshop', version: 1, workshop: made } }, nodes: [] }
  if (two) { row.boards = { b2: { revision: 1, origin: { x: 5000, y: 6400 }, model: structuredClone(row.creative.model) } }; row.options.boardSource.b2 = app.exampleSource(made) }
  const held = (id) => (id && id !== 'main' ? row.boards[id] : row.creative)
  const pages = [], calls = []
  const record = (id) => ({ model: held(id).model, revision: held(id).revision, canEdit: true, origin: held(id).origin ?? { x: 5000, y: 5000 } })
  const tell = async () => { for (const id of two ? ['main', 'b2'] : ['main']) { const now = JSON.parse(JSON.stringify(record(id))); for (const page of pages) await page.evaluate(([one, key]) => window.page.hear(one, key), [now, id === 'main' ? 's1' : 's1:b2']) } }
  const put = (path, value) => { const keys = path.split('.'), last = keys.pop(); keys.reduce((at, key) => (at[key] ??= {}), row)[last] = value }
  const boards = app.createToolBoards({
    resolveSlateForUser: async (shareId, userId) => ({ slate: structuredClone(row), canEdit: true, userId, shareId }), connectedTools: async () => [], mayRead: async () => false, alone: async () => true, readItems: async () => null, answeredOn: async () => new Set(),
    saveCore: { async save({ build }) { const write = build(structuredClone(row)); if (!write) return; for (const [path, value] of Object.entries(write.set)) put(path, value); for (const [path, by] of Object.entries(write.inc)) if (path.endsWith('.revision')) put(path, held(path === 'creative.revision' ? 'main' : 'b2').revision + by); await tell() } },
  })
  const stored = async (workshop, userId, id) => { const at = held(id), before = at.model.workshop; Object.assign(at, { revision: at.revision + 1, model: { ...at.model, workshop }, undo: app.recordedUndo(before, at.revision + 1, userId) }); await tell(); return before }
  const refused = (error, reason) => { throw Object.assign(new Error(reason), { error, reason }) }
  const methods = {
    open: async () => ({ record: record(), ...(two && { second: record('b2') }), sources: row.options.boardSource }),
    'boardSource.examples': (userId, input) => boards.examples({ kind: 'person', userId }, { ...input, shareId: 's1' }),
    // (creativeSlates.save: made on the board as it stands, by the rules a page's whole board is held to)
    'creativeSlates.save': async (userId, _id, revision, model, id, how) => {
      const creative = held(id)
      const next = app.replaceWorkshop(creative.model.workshop, model.workshop, { undo: creative.undo ?? null, revision, current: creative.revision, userId, actor: { by: userId }, undoing: how?.undo === true })
      if (next.stale || revision !== creative.revision) refused('stale', 'Someone was first.')
      if (next.refused) refused('refused', next.refused.reason)
      await stored(next.workshop, userId, id)
      return revision + 1
    },
    'creativeSlates.play': async (userId, _id, input) => {
      const next = app.playWorkshopChanges(row.creative.model.workshop, app.readWorkshopChanges(input), new Set())
      if (next.refused) refused('refused', next.refused.reason)
      const previous = await stored(next.workshop, userId)
      return { ...record(), previous: { workshop: previous } }
    },
  }
  return {
    row, calls, tell,
    cards: () => row.creative.model.workshop.cards.map(({ id }) => id),
    async open(browser, width, userId) {
      const [w, h] = SIZES[width], context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: width === 390 }), page = await context.newPage()
      page.on('pageerror', (error) => broken.push(error.message))
      await page.exposeFunction('server', async (method, args) => {
        calls.push([userId, method])
        try { return { result: JSON.parse(JSON.stringify(await methods[method](...(method === 'open' ? [] : [userId, ...args])))) } } catch (error) { return { error: { error: error.error ?? error.code ?? 'broken', reason: error.reason ?? error.message } } }
      })
      await page.route(`${ORIGIN}/**`, (route) => {
        const { pathname } = new URL(route.request().url())
        if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/page.css"><body style="margin:0"><div id="root"></div><script type="module" src="/page.js"></script>' })
        const file = join(out, basename(pathname))
        return existsSync(file) ? route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
      })
      await page.goto(`${ORIGIN}/${userId === 'mira' ? '?owner=1' : ''}`)
      await page.waitForFunction(() => window.page?.ready(), null, { timeout: 20000 })
      pages.push(page)
      await page.waitForTimeout(900) // (the first step of the undo history is the slate as it opened)
      return page
    },
  }
}
const cards = (page, of = '') => page.evaluate((one) => window.page.cards(one), of)
const lines = (page) => page.evaluate(() => window.page.board().model.lines ?? [])
const beside = (page) => page.locator('[data-board-source]')
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)

for (const width of [1440, 390]) {
  test(`at ${width}: cleared by one press, and Undo beside it brings every card back in its place with its line, for a teammate too`, async ({ browser }) => {
    const slate = world(), page = await slate.open(browser, width, 'mira'), mate = await slate.open(browser, width, 'sam')
    const was = structuredClone(slate.row.creative.model.workshop), [before, theirs] = [await cards(page), await cards(mate)]
    expect(Object.keys(before)).toHaveLength(4)
    await expect(beside(mate)).toHaveCount(0)
    await shot(page, `offered-${width}`)
    await page.locator('[data-examples-clear]').click()
    await expect(beside(page)).toHaveText('4 example cards cleared.Undo')
    await expect.poll(async () => [Object.keys(await cards(page)).length, Object.keys(await cards(mate)).length]).toEqual([0, 0])
    const box = await beside(page).boundingBox()
    expect(box.x >= 0 && box.x + box.width <= SIZES[width][0] && box.y + box.height <= SIZES[width][1], 'the line is on the screen').toBe(true)
    const [words, undo] = [await beside(page).locator('[role="status"]').boundingBox(), await page.locator('[data-examples-undo]').boundingBox()]
    expect(undo.x >= words.x + words.width && Math.abs(undo.y + undo.height / 2 - words.y - words.height / 2) < 6, 'its words and Undo in one row').toBe(true)
    await shot(page, `cleared-${width}`)
    await page.locator('[data-examples-undo]').click()
    await expect.poll(() => cards(page)).toEqual(before)
    await expect.poll(() => cards(mate)).toEqual(theirs)
    expect(slate.row.creative.model.workshop).toEqual(was)
    expect([await lines(page), await lines(mate)]).toEqual([was.lines, was.lines])
    // the words beside them are back as well, with both buttons
    await expect(page.locator('[data-examples-clear]')).toBeVisible()
    await page.waitForTimeout(700)
    await shot(page, `back-${width}`)
    await shot(mate, `back-mate-${width}`)
    // and Redo clears them once more
    await page.evaluate(() => { window.page.redo() })
    await expect.poll(async () => Object.keys(await cards(mate)).length).toBe(0)
    await expect(beside(page)).toHaveText('4 example cards cleared.Undo')
  })
}

test('the canvas’s own Undo does the same, and leaves what a teammate did meanwhile', async ({ browser }) => {
  const slate = world(), page = await slate.open(browser, 1440, 'mira'), mate = await slate.open(browser, 1440, 'sam')
  const was = structuredClone(slate.row.creative.model.workshop)
  await page.locator('[data-examples-clear]').click()
  await expect.poll(async () => Object.keys(await cards(mate)).length).toBe(0)
  const now = slate.row.creative.model.workshop
  await mate.evaluate((next) => window.page.board().save(next), { ...now, lanes: now.lanes.map((lane) => (lane.id === 'b' ? { ...lane, label: 'This week' } : lane)), cards: [{ id: 't1', laneId: 'b', label: 'Theirs' }] })
  await expect.poll(async () => Object.keys(await cards(page))).toEqual(['card-t1'])
  await page.locator('#slateCanvas').click({ position: { x: 700, y: 60 } })
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => Object.keys(await cards(page)).length).toBe(5)
  await expect.poll(async () => Object.keys(await cards(mate)).length).toBe(5)
  const back = slate.row.creative.model.workshop
  expect(back.cards.filter(({ id }) => id !== 't1')).toEqual(was.cards)
  expect([back.lines, back.lanes[1].label, back.cards.find(({ id }) => id === 't1')?.label]).toEqual([was.lines, 'This week', 'Theirs'])
  await expect(page.locator('[data-examples-undo]')).toHaveCount(0)
})

test('a card somebody moved stays; the rest goes and comes back', async ({ browser }) => {
  const slate = world(), page = await slate.open(browser, 1440, 'mira'), mate = await slate.open(browser, 1440, 'sam')
  await mate.evaluate(() => { window.page.board().move('c2', 'c') })
  await expect.poll(() => slate.row.creative.model.workshop.cards.find(({ id }) => id === 'c2').laneId).toBe('c')
  await page.locator('[data-examples-clear]').click()
  await expect(beside(page)).toHaveText('3 example cards cleared.Undo')
  await expect.poll(async () => Object.keys(await cards(page))).toEqual(['card-c2'])
  await page.locator('[data-examples-undo]').click()
  await expect.poll(() => slate.cards().toSorted()).toEqual(['c1', 'c2', 'c3', 'c4'])
  expect(slate.row.creative.model.workshop.cards.find(({ id }) => id === 'c2').laneId).toBe('c')
})

test('two boards cleared by one press: the one that has no room for its card waits, and a teammate’s work on the other stays', async ({ browser }) => {
  const slate = world({ two: true }), page = await slate.open(browser, 1440, 'mira'), mate = await slate.open(browser, 1440, 'sam')
  const count = async (who) => [Object.keys(await cards(who)).length, Object.keys(await cards(who, 'b2:')).length]
  const was = structuredClone(slate.row.boards.b2.model.workshop)
  await expect.poll(() => count(page)).toEqual([4, 4])
  await page.locator('[data-examples-clear]').click()
  await expect(beside(page)).toHaveText('8 example cards cleared.Undo')
  await expect.poll(() => count(mate)).toEqual([0, 0])
  // a teammate takes a column off the second board: its cards have no place to come back to
  const bare = slate.row.boards.b2.model.workshop
  await mate.evaluate((next) => window.page.board('b2').save(next), { ...bare, lanes: bare.lanes.filter(({ id }) => id !== 'b') })
  await expect.poll(() => slate.row.boards.b2.model.workshop.lanes.length).toBe(2)
  await expect.poll(() => page.evaluate(() => window.page.board('b2').model.lanes.length)).toBe(2)
  await page.locator('[data-examples-undo]').click()
  await expect.poll(() => count(mate)).toEqual([4, 0])
  await expect(page.getByText('There is no room for that on the board as it is now, or its column is gone.')).toBeVisible()
  await shot(page, 'two-one-waits')
  await expect(page.locator('[data-examples-undo]')).toBeVisible()
  // the teammate takes one off the first board, and the column is there again
  await mate.evaluate(() => { window.page.board().removeCard('c4') })
  await expect.poll(() => count(page)).toEqual([3, 0])
  await mate.evaluate((next) => window.page.board('b2').save(next), { ...slate.row.boards.b2.model.workshop, lanes: bare.lanes })
  await expect.poll(() => page.evaluate(() => window.page.board('b2').model.lanes.length)).toBe(3)
  await page.locator('[data-examples-undo]').click()
  await expect.poll(() => count(mate)).toEqual([3, 4])
  expect(slate.row.boards.b2.model.workshop).toEqual(was)
  await expect(page.locator('[data-examples-undo]')).toHaveCount(0)
})
