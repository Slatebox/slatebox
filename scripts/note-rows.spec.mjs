// Several agents suggest something for the same note, in a real browser on the real engine: each change has a row of its own with
// its own Keep and Discard, no row lies on a note or on another row, and keeping one leaves the other there to decide.
// No app is needed: the page (fixtures/note-rows) is bundled here. The rules alone: note-suggestions.test.mjs.
//   npx playwright test -c scripts/playwright.config.mjs note-rows.spec.mjs
// Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or SLATEBOXJS_ROOT) or this repo's.
// NOTE_ROWS_SHOTS=<folder> also leaves pictures there.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = resolve(HERE, '../web/app')
const PAGE = join(HERE, 'fixtures/note-rows')
const ORIGIN = 'http://note-rows.test'
const SHOTS = process.env.NOTE_ROWS_SHOTS
const FONT = readFileSync(join(APP, 'public/fonts/manrope/manrope-latin-wght-normal.woff2'))

test.setTimeout(60000)
let out = null
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('note-rows.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'note-rows-'))
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  await build({
    entryPoints: [join(PAGE, 'page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: join(PAGE, 'stubs.js') }))
      b.onResolve({ filter: /^@app\// }, (one) => ({ path: join(APP, one.path.slice(5)) }))
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
    } }],
  })
})
test.afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 }
async function open(browser, viewport, { query = '', broken = [] } = {}) {
  const touch = viewport.width < 600 || viewport.height < 480
  const page = await (await browser.newContext({ viewport, hasTouch: touch, isMobile: touch })).newPage()
  page.on('pageerror', (error) => broken.push(error.message))
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">${query === 'rows=0' ? '' : '<link rel="stylesheet" href="/page.css">'}<style>@font-face{font-family:Manrope;src:url(/font.woff2);font-weight:200 800}body{margin:0;overflow:hidden}#canvas{position:absolute!important;inset:0;width:100%;height:100%}.sb-undo-redo{position:absolute;left:16px;bottom:22px;width:80px;height:38px;border-radius:19px;background:#fffef8;border:1px solid #c6d1bf;box-sizing:border-box}</style><body><div id="canvas"></div><div class="sb-undo-redo"></div><div id="root"></div><script type="module" src="/page.js"></script>` })
    if (pathname === '/font.woff2') return route.fulfill({ contentType: 'font/woff2', body: FONT })
    const file = join(out, basename(pathname))
    return existsSync(file) ? route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`${ORIGIN}/?${query}`)
  await page.waitForFunction(() => window.page?.engine)
  await page.evaluate(async ([wide, tall]) => {
    const { page: it } = window
    for (const [id, text, x, y] of [['n1', 'Plan', 8000, 8000], ['n2', 'Build', 8300, 8000], ['n3', 'Ship', 8000, 8200], ['n4', 'Learn', 8300, 8200]]) it.add({ id, text, xPos: x, yPos: y })
    const zoom = wide < 600 ? 0.7 : 1
    it.look(8240 - wide / zoom / 2, 8145 - tall / zoom / (wide < 600 ? 2.6 : 2), zoom)
    await document.fonts.ready
  }, [viewport.width, viewport.height])
  await page.waitForTimeout(300)
  return page
}
const agent = (n, label, items) => ({ actionId: `act${n}`, agentId: `agent${n}`, label, colorIndex: n + 1, origin: 'visiting', via: 'Claude', items: items.map(([kind, nodeId, changes], i) => ({ id: `i${n}${i}`, kind, state: 'pending', nodeId, changes, node: null })) })
const MOVE = agent(1, 'Ada’s agent', [['update', 'n1', { x: 7780 }]])
const WORDS = agent(2, 'Research agent', [['update', 'n1', { text: 'Plan the launch for March', backgroundColor: '#fde68a' }]])
const GOES = agent(3, 'Planner', [['remove', 'n1']])
const set = async (page, list) => { await page.evaluate((all) => window.page.set(all), list); await page.waitForTimeout(700) }
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }) }

