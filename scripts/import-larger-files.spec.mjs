// Larger files in Import a diagram, in a browser (2026-12-26): a photo over 12 MB is made smaller in the page and a PDF over
// 5 MB goes as it is, and both reach the agent's plan; one too large, or with too many pages, is refused in words. Self-contained,
// no app: the real dialog against the real road, action, places and photo cleaner (import-larger-files.harness.mjs); the model is a stand-in.
// Run (any machine with Chromium):
//   cd scripts && NODE_OPTIONS="--import $PWD/enterprise-resolve.mjs" npx playwright test -c playwright.config.mjs import-larger-files.spec.mjs
// The last test runs the same files through the built app, its own server and connection to a model included, where one runs:
// SLATEBOX_ORIGIN, SLATEBOX_MONGO=<its database's url>, SLATEBOX_DRIVER=<the build's mongodb package> and SLATEBOX_MODEL_PORT, the
// port its settings name: ai.connections.standin = { type: 'openai-compatible', baseUrl: 'http://127.0.0.1:<port>/v1',
// model: 'stand-in', apiKey: 'stand-in', capabilities: ['tools', 'vision'] }, ai.use.default = 'standin', public.env = 'selfhost'.
// SLATEBOX_SHOTS: a folder for the screenshots. SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own).
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { longScreenshot, model, pdf, photo, seeThroughInk, start } from './import-larger-files.harness.mjs'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(120000)

