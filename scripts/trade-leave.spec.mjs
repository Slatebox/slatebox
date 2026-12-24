// The canvas is left while a note and a card wait to have traded places: every note is still there afterwards, and what
// was changed meanwhile is saved. A save that waited for the trade once read the slate after its canvas had closed.
// Against a local build with its relay (a disposable .invalid account, removed at the end):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs trade-leave.spec.mjs
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.use({ viewport: { width: 1440, height: 900 } })
test.setTimeout(240000)
deleteDisposableAccounts(test)

const BOARD = { version: 1, title: 'Plan', lanes: [{ id: 'next', label: 'Next' }, { id: 'doing', label: 'Doing' }],
  cards: [{ id: 'hire', label: 'Hire a tester', laneId: 'next' }, { id: 'ship', label: 'Ship it', laneId: 'doing' }] }
const NOTES = ['one', 'two', 'three', 'four', 'five']
const call = (page, name, ...args) => page.evaluate(([method, input]) => window.Meteor.callAsync(method, ...input), [name, args])
const plain = (text) => String(text ?? '').replace(/<[^>]+>/g, '')
const drawn = (page) => page.waitForFunction((ids) => document.documentElement.classList.contains('sb-drawn') && document.querySelector('#slateCanvas [data-node-id="card-hire"], #slateCanvas [data-node-id="column-next"]') &&
  ids.every((id) => window.slate?.v2?.getNode?.(id)), ['two', 'three', 'four', 'five'], { timeout: 90000 })
const middle = async (page, id) => {
  const box = await page.locator(`#slateCanvas [data-node-id="${id}"]`).first().boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height, left: box.x, top: box.y }
}
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= 12; i += 1) await page.mouse.move(from.x + ((to.x - from.x) * i) / 12, from.y + ((to.y - from.y) * i) / 12)
  await page.mouse.up()
}
const stored = async (page, key) => {
  const { slateBase } = await call(page, 'slates.open', { shareId: key })
  return { notes: Object.fromEntries((slateBase.nodes ?? []).map((note) => [note.options.id, plain(note.options.text)])),
    colors: Object.fromEntries((slateBase.nodes ?? []).map((note) => [note.options.id, note.options.backgroundColor])),
    lines: (slateBase.nodes ?? []).flatMap((note) => note.relationships?.associations ?? []).map((line) => `${line.parentId}-${line.childId}`),
    cards: slateBase.creative.model.workshop.cards.map((card) => card.label) }
}

// The saves a page sent before its trade was answered, over its connection or as it left: the ids each one names.
const early = async (page) => [...await page.evaluate(() => window.saves), ...page.leaves]
function watchLeaves(page) {
  page.leaves = [] // eslint-disable-line no-param-reassign
  page.on('request', (request) => {
    const text = request.method() === 'POST' ? request.postData() : null
    if (!text?.includes('"slates.update"')) return
    const patch = JSON.parse(text).input?.patch
    page.leaves.push(patch ? { added: patch.added.map((note) => note.options.id), changed: patch.changed.map((one) => one.id), removed: patch.removed } : 'whole')
  })
}
/** What went before the answer names only notes that were there before: never the one that waits. */
async function onlyKnown(page, label) {
  const sent = await early(page)
  console.log(`${label} sent before the answer`, JSON.stringify(sent))
  expect(sent.length).toBeGreaterThan(0)
  expect(sent).not.toContain('whole')
  expect(sent.flatMap((one) => [...one.added, ...one.changed]).filter((id) => !NOTES.includes(id))).toEqual([])
  expect(sent.flatMap((one) => one.removed)).toEqual([])
  expect(sent.flatMap((one) => one.changed)).toContain('three')
}

/**
 * A workshop of two lanes with five notes beside it, a line from two to one, and trades answered `ms` late (or refused).
 * With `fromList` the slate is opened from My slates, so the way back stays inside the app.
 */
