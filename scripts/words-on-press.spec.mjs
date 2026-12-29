// What a person types in a note is everybody's as soon as they press anywhere else on the slate: the next note, a line, a
// board's card, 3D. A second page of the slate gets it, and a page that opens later reads it from the server.
//   SLATEBOX_ORIGIN=http://localhost:3000 npx playwright test scripts/words-on-press.spec.mjs
import { randomBytes } from 'node:crypto'
import { appendFileSync, mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { removeDisposable, signUpDisposable } from './spec-public-slate.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://localhost:3000', SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const say = (...line) => { console.log(...line); if (SHOTS) appendFileSync(`${SHOTS}/said.txt`, `${line.join(' ')}\n`) }
test.setTimeout(240000)
const hex = (n) => randomBytes(n).toString('hex')
const call = async (page, method, ...input) => {
  const answer = await page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a).then((value) => ({ value }), (e) => ({ refused: `${e.error}: ${e.reason || e.message}` })), [method, input])
  if (answer.refused) throw new Error(`${method} refused: ${answer.refused}`)
  return answer.value
}
const SIZES = { 1440: { viewport: { width: 1440, height: 900 } }, 390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }
const open = async (page, shareId) => {
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 0 && window.slate.v2.collab?.synced, null, { timeout: 90000 })
  await page.waitForTimeout(1500)
}
const texts = (page) => page.evaluate(() => Object.fromEntries(window.slate.v2.nodes.allNodes.map((n) => [n.id, n.options.text])))
const field = (page) => page.locator('.sb-inline-editor')
const middle = async (page, id) => { const b = await page.locator(`#slateCanvas [data-node-id="${id}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }

for (const width of [1440, 390]) test(`${width}: what is typed is everybody's at the next press`, async ({ browser }) => {
  const touch = width === 390
  const context = await browser.newContext({ serviceWorkers: 'block', ...SIZES[width] })
  const mara = await context.newPage()
  // (a walk of a build made before the cure writes it into the engine on its way to the page)
  if (process.env.WORDS_CURE) await context.route(/dynamic-import/, async (route) => {
    const answer = await route.fetch(), body = await answer.text(), was = 'x.addEventListener("blur",(()=>E(!0)));', seen = body.replaceAll('\\"', '"').includes(was)
    const cure = `{const Q=x.closest("#slateCanvas"),q=t=>{x.contains(t.target)||E(!0)};Q.addEventListener("pointerdown",q,!0)}`
    const put = (text, quote) => text.replace(quote(was), () => quote(was + cure))
    if (seen) say('the engine passed, cure written in')
    await route.fulfill({ response: answer, body: put(put(body, (t) => t), (t) => JSON.stringify(t).slice(1, -1)) })
  })
  try {
    await signUpDisposable(mara, ORIGIN, 'wordsonpress')
    const id = hex(8), shareId = hex(5)
    const node = (nid, text, x, y, to = []) => ({ options: { id: nid, text, xPos: x, yPos: y, width: 130, height: 90 }, relationships: { associations: to.map((childId) => ({ id: `l-${nid}-${childId}`, parentId: nid, childId })) } })
    await call(mara, 'slates.update', { slate: { shareId, options: { id, name: 'Words', isPublic: false, isPrivate: true, isUnlisted: false }, nodes: [node('a', 'Alpha', 9000, 9000, ['c']), node('b', 'Bravo', 9170, 9000), node('c', 'Charlie', 9000, 9200), node('d', 'Delta', 9170, 9200)] } })
    await open(mara, shareId)
    const dev = await context.newPage()
    await open(dev, shareId)
    await mara.bringToFront()
    const press = async (x, y) => { if (touch) await mara.touchscreen.tap(x, y); else await mara.mouse.click(x, y) }
    const write = async (nid, words) => {
      const [x, y] = await middle(mara, nid)
      if (touch) { await press(x, y); await mara.waitForTimeout(100); await press(x, y) } else await mara.mouse.dblclick(x, y)
      await expect(field(mara)).toBeVisible()
      await mara.keyboard.press('ControlOrMeta+a'); await mara.keyboard.type(words, { delay: 15 })
    }
    const reaches = async (nid, words, how) => {
      await expect.poll(async () => (await texts(dev))[nid], { timeout: 8000, message: `the second page after ${how}` }).toBe(words)
      say(width, how, 'the second page has it')
    }
    await write('a', 'First send five')
    await press(...await middle(mara, 'b'))
    await reaches('a', 'First send five', 'a press on another note')
    expect(await mara.evaluate(() => window.slate.v2.getSelectedNodes().map((n) => n.id))).toEqual(['b'])
    // from field to field, as a board is filled
    await write('b', 'Second')
    await write('c', 'Third')
    await reaches('b', 'Second', 'a double press straight into the next note')
    await expect(field(mara)).toHaveText('Third')
    // a control beside the slate works on the note being written in, on the first press
    if (!touch) {
      await mara.waitForTimeout(600)
      const plain = await mara.evaluate(() => window.slate.v2.getNode('c').options.backgroundColor)
      const pop = mara.locator('#sb-pop-colour')
      await mara.getByRole('button', { name: 'Fill color' }).first().click()
      await expect(pop).toBeVisible()
      await pop.getByRole('radio').nth(3).click()
      await expect.poll(async () => mara.evaluate(() => window.slate.v2.getNode('c').options.backgroundColor)).not.toBe(plain)
      expect(await mara.evaluate(() => window.slate.v2.getSelectedNodes().map((n) => n.id))).toEqual(['c'])
      say(width, 'the bar colors the note being written in, from the first press')
      await reaches('c', 'Third', 'a press on the bar')
    }
    await press(...await middle(mara, 'd'))
    await reaches('c', 'Third', 'a press on the last note')
    // 3D
    if (!touch) {
      await write('d', 'Before 3D')
      // (3D is behind a setting: where it is off, a press on the empty slate)
      const solid = mara.locator('[data-solid-switch] .sb-solid-side', { hasText: '3D' }), on = await solid.count() > 0
      if (on) await solid.click({ timeout: 15000 }); else await press(1200, 420)
      await reaches('d', 'Before 3D', on ? 'the press on 3D' : 'a press on the empty slate')
    }
    const later = await context.newPage()
    await open(later, shareId)
    expect(await texts(later)).toEqual({ a: 'First send five', b: 'Second', c: 'Third', d: touch ? 'Delta' : 'Before 3D' })
    say(width, 'a page opened later has all of it')

    // a board's cards
    const lanes = ['To do', 'Done'].map((label, i) => ({ id: `l${i}`, label }))
    const made = await call(mara, 'creativeSlates.create', 'workshop', 'draft:' + JSON.stringify({ version: 1, title: 'Launch', lanes, cards: [0, 1].map((n) => ({ id: `c${n}`, label: `Card ${n}`, laneId: 'l0' })) }), hex(9).slice(0, 17))
    const boardId = typeof made === 'string' ? made : made.shareId
    await open(mara, boardId); await open(dev, boardId); await mara.bringToFront()
    const card = async (words) => mara.evaluate((w) => window.slate.v2.nodes.allNodes.find((n) => n.options.text === w)?.id, words)
    const [one, two] = [await card('Card 0'), await card('Card 1')]
    expect(one && two).toBeTruthy()
    await write(one, 'Write the note')
    await press(...await middle(mara, two))
    await reaches(one, 'Write the note', 'a card, then a press on the next card')
    if (SHOTS) await mara.screenshot({ path: `${SHOTS}/${width}.png` })
  } finally { await removeDisposable(mara).catch(() => {}); await context.close() }
})