test('pictures: one, two and three agents at one note', async ({ browser }) => {
  test.skip(!SHOTS, 'only for pictures')
  const broken = []
  for (const [size, viewport] of [['1440', DESK], ['390', PHONE]]) for (const [count, list] of [[1, [MOVE]], [2, [MOVE, WORDS]], [3, [MOVE, WORDS, GOES]]]) {
    const before = await open(browser, viewport, { query: 'rows=0' })
    await set(before, list); await shot(before, `before-${size}-${count}`); await before.context().close()
    const page = await open(browser, viewport, { broken })
    await set(page, list); await shot(page, `${size}-${count}`)
    if (size === '1440') for (const [i, row] of (await page.locator('[data-note-row]').all()).entries()) { await row.locator('p').hover(); await page.waitForTimeout(500); await shot(page, `${size}-${count}-at-${i + 1}`) }
    else for (const [i, row] of (count > 1 ? await page.locator('[data-keep-row] .sb-keep-name').all() : [page.locator('[data-keep-bar-button="show"]')]).entries()) { await row.tap(); await page.waitForTimeout(700); await shot(page, `${size}-${count}-at-${i + 1}`) }
    if (size === '390' && count === 3) { await page.locator('[data-keep-bar-button="more"]').tap(); await page.waitForTimeout(700); await shot(page, '390-3-all') }
    await page.context().close()
  }
  expect(broken).toEqual([])
})

/** Everything that lies on something it must not lie on: a row or a button on another one, or on a note. */
const onEachOther = (page) => page.evaluate(() => {
  const box = (one) => one.getBoundingClientRect(), cross = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
  const seen = (one) => getComputedStyle(one).visibility !== 'hidden' && box(one).width > 0
  const notes = [...document.querySelectorAll('[data-node-id]')].map((one) => [`note ${one.dataset.nodeId}`, box(one)])
  const cards = [...document.querySelectorAll('[data-note-rows]')].filter(seen).map((one) => [`rows of ${one.dataset.noteRows}`, box(one)])
  const rows = [...document.querySelectorAll('[data-note-row]')].filter(seen).map((one) => [`row ${one.dataset.noteRow}`, box(one)])
  const old = [...document.querySelectorAll('[data-suggestion-button], [data-suggestion-tag]')].filter(seen).map((one, i) => [`${one.dataset.suggestionButton ?? 'tag'} ${i}`, box(one)])
  const pairs = (list) => list.flatMap(([a, at], i) => list.slice(i + 1).filter(([, b]) => cross(at, b)).map(([b]) => `${a} on ${b}`))
  return [...pairs(cards), ...pairs(rows), ...pairs(old), ...[...cards, ...old].flatMap(([a, at]) => notes.filter(([, b]) => cross(at, b)).map(([b]) => `${a} on ${b}`))]
})
const KINDS = { move: ['update', { x: 7780 }], words: ['update', { text: 'Plan the launch' }], shape: ['update', { shape: 'ellipse' }], color: ['update', { backgroundColor: '#fde68a' }], removal: ['remove', undefined] }
const NAMES = ['Ada’s agent', 'Research agent', 'Planner']

test('however many agents mean one note, and whatever they suggest: no row lies on another or on a note', async ({ browser }) => {
  const kinds = Object.keys(KINDS), page = await open(browser, DESK), before = SHOTS ? await open(browser, DESK, { query: 'rows=0' }) : null
  const cases = [...kinds.map((a) => [a]), ...kinds.flatMap((a, i) => kinds.slice(i).map((b) => [a, b])), ['move', 'words', 'removal'], ['move', 'move', 'move'], ['words', 'shape', 'color']]
  const all = cases.map((names) => [names.join(' + '), names.map((name, i) => agent(i + 1, NAMES[i], [[KINDS[name][0], 'n1', KINDS[name][1]]]))])
  // notes close to each other, each with changes of its own
  all.push(['four notes, one agent', [agent(1, NAMES[0], ['n1', 'n2', 'n3', 'n4'].map((id) => ['update', id, { text: 'New words for it' }]))]])
  all.push(['four notes, two agents', [0, 1].map((i) => agent(i + 1, NAMES[i], ['n1', 'n2', 'n3', 'n4'].map((id) => ['update', id, { text: `Words ${i}` }])))])
  all.push(['two notes one over the other, two agents', [0, 1].map((i) => agent(i + 1, NAMES[i], [['update', i ? 'n3' : 'n1', { text: 'Other words' }]]))])
  const lies = []
  let was = 0
  for (const [name, list] of all) {
    await set(page, list)
    expect(await page.locator('[data-note-row]').count(), name).toBe(list.flatMap(({ items }) => items).length)
    lies.push(...(await onEachOther(page)).map((one) => `${name}: ${one}`))
    if (before) { await set(before, list); const old = await onEachOther(before); if (old.length) { was += 1; console.log(`BEFORE ${name}: ${old.length} on each other`) } }
  }
  if (before) console.log(`BEFORE ${was} of ${all.length} cases with something on something else`)
  expect(lies).toEqual([])
})