async function start(page, { ms, refused = false, fromList = false }) {
  watchLeaves(page)
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate(([email, password]) => new Promise((ok, no) => { window.Accounts.createUser({ email, password, profile: { firstName: 'Pia', lastName: 'P' } }, (error) => (error ? no(error) : ok())) }),
    [`trade-leave-${randomUUID()}@qa.slatebox.invalid`, randomBytes(12).toString('hex')])
  await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()))
  const made = await call(page, 'creativeSlates.create', 'workshop', `draft:${JSON.stringify(BOARD)}`, randomBytes(9).toString('hex').slice(0, 17))
  const key = made.shareId ?? made
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await page.waitForFunction(() => window.slate?.v2?.addNode && document.querySelector('#slateCanvas [data-node-id="column-doing"]'), null, { timeout: 90000 })
  await page.evaluate((ids) => {
    const { v2 } = window.slate
    const all = v2.nodes.allNodes.map((node) => node.options)
    const right = Math.max(...all.map((at) => at.x + (at.width ?? 0)))
    const top = Math.min(...all.map((at) => at.y))
    ids.forEach((id, i) => v2.addNode({ id, text: `Note ${id}`, x: right + 80, y: top + i * 90, width: 200, height: 70, backgroundColor: '#ffffff' }))
  }, NOTES)
  await expect.poll(async () => Object.keys((await stored(page, key)).notes).sort(), { timeout: 30000 }).toEqual([...NOTES].sort())
  await page.goto(`${ORIGIN}/`)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId() && window.Meteor.user()), null, { timeout: 60000 })
  await page.evaluate(async (shareId) => {
    const { slateBase } = await window.Meteor.callAsync('slates.open', { shareId })
    const line = { id: 'two-one', parentId: 'two', childId: 'one', lineColor: '#333333', lineWidth: 2 }
    const nodes = slateBase.nodes.map((note) => (note.options.id === 'two' ? { ...note, relationships: { ...note.relationships, associations: [line] } } : note))
    await window.Meteor.callAsync('slates.update', { slate: { shareId, options: slateBase.options, nodes }, nativeConversationRevision: slateBase.nativeConversationRevision ?? 0 })
  }, key)
  expect((await stored(page, key)).lines).toEqual(['two-one'])
  if (fromList) {
    await page.reload()
    await page.locator(`[data-slate-card="${key}"]`).getByRole('button', { name: /^Open / }).first().click({ timeout: 60000 })
    await page.waitForURL(`**/canvas/${key}`)
  } else await page.goto(`${ORIGIN}/canvas/${key}`)
  await drawn(page)
  await page.waitForFunction(() => window.slate?.collab?.isCollabConnected?.(), null, { timeout: 40000 })
  await page.waitForTimeout(4000)
  await page.evaluate(([wait, no]) => {
    const real = window.Meteor.callAsync
    const late = () => new Promise((resolve) => { setTimeout(resolve, wait) })
    window.trades = []
    window.saves = []
    window.Meteor.callAsync = function callAsync(name, ...args) {
      const patch = args[0]?.patch
      if (name === 'slates.update' && window.trades.length === 1) window.saves.push(patch ? { added: patch.added.map((note) => note.options.id), changed: patch.changed.map((one) => one.id), removed: patch.removed } : 'whole')
      if (name !== 'creativeSlates.play') return real.call(this, name, ...args)
      window.trades.push('asked')
      if (no) return late().then(() => { window.trades.push('refused'); throw new window.Meteor.Error('invalid-model', 'Not now.') })
      return real.call(this, name, ...args).then((answer) => late().then(() => { window.trades.push('answered'); return answer }))
    }
  }, [ms, refused])
  page.leaves.length = 0 // eslint-disable-line no-param-reassign
  return key
}
const waits = (page) => page.evaluate(() => ({ held: window.slate.v2.hasHeldChanges(), trades: window.trades }))
const reword = (page) => page.evaluate(() => { window.slate.v2.getNode('three').setText('Three, reworded'); const slate = window.slate.v2; const color = { type: 'onNodeColorChanged', data: { id: 'four', color: '#ffcc00', opacity: 1 } }; slate.collab.invoke(color); slate.collab.send(color) })
async function leave(page) {
  await page.getByRole('link', { name: 'My slates' }).first().click()
  await page.getByRole('heading', { name: 'My slates' }).first().waitFor({ timeout: 30000 })
}
const toLane = async (page) => {
  const lane = await middle(page, 'column-doing')
  await drag(page, await middle(page, 'one'), { x: lane.x, y: lane.top + lane.height * 0.7 })
}
const outOfBoard = async (page) => {
  const five = await middle(page, 'five')
  await drag(page, await middle(page, 'card-hire'), { x: five.x, y: five.top + five.height * 2.2 })
}
const LEFT = { two: 'Note two', three: 'Three, reworded', four: 'Note four', five: 'Note five' }