for (const width of [1440, 390]) test(`${width}: words, then at once a drag of the next note: two steps of Undo, the same on a second page`, async ({ browser }) => {
  const touch = width === 390, context = await browser.newContext({ serviceWorkers: 'block', ...SIZES[width] }), mara = await context.newPage()
  try {
    await signUpDisposable(mara, ORIGIN, 'wordsundo')
    const id = hex(8), shareId = hex(5)
    const node = (nid, text, x, y) => ({ options: { id: nid, text, xPos: x, yPos: y, width: 130, height: 90 }, relationships: { associations: [] } })
    await call(mara, 'slates.update', { slate: { shareId, options: { id, name: 'Two steps', isPublic: false, isPrivate: true, isUnlisted: false }, nodes: [node('a', 'Alpha', 9000, 9000), node('b', 'Bravo', 9000, 9200)] } })
    await open(mara, shareId)
    const dev = await context.newPage()
    await open(dev, shareId)
    await mara.bringToFront()
    const stands = (page) => page.evaluate(() => Object.fromEntries(JSON.parse(window.slate.v2.exportJSON()).nodes.map(({ options }) => [options.id, [options.text, Math.round(options.xPos)]])))
    const both = async (want, how) => { for (const page of [mara, dev]) await expect.poll(() => stands(page), { timeout: 10000, message: `${page === dev ? 'the second page' : 'her page'}, ${how}` }).toEqual(want) }
    for (const round of [1, 2, 3]) {
      const before = await stands(mara), words = `Round ${round} of the plan`
      const [x, y] = await middle(mara, 'a')
      if (touch) { await mara.touchscreen.tap(x, y); await mara.waitForTimeout(100); await mara.touchscreen.tap(x, y) } else await mara.mouse.dblclick(x, y)
      await expect(field(mara)).toBeVisible()
      await mara.keyboard.press('ControlOrMeta+a'); await mara.keyboard.type(words, { delay: 12 })
      const [bx, by] = await middle(mara, 'b')
      if (touch) {
        const cdp = await context.newCDPSession(mara), at = (type, dx, dy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: bx + dx, y: by + dy }] })
        await at('touchStart', 0, 0); for (let n = 1; n <= 8; n += 1) { await at('touchMove', 6 * n, 5 * n); await mara.waitForTimeout(20) } await at('touchEnd')
      } else { await mara.mouse.move(bx, by); await mara.mouse.down(); await mara.mouse.move(bx + 60, by + 40, { steps: 8 }); await mara.mouse.up() }
      await mara.waitForTimeout(900)
      const now = await stands(mara)
      expect(now.a).toEqual([words, before.a[1]])
      expect(now.b[1], 'the drag moved the next note').toBeGreaterThan(before.b[1] + 15)
      await both(now, 'after the words and the drag')
      const press = (name) => mara.getByRole('button', { name, exact: true }).first().click({ timeout: 8000 })
      await press('Undo'); await both({ a: now.a, b: before.b }, 'one Undo: only the drag goes')
      await press('Undo'); await both(before, 'two: the words')
      await press('Redo'); await both({ a: now.a, b: before.b }, 'one Redo: the words')
      await press('Redo'); await both(now, 'two: the drag')
      say(width, `round ${round}`, 'words and drag are two steps, on both pages')
    }
  } finally { await removeDisposable(mara).catch(() => {}); await context.close() }
})