test('keeping one leaves the other there, against the note as it is now; a quick second press keeps nothing', async ({ browser }) => {
  const page = await open(browser, DESK)
  await set(page, [MOVE, WORDS])
  const keep = page.locator('[data-note-row="i10"] [data-note-button="keep"]'), box = await keep.boundingBox()
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(700)
  expect(await page.evaluate(() => window.page.did)).toEqual(['keep act1'])
  expect(await page.evaluate(() => window.page.note('n1'))).toMatchObject({ x: 7780, text: 'Plan' })
  await expect(page.locator('[data-note-row]')).toHaveText(/Research agent.*Plan the launch for March/)
  await page.locator('[data-note-button="keep"]').click()
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.page.note('n1'))).toMatchObject({ x: 7780, text: 'Plan the launch for March' })
  await expect(page.locator('[data-note-row]')).toHaveCount(0)
})

test('a change whose note was taken away is still there and says that it no longer fits', async ({ browser }) => {
  const page = await open(browser, DESK)
  await set(page, [GOES, WORDS])
  await page.locator('[data-note-row="i30"] [data-note-button="keep"]').click()
  await expect(page.locator('[data-note-row]')).toHaveCount(1)
  await expect(page.locator('[data-note-row]')).toHaveText(/Research agent.*No longer fits: the note is gone.*OK/)
  await expect(page.locator('[data-note-button="keep"]')).toHaveCount(0)
  // where the note stood, not in a corner
  const [card, beside] = await Promise.all([page.locator('[data-note-rows]').boundingBox(), page.locator('[data-node-id="n3"]').first().boundingBox()])
  expect([Math.abs(card.x - beside.x) < 4, card.y < beside.y]).toEqual([true, true])
  await shot(page, '1440-gone')
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /^OK/ }).click()
  await expect(page.locator('[data-note-row]')).toHaveCount(0)
  expect(await page.evaluate(() => window.page.did)).toEqual(['keep act3', 'discard act2'])
})

test('with the keyboard: in the order of the rows, each says whose it is and shows its change, and goes on at the next row', async ({ browser }) => {
  const page = await open(browser, DESK)
  await set(page, [MOVE, WORDS, GOES])
  const names = await page.locator('[data-note-button]').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))
  expect(names.map((one) => /(?:from|as) (.+?)(?::| suggests)/.exec(one)[1])).toEqual(['Ada’s agent', 'Ada’s agent', 'Research agent', 'Research agent', 'Planner', 'Planner'])
  expect(names[4]).toBe('Remove the note, as Planner suggests')
  expect(names[0]).toBe('Keep the suggestion from Ada’s agent: moving it left')
  await page.locator('[data-note-button]').first().focus()
  await expect(page.locator('[data-suggested-note="n1"]')).toHaveCount(1)
  await page.waitForTimeout(500)
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-note-row]')).toHaveCount(2)
  await page.waitForTimeout(100)
  expect(await page.evaluate(() => document.activeElement.getAttribute('aria-label'))).toBe(names[2].replace('“Plan the', '“Plan the'))
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement.getAttribute('aria-label'))).toBe(names[3])
})

test('pointing at a row shows that change on the note, and leaving it puts the note back', async ({ browser }) => {
  const page = await open(browser, DESK)
  await set(page, [MOVE, WORDS])
  const real = () => page.evaluate(() => getComputedStyle(window.page.engine.getNode('n1').svgGroup.node).opacity)
  const drawn = () => page.evaluate(() => { const one = window.page.engine.nodes.one('suggested-n1'); return one ? [one.options.x, one.options.text] : null })
  await page.locator('[data-note-row="i10"] p').hover(); await page.waitForTimeout(500)
  expect([await real(), await drawn()]).toEqual(['0.25', [7780, 'Plan']])
  await page.locator('[data-note-row="i20"] p').hover(); await page.waitForTimeout(500)
  expect([await real(), await drawn()]).toEqual(['0', [8000, 'Plan the launch for March']])
  // one dashed line round the note, in the color of the agent whose row it is
  expect(await page.locator('[data-suggestion-outline]').evaluateAll((all) => all.filter((one) => getComputedStyle(one).display !== 'none').map((one) => one.closest('[data-suggestion]').dataset.suggestion))).toEqual(['i20'])
  await page.mouse.move(700, 60); await page.waitForTimeout(400)
  expect([await real(), await drawn()]).toEqual(['1', null])
})