const MB = 1024 * 1024
test.describe('larger files in "Turn a picture or document into a diagram"', () => {
  let served = null
  let board = null
  let ink = null
  let long = null
  test.beforeAll(async () => { served = await start(); board = await photo(); ink = await seeThroughInk(); long = await longScreenshot() })
  test.afterAll(() => served?.close())

  for (const [name, view] of [['1440', { width: 1440, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    test(`a photo over 12 MB and a PDF over 5 MB reach the agent's plan (${name})`, async ({ page: tab }) => {
      const faults = []
      const asked = []
      tab.on('pageerror', (error) => faults.push(error.message))
      tab.on('request', (request) => asked.push(new URL(request.url()).pathname))
      await tab.setViewportSize(view)
      await tab.goto(served.origin)
      const dialog = tab.locator('[data-import-diagram]')
      const go = tab.locator('[data-import-go]')
      const choose = (chosen, mimeType, buffer) => tab.locator('[data-import-file]').setInputFiles({ name: chosen, mimeType, buffer })
      await expect(tab.locator('[data-import-takes]')).toHaveText('Photos up to 80 MB, other files up to 20 MB.')
      // the code that makes a photo smaller is not there until a file is chosen
      const before = asked.filter((path) => path.startsWith('/built/')).length
      expect(board.length).toBeGreaterThan(12 * MB)
      await choose('whiteboard.jpg', 'image/jpeg', board)
      await expect(go).toHaveText('Show the plan', { timeout: 30000 })
      expect(asked.filter((path) => path.startsWith('/built/')).length).toBeGreaterThan(before)
      await expect(tab.locator('[data-import-takes]')).toHaveText('Made smaller here before it is sent.')
      if (SHOTS) await tab.screenshot({ path: `${SHOTS}/import-larger-photo-${name}.png` })
      await go.click()
      await expect(tab.locator('[data-import-plan]')).toContainText('Refunds', { timeout: 60000 })
      await expect(dialog.getByLabel('Who approves it?')).toBeVisible()
      // what the model was shown: the whole width a picture is ever shown at
      const seen = served.asked.at(-1)
      expect([seen.type, seen.width, seen.height]).toEqual(['image/jpeg', 2560, 1920])
      if (SHOTS) await tab.screenshot({ path: `${SHOTS}/import-larger-plan-${name}.png` })
      await tab.locator('[data-import-discard]').click()

      await choose('handbook.pdf', 'application/pdf', pdf(18 * MB, 60))
      await expect(go).toHaveText('Show the plan')
      await go.click()
      await expect(tab.locator('[data-import-plan]')).toContainText('Refunds', { timeout: 60000 })
      expect(served.asked.at(-1)).toEqual({ type: 'application/pdf', size: 18 * MB })
      await tab.locator('[data-import-discard]').click()

      // a slow line: how far it is, then that it is being read; Cancel stops it, and the agent is not asked
      const line = await tab.context().newCDPSession(tab)
      const speed = (uploadThroughput) => line.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput })
      const bar = dialog.getByRole('progressbar', { name: 'Sending the file' })
      await line.send('Network.enable')
      await speed(1.5 * MB)
      await choose('slow.pdf', 'application/pdf', pdf(12 * MB, 60))
      const sofar = served.asked.length
      await go.click()
      await expect.poll(async () => Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(15)
      await expect(dialog.locator('[data-import-far]')).toContainText(/^Sent [\d.]+ of 12 MB$/)
      if (SHOTS) await tab.screenshot({ path: `${SHOTS}/import-larger-sending-${name}.png` })
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(bar).toHaveCount(0)
      await expect(go).toBeDisabled()
      await speed(-1)
      await tab.waitForTimeout(1500)
      expect(served.asked.length).toBe(sofar)
      await expect(tab.locator('[data-import-plan]')).toHaveCount(0)
      await expect(dialog.getByRole('alert')).toHaveCount(0)
      // canceled while the agent reads: its plan does not turn up in the window afterwards
      served.model.slowMs = 2500
      await choose('late.pdf', 'application/pdf', pdf(6 * MB, 60))
      await go.click()
      await expect(dialog.locator('[data-import-far]')).toHaveText('Sent. Reading it can take a few minutes.')
      if (SHOTS) await tab.screenshot({ path: `${SHOTS}/import-larger-reading-${name}.png` })
      await expect.poll(() => served.asked.length).toBe(sofar + 1)
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await tab.waitForTimeout(3000)
      await expect(tab.locator('[data-import-plan]')).toHaveCount(0)
      served.model.slowMs = 0

      // what a file holds counts, not its name
      await choose('plan.png', 'image/png', pdf(9 * MB, 60))
      await go.click()
      await expect(tab.locator('[data-import-plan]')).toContainText('Refunds', { timeout: 60000 })
      expect(served.asked.at(-1).type).toBe('application/pdf')
      await tab.locator('[data-import-discard]').click()
      expect(ink.length).toBeGreaterThan(5 * MB)
      await choose('ink.jpg', 'image/jpeg', ink)
      await expect(go).toHaveText('Show the plan', { timeout: 30000 })
      await go.click()
      await expect(tab.locator('[data-import-plan]')).toContainText('Refunds', { timeout: 60000 })
      expect(served.asked.at(-1).bright).toBeGreaterThan(200)
      await tab.locator('[data-import-discard]').click()
      await choose('flow.png', 'image/png', readFileSync(new URL('./fixtures/diagram-import/order-flow.drawio.png', import.meta.url)))
      await expect(go).toHaveText('Import')
      await expect(tab.locator('[data-import-agent]')).toHaveCount(0)
      await choose('page.png', 'image/png', long)
      await expect(dialog.getByRole('alert')).toHaveText('This picture is 1,200 by 16,000 pixels, too long to read in one piece. Crop it into parts and import them one at a time.')
      await expect(go).toBeDisabled()

      // refused in words that say how large it is, or how many pages, and nothing more is asked of the agent
      const times = served.asked.length
      await choose('atlas.pdf', 'application/pdf', pdf(21 * MB, 60))
      await expect(dialog.getByRole('alert')).toHaveText('The file is 21 MB, larger than 20 MB. Split it, or save it with fewer pages or smaller pictures, then import that.')
      await expect(go).toBeDisabled()
      if (SHOTS) await tab.screenshot({ path: `${SHOTS}/import-larger-refused-${name}.png` })
      await choose('book.pdf', 'application/pdf', pdf(6 * MB, 240))
      await go.click()
      await expect(dialog.getByRole('alert').filter({ hasText: '240 pages' })).toContainText('The agent reads up to 100 pages at a time')
      expect(served.asked.length).toBe(times)
      expect(await tab.evaluate(() => window.messages ?? [])).toEqual([])
      expect(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      expect(faults).toEqual([])
    })
  }
})

test('the same files through the built app: from Ask Slatebox to the plan, and a slate drawn from it', async ({ page: tab }) => {
  const { SLATEBOX_ORIGIN: origin, SLATEBOX_MODEL_PORT: port, SLATEBOX_MONGO: mongo, SLATEBOX_DRIVER: driver } = process.env
  test.skip(!(origin && port && mongo && driver), 'needs the built app with a stand-in model (see the top of this file)')
  test.setTimeout(300000)
  const standIn = await model(Number(port))
  try {
    await tab.setViewportSize({ width: 1440, height: 900 })
    // a person with a confirmed address, in this app's own local database, and signed in
    const id = `import${Date.now().toString(36)}`
    const token = randomBytes(24).toString('hex')
    execFileSync(process.execPath, ['-e', `const { MongoClient } = require(process.env.SLATEBOX_DRIVER); (async () => { const c = await MongoClient.connect(process.env.SLATEBOX_MONGO)
      const [id, hashedToken] = process.argv.slice(1)
      await c.db().collection('users').insertOne({ _id: id, createdAt: new Date(), isAnonymous: false, emails: [{ address: id + '@walk.invalid', verified: true }], profile: { firstName: 'Rosa', lastName: 'Lind', name: 'Rosa Lind' }, services: { resume: { loginTokens: [{ when: new Date(), hashedToken }] } } }); await c.close() })()`, id, createHash('sha256').update(token).digest('base64')], { env: { ...process.env, NODE_OPTIONS: '' } })
    await tab.goto(`${origin}/new`)
    await tab.waitForFunction(() => window.Meteor?.loginWithToken, null, { timeout: 60000 })
    await tab.evaluate((resume) => new Promise((ok, no) => { window.Meteor.loginWithToken(resume, (error) => (error ? no(error) : ok())) }), token)
    await tab.goto(`${origin}/new?empty=1`) // (their own slate at once, where designs are on too)
    const answers = []
    tab.on('response', (response) => { if (new URL(response.url()).pathname === '/sbupload/import') answers.push(response.status()) })
    // (Restated (chat that flows, 2026-12-26): Ask Slatebox takes files by its paperclip; this dialog opens from the slate menu)
    await tab.getByRole('button', { name: 'Slate settings and actions', exact: true }).first().click({ timeout: 90000 })
    await tab.getByRole('menuitem', { name: 'Import and export', exact: true }).click()
    await tab.getByRole('menuitem', { name: /^Import a diagram/ }).click()
    await expect(tab.locator('[data-import-takes]')).toHaveText('Photos up to 80 MB, other files up to 20 MB.', { timeout: 30000 })
    const choose = (name, mimeType, buffer) => tab.locator('[data-import-file]').setInputFiles({ name, mimeType, buffer })
    const go = tab.locator('[data-import-go]')
    await choose('handbook.pdf', 'application/pdf', pdf(18 * MB, 60))
    await expect(go).toHaveText('Show the plan', { timeout: 30000 })
    await go.click()
    await expect(tab.locator('[data-import-plan]')).toContainText('Refunds', { timeout: 120000 })
    expect(standIn.asked.at(-1)).toEqual({ type: 'application/pdf', size: 18 * MB })
    await tab.locator('[data-import-discard]').click()
    await choose('whiteboard.jpg', 'image/jpeg', await photo())
    await expect(go).toHaveText('Show the plan', { timeout: 60000 })
    await tab.getByRole('radio', { name: 'New slate' }).check()
    if (SHOTS) await tab.screenshot({ path: `${SHOTS}/import-larger-app.png` })
    await go.click()
    await expect(tab.locator('[data-import-plan]')).toContainText('Refunds', { timeout: 120000 })
    expect(standIn.asked.at(-1).type).toMatch(/^image\//)
    expect(answers).toEqual([200, 200])
    const before = tab.url()
    await tab.locator('[data-import-build]').click()
    await tab.waitForURL((url) => url.pathname.startsWith('/canvas/') && url.href !== before, { timeout: 120000 })
    await expect.poll(() => tab.evaluate(() => window.slate?.v2?.getAllNodes?.().map((node) => node.options.text).filter(Boolean).sort().join()), { timeout: 60000 }).toContain('Asks')
    if (SHOTS) { await tab.waitForTimeout(1500); await tab.screenshot({ path: `${SHOTS}/import-larger-app-slate.png` }) }
  } finally {
    await standIn.close()
  }
})
