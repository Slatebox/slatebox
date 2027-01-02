// The slate's outline beside the canvas (SlateOutline.jsx in SlateDrawer.jsx), in a real browser on the real engine: what the list
// says, its keys, where the keyboard is while others change the slate, and boards of every kind.
// No app is needed: the page (fixtures/outline) is bundled here. The order alone: slate-reading.test.mjs; hidden notes: outline-seen.test.mjs.
//   npx playwright test -c scripts/playwright.config.mjs outline-panel.spec.mjs
// Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or SLATEBOXJS_ROOT) or this repo's.
// OUTLINE_SHOTS=<folder> also leaves pictures there, and boards.txt: every board of the library as it is read.
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const HERE = dirname(fileURLToPath(import.meta.url)), APP = resolve(HERE, '../web/app'), PAGE = join(HERE, 'fixtures/outline')
const ORIGIN = 'http://outline.test', SHOTS = process.env.OUTLINE_SHOTS
const LIBRARY = resolve(HERE, '../self-host/rootfs/opt/slatebox/library-snapshot/packages')
const FONT = readFileSync(join(APP, 'public/fonts/manrope/manrope-latin-wght-normal.woff2'))

test.setTimeout(90000)
let out = null
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('outline-panel.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'outline-'))
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  await build({
    entryPoints: [join(PAGE, 'page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: join(PAGE, 'stubs.jsx') }))
      b.onResolve({ filter: /\/(SlateSettings|SlateStyle|ImportedFrom)$/ }, () => ({ path: join(PAGE, 'stubs.jsx') }))
      b.onResolve({ filter: /^@app\// }, (one) => ({ path: join(APP, one.path.slice(5)) }))
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
    } }],
  })
})
test.afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 }, SMALL = { width: 320, height: 640 }
const note = (id, text, x, y, lines = [], more = {}) => ({ options: { id, text, xPos: x, yPos: y, width: 160, height: 80, backgroundColor: '#dbeafe', foregroundColor: '#1f2937', ...more },
  relationships: { associations: lines.map(([childId, label = ''], i) => ({ id: `${id}-${i}`, parentId: id, childId, label, showChildArrow: true })) } })
const PURCHASE = { options: { name: 'Buying' }, nodes: [note('in', 'Request arrives', 0, 200, [['limit']]), note('limit', 'Under the limit?', 300, 200, [['ok', 'yes'], ['ask', 'no']]), note('ok', 'Approve', 600, 80, [['archive']]),
  note('ask', 'Ask the manager', 600, 320, [['archive']]), note('archive', 'Archive', 900, 200)] }