test('the rows go with their note as the view moves', async ({ browser }) => {
  const page = await open(browser, DESK)
  await set(page, [MOVE, WORDS])
  const away = () => page.evaluate(() => { const card = document.querySelector('[data-note-rows]').getBoundingClientRect(), note = document.querySelector('[data-node-id="n1"]').getBoundingClientRect(); return [card.left - note.left, card.top - note.bottom].map(Math.round) })
  const was = await away()
  await page.evaluate(() => window.page.engine.panBy({ x: -160, y: 90 }))
  expect(await away()).toEqual(was)
})

test('somebody who may only look sees who suggests what, and no buttons', async ({ browser }) => {
  for (const viewport of [DESK, PHONE]) {
    const page = await open(browser, viewport, { query: 'edit=0' })
    await set(page, [MOVE, WORDS])
    await expect(page.locator('[data-note-row]')).toHaveCount(2)
    await expect(page.locator('[data-note-button], [data-keep-bar-button]')).toHaveCount(0)
  }
})

test('on a phone each agent has a row a finger can press, two in sight and the others behind "1 more"', async ({ browser }) => {
  const page = await open(browser, PHONE)
  await set(page, [MOVE, WORDS, GOES])
  await expect(page.locator('[data-keep-row]')).toHaveCount(2)
  await expect(page.locator('[data-suggestion-button]:visible')).toHaveCount(0)
  const small = await page.locator('.sb-keep-bar button').evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).filter(({ width, height }) => width < 44 || height < 44).length)
  expect(small).toBe(0)
  await page.getByRole('button', { name: '1 more' }).tap()
  await expect(page.locator('[data-keep-row]')).toHaveCount(3)
  await page.waitForTimeout(500)
  // a removal is never behind a Keep
  await expect(page.locator('[data-keep-row="agent3"]')).toHaveText(/Planner.*Plan: removing it.*Remove note.*Discard/)
  await expect(page.locator('[data-keep-row="agent3"]')).not.toContainText('Keep')
  await page.locator('[data-keep-row="agent2"] [data-keep-bar-button="keep"]').tap()
  await expect(page.locator('[data-keep-row]')).toHaveCount(2)
  expect(await page.evaluate(() => [window.page.did, window.page.note('n1').text])).toEqual([['keep act2'], 'Plan the launch for March'])
})

test('a slate that is still opening calls no note gone', async ({ browser }) => {
  const page = await open(browser, DESK)
  const later = agent(1, NAMES[0], [['update', 'late', { text: 'New words' }]])
  await set(page, [later])
  await expect(page.locator('[data-note-row]')).toHaveCount(0)
  await page.evaluate(() => window.page.add({ id: 'late', text: 'Comes later', xPos: 8000, yPos: 8330 }))
  await expect(page.locator('[data-note-row]')).toHaveText(/New words.*Keep.*Discard/)
  await set(page, [agent(2, NAMES[1], [['update', 'never', { text: 'New words' }]])])
  await expect(page.locator('[data-note-row]')).toHaveText(/No longer fits/, { timeout: 8000 })
})

