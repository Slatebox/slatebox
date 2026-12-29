// Somebody deletes a note while somebody else writes in it. The one who writes keeps the field and the words and is asked:
// Keep mine brings the note back for everybody, with those words, in one step of Undo; Let it go copies the words and lets
// the note go. Who had typed nothing sees the note go, as ever. Two people on two pages, and an agent.
//   SLATEBOX_ORIGIN=http://localhost:3000 npx playwright test scripts/note-gone-while-writing.spec.mjs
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
const SIZES = { 1440: { viewport: { width: 1440, height: 900 } }, 390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }
const WORDS = 'Ship on Monday, not Friday'
const call = async (page, method, ...input) => {
  const answer = await page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a).then((value) => ({ value }), (e) => ({ refused: `${e.error}: ${e.reason || e.message}` })), [method, input])
  if (answer.refused) throw new Error(`${method} refused: ${answer.refused}`)
  return answer.value
}
const ready = async (page, key) => {
  await page.goto(`${ORIGIN}/canvas/${key}?probe=1`)
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 0 && window.slate.v2.collab?.synced, null, { timeout: 90000 })
  await page.waitForTimeout(1500)
}
const texts = (page) => page.evaluate(() => Object.fromEntries(window.slate.v2.nodes.allNodes.map((n) => [n.id, n.options.text])))
const middle = async (page, id) => { const b = await page.locator(`#slateCanvas [data-node-id="${id}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
const field = (page) => page.locator('.sb-inline-editor')
const line = (page) => page.locator('[data-note-gone]')

/** Mara owns a slate of three notes with a line between two; Ana edits it by its edit link; an agent has a key to it. */
async function world(browser, width) {
  const own = { serviceWorkers: 'block', ...SIZES[width], permissions: ['clipboard-read', 'clipboard-write'] }
  const contexts = [await browser.newContext(own), await browser.newContext({ serviceWorkers: 'block', ...SIZES[1440] })]
  const [mara, ana] = [await contexts[0].newPage(), await contexts[1].newPage()]
  const close = async () => {
    for (const page of [ana, mara]) await removeDisposable(page).catch((error) => say('an account stayed behind:', error.message))
    for (const context of contexts) await context.close()
  }
  try {
    await signUpDisposable(mara, ORIGIN, 'gonemara')
    await signUpDisposable(ana, ORIGIN, 'goneana')
    const slateId = hex(8), shareId = hex(5)
    const node = (id, text, x, y, joined = []) => ({ options: { id, text, xPos: x, yPos: y, width: 130, height: 90 }, relationships: { associations: joined.map((childId) => ({ id: `${id}-${childId}`, childId, lineColor: '#333', lineWidth: 2, showChildArrow: true })) } })
    await call(mara, 'slates.update', { slate: { shareId, options: { id: slateId, name: 'Gone', isPublic: false, isPrivate: true, isUnlisted: false }, nodes: [node('a', 'Alpha', 9000, 9000, ['b']), node('b', 'Bravo', 9000, 9200), node('c', 'Charlie', 9180, 9000)] } })
    const { token } = await call(mara, 'apiTokens.create', { name: 'Release helper', scopes: ['slates:read', 'slates:write'] }, { teamId: await mara.evaluate(() => window.Meteor.user()?.orgId ?? null) })
    const { accessKey } = await call(mara, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'EDIT' })
    await ready(mara, shareId)
    await ready(ana, accessKey)
    const join = ana.getByRole('button', { name: 'Join to edit' })
    if (await join.count()) { await join.click(); await expect(join).toHaveCount(0, { timeout: 20000 }) }
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
    const read = async () => (await mara.request.get(`${ORIGIN}/api/v1/slates/${shareId}`, { headers })).json()
    const agent = async (operations) => {
      const now = await read()
      const sent = await mara.request.post(`${ORIGIN}/api/v1/slates/${shareId}/operations`, { headers, data: { expectedRevision: now.revision ?? now.slate?.revision ?? 0, plan: { message: 'Tidied', operations }, idempotencyKey: hex(8), confirm: true } })
      if (!sent.ok()) throw new Error(`the agent was refused: ${sent.status()} ${(await sent.text()).slice(0, 300)}`)
      return sent
    }
    /** The note as the server has it, or null. */
    const stored = async (id) => { const all = await read(); const nodes = (all.slate ?? all).nodes ?? (all.slate ?? all).items ?? []; const one = nodes.find((n) => (n.options?.id ?? n.id) === id); return one ? one.options?.text ?? one.text ?? '' : null }
    return { mara, ana, slateId, shareId, agent, stored, close }
  } catch (error) { await close(); throw error }
}
const write = async (page, width, id, words = WORDS) => {
  await page.bringToFront()
  const [x, y] = await middle(page, id)
  if (width === 390) { await page.touchscreen.tap(x, y); await page.waitForTimeout(100); await page.touchscreen.tap(x, y) } else await page.mouse.dblclick(x, y)
  await expect(field(page)).toBeVisible()
  if (words) { await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(words, { delay: 12 }) }
}
const deletes = {
  'a teammate': async ({ ana }) => { await ana.evaluate(() => window.slate.v2.removeNode('a')) },
  // (she made it anew a moment ago, and takes that back: her Undo comes as a whole slate)
  'a teammate\'s Undo': async ({ ana }) => { await ana.getByRole('button', { name: 'Undo', exact: true }).first().click() },
  // (an agent's change is a suggestion while people are on the slate: Ana presses Keep, and the note goes)
  'an agent': async ({ agent, ana }) => {
    const sent = await agent([{ kind: 'delete_nodes', target: { ids: ['a'] } }])
    if (sent.status() !== 202) return
    await ana.getByRole('button', { name: /^Keep the suggestion / }).first().click({ timeout: 30000 })
  },
}
const before = {
  'a teammate\'s Undo': async ({ ana, mara }) => {
    await ana.evaluate(() => { window.slate.v2.removeNode('a') }); await ana.waitForTimeout(1500)
    await ana.evaluate(() => window.slate.v2.addNode({ id: 'a', text: 'Alpha', xPos: 9000, yPos: 9000, width: 130, height: 90 })); await ana.waitForTimeout(1500)
    await expect.poll(async () => (await texts(mara)).a, { timeout: 10000 }).toBe('Alpha')
  },
}

for (const width of [1440, 390]) for (const who of Object.keys(deletes)) test(`${width}: ${who} deletes the note somebody writes in: Keep mine, and one Undo`, async ({ browser }) => {
  const w = await world(browser, width), { mara, ana, stored } = w
  try {
    await before[who]?.(w)
    await write(mara, width, 'a')
    await deletes[who](w)
    await expect.poll(async () => (await texts(ana)).a ?? null, { timeout: 15000 }).toBe(null)
    await mara.waitForTimeout(2500)
    // still writing: the field, the words, the line that says so
    await expect(field(mara), 'the field stays open').toBeVisible({ timeout: 3000 })
    await expect(field(mara)).toHaveText(WORDS)
    await expect(line(mara)).toContainText(/deleted this note while you were writing\./)
    await expect(line(mara)).toContainText(who === 'an agent' ? /Release helper|Probe/ : 'Probe')
    await mara.keyboard.type(' at noon')
    await mara.waitForTimeout(3000)
    expect(await stored('a'), 'nothing brings it back unasked').toBe(null)
    expect((await texts(ana)).a ?? null).toBe(null)
    if (SHOTS) await mara.screenshot({ path: `${SHOTS}/${width}-${who.replace(/\W+/g, '-')}.png` })
    await mara.locator('[data-note-gone="keep"]').click()
    const mine = `${WORDS} at noon`
    await expect.poll(async () => (await texts(ana)).a, { timeout: 10000 }).toBe(mine)
    await expect.poll(() => stored('a'), { timeout: 10000 }).toBe(mine)
    expect(await ana.evaluate(() => { const n = window.slate.v2.nodes.one('a').options; return [Math.round(n.xPos), Math.round(n.yPos)] })).toEqual([9000, 9000])
    await expect(line(mara)).toHaveCount(0)
    await mara.getByRole('button', { name: 'Undo', exact: true }).first().click()
    for (const page of [mara, ana]) await expect.poll(async () => (await texts(page)).a ?? null, { timeout: 10000 }).toBe(null)
    await expect.poll(() => stored('a'), { timeout: 10000 }).toBe(null)
    say(width, who, 'kept by hand; one Undo takes the note away again')
  } finally { await w.close() }
})

for (const width of [1440, 390]) test(`${width}: Let it go copies the words; a press elsewhere keeps the note; who typed nothing sees it go`, async ({ browser }) => {
  const w = await world(browser, width), { mara, ana, stored } = w
  try {
    await write(mara, width, 'c', '')
    await ana.evaluate(() => window.slate.v2.removeNode('c'))
    for (const page of [mara, ana]) await expect.poll(async () => (await texts(page)).c ?? null, { timeout: 10000 }).toBe(null)
    await expect(field(mara)).toHaveCount(0)
    await expect(line(mara)).toHaveCount(0)
    say(width, 'nothing typed: it goes, and nothing is said')

    await write(mara, width, 'a')
    await deletes['a teammate'](w)
    await expect(line(mara)).toBeVisible({ timeout: 10000 })
    await mara.locator('[data-note-gone="let-go"]').click()
    await expect(field(mara)).toHaveCount(0)
    await expect(mara.getByText('Your words are copied.')).toBeVisible()
    expect(await mara.evaluate(() => navigator.clipboard.readText())).toBe(WORDS)
    expect((await texts(mara)).a ?? null).toBe(null)
    await mara.waitForTimeout(3000)
    expect(await stored('a')).toBe(null)
    say(width, 'let go: the words are copied')

    await write(mara, width, 'b')
    await ana.evaluate(() => window.slate.v2.removeNode('b'))
    await expect(line(mara)).toBeVisible({ timeout: 10000 })
    const box = await mara.locator('#slateCanvas').boundingBox()
    if (width === 390) await mara.touchscreen.tap(box.x + 60, box.y + box.height - 160); else await mara.mouse.click(box.x + 420, box.y + box.height - 160)
    await expect.poll(async () => (await texts(ana)).b, { timeout: 10000 }).toBe(WORDS)
    await expect.poll(() => stored('b'), { timeout: 10000 }).toBe(WORDS)
    await expect(line(mara)).toHaveCount(0)
    say(width, 'a press elsewhere keeps the note with her words')
  } finally { await w.close() }
})

/** Where a note is seen in 3D: the box round its eight corners, read from the page's own 3D (as in solid-surfaces.spec.mjs). */
const boxOf = (page, id) => page.evaluate((id) => {
  const root = document.querySelector('.sbv'), host = root.parentElement
  for (let fiber = host[Object.keys(host).find((key) => key.startsWith('__reactFiber$'))]; fiber; fiber = fiber.return) for (let hook = fiber.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
    const view = hook.memoizedState?.current?.view
    if (!view?.content) continue
    const camera = view.scene.camera, m = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements, r = root.getBoundingClientRect()
    const at = view.content.corners(new Set([id])).map(([x, y, z]) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [r.left + ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2 * r.width, r.top + (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2 * r.height] })
    const xs = at.map(([x]) => x), ys = at.map(([, y]) => y), x = Math.min(...xs), y = Math.min(...ys)
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
  }
  throw new Error('the 3D view was not found')
}, id)
const side = (page, name) => page.locator('[data-solid-switch]').getByRole('button', { name, exact: true })
const into3d = async (page) => {
  await page.bringToFront()
  await side(page, '3D').click({ timeout: 15000 })
  await page.waitForFunction(() => document.querySelector('.sb-solid-stage[data-settled]'), null, { timeout: 90000 })
  await page.waitForTimeout(1500)
}
/** Two presses on a note in 3D: it opens in 2D with its words, and they are written over. */
const writeFrom3d = async (page, width, id) => {
  await page.bringToFront()
  const b = await boxOf(page, id), [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
  if (width === 390) { await page.touchscreen.tap(x, y); await page.waitForTimeout(120); await page.touchscreen.tap(x, y) } else await page.mouse.dblclick(x, y)
  await expect(page.locator('.sb-solid-stage')).toHaveCount(0, { timeout: 20000 })
  await expect(field(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(WORDS, { delay: 12 })
}
const deleteIn3d = async (page, id) => {
  await page.bringToFront()
  await page.evaluate((one) => { window.slate.v2.clearSelection?.(); window.slate.v2.selectNodes([window.slate.v2.getNode(one)]) }, id)
  await page.locator('.sb-solid-form').waitFor(); await page.waitForTimeout(800)
  await page.locator('.sbv').first().focus()
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await texts(page))[id] ?? null, { timeout: 10000 }).toBe(null)
}
const seenIn3d = (page, id) => boxOf(page, id).then((b) => Number.isFinite(b.width) && b.width > 0)

for (const width of [1440, 390]) test(`${width}: opened from 3D, deleted by a teammate who is in 3D: Keep mine, Let it go, and the press on 3D`, async ({ browser }) => {
  const w = await world(browser, width), { mara, ana, stored } = w, broke = []
  for (const page of [mara, ana]) page.on('pageerror', (error) => broke.push(error.message))
  try {
    await into3d(ana)
    await into3d(mara)
    await writeFrom3d(mara, width, 'a')
    await deleteIn3d(ana, 'a')
    await expect(line(mara)).toContainText(/Probe.*deleted this note while you were writing\./, { timeout: 10000 })
    await expect(field(mara)).toHaveText(WORDS)
    await expect.poll(() => seenIn3d(ana, 'a'), { timeout: 15000 }).toBe(false)
    await mara.bringToFront()
    if (SHOTS) await mara.screenshot({ path: `${SHOTS}/${width}-from-3d.png` })
    await mara.locator('[data-note-gone="keep"]').click()
    await expect.poll(async () => (await texts(ana)).a, { timeout: 10000 }).toBe(WORDS)
    await expect.poll(() => stored('a'), { timeout: 10000 }).toBe(WORDS)
    await ana.bringToFront()
    await expect.poll(() => seenIn3d(ana, 'a'), { timeout: 15000 }).toBe(true)
    if (SHOTS) await ana.screenshot({ path: `${SHOTS}/${width}-ana-3d-kept.png` })
    say(width, '3D: kept, and it stands in her 3D again')

    await into3d(mara)
    await writeFrom3d(mara, width, 'c')
    await deleteIn3d(ana, 'c')
    await expect(line(mara)).toBeVisible({ timeout: 10000 })
    await mara.bringToFront()
    await mara.locator('[data-note-gone="let-go"]').click()
    await expect(mara.getByText('Your words are copied.')).toBeVisible()
    expect(await mara.evaluate(() => navigator.clipboard.readText())).toBe(WORDS)
    await into3d(mara)
    expect(await seenIn3d(mara, 'c'), 'let go: not in her 3D either').toBe(false)
    expect(await stored('c')).toBe(null)
    say(width, '3D: let go, the words are copied')

    // The press on 3D is a press elsewhere: the note is kept, and it stands in 3D.
    await writeFrom3d(mara, width, 'b')
    await deleteIn3d(ana, 'b')
    await expect(line(mara)).toBeVisible({ timeout: 10000 })
    await into3d(mara)
    await expect.poll(async () => (await texts(ana)).b, { timeout: 10000 }).toBe(WORDS)
    await expect.poll(() => stored('b'), { timeout: 10000 }).toBe(WORDS)
    await expect.poll(() => seenIn3d(mara, 'b'), { timeout: 15000 }).toBe(true)
    await expect(line(mara)).toHaveCount(0)
    expect(broke).toEqual([])
    say(width, '3D: the press on 3D keeps the note with her words')
  } finally { await w.close() }
})

for (const width of [1440, 390]) for (const what of ['the right to edit is taken back', 'the whole slate is deleted']) test(`${width}: ${what} while somebody writes: Copy my words first`, async ({ browser }) => {
  const w = await world(browser, 1440), { mara, slateId } = w
  // (here Ana writes, and Mara, whose slate it is, takes it away)
  const context = await browser.newContext({ serviceWorkers: 'block', ...SIZES[width], permissions: ['clipboard-read', 'clipboard-write'] })
  const ben = await context.newPage()
  try {
    await signUpDisposable(ben, ORIGIN, 'goneben')
    const { accessKey } = await call(mara, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'EDIT' })
    await ready(ben, accessKey)
    const join = ben.getByRole('button', { name: 'Join to edit' })
    if (await join.count()) { await join.click(); await expect(join).toHaveCount(0, { timeout: 20000 }) }
    await write(ben, width, 'a')
    if (what.startsWith('the right')) await call(mara, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'READ' })
    else await call(mara, 'slates.remove', { slateIds: [slateId] })
    await ben.waitForTimeout(6000)
    if (SHOTS) await ben.screenshot({ path: `${SHOTS}/${width}-${what.replace(/\W+/g, '-')}.png` })
    const copy = ben.getByRole('button', { name: 'Copy my words' })
    await expect(copy).toBeVisible({ timeout: 10000 })
    // one main button, the others quiet beside it; all of it on the screen, with even space to both sides
    const toast = ben.locator('#sbGlobalMessage'), box = await toast.locator('.MuiAlert-root').boundingBox()
    await expect(toast.locator('.MuiButton-contained')).toHaveCount(1)
    await expect(toast.getByRole('button')).toHaveText(['Copy my words', 'Save a copy to My slates', 'Download', 'Close'])
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(Math.abs(box.x - (width - box.x - box.width)), 'as far from the left as from the right').toBeLessThanOrEqual(2)
    await expect(ben.locator('[data-note-gone="keep"]')).toHaveCount(0)
    await copy.click()
    expect(await ben.evaluate(() => navigator.clipboard.readText())).toBe(WORDS)
    say(width, what, 'the words can be copied')
  } finally { await removeDisposable(ben).catch((error) => say('an account stayed behind:', error.message)); await context.close(); await w.close() }
})