test('a note becomes a card, the server answers a second later, and the canvas is left meanwhile: no note is lost', async ({ page }) => {
  const key = await start(page, { ms: 1000 })
  await toLane(page)
  await reword(page)
  expect(await waits(page)).toEqual({ held: true, trades: ['asked'] })
  await leave(page)
  await page.waitForFunction(() => window.trades.includes('answered'), null, { timeout: 20000 })
  await page.waitForTimeout(3000)
  const now = await stored(page, key)
  console.log('LEFT', JSON.stringify(now))
  expect(now.colors.four).toBe('#ffcc00')
  expect(now.notes).toEqual(LEFT)
  expect(now.cards.sort()).toEqual(['Hire a tester', 'Note one', 'Ship it'])
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await drawn(page)
  await page.waitForTimeout(4000)
  expect((await stored(page, key)).notes).toEqual(LEFT)
})

test('the server does not take the trade, and the canvas is left meanwhile: the note and the line to it stay, and so does what was changed', async ({ page }) => {
  const key = await start(page, { ms: 1000, refused: true })
  await toLane(page)
  await reword(page)
  expect(await waits(page)).toEqual({ held: true, trades: ['asked'] })
  await leave(page)
  await page.waitForFunction(() => window.trades.includes('refused'), null, { timeout: 20000 })
  await page.waitForTimeout(3000)
  const now = await stored(page, key)
  console.log('LEFT refused', JSON.stringify(now))
  expect(now.colors.four).toBe('#ffcc00')
  expect(now.notes).toEqual({ one: 'Note one', ...LEFT })
  expect(now.lines).toEqual(['two-one'])
  expect(now.cards.sort()).toEqual(['Hire a tester', 'Ship it'])
})

test('a card becomes a note, and the canvas is left meanwhile: every note is there, the new one once', async ({ page }) => {
  const key = await start(page, { ms: 1000 })
  await outOfBoard(page)
  await reword(page)
  expect(await waits(page)).toEqual({ held: true, trades: ['asked'] })
  await leave(page)
  await page.waitForFunction(() => window.trades.includes('answered'), null, { timeout: 20000 })
  await page.waitForTimeout(3000)
  const now = await stored(page, key)
  console.log('LEFT card', JSON.stringify(now))
  await onlyKnown(page, 'LEFT card')
  expect(now.colors.four).toBe('#ffcc00')
  expect(Object.values(now.notes).sort()).toEqual(['Hire a tester', 'Note one', ...Object.values(LEFT)].sort())
  expect(now.cards).toEqual(['Ship it'])
})

test('another tab is looked at while the trade waits: what was changed is saved, and the trade after it', async ({ page }) => {
  const key = await start(page, { ms: 2500 })
  await toLane(page)
  await reword(page)
  expect(await waits(page)).toEqual({ held: true, trades: ['asked'] })
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(async () => (await stored(page, key)).notes.three, { timeout: 2000 }).toBe('Three, reworded')
  expect(await page.evaluate(() => window.trades)).toEqual(['asked'])
  await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')) })
  await page.waitForFunction(() => window.trades.includes('answered'), null, { timeout: 20000 })
  await page.waitForTimeout(3000)
  const now = await stored(page, key)
  console.log('STAYED', JSON.stringify(now))
  expect(now.colors.four).toBe('#ffcc00')
  expect(now.notes).toEqual(LEFT)
  expect(now.cards.sort()).toEqual(['Hire a tester', 'Note one', 'Ship it'])
})