test('the only change at a note shows on it with nobody pointing, and steps aside while the note is in hand', async ({ browser }) => {
  const page = await open(browser, DESK), drawn = (id) => page.locator(`[data-suggested-note="${id}"]`).count()
  await set(page, [agent(1, NAMES[0], [['update', 'n1', { x: 7780 }], ['update', 'n4', { text: 'Learn from it' }]]), agent(2, NAMES[1], [['update', 'n4', { text: 'Other' }]])])
  expect([await drawn('n1'), await drawn('n4')], 'one change: shown; two: not before somebody points').toEqual([1, 0])
  await shot(page, '1440-alone')
  await page.evaluate(() => window.page.engine.selectNodes([window.page.engine.getNode('n1')])); await page.waitForTimeout(500)
  expect(await drawn('n1')).toBe(0)
  await page.evaluate(() => window.page.engine.clearSelection()); await page.waitForTimeout(700)
  expect(await drawn('n1')).toBe(1)
  await set(page, [])
  expect([await drawn('n1'), await page.evaluate(() => getComputedStyle(window.page.engine.getNode('n1').svgGroup.node).opacity)]).toEqual([0, '1'])
})

test('words that are cut are read whole: pointed at, by keyboard, and by a screen reader; on a phone with a tap', async ({ browser }) => {
  const long = 'Plan the launch for March with the whole team, the partners in Lisbon and the people who answer the phone', list = [agent(1, NAMES[0], [['update', 'n1', { text: long, x: 7780 }]]), WORDS]
  const page = await open(browser, DESK)
  await set(page, list)
  const whole = page.locator('[data-note-row="i10"] .sb-note-whole')
  await expect(whole).toHaveCount(0)
  await page.locator('[data-note-row="i10"] p').first().hover()
  await expect(whole).toBeVisible(); await expect(whole).toContainText(long)
  await shot(page, '1440-whole')
  await page.mouse.move(700, 60); await expect(whole).toHaveCount(0)
  await page.locator('[data-note-row="i10"] button').first().focus()
  await expect(whole).toBeVisible()
  expect(await page.locator('[data-note-row="i10"] button').first().getAttribute('aria-label')).toBe(`Keep the suggestion from Ada’s agent: “${long}” and moving it left`)
  const phone = await open(browser, PHONE)
  await set(phone, list)
  const row = phone.locator('[data-keep-row="agent1"]')
  expect(await row.innerText()).not.toContain(long)
  await row.locator('.sb-keep-name').tap()
  await expect(row).toContainText(long)
  await shot(phone, '390-whole')
})

test('one agent on a phone: one change is a row that says it, several say how many and what goes', async ({ browser }) => {
  const page = await open(browser, PHONE)
  await set(page, [MOVE])
  await expect(page.locator('[data-keep-row]')).toHaveText(/Ada’s agent.*Plan: moving it left.*Keep.*Discard/)
  await expect(page.locator('.sb-keep-bar')).not.toContainText(' all')
  await set(page, [agent(1, NAMES[0], [['update', 'n1', { x: 7780 }], ['remove', 'n2'], ['update', 'n3', { text: 'Ship it' }]])])
  await expect(page.locator('.sb-keep-bar')).toContainText('3 changes, removes 1 note')
  await expect(page.locator('.sb-keep-bar')).toContainText('Keep all')
  await shot(page, '390-several')
  await set(page, [agent(1, NAMES[0], [['remove', 'n1'], ['remove', 'n2']])])
  await expect(page.locator('.sb-keep-main')).toHaveText('Remove 2 notes')
})

const mid = async (locator) => { const { x, y, width, height } = await locator.boundingBox(); return [x + width / 2, y + height / 2] }
const did = (page) => page.evaluate(() => window.page.did)
const words = (n, node, text = 'New words') => agent(n, NAMES[n - 1], [['update', node, { text }]])
const focus = (page) => page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.id ?? document.activeElement.tagName)

test('Enter held down keeps one row, not the next as well', async ({ browser }) => {
  for (const viewport of [DESK, PHONE]) {
    const page = await open(browser, viewport)
    await set(page, [words(1, 'n1'), agent(3, 'Planner', [['remove', 'n1']])])
    await page.locator('[data-note-button="keep"], [data-keep-row] [data-keep-bar-button="keep"]').first().focus()
    for (let i = 0; i < 40; i += 1) { await page.keyboard.down('Enter'); await page.waitForTimeout(35) }
    await page.keyboard.up('Enter'); await page.waitForTimeout(300)
    expect([await did(page), Boolean(await page.evaluate(() => window.page.note('n1')))], `${viewport.width}`).toEqual([['keep act1'], true])
  }
})

