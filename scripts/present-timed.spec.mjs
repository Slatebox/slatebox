// A published presentation with a timetable (docs/presentation-timetable.md), in the built app: its owner publishes one and saves its
// timetable, somebody without an account opens the link, plays it, stops, looks around and carries on. Without the timetable the
// same link plays by its steps, and nothing of the timed player is fetched. A timetable that doesn't fit is refused in plain words.
// Disposable accounts, removed at the end:
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs present-timed.spec.mjs
// SLATEBOX_TIMED=<file>: a whole presentation of one's own too ({ name, slateJSON, deck, timetable }), saved, published and played
// to its end by somebody without an account, wide and upright, with five stops on the way.
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
deleteDisposableAccounts(test)
test.setTimeout(300000)
// (with a graphics card, as people have one: the 3D steps are to be seen in 3D, and the walk says when they are not)
test.use({ launchOptions: { args: ['--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] } })

const call = (page, name, ...args) => page.evaluate(([method, input]) => window.Meteor.callAsync(method, ...input)
  .catch((e) => ({ failed: `${e.error} ${e.reason || e.message}` })), [name, args])
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {}) : null)
const second = (page) => page.evaluate(() => { const line = document.querySelector('.sbt-time'); return Number(line?.style.getPropertyValue('--sbt-at')) * Number(line?.max) })

/** The link, opened by somebody without an account: { page, asked: what it fetched that names the timed player, errors }. */
async function visitor(browser, shareId, viewport) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', ...(viewport.width < 500 && { isMobile: true, hasTouch: true }) }), page = await context.newPage(), asked = [], errors = []
  // (what a test asks of a page counts as a press to the browser, and a press on the way here plays it at once)
  await page.addInitScript(() => Object.defineProperty(navigator, 'userActivation', { get: () => ({ hasBeenActive: false, isActive: false }) }))
  page.on('console', (message) => { if (/timetable|chunk|dynamic/i.test(message.text())) console.log('  the page says:', message.text().slice(0, 600)) })
  page.on('request', (request) => { if (/dynamic-import/.test(request.url()) && /TimedPlayer|"timed"/.test(request.postData() ?? '')) asked.push(request.url()) })
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`${ORIGIN}/present/${shareId}?probe=1`)
  return { context, page, asked, errors }
}

/** Somebody with an account: { context, owner }. */
async function member(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' }), owner = await context.newPage()
  await owner.goto(`${ORIGIN}/login?probe=1`)
  await owner.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await owner.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(e) : ok()))),
    { email: `present-timed-${randomBytes(5).toString('hex')}@probe.invalid`, password: randomBytes(12).toString('hex'), profile: { firstName: 'Probe', lastName: 'Timed' } })
  await owner.waitForFunction(() => Boolean(window.Meteor.userId()))
  return { context, owner }
}

/** The slate's presentation, published the way a person does it; its row. first(row): what is done to it before. */
async function published(owner, shareId, first = null) {
  const rows = async () => (await call(owner, 'presentations.forPlayer', { slateShareId: shareId, asPublished: false }))?.presentations ?? []
  await owner.goto(`${ORIGIN}/canvas/${shareId}?present=1&probe=1`)
  if (first) { await expect(owner.getByRole('button', { name: 'Exit presentation' })).toBeVisible({ timeout: 60000 }); await expect.poll(async () => (await rows()).length, { timeout: 60000 }).toBeGreaterThan(0); await first((await rows())[0]); await owner.goto(`${ORIGIN}/canvas/${shareId}?present=1&probe=1`) }
  await expect(owner.getByRole('button', { name: 'Exit presentation' })).toBeVisible({ timeout: 60000 })
  const publish = owner.getByRole('button', { name: 'Publish to anyone with the link' })
  await owner.getByRole('button', { name: 'More presenter options' }).click()
  await expect(publish).toBeEnabled({ timeout: 60000 })
  await publish.click()
  const mine = async () => (await rows()).find((row) => row.isPublished)
  await expect.poll(async () => Boolean(await mine()), { timeout: 60000 }).toBe(true)
  return mine()
}

