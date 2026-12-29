// The words of a note when a save arrives late, on two real pages: the newer ones stay, in the store as on the pages; and where two
// people wrote without seeing each other's words, one is asked, in a notice that covers neither the note nor anything they write.
//   SLATEBOX_ORIGIN=http://localhost:3000 npx playwright test scripts/late-words.spec.mjs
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
const call = async (page, method, ...input) => {
  const answer = await page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a).then((value) => ({ value }), (e) => ({ refused: `${e.error}: ${e.reason || e.message}` })), [method, input])
  if (answer.refused) throw new Error(`${method} refused: ${answer.refused}`)
  return answer.value
}
const text = (page) => page.evaluate(() => window.slate.v2.nodes.one('a').options.text)
const notice = (page) => page.locator('#sbGlobalMessage')

/** Mara owns a slate of three notes and is slow (hold: ms each of her saves waits); Ana edits it by its link. */
async function world(browser, width) {
  const contexts = [await browser.newContext({ serviceWorkers: 'block', ...SIZES[width], permissions: ['clipboard-read', 'clipboard-write'] }), await browser.newContext({ serviceWorkers: 'block', ...SIZES[1440] })]
  const [mara, ana] = [await contexts[0].newPage(), await contexts[1].newPage()]
  const close = async () => {
    for (const page of [ana, mara]) if (!page.isClosed()) {
      if (!page.url().startsWith('http')) await page.goto(`${ORIGIN}/library?probe=1`)
      await removeDisposable(page).catch((error) => say('an account stayed behind:', error.message))
    }
    for (const context of contexts) await context.close()
  }
  try {
    await signUpDisposable(mara, ORIGIN, 'latemara'); await signUpDisposable(ana, ORIGIN, 'lateana')
    const slateId = hex(8), shareId = hex(5)
    const node = (id, words, x, y) => ({ options: { id, text: words, xPos: x, yPos: y, width: 150, height: 90 }, relationships: { associations: [] } })
    await call(mara, 'slates.update', { slate: { shareId, options: { id: slateId, name: 'Late', isPublic: false, isPrivate: true, isUnlisted: false }, nodes: [node('a', 'The plan', 9000, 9000), node('b', 'Bravo', 9000, 9300), node('c', 'Charlie', 9000, 9600)] } })
    const { token } = await call(mara, 'apiTokens.create', { name: 'Reader', scopes: ['slates:read'] }, { teamId: await mara.evaluate(() => window.Meteor.user()?.orgId ?? null) })
    const { accessKey } = await call(mara, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'EDIT' })
    const opens = async (page, key) => {
      await page.goto(`${ORIGIN}/canvas/${key}?probe=1`)
      await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 0 && window.slate.v2.collab?.synced, null, { timeout: 90000 })
      await page.waitForTimeout(1500)
    }
    for (const [page, key] of [[mara, shareId], [ana, accessKey]]) await opens(page, key) // eslint-disable-line no-await-in-loop
    const join = ana.getByRole('button', { name: 'Join to edit' })
    if (await join.count()) { await join.click(); await expect(join).toHaveCount(0, { timeout: 20000 }) }
    await mara.evaluate(() => {
      const real = window.Meteor.callAsync
      window.hold = 0; window.answers = []
      window.Meteor.callAsync = async function slow(name, ...input) {
        if (name === 'slates.update' && window.hold) await new Promise((resolve) => { setTimeout(resolve, window.hold) })
        const answer = await real.call(this, name, ...input)
        if (name === 'slates.update') window.answers.push({ said: input[0]?.wordsAt ?? null, left: answer?.left?.length ?? 0, apart: answer?.apart?.length ?? 0 })
        return answer
      }
    })
    const stored = async () => {
      const all = await (await ana.request.get(`${ORIGIN}/api/v1/slates/${shareId}`, { headers: { authorization: `Bearer ${token}` } })).json()
      const one = ((all.slate ?? all).nodes ?? (all.slate ?? all).items ?? []).find((n) => (n.options?.id ?? n.id) === 'a')
      return one ? one.options?.text ?? one.text : null
    }
    return { mara, ana, stored, close, maraOpens: () => opens(mara, shareId), anaOpens: () => opens(ana, accessKey) }
  } catch (error) { await close(); throw error }
}
const write = async (page, width, words) => {
  await page.bringToFront()
  const b = await page.locator('#slateCanvas [data-node-id="a"]').first().boundingBox(), [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
  if (width === 390) { await page.touchscreen.tap(x, y); await page.waitForTimeout(100); await page.touchscreen.tap(x, y) } else await page.mouse.dblclick(x, y)
  await expect(page.locator('.sb-inline-editor')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(words, { delay: 12 })
  if (width === 390) await page.touchscreen.tap(30, 420); else await page.mouse.click(300, 780)
  await expect(page.locator('.sb-inline-editor')).toHaveCount(0)
}

for (const closes of [false, true]) test(`her older words arrive after his newer ones${closes ? ', and every page is closed by then' : ''}: the newer ones are stored`, async ({ browser }) => {
  const w = await world(browser, 1440), { mara, ana, stored } = w
  try {
    await mara.evaluate(() => { window.hold = 9000 })
    await write(mara, 1440, 'Plan')
    await expect.poll(() => text(ana), { timeout: 8000 }).toBe('Plan')
    await write(ana, 1440, 'Plan B for June')
    await expect.poll(stored, { timeout: 8000 }).toBe('Plan B for June')
    if (closes) await ana.goto('about:blank')
    await expect.poll(() => mara.evaluate(() => window.answers.length), { timeout: 30000 }).toBeGreaterThan(0)
    await mara.waitForTimeout(3000)
    say('answers', closes, JSON.stringify(await mara.evaluate(() => window.answers)))
    expect(await stored()).toBe('Plan B for June')
    expect(await text(mara)).toBe('Plan B for June')
    await expect(notice(mara)).toHaveCount(0)
  } finally { await w.close() }
})

const room = (page, how) => page.evaluate((what) => { const c = window.slate.v2.collab; (c.provider ?? c.wsProvider)[what]() }, how)
const ASKED = 'their words replaced yours'
// (whose words the room keeps of two that never met is not theirs to choose: played again, with the page opened anew, until Mara's went)
const ROUNDS = 9

for (const width of [1440, 390]) for (const high of [false, true]) test(`${width}: two write without seeing each other's words${high ? ', the note at the top' : ''}: one text everywhere, and whoever's went is asked, nothing covered`, async ({ browser }) => {
  const w = await world(browser, width), { mara, ana, stored } = w
  let measured = false
  try {
    for (let n = 1; n <= ROUNDS && !measured; n += 1) {
      const [hers, theirs] = [`By Mara ${n}`, `By Ana ${n}`]
      if (high) { const b = await mara.locator('#slateCanvas [data-node-id="a"]').first().boundingBox(); await mara.evaluate((by) => window.slate.v2.panBy({ x: 0, y: by }), b.y - 110); await mara.waitForTimeout(600) }
      await room(mara, 'disconnect')
      await write(ana, 1440, theirs); await expect.poll(stored, { timeout: 10000 }).toBe(theirs)
      await write(mara, width, hers); await expect.poll(stored, { timeout: 15000 }).toBe(hers)
      await room(mara, 'connect')
      await expect.poll(async () => (await text(mara)) === (await text(ana)), { timeout: 20000 }).toBe(true)
      const kept = await text(ana), lost = kept === theirs ? hers : theirs, [asked, other] = kept === theirs ? [mara, ana] : [ana, mara]
      expect([hers, theirs]).toContain(kept)
      await expect(notice(asked)).toContainText(ASKED, { timeout: 40000 }); await expect(notice(asked)).toContainText(lost)
      await expect.poll(stored, { timeout: 15000 }).toBe(kept)
      await expect(notice(other)).toHaveCount(0)
      say(width, high, n, 'stays', kept, 'asked', asked === mara ? 'mara' : 'ana')
      if (asked === ana) { await ana.bringToFront(); await notice(ana).getByRole('button', { name: 'Keep theirs' }).click(); await w.maraOpens(); continue }
      measured = true
      await mara.waitForTimeout(500)
      const [a, b] = [await notice(mara).boundingBox(), await mara.locator('#slateCanvas [data-node-id="a"]').first().boundingBox()]
      if (SHOTS) await mara.screenshot({ path: `${SHOTS}/late-${width}${high ? '-high' : ''}.png` })
      say(width, high, 'notice', JSON.stringify(a), 'note', JSON.stringify(b))
      expect(a.x >= 0 && a.x + a.width <= width && a.y >= 0 && a.y + a.height <= SIZES[width].viewport.height, 'all of it is on the page').toBe(true)
      expect(a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y, 'it covers the note').toBe(false)
      await notice(mara).getByRole('button', { name: 'Use mine' }).click()
      for (const one of [() => text(mara), () => text(ana), stored]) await expect.poll(one, { timeout: 15000 }).toBe(hers)
      await expect(notice(mara)).toHaveCount(0)
    }
    expect(measured, `Mara's words never went in ${ROUNDS} rounds`).toBe(true)
  } finally { await w.close() }
})

for (const width of [1440, 390]) test(`${width}: her words are replaced unread while she has the slate closed: she is asked when she opens it again, once`, async ({ browser }) => {
  const w = await world(browser, width), { mara, ana, stored } = w
  let went = null
  try {
    for (let n = 1; n <= ROUNDS && !went; n += 1) {
      const [hers, theirs] = [`By Mara ${n}`, `By Ana ${n}`]
      await room(ana, 'disconnect')
      await write(mara, width, hers); await expect.poll(stored, { timeout: 15000 }).toBe(hers)
      await mara.goto('about:blank')
      await write(ana, 1440, theirs); await expect.poll(stored, { timeout: 15000 }).toBe(theirs)
      await room(ana, 'connect'); await ana.waitForTimeout(6000)
      say(width, 'reopened', n, 'stays', await text(ana))
      if (await text(ana) === theirs) went = [hers, theirs]
      else { await expect(notice(ana)).toContainText(theirs); await notice(ana).getByRole('button', { name: 'Keep theirs' }).click(); await w.anaOpens(); await w.maraOpens() }
    }
    expect(went, `Mara's words never went in ${ROUNDS} rounds`).not.toBe(null)
    const [hers, theirs] = went
    await ana.goto('about:blank')
    await w.maraOpens()
    await expect(notice(mara)).toBeVisible({ timeout: 20000 })
    await expect(notice(mara)).toContainText(hers)
    expect(await text(mara)).toBe(theirs)
    await mara.waitForTimeout(500)
    if (SHOTS) await mara.screenshot({ path: `${SHOTS}/reopened-${width}.png` })
    const n = await notice(mara).boundingBox()
    expect(n.x >= 0 && n.x + n.width <= width && n.y >= 0 && n.y + n.height <= SIZES[width].viewport.height, 'all of it is on the page').toBe(true)
    say(width, 'reopened', (await notice(mara).innerText()).replace(/\s+/g, ' '))
    await notice(mara).getByRole('button', { name: 'Use mine' }).click()
    await expect.poll(() => text(mara), { timeout: 10000 }).toBe(hers)
    await expect.poll(stored, { timeout: 15000 }).toBe(hers)
    await w.maraOpens()
    await mara.waitForTimeout(8000)
    expect([await text(mara), await notice(mara).count()]).toEqual([hers, 0])
  } finally { await w.close() }
})