test('a row that would now do something else, or stands somewhere else, takes no press yet', async ({ browser }) => {
  const phone = await open(browser, PHONE)
  await set(phone, [words(1, 'n1'), words(2, 'n2')])
  const more = [words(1, 'n1'), words(2, 'n2'), { ...agent(1, NAMES[0], []), actionId: 'act9', items: agent(9, 'x', [['remove', 'n3'], ['remove', 'n4']]).items }]
  for (const wait of [60, 250]) {
    await set(phone, [words(1, 'n1'), words(2, 'n2')])
    const at = await mid(phone.locator('[data-keep-row="agent1"] [data-keep-bar-button="keep"]'))
    await phone.evaluate((all) => window.page.set(all), more)
    await phone.waitForTimeout(wait)
    await phone.touchscreen.tap(...at); await phone.waitForTimeout(300)
    expect(await did(phone), `${wait} ms`).toEqual([])
  }
  await phone.waitForTimeout(400)
  await phone.touchscreen.tap(...await mid(phone.locator('[data-keep-row="agent1"] [data-keep-bar-button="keep"]'))); await phone.waitForTimeout(400)
  expect(await did(phone)).toEqual(['keep act1,act9,act9'])
  // on the desk: another change of the same agent, in the same row
  const page = await open(browser, DESK)
  await set(page, [words(1, 'n1')])
  await page.mouse.move(...await mid(page.locator('[data-note-button="keep"]')))
  await page.evaluate((all) => window.page.set(all), [words(1, 'n1', 'Very much other words')]); await page.waitForTimeout(100)
  await page.mouse.move(...await mid(page.locator('[data-note-button="keep"]')))
  await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(200)
  expect(await did(page)).toEqual([])
  // and a row that comes to stand elsewhere, as its note is moved
  await page.waitForTimeout(500)
  await page.evaluate(() => { const it = window.page; it.engine.nodes.remove('n1'); it.add({ id: 'n1', text: 'Plan', xPos: 7700, yPos: 8000 }) })
  const from = (await page.locator('[data-note-rows]').boundingBox()).x
  await expect.poll(async () => (await page.locator('[data-note-rows]').boundingBox()).x, { intervals: [20] }).not.toBe(from)
  const [x, y] = await mid(page.locator('[data-note-button="keep"]'))
  await page.mouse.click(x, y); await page.waitForTimeout(100)
  expect(await did(page)).toEqual([])
  await page.waitForTimeout(500); await page.mouse.click(x, y); await page.waitForTimeout(200)
  expect(await did(page)).toEqual(['keep act1'])
})

test('a note somebody writes in stays as they write it: pointing at its row neither shows the change nor opens a box', async ({ browser }) => {
  const page = await open(browser, DESK), long = 'Plan the launch for March with the whole team, the partners in Lisbon and the people who answer the phone'
  const state = () => page.evaluate(() => ({ shown: Boolean(window.page.engine.nodes.one('suggested-n1')), seen: getComputedStyle(window.page.engine.getNode('n1').svgGroup.node).opacity, box: document.querySelectorAll('.sb-note-whole').length }))
  await set(page, [words(1, 'n1', long)])
  const row = page.locator('[data-note-row="i10"] p').first(), at = await mid(row)
  await page.mouse.dblclick(...await mid(page.locator('[data-node-id="n1"]').first())); await page.waitForTimeout(400)
  await page.keyboard.press('End'); await page.keyboard.type(' for our spring launch')
  await page.mouse.move(...at, { steps: 5 }); await page.waitForTimeout(500)
  await page.keyboard.type(' with everybody')
  await page.waitForTimeout(400)
  await shot(page, '1440-writing')
  expect(await state()).toEqual({ shown: false, seen: '1', box: 0 })
  await page.mouse.click(1300, 100); await page.waitForTimeout(700)
  expect((await page.evaluate(() => window.page.note('n1'))).text).toContain('for our spring launch with everybody')
  // and once they are done, pointing shows it again
  await page.mouse.move(...await mid(row)); await page.waitForTimeout(600)
  expect([(await state()).shown, (await state()).box]).toEqual([true, 1])
})

