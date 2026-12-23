// Copy link on a slate opened through a project's link, and a sign-in at a provider that takes the whole tab, in the running
// app: what is copied is the slate's own address, and after the sign-in the person is back where they were, in the project.
// The provider is played by this file (its address is answered here), so the app needs a client id for it, any text:
//   SLATEBOX_GOOGLE_CLIENT_ID, SLATEBOX_GOOGLE_CLIENT_SECRET and SLATEBOX_GOOGLE_LOGIN_STYLE=redirect in its environment.
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs signin-place.spec.mjs
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(240000)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SIGNIN_PLACE_SHOTS || ''
const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
const confirmed = (page, method, input) => call(page, method, input).catch((error) => {
  if (!/confirm/i.test(error.message)) throw error
  return call(page, method, { ...input, confirm: true })
})
const desk = { viewport: { width: 1440, height: 900 } }
const phone = { viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, hasTouch: true }
const here = (page) => { const { pathname, search } = new URL(page.url()); return pathname + search }
const drawn = (page) => page.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= 2, null, { timeout: 90000 })

/** Someone's project with one slate in it, and the project's link for `role`. */
async function project(browser, role) {
  const page = await (await browser.newContext(desk)).newPage()
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(new Error(e.reason || e.message)) : ok()))),
    { email: `place-${randomBytes(6).toString('hex')}@probe.invalid`, password: randomBytes(18).toString('hex'), profile: { firstName: 'Link', lastName: 'Owner' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  const { projectId } = await call(page, 'projects.create', { name: 'Field school' })
  const { shareId } = await call(page, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: 'Plan', projectId })
  const link = (await confirmed(page, 'projects.share', { projectId, link: role })).link.url
  return { page, projectId, shareId, link, key: link.split('/p/')[1] }
}
/** Opens the project's link as someone new: a guest, on the project's page. */
async function visit(context, { link, projectId, key }) {
  const page = await context.newPage()
  page.setDefaultTimeout(60000)
  await page.goto(link)
  await expect.poll(() => here(page), { timeout: 60000 }).toBe(`/projects/${projectId}?p=${key}`)
  await expect(page.getByText('Plan', { exact: true }).first()).toBeVisible({ timeout: 60000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForFunction(() => window.Meteor.user()?.isAnonymous === true)
  return page
}
/** Every form a text takes in an address: as it is, encoded once or twice, and inside base64. */
const holds = (address, text) => {
  let read = address
  for (let i = 0; i < 4; i += 1) {
    if (read.includes(text)) return true
    for (const part of read.match(/[A-Za-z0-9+/_-]{16,}={0,2}/g) ?? []) if (Buffer.from(part, 'base64').toString('latin1').includes(text)) return true
    try { read = decodeURIComponent(read) } catch { return false }
  }
  return false
}

for (const [size, options] of [['a wide screen', desk], ['a phone', phone]]) {
  test(`Copy link on ${size}: the slate's own address, and the project's link as a choice of its own`, async ({ browser }) => {
    const made = await project(browser, 'viewer')
    const { shareId, link, key } = made
    const page = await visit(await browser.newContext(options), made)
    await page.addInitScript(() => {
      window.copied = []
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.copied.push(text) } } })
    })
    await page.goto(`${ORIGIN}/canvas/${shareId}?p=${key}`)
    await drawn(page)
    await page.getByRole('button', { name: /slate menu$/ }).first().click()
    await page.getByRole('menuitem', { name: /^Copy link/ }).or(page.getByRole('button', { name: /^Copy link/ })).first().click()
    const told = page.getByRole('status').filter({ hasText: 'Link copied.' })
    await expect(told).toContainText('It opens only for people invited to this slate or its project.')
    await expect(page.getByRole('menu').or(page.getByRole('dialog'))).toHaveCount(0)
    await told.evaluate((el) => Promise.all(el.getAnimations().map((one) => one.finished)))
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/copy-link-${options.viewport.width}.png` })
    // nothing lies on the message, once the menu's own cover is gone: not the notice about view mode on a phone
    await expect.poll(() => told.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return [0.1, 0.5, 0.9].map((y) => document.elementFromPoint(box.x + box.width / 2, box.y + box.height * y))
        .filter((one) => !el.contains(one)).map((one) => `${one?.outerHTML.slice(0, 200)} on ${JSON.stringify(box)}`)
    }), { timeout: 2000 }).toEqual([])
    expect(await page.evaluate(() => window.copied)).toEqual([`${ORIGIN}/canvas/${shareId}`])
    await page.getByRole('button', { name: "Copy the project's link" }).click()
    await expect(page.getByRole('status').filter({ hasText: "The project's link is copied." })).toBeVisible()
    expect(await page.evaluate(() => window.copied.at(-1))).toBe(link)
  })
}

for (const from of ['the project', 'a slate in it']) {
  test(`signing in at Google from ${from}, in the same tab: back there, in the project`, async ({ browser }) => {
    const made = await project(browser, 'viewer')
    const { projectId, shareId, key } = made
    const place = from === 'the project' ? `/projects/${projectId}?p=${key}` : `/canvas/${shareId}?p=${key}`
    const page = await visit(await browser.newContext(desk), made)
    const left = []
    page.on('request', (request) => { if (new URL(request.url()).hostname === 'accounts.google.com') left.push([request.url(), request.headers().referer ?? '']) })
    // the provider sends the person straight back, as when they press Cancel there
    await page.route('https://accounts.google.com/**', (route) => {
      const state = new URL(route.request().url()).searchParams.get('state')
      return route.fulfill({ contentType: 'text/html', body: `<title>Provider</title><a id="back" href="${ORIGIN}/_oauth/google?error=access_denied&state=${encodeURIComponent(state)}">Back</a>` })
    })
    const opened = () => (from === 'the project' ? expect(page.getByText('Plan', { exact: true }).first()).toBeVisible({ timeout: 60000 }) : drawn(page))
    await page.goto(ORIGIN + place)
    await opened()
    await page.getByRole('button', { name: /^Save your work$/ }).first().click()
    await page.locator('[data-social-provider="google"]').click({ timeout: 30000 })
    await page.locator('#back').waitFor({ timeout: 30000 })
    expect(left).toHaveLength(1)
    for (const part of left[0]) expect(holds(part, key), part).toBe(false)
    expect(holds(left[0][0], place.split('?')[0]), 'the way back is in it').toBe(true)
    await page.locator('#back').click()
    await expect.poll(() => here(page), { timeout: 60000 }).toBe(place)
    await opened()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/back-in-${from === 'the project' ? 'project' : 'slate'}.png` })
  })
}