async function open(browser, viewport = DESK, slate = PURCHASE) {
  const touch = viewport.width < 600, page = await (await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' })).newPage()
  page.broken = []
  page.on('pageerror', (error) => page.broken.push(error.message))
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>@font-face{font-family:Manrope;src:url(/font.woff2)}body{margin:0;font-family:Manrope}
      #all{display:flex;height:100dvh;flex-direction:column}#middle{position:relative;flex:1 1 0;min-width:0;min-height:0}#canvas{width:100%;height:100%}#side{display:contents}@media(min-width:1000px){#all{flex-direction:row}}</style>
      <div id="all"><div id="middle"><div id="link"></div><div id="canvas"></div></div><div id="side"></div></div><script type="module" src="/page.js"></script>` })
    if (pathname === '/font.woff2') return route.fulfill({ contentType: 'font/woff2', body: FONT })
    const file = join(out, basename(pathname))
    return existsSync(file) ? route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`${ORIGIN}/`)
  await page.waitForFunction(() => window.page?.engine)
  await page.evaluate((json) => window.page.load(json), slate)
  await page.evaluate(() => document.fonts.ready)
  return page
}
const show = async (page) => { await page.evaluate(() => window.page.open()); await expect(page.locator('[data-outline-note]').first()).toBeVisible(); await page.waitForTimeout(120) }
const lines = (page) => page.locator('[data-outline-note]').evaluateAll((all) => all.map((one) => one.textContent))
const on = (page) => page.evaluate(() => document.activeElement?.dataset?.outlineNote ?? document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName)
const change = async (page, fn, arg) => { await page.evaluate(fn, arg); await page.waitForTimeout(450) }
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }) }

test('every board of the library, as it is read', async ({ browser }) => {
  test.skip(!SHOTS, 'only to be looked at')
  const said = []
  for (const file of globSync(join(LIBRARY, '*.json')).sort()) {
    const { workshop } = JSON.parse(readFileSync(file, 'utf8')).content
    if (!workshop) continue
    const page = await open(browser, DESK, { options: { name: 'Board' }, nodes: [] })
    const failed = await page.evaluate((board) => window.page.board(board).then(() => '', (error) => error.message), workshop)
    await page.waitForTimeout(300)
    const { read, raw } = await page.evaluate(() => ({ read: window.page.read(), raw: window.page.engine.nodes.allNodes.map((n) => [n.options.id, String(n.options.text).slice(0, 40), n.svgGroup?.node?.getAttribute('aria-label') ?? '', ['x', 'y', 'width', 'height'].map((k) => Math.round(n.options[k])).join(), n.svgGroup?.node?.getAttribute('opacity')].join(' | ')) }))
    said.push(`\n=== ${basename(file).split('.')[0]} kind=${workshop.kind} ${failed} ${read.count}`, ...read.items.map((i) => '  '.repeat(i.depth) + (i.heading ? '# ' : '- ') + i.says), 'RAW', ...raw)
    await page.context().close()
  }
  writeFileSync(join(SHOTS, 'boards.txt'), said.join('\n'))
})

const board = (name) => JSON.parse(readFileSync(join(LIBRARY, `builtin-${name}.slatebox.json`), 'utf8')).content.workshop
const read = async (page, ...boards) => {
  for (const [i, one] of boards.entries()) await page.evaluate(([given, n]) => window.page.board(given, n ? { scope: 'b2', origin: { x: 400, y: 900 } } : {}), [one, i])
  await page.waitForTimeout(300)
  return page.evaluate(() => { const { count, items } = window.page.read(); return [count, ...items.map(({ depth, heading, says }) => `${'  '.repeat(depth)}${heading ? '# ' : '- '}${says}`)] })
}
test('a board: its title a heading, each lane one in the board\'s own words, its cards with what stands on them, no grips and no keys', async ({ browser }) => {
  const page = await open(browser, DESK, { options: { name: 'Board' }, nodes: [] })
  expect(await read(page, board('must-should-could'), board('pros-cons'))).toEqual(['8 notes, 8 lanes, 2 boards', '# Must, should, could', '  # Must, 2 of 3', '    - Sign-in', '    - Exports', '  # Should, 1 card', '    - Dark mode', '  # Could, 0 of 2', "  # Won't, 0 cards",
    '# Pros and cons', '  # Pros, 2 cards, weighing 4', '    - Faster to launch, weight 3', '    - The team knows it', '  # Cons, 1 card, weighing 2', '    - Locks us to one vendor, weight 2', '  # Criteria, 1 card', '    - Support within a day', '  # Costs, 1 card', '    - Licenses for 12 people'])
  await show(page)
  await expect(page.getByRole('heading', { level: 4, name: 'Should, 1 card' })).toBeVisible()
  await shot(page, 'board-1440')
  // in the list a card is a note like any other: Enter shows it on the board; on the board's name, its first lane
  const chosen = async (id) => { await page.locator(`[data-outline-note="${id}"]`).press('Enter'); await page.waitForTimeout(300); return page.evaluate(() => window.page.engine.getSelectedNodes().map((one) => one.options.id)) }
  const card = `card-${board('must-should-could').cards.find(({ label }) => label === 'Dark mode').id}`
  expect(await chosen(card)).toEqual([card])
  expect(await chosen('board:b2')).toEqual(['b2:lane-pros'])
  expect(await page.evaluate(() => document.activeElement.dataset.outlineNote)).toBe('board:b2')
  expect(page.broken).toEqual([])
})
test('a board that says what is under what, or what waits for what, is read that way', async ({ browser }) => {
  const of = async (name) => { const page = await open(browser, DESK, { options: { name: 'Board' }, nodes: [] }), all = await read(page, board(name)); await page.close(); return all.slice(2) }
  expect(await of('discovery-tree')).toEqual(['  # Parked ideas, 2 not placed yet', '    - Templates gallery', '    - Slack digest', '  # Discovery tree, 7 cards', '    - Activation to 40%, 4 notes', '      - Onboarding is slow, 2 notes', '        - Guided setup', '        - CSV import',
    '      - Data trust, 1 note', '        - Reconcile with finance', '      - Hard to share results'])
  expect(await of('launch-plan')).toEqual(['  # Product, 2 tasks · 1 on the critical path', '    - Design · 4d, leads to Build · 6d', '    - Copy · 2d, leads to Launch post · 2d', '  # Engineering, 2 tasks · 2 on the critical path', '    - Build · 6d, leads to QA · 2d', '    - QA · 2d', '  # Marketing, 1 task · 0 on the critical path', '    - Launch post · 2d'])
  const matrix = await of('impact-effort')
  expect(matrix.slice(matrix.findIndex((line) => line.includes('Do now')), matrix.findIndex((line) => line.includes('Plan it')) + 1)).toEqual(['    # Do now · 3 / 3', '      - SSO, Impact 9 · Effort 4', '      - Faster search, Impact 8 · Effort 3', '      - Exports, Impact 6 · Effort 2', '    # Plan it · 2'])
})
test('the list, in order, with headings, and where each note leads; nothing of it says what it is not', async ({ browser }) => {
  const page = await open(browser)
  await show(page)
  expect(await lines(page)).toEqual(['Request arrives, leads to Under the limit?', 'Under the limit?, leads to Approve (yes) and Ask the manager (no)', 'Approve, leads to Archive', 'Ask the manager, leads to Archive', 'Archive'])
  await expect(page.getByRole('complementary', { name: 'Outline' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Buying' }).getByRole('listitem')).toHaveCount(5)
  await expect(page.getByText('Buying: 5 notes')).toBeVisible()
  await shot(page, '1440')
  expect(page.broken).toEqual([])
})
test('frames are headings, one deeper each, with their notes in a list of their own', async ({ browser }) => {
  const page = await open(browser, DESK, { options: { name: 'Teams' }, nodes: [note('b', 'Billing', 0, 0, [], { width: 500, height: 500 }), note('t', 'Today', 20, 100, [], { width: 300, height: 300 }), note('a', 'Invoice', 60, 200), note('s', 'Support', 700, 0)] })
  await show(page)
  await expect(page.getByRole('heading', { level: 3, name: 'Billing' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 4, name: 'Today' })).toBeVisible()
  await expect(page.getByRole('heading')).toHaveCount(3) // (the panel's own)
  expect(await page.locator('[data-outline-note="a"]').evaluate((one) => { let deep = 0; for (let at = one.closest('ul'); at; at = at.parentElement.closest('ul')) deep += 1; return deep })).toBe(3)
  await shot(page, 'frames-1440')
})
test('one stop of the Tab key; the arrows, Home and End go through it; Enter shows the note and the keyboard stays', async ({ browser }) => {
  const page = await open(browser)
  await show(page)
  expect(await on(page)).toBe('in')
  const went = []
  for (const key of ['ArrowDown', 'ArrowDown', 'End', 'ArrowDown', 'ArrowUp', 'Home', 'ArrowUp', 'ArrowDown']) { await page.keyboard.press(key); went.push(await on(page)) }
  expect(went).toEqual(['limit', 'ok', 'archive', 'archive', 'ask', 'in', 'in', 'limit'])
  const before = await page.evaluate(() => JSON.stringify(window.page.engine.exportJSON())), spoken = () => page.evaluate(() => document.querySelector('#canvas [aria-live]').textContent)
  await page.evaluate(() => window.page.engine.announce('Before', false))
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  expect(await spoken(), 'the list has just said it').toBe('Before')
  expect(await page.evaluate(() => window.page.engine.getSelectedNodes().map((one) => one.options.id))).toEqual(['limit'])
  expect(await on(page)).toBe('limit')
  await expect(page.locator('[data-outline-note="limit"]')).toHaveAttribute('aria-current', 'true')
  // Delete and Backspace are for the canvas; the arrows move no note
  for (const key of ['Delete', 'Backspace', 'ArrowDown', 'ArrowUp']) await page.keyboard.press(key)
  expect(await page.evaluate(() => JSON.stringify(window.page.engine.exportJSON()))).toBe(before)
  await page.keyboard.press('Shift+Tab')
  expect(await on(page)).toBe('Close outline')
  await page.keyboard.press('Tab')
  expect(await on(page)).toBe('limit')
  await page.keyboard.press('Tab')
  expect(await on(page)).not.toMatch(/^(in|ok|ask|archive)$/)
})
test('a click with the mouse keeps the keyboard in the list, and Delete deletes nothing', async ({ browser }) => {
  const page = await open(browser)
  await show(page)
  await page.locator('[data-outline-note="ok"]').click()
  await page.waitForTimeout(300)
  await page.keyboard.press('Delete')
  await page.keyboard.press('ArrowDown')
  expect(await on(page)).toBe('ask')
  expect(await page.evaluate(() => window.page.engine.nodes.allNodes.length)).toBe(5)
})
test('the first Tab stop opens it, and Escape goes back there', async ({ browser }) => {
  const page = await open(browser)
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement.textContent)).toBe('Open the outline')
  await shot(page, 'link-1440')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-outline-note]').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  expect(await page.evaluate(() => [window.page.isOpen(), document.activeElement.textContent])).toEqual([false, 'Open the outline'])
})
test('whatever others do, the keyboard stays on its note: 20 changes; one that is deleted hands on to the next', async ({ browser }) => {
  const page = await open(browser)
  await show(page)
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown')
  for (let i = 0; i < 20; i += 1) {
    await change(page, (n) => {
      const { engine } = window.page, one = (id) => engine.nodes.one(id)
      if (n % 4 === 0) engine.nodes.add({ id: `new${n}`, text: `New ${n}`, x: 100 * n, y: n % 8 ? -300 : 700, width: 120, height: 60 })
      if (n % 4 === 1) one('ok').position(600 + n * 20, 80 + (n % 2 ? 400 : 0))
      if (n % 4 === 2) one('ok').setText(`Approve ${n}`)
      if (n % 4 === 3) one('in').position(n * 30, n % 8 === 3 ? 900 : 200)
    }, i)
    expect(await on(page), `change ${i}`).toBe('ok')
  }
  expect((await lines(page)).join()).toContain('Approve 18')
  const next = await page.evaluate(() => { const all = [...document.querySelectorAll('[data-outline-note]')].map((one) => one.dataset.outlineNote); return all[all.indexOf('ok') + 1] ?? all.at(-2) })
  await change(page, () => window.page.engine.nodes.remove('ok'))
  expect(await on(page)).toBe(next)
  await expect(page.getByRole('status')).toHaveText('The note you were on is gone.')
  expect(page.broken).toEqual([])
})
test('a note that is moved takes its new place in the list', async ({ browser }) => {
  const page = await open(browser, DESK, { options: { name: 'Three' }, nodes: [note('a', 'A', 0, 0), note('b', 'B', 300, 0), note('c', 'C', 600, 0)] })
  await show(page)
  await change(page, () => window.page.engine.nodes.one('a').position(900, 0))
  expect(await lines(page)).toEqual(['B', 'C', 'A'])
})
test('with the keyboard elsewhere nothing pulls it here; a note selected on the canvas is marked, and the list begins there', async ({ browser }) => {
  const page = await open(browser)
  await show(page)
  await page.evaluate(() => document.activeElement.blur())
  await change(page, () => window.page.engine.nodes.one('ok').setText('Approved'))
  expect(await on(page)).toBe('BODY')
  await change(page, () => window.page.engine.selectNodes([window.page.engine.nodes.one('ask')]))
  await expect(page.locator('[data-outline-note="ask"]')).toHaveAttribute('aria-current', 'true')
  await expect(page.locator('[data-outline-note="ask"]')).toHaveAttribute('tabindex', '0')
  expect(await on(page)).not.toBe('ask')
})
test('a note that a board hides again goes from the list, and nothing that is said names it', async ({ browser }) => {
  const page = await open(browser)
  await show(page)
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown')
  expect(await on(page)).toBe('ok')
  // (as a board keeps one from a reader: on the canvas at opacity 0 with the engine's mark) Before the browser shows it again, its words are gone.
  const next = () => page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => done(document.querySelector('aside').textContent)) }))
  expect(await next()).toMatch(/Approve/)
  expect(await page.evaluate(() => new Promise((done) => { const el = window.page.engine.nodes.one('ok').svgGroup.node; el.setAttribute('data-workshop-reveal', ''); el.setAttribute('opacity', '0'); requestAnimationFrame(() => done(document.querySelector('aside').textContent)) }))).not.toMatch(/Approve|yes/)
  await change(page, () => { const el = window.page.engine.nodes.one('ok').svgGroup.node; window.page.hideInFiles(['ok']); el.setAttribute('data-workshop-reveal', ''); el.setAttribute('opacity', '0') })
  expect(await page.locator('aside').textContent()).not.toMatch(/Approve|yes/)
  expect(await on(page)).toBe('ask')
})
test('on a phone: under the canvas, big enough to press, nothing wider than the screen', async ({ browser }) => {
  for (const [name, size] of [['390', PHONE], ['320', SMALL]]) {
    const page = await open(browser, size, { ...PURCHASE, nodes: [...PURCHASE.nodes, note('long', 'Averyveryverylongwordthatneverendsandneverbreaksanywhereatallinthewholelist and more words after it', 0, 600)] })
    await show(page)
    const { wide, low, panel, canvas } = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, low: Math.min(...[...document.querySelectorAll('[data-outline-note]')].map((one) => one.getBoundingClientRect().height)),
      panel: document.querySelector('aside').getBoundingClientRect().top, canvas: document.getElementById('canvas').getBoundingClientRect().height }))
    expect(wide).toBeLessThanOrEqual(0)
    expect(low).toBeGreaterThanOrEqual(44)
    expect(canvas).toBeGreaterThan(120)
    expect(panel).toBeGreaterThan(120)
    await shot(page, name)
    await page.context().close()
  }
})

test('the note on the canvas says the same sentence, once the page is idle, and keeps up with the slate', async ({ browser }) => {
  const page = await open(browser), cdp = await page.context().newCDPSession(page)
  const heard = async () => { const { nodes } = await cdp.send('Accessibility.getFullAXTree'); return Object.fromEntries(nodes.filter(({ ignored, role, name }) => !ignored && role?.value === 'button' && name?.value !== 'Open the outline' && name?.value).map(({ name, description }) => [name.value, description?.value ?? ''])) }
  await expect.poll(async () => (await heard())['Under the limit?']).toBe('leads to Approve (yes) and Ask the manager (no)')
  expect((await heard()).Archive).toBe('')
  await page.evaluate(() => { const { engine } = window.page; engine.removeNode('ask') })
  await expect.poll(async () => (await heard())['Under the limit?']).toBe('leads to Approve (yes)')
  await show(page)
  expect((await lines(page))[1]).toBe('Under the limit?, leads to Approve (yes)')
  expect(page.broken).toEqual([])
})