/** Its owner publishes it again: visitors play what was published until then. timed: whether it has a timetable now. */
async function again(owner, shareId, timed) {
  const theirs = async () => (await call(owner, 'presentations.forPlayer', { slateShareId: shareId, asPublished: true, forPlayback: true }))?.presentation
  expect(Boolean((await theirs())?.timetable), 'until it is published again it plays as it did').toBe(!timed)
  await owner.goto(`${ORIGIN}/canvas/${shareId}?present=1&probe=1`)
  await expect(owner.getByRole('button', { name: 'Exit presentation' })).toBeVisible({ timeout: 60000 })
  const publish = owner.getByRole('button', { name: 'Publish changes' })
  await owner.getByRole('button', { name: 'More presenter options' }).click()
  await expect(publish).toBeEnabled({ timeout: 60000 }); await publish.click()
  await expect.poll(async () => Boolean((await theirs())?.timetable), { timeout: 60000 }).toBe(timed)
}

test('a published presentation plays by its timetable for anybody with the link, and by its steps without one', async ({ browser }) => {
  const { context, owner } = await member(browser)
  const { shareId } = await call(owner, 'slates.importMermaid', { mermaid: 'flowchart LR\n a[Why we do it] --> b[What it costs] --> c[Who helps]', name: 'Plan' })
  expect(shareId).toBeTruthy()
  const row = await published(owner, shareId), names = (row.deck?.steps ?? row.viewpoints).map((step) => step.sid)
  expect(names.every(Boolean), 'every step has its name').toBe(true)

  // without a timetable: by its steps
  const plain = await visitor(browser, shareId, { width: 1440, height: 900 })
  await expect(plain.page.locator('.sbp-host').first()).toBeVisible({ timeout: 60000 })
  await plain.page.waitForTimeout(3000)
  expect(plain.asked, 'nothing of the timed player is fetched').toEqual([]); expect(await plain.page.locator('.sbt').count()).toBe(0)
  await plain.context.close()

  // one that doesn't fit is refused, and says why
  const save = (timetable) => call(owner, 'presentations.update', { presentationId: row._id, timetable })
  const table = { v: 1, seconds: names.length * 2.5, steps: names.map((step, k) => ({ step, from: k ? k * 2.5 - 1 : 0, to: k * 2.5, drift: [0, 0, 0.02] })),
    scenes: [{ at: 0, title: 'The plan', text: 'A plan you can walk through', go: { to: 'new', title: 'Start your own', say: 'Plan a street fair' } }], captions: [{ at: 0.2, to: 2, text: 'One slate, from the start.' }],
    music: { score: 'first-light', parts: [['bed', 0, names.length * 2.5, 0]] } }
  expect((await save({ ...table, steps: table.steps.slice(1) }))?.failed).toMatch(/^presentation-timetable [A-Z].*\.$/)
  expect((await save(table))?.saved, 'its timetable is kept').toBe(true); await again(owner, shareId, true)

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { context: theirs, page, errors } = await visitor(browser, shareId, viewport)
    await expect(page.locator('.sbt-start')).toBeEnabled({ timeout: 60000 }).catch(async (error) => { await shot(page, 'timed-missing'); throw error })
    await page.locator('.sbt-start').click()
    await expect.poll(() => second(page), { timeout: 20000 }).toBeGreaterThan(1.2)
    await expect(page.locator('.sbt')).toContainText('One slate, from the start.')
    await shot(page, `timed-${viewport.width}-plays`)
    await page.locator('[data-play]').click()
    await expect(page.getByRole('button', { name: 'Carry on' })).toBeVisible()
    await expect(page.locator('.sbt')).toContainText('A plan you can walk through')
    expect(await page.locator('.sbt-bar').evaluate((bar) => getComputedStyle(bar).backgroundColor), 'the controls have their ground').toBe('rgba(14, 18, 20, 0.76)')
    const held = await second(page)
    await page.mouse.move(viewport.width / 2, viewport.height / 3); await page.mouse.down(); await page.mouse.move(viewport.width / 2 + 90, viewport.height / 3 + 30, { steps: 5 }); await page.mouse.up()
    await shot(page, `timed-${viewport.width}-stopped`)
    expect(await second(page)).toBe(held)
    await page.getByRole('button', { name: 'Carry on' }).click()
    await expect.poll(() => second(page), { timeout: 10000 }).toBeGreaterThan(held + 0.5)
    expect(errors).toEqual([])
    await theirs.close()
  }

  expect((await save(null))?.saved).toBe(true); await again(owner, shareId, false)
  const after = await visitor(browser, shareId, { width: 1440, height: 900 })
  await expect(after.page.locator('.sbp-host').first()).toBeVisible({ timeout: 60000 })
  expect(await after.page.locator('.sbt').count(), 'without it, by its steps again').toBe(0)
  await after.context.close(); await context.close()
})