test('the keyboard is never taken from somebody who writes', async ({ browser }) => {
  for (const [name, flags] of [['a slow answer', { slow: 900 }], ['the answer was no, and the row goes later', { refuse: true }]]) {
    const page = await open(browser, DESK)
    await page.evaluate((more) => Object.assign(window.page, more), flags)
    await set(page, [words(1, 'n1'), words(2, 'n1', 'Others')])
    await page.locator('[data-note-button]').first().focus(); await page.waitForTimeout(500)
    await page.keyboard.press('Enter'); await page.waitForTimeout(200)
    await page.evaluate(() => { const box = document.body.appendChild(document.createElement('textarea')); box.id = 'mine'; box.style.cssText = 'position:fixed;left:0;bottom:0;z-index:99'; box.focus() })
    await page.keyboard.type('abc')
    await page.waitForTimeout(1300)
    if (flags.refuse) await page.evaluate(() => window.page.set(window.page.now().slice(1)))
    await page.waitForTimeout(300)
    await page.keyboard.type('def')
    expect([await page.evaluate(() => document.getElementById('mine').value), await focus(page)], name).toEqual(['abcdef', 'mine'])
  }
  // the answer was no; they press a note and type into it: the row that goes later does not take the keyboard
  const page = await open(browser, DESK)
  await page.evaluate(() => { window.page.refuse = true })
  await set(page, [words(1, 'n1'), words(2, 'n1', 'Others')])
  await page.locator('[data-note-button]').first().focus(); await page.waitForTimeout(500)
  await page.keyboard.press('Enter'); await page.waitForTimeout(200)
  await page.mouse.click(...await mid(page.locator('[data-node-id="n4"]').first())); await page.waitForTimeout(300)
  await page.evaluate(() => window.page.set(window.page.now().slice(1))); await page.waitForTimeout(300)
  await page.keyboard.type('Learned'); await page.waitForTimeout(200)
  await page.mouse.click(1300, 100); await page.waitForTimeout(500)
  expect([await did(page), (await page.evaluate(() => window.page.note('n4'))).text]).toEqual([['keep act1'], expect.stringContaining('earned')])
})

test('with a note selected the keys of a row are the row’s: Enter keeps, Delete takes no note away; Undo, Escape and Tab go on', async ({ browser }) => {
  for (const viewport of [DESK, PHONE]) for (const key of ['Enter', 'Space', 'Delete', 'Backspace', 'ArrowLeft', 'x']) {
    const page = await open(browser, viewport)
    await set(page, [words(1, 'n1')])
    await page.evaluate(() => window.page.engine.selectNodes([window.page.engine.getNode('n3')])); await page.waitForTimeout(500)
    await page.locator('[data-note-button="keep"], [data-keep-bar-button="keep"]').focus()
    await page.keyboard.press(key); await page.waitForTimeout(250)
    expect([await did(page), await page.evaluate(() => window.page.note('n3')), await page.locator('[contenteditable="true"]').count()], `${viewport.width} ${key}`).toEqual([['Enter', 'Space'].includes(key) ? ['keep act1'] : [], { x: 8000, y: 8200, text: 'Ship' }, 0])
    await page.context().close()
  }
  const page = await open(browser, DESK)
  await set(page, [words(1, 'n1')])
  await page.evaluate(() => { window.heard = []; document.addEventListener('keydown', ({ key }) => window.heard.push(key)); window.page.engine.selectNodes([window.page.engine.getNode('n3')]) })
  await page.locator('[data-note-button="keep"]').focus()
  await page.keyboard.press('Control+z'); await page.keyboard.press('Escape'); await page.keyboard.press('Tab')
  expect(await page.evaluate(() => window.heard)).toEqual(['Control', 'z', 'Escape', 'Tab'])
  expect(await page.evaluate(() => window.page.engine.getSelectedNodes().length)).toBe(0)
})