for (const [way, width] of [['Keep on the note', 1440], ['Keep all', 1440], ['Keep all', 390]]) test(`${width}: a person's words and an agent's older suggestion for the same note: ${way} leaves theirs and says so`, async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block', ...SIZES[width] }), mara = await context.newPage()
  try {
    await signUpDisposable(mara, ORIGIN, 'wordskept')
    const id = hex(8), shareId = hex(5)
    const node = (nid, text, x) => ({ options: { id: nid, text, xPos: x, yPos: 9000, width: 180, height: 110 }, relationships: { associations: [] } })
    await call(mara, 'slates.update', { slate: { shareId, options: { id, name: 'Kept', isPublic: false, isPrivate: true, isUnlisted: false }, nodes: [node('a', 'Alpha', 9000), node('b', 'Bravo', 9300)] } })
    await open(mara, shareId)
    const { token } = await call(mara, 'apiTokens.create', { name: 'words probe', scopes: ['slates:read', 'slates:write'] }, { teamId: await mara.evaluate(() => window.Meteor.user()?.orgId ?? null) })
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
    const read = async () => (await mara.request.get(`${ORIGIN}/api/v1/slates/${shareId}`, { headers })).json()
    const now = await read()
    const change = (nid, text) => ({ kind: 'update_nodes', target: { ids: [nid] }, changes: { text } })
    const sent = await mara.request.post(`${ORIGIN}/api/v1/slates/${shareId}/operations`, { headers, data: { expectedRevision: now.revision ?? now.slate?.revision ?? 0, plan: { message: 'Sharper', operations: [change('a', 'The agent wrote this'), change('b', 'Bravo, sharper')] } } })
    expect(sent.status()).toBe(202)
    const keep = (words) => mara.getByRole('button', { name: new RegExp(`^Keep the suggestion .*to “${words}”`) })
    await expect(keep('The agent wrote this')).toBeAttached({ timeout: 30000 })
    await expect(keep('Bravo, sharper')).toBeAttached()
    await mara.evaluate(() => window.slate.v2.nodes.one('a').editor.startInline())
    await mara.keyboard.press('ControlOrMeta+a'); await mara.keyboard.type('First send five to ourselves', { delay: 15 }); await mara.keyboard.press('Escape')
    await mara.waitForTimeout(2500)
    if (way === 'Keep all') {
      // (the agents in the corner, the agent, its panel)
      await mara.getByRole('button', { name: /^Agents, / }).click({ timeout: 15000 })
      await mara.locator('[data-agent-chip]').first().click({ timeout: 15000 })
      await mara.locator('[data-keep-all]').click({ timeout: 15000 })
    } else {
      await keep('Bravo, sharper').click({ timeout: 15000 })
      await expect.poll(async () => (await texts(mara)).b, { timeout: 20000 }).toBe('Bravo, sharper')
      await keep('The agent wrote this').click({ timeout: 15000 })
    }
    await expect.poll(async () => (await texts(mara)).b, { timeout: 20000 }).toBe('Bravo, sharper')
    await mara.waitForTimeout(2500)
    expect((await texts(mara)).a).toBe('First send five to ourselves')
    // (the words first: a build without the cure goes red because they were replaced)
    await expect(mara.getByText('Someone changed the words in a note since, so they stay.')).toBeVisible({ timeout: 20000 })
    // Keep all leaves its panel open. The press beside it that closes it leaves the offer (1440); or the offer is pressed over it (390)
    const panel = mara.locator('[data-agent-panel]')
    if (way === 'Keep all') await expect(panel).toBeVisible()
    if (SHOTS) await mara.screenshot({ path: `${SHOTS}/${way.toLowerCase().replaceAll(' ', '-')}-said-${width}.png` })
    if (way === 'Keep all' && width === 1440) {
      await mara.mouse.click(700, 200)
      await expect(panel).toHaveCount(0, { timeout: 5000 })
      await mara.waitForTimeout(600)
    }
    // the agent's words after all, in one press; Undo brings one's own back
    await mara.locator('[data-agent-words-use]').first().click({ timeout: 4000 })
    const later = await context.newPage()
    await open(later, shareId)
    await expect.poll(async () => (await texts(later)).a, { timeout: 8000 }).toBe('The agent wrote this')
    await mara.waitForTimeout(700)
    await mara.evaluate(() => window.slate.v2.undo())
    await expect.poll(async () => (await texts(later)).a, { timeout: 8000 }).toBe('First send five to ourselves')
    if (SHOTS) await mara.screenshot({ path: `${SHOTS}/${way.toLowerCase().replaceAll(' ', '-')}-${width}.png` })
    say(width, way, 'left the person\'s words, kept the rest, and said so')
  } finally { await removeDisposable(mara).catch(() => {}); await context.close() }
})