test('a whole presentation of one\'s own: saved, published, and played to its end by anybody with the link, wide and upright', async ({ browser }) => {
  test.skip(!process.env.SLATEBOX_TIMED, 'SLATEBOX_TIMED: the file of the presentation')
  test.setTimeout(900000)
  const film = JSON.parse(readFileSync(process.env.SLATEBOX_TIMED, 'utf8')), slate = JSON.parse(film.slateJSON), id = randomBytes(10).toString('hex'), shareId = randomBytes(5).toString('hex')
  const { context, owner } = await member(browser)
  await call(owner, 'slates.update', { slate: { ...slate, shareId, options: { ...slate.options, id, name: film.name } } })
  const row = await published(owner, shareId, async ({ _id }) => {
    const kept = await call(owner, 'presentations.update', { presentationId: _id, style: 'poster', deck: film.deck })
    expect(kept?.failed ?? '', 'its steps are kept').toBe('')
  })
  expect((await call(owner, 'presentations.update', { presentationId: row._id, timetable: film.timetable })), 'its timetable is kept').toMatchObject({ saved: true }); await again(owner, shareId, true)
  expect((await call(owner, 'slateAccess.configureLink', { slateId: id, type: 'public', permission: 'READ', source: null }))?.failed).toBeUndefined()
  const sent = (await call(owner, 'presentations.forPlayer', { slateShareId: shareId, asPublished: true, forPlayback: true }))?.presentation
  expect({ steps: sent?.deck?.steps?.length, slate: Boolean(sent?.slateJSON), timed: Boolean(sent?.timetable) }, 'what a visitor is sent').toEqual({ steps: film.deck.steps.length, slate: true, timed: true })

  for (const viewport of [{ width: 1440, height: 810 }, { width: 390, height: 844 }]) {
    const { context: theirs, page, errors } = await visitor(browser, shareId, viewport), said = `${viewport.width}`
    await expect(page.locator('.sbt-start')).toBeEnabled({ timeout: 90000 }).catch(async (error) => { await shot(page, `film-${said}-missing`); throw error })
    await page.locator('.sbt-start').click()
    for (const at of [3.2, 13, 28, 47.5, 73]) {
      await page.waitForFunction((t) => { const line = document.querySelector('.sbt-time'); return Number(line.style.getPropertyValue('--sbt-at')) * Number(line.max) >= t }, at, { timeout: 90000 })
      await page.keyboard.press('k'); await expect(page.getByRole('button', { name: 'Carry on' })).toBeVisible()
      if (at === 47.5 && viewport.width > 500) { // the room: its button opens the slate there, in 3D
        const go = page.getByRole('link', { name: 'Walk around' }); expect(await go.getAttribute('href')).toMatch(/\?note=[^&]+&view=3d$/)
        const [slatePage] = await Promise.all([theirs.waitForEvent('page'), go.click()]), wrong = []; slatePage.on('pageerror', (error) => wrong.push(String(error)))
        await expect(slatePage.locator('[data-solid-switch] button[aria-pressed=true]')).toHaveText(/3D/, { timeout: 90000 }); await slatePage.waitForTimeout(5000); await shot(slatePage, 'film-opened-3d'); expect(wrong).toEqual([]); await slatePage.close()
      }
      const held = await second(page); expect(held - at, `stopped at ${at}`).toBeLessThan(1)
      await shot(page, `film-${said}-${at}`)
      if (at !== 13) await expect(page.locator('.sbt-hint').first(), `in 3D at ${at}`).toContainText('Drag to turn it')
      await page.mouse.move(viewport.width / 2, viewport.height / 2); await page.mouse.down(); await page.mouse.move(viewport.width / 2 + 90, viewport.height / 2 + 30, { steps: 5 }); await page.mouse.up()
      expect(await second(page)).toBe(held)
      await page.getByRole('button', { name: 'Carry on' }).click(); await expect.poll(() => second(page), { timeout: 10000 }).toBeGreaterThan(held)
    }
    await expect.poll(() => second(page), { timeout: 60000 }).toBe(film.timetable.seconds)
    await expect(page.getByRole('link', { name: 'Start a slate' })).toBeVisible(); await shot(page, `film-${said}-end`)
    expect(errors).toEqual([])
    await theirs.close()
  }
  await context.close() // (its account and slate go with it)
})
