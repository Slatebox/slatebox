// A presentation's link (/canvas/<id>?present=1, from presentations.create or an agent) on a board nobody has presented yet,
// wide (1440) and on a phone (390):
//   1. the slate's owner: Present opens by itself once the board's lanes are on the canvas, and the plan it asks for holds
//      them (2026-12-23: it started before the board was drawn, planned an empty slate, and the stage stayed blank with
//      "Version of 0"); present=1 leaves the address once it starts
//   2. someone who may only view the slate: Present opens for them as the button would, and they never ask for a plan
//      (on live the link did nothing for them)
// Disposable accounts, removed at the end. Against a local app or TEST:
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs present-link.spec.mjs
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
deleteDisposableAccounts(test)
test.setTimeout(240000)

const BOARD = {
  version: 1, title: 'Plan',
  lanes: [{ id: 'next', label: 'Next' }, { id: 'doing', label: 'Doing' }],
  cards: [{ id: 'hire', label: 'Hire a tester', laneId: 'next' }, { id: 'write', label: 'Write the guide', laneId: 'doing' }],
}
const call = (page, name, ...args) => page.evaluate(([method, input]) => window.Meteor.callAsync(method, ...input)
  .catch((e) => ({ failed: `${e.error} ${e.reason || e.message}` })), [name, args])

// Every presentations.analyze this page sends, as the text of its arguments.
function plansAsked(page) {
  const asked = []
  page.on('websocket', (ws) => ws.on('framesent', ({ payload }) => {
    const text = String(payload)
    let list = []
    try { list = (text.startsWith('a[') ? JSON.parse(text.slice(1)) : text.startsWith('[') ? JSON.parse(text) : [text]).map((one) => (typeof one === 'string' ? JSON.parse(one) : one)) } catch { return }
    for (const m of list) if (m?.msg === 'method' && m.method === 'presentations.analyze') asked.push(JSON.stringify(m.params))
  }))
  return asked
}

async function account(browser, viewport, tag) {
  const phone = viewport.width < 500
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', ...(phone && { isMobile: true, hasTouch: true }) })
  const page = await context.newPage()
  const asked = plansAsked(page)
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(e) : ok()))),
    { email: `present-link-${tag}-${randomBytes(5).toString('hex')}@probe.invalid`, password: randomBytes(12).toString('hex'), profile: { firstName: 'Probe', lastName: tag } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  return { context, page, asked }
}

const presenter = (page) => page.getByRole('button', { name: 'Exit presentation' })

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`a presentation's link waits for the board, for whoever may press Present (${viewport.width})`, async ({ browser }) => {
    const owner = await account(browser, viewport, 'owner')
    const made = await call(owner.page, 'creativeSlates.create', 'workshop', `draft:${JSON.stringify(BOARD)}`, randomBytes(9).toString('hex').slice(0, 17))
    const shareId = typeof made === 'string' ? made : made?.shareId
    expect(shareId, JSON.stringify(made)).toBeTruthy()

    // 1. the owner
    await owner.page.goto(`${ORIGIN}/canvas/${shareId}?present=1&probe=1`)
    await expect(presenter(owner.page)).toBeVisible({ timeout: 60000 })
    await expect.poll(() => new URL(owner.page.url()).searchParams.get('present'), { timeout: 10000 }).toBeNull()
    await expect.poll(() => owner.asked.length, { timeout: 60000, message: 'the owner\'s presenter asks for a plan' }).toBeGreaterThan(0)
    for (const params of owner.asked) expect(params, 'the plan is asked with the board\'s lanes').toMatch(/lane-next/)
    const slateId = await owner.page.evaluate(() => window.slate?.options?.id ?? null)
    expect(slateId).toBeTruthy()

    // 2. a viewer of the public slate
    expect((await call(owner.page, 'slateAccess.configureLink', { slateId, type: 'public', permission: 'READ', source: null }))?.failed).toBeUndefined()
    const viewer = await account(browser, viewport, 'viewer')
    await viewer.page.goto(`${ORIGIN}/canvas/${shareId}?present=1&probe=1`)
    await expect(presenter(viewer.page)).toBeVisible({ timeout: 60000 })
    await expect.poll(() => new URL(viewer.page.url()).searchParams.get('present'), { timeout: 10000 }).toBeNull()
    await viewer.page.waitForTimeout(8000)
    expect(viewer.asked, 'someone who may not manage the slate never asks for a plan').toHaveLength(0)
  })
}