test('the server does not take a card that became a note, and the canvas is left meanwhile: no new note, and the card stays', async ({ page }) => {
  const key = await start(page, { ms: 1000, refused: true })
  await outOfBoard(page)
  await reword(page)
  expect(await waits(page)).toEqual({ held: true, trades: ['asked'] })
  await leave(page)
  await page.waitForFunction(() => window.trades.includes('refused'), null, { timeout: 20000 })
  await page.waitForTimeout(3000)
  const now = await stored(page, key)
  console.log('LEFT card refused', JSON.stringify(now))
  await onlyKnown(page, 'LEFT card refused')
  expect(now.colors.four).toBe('#ffcc00')
  expect(now.notes).toEqual({ one: 'Note one', ...LEFT })
  expect(now.lines).toEqual(['two-one'])
  expect(now.cards.sort()).toEqual(['Hire a tester', 'Ship it'])
})

for (const refused of [false, true]) {
  test(`the page is loaded again while a trade waits and words are being typed in another note, the trade ${refused ? 'refused' : 'taken'}: the words are kept and no note is lost`, async ({ page }) => {
    const key = await start(page, { ms: 2500, refused })
    await toLane(page)
    const three = await middle(page, 'three')
    await page.mouse.dblclick(three.x, three.y)
    await expect(page.locator('.sb-inline-editor')).toBeVisible()
    await page.keyboard.press('End')
    await page.keyboard.type(' and more')
    expect(await waits(page)).toEqual({ held: true, trades: ['asked'] })
    await page.reload()
    await drawn(page)
    await page.waitForTimeout(4000)
    const now = await stored(page, key)
    console.log(`LOADED AGAIN ${refused ? 'refused' : 'taken'}`, JSON.stringify(now), JSON.stringify(page.leaves))
    expect(page.leaves.flatMap((one) => one.removed ?? ['whole'])).toEqual([])
    expect(now.notes).toEqual({ ...(refused && { one: 'Note one' }), two: 'Note two', three: 'Note three and more', four: 'Note four', five: 'Note five' })
    expect(now.cards.sort()).toEqual(refused ? ['Hire a tester', 'Ship it'] : ['Hire a tester', 'Note one', 'Ship it'])
  })
}

test('on a phone with a slow connection, the canvas is left with the way back while a trade waits: no note is lost', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'The finger is Chromium\'s own.')
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  const page = await context.newPage()
  const key = await start(page, { ms: 3000, fromList: true })
  const edit = page.locator('.sb-canvas-bar [data-phone-mode="view"]')
  if (await edit.isVisible()) await edit.tap()
  await expect(page.locator('.sb-canvas-bar [data-phone-mode="edit"]')).toHaveText('Done')
  const cookies = page.getByRole('button', { name: 'Got it' })
  if (await cookies.isVisible()) await cookies.tap()
  await page.locator('.slatebox-zoom-slider').getByRole('button', { name: 'Fit to screen' }).tap()
  await page.waitForTimeout(1500)
  const lane = await middle(page, 'column-doing')
  const from = await middle(page, 'one')
  const to = { x: lane.x, y: lane.top + lane.height * 0.6 }
  const cdp = await context.newCDPSession(page)
  const finger = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: Math.round(at.x), y: Math.round(at.y), id: 1 }] : [] })
  await finger('touchStart', from)
  for (let i = 1; i <= 14; i += 1) { await finger('touchMove', { x: from.x + ((to.x - from.x) * i) / 14, y: from.y + ((to.y - from.y) * i) / 14 }); await page.waitForTimeout(20) }
  await finger('touchEnd')
  await reword(page)
  expect(await waits(page)).toEqual({ held: true, trades: ['asked'] })
  await page.goBack()
  await page.locator(`[data-slate-card="${key}"]`).waitFor({ timeout: 30000 })
  expect(await page.evaluate(() => window.trades)).toEqual(['asked'])
  await page.waitForFunction(() => window.trades.includes('answered'), null, { timeout: 20000 })
  await page.waitForTimeout(3000)
  const now = await stored(page, key)
  console.log('LEFT phone', JSON.stringify(now))
  await onlyKnown(page, 'LEFT phone')
  expect(now.colors.four).toBe('#ffcc00')
  expect(now.notes).toEqual(LEFT)
  expect(now.cards.sort()).toEqual(['Hire a tester', 'Note one', 'Ship it'])
  await context.close()
})