// What the person asked Ask Slatebox to change on the same note: it is what they are asked to keep, so it is what they see there.
const asks = (page, text) => page.evaluate((words) => {
  const one = JSON.parse(window.page.engine.exportJSON()).nodes.find(({ options }) => options.id === 'n1')
  window.page.ask(words && { canvas: { nodes: [], links: [], changed: [{ options: { ...one.options, text: words, backgroundColor: '#ff8a8a' }, relationships: { associations: [] } }] } })
}, text)
/** What lies on top at the note: its preview, a suggestion, or the note itself. */
const onTop = (page) => page.evaluate(() => [...document.querySelectorAll('[data-node-id]')].filter((one) => one.dataset.nodeId.includes('n1') && Number(getComputedStyle(one).opacity) > 0.5 && getComputedStyle(one).visibility !== 'hidden').at(-1)?.dataset.nodeId)
for (const order of ['the row first', 'the preview first', 'two rows first']) {
  test(`a preview on a note with a row (${order}): the preview is what is seen, a row shows its change when pointed at`, async ({ browser }) => {
    const page = await open(browser, DESK), rows = order === 'two rows first' ? [WORDS, MOVE] : [WORDS], preview = 'preview-n1'
    if (order === 'the preview first') await asks(page, 'As I asked')
    await set(page, rows)
    if (order !== 'the preview first') await asks(page, 'As I asked')
    await expect.poll(() => onTop(page)).toBe(preview)
    // fitted anew while it waits: drawn again, still on top
    await asks(page, 'As I asked, fitted'); await page.waitForTimeout(700)
    expect(await onTop(page)).toBe(preview)
    await page.locator('[data-note-row]').first().hover()
    await expect.poll(() => onTop(page)).toMatch(/^suggested-/)
    await page.mouse.move(5, 5)
    await expect.poll(() => onTop(page)).toBe(preview)
    await asks(page, null)
    if (order !== 'two rows first') await expect.poll(() => onTop(page)).toMatch(/^suggested-/)
    await page.context().close()
  })
}

// Asked to take the note away: its place is empty, as after Keep, whatever an agent suggests for it.
const goes = (page, gone = ['n1']) => page.evaluate((ids) => window.page.ask(ids && { canvas: { nodes: [], links: [], changed: [], gone: ids } }), gone)
const nothing = async (page) => { await page.waitForTimeout(700); await expect.poll(() => onTop(page)).toBe(undefined) }
for (const order of ['the row first', 'the preview first', 'two rows first', 'no row']) {
  test(`a preview that takes the note away (${order}): the place is empty, a row shows its change when pointed at`, async ({ browser }) => {
    const page = await open(browser, DESK), rows = { 'two rows first': [WORDS, MOVE], 'no row': [] }[order] ?? [WORDS]
    if (order === 'the preview first') await goes(page)
    if (rows.length) await set(page, rows)
    if (order !== 'the preview first') await goes(page)
    await nothing(page)
    // drawn again while it waits, with another note going too
    await goes(page, ['n1', 'n4']); await nothing(page)
    if (rows.length) {
      await page.locator('[data-note-row]').first().hover()
      await expect.poll(() => onTop(page)).toMatch(/^suggested-/)
      await page.mouse.move(5, 5)
      await nothing(page)
    }
    // discarded: the note is there again, with the one row's change on it as before
    await goes(page, null)
    await expect.poll(() => onTop(page)).toMatch(rows.length === 1 ? /^suggested-/ : /^n1$/)
    await page.context().close()
  })
}

// (their labels begin alike, "Mara's agent · …", and on a phone the end was cut off: three rows of one name)
test('a phone tells the agents of one person apart, and the two buttons of a row stay side by side', async ({ browser }) => {
  for (const width of [390, 360, 320]) {
    const page = await open(browser, { width, height: 844 }), of = (one, name) => ({ ...one, label: `Mara's agent · ${name}` })
    await set(page, [of(MOVE, 'claude-code'), of(WORDS, 'codex'), of(GOES, 'planner')])
    await page.locator('[data-keep-bar-button="more"]').tap()
    await page.waitForTimeout(700)
    await shot(page, `${width}-one-person`)
    const rows = await page.locator('[data-keep-row]').evaluateAll((all) => all.map((row) => {
      const name = row.querySelector('.sb-keep-name b'), buttons = [...row.querySelectorAll('.sb-keep-two button')].map((one) => one.getBoundingClientRect()), bar = row.getBoundingClientRect()
      return { name: name.textContent, whole: name.scrollHeight <= name.clientHeight + 1 && name.scrollWidth <= name.clientWidth, beside: new Set(buttons.map(({ top }) => Math.round(top))).size === 1, inside: buttons.every(({ left, right }) => left >= bar.left && right <= bar.right + .5) }
    }))
    expect(rows, `${width}`).toEqual(['claude-code', 'codex', 'planner'].map((name) => ({ name: `Mara's agent · ${name}`, whole: true, beside: true, inside: true })))
    await page.context().close()
  }
})
