// Living architecture open to anyone with the link, and Request to join a team (owner 2026-12-02), on a
// deployed app. Traffic is marked (?probe=1 and the browser's own user agent plus " slatebox-probe/1").
//   A  Signed out (a virgin context, meteor keys cleared): a public repository's architecture slate
//      (SLATEBOX_ARCH_SLATE: its share id) opens read-only from its GitHub link (ref=github-arch); the viewer
//      bar names the repository, "Make one for your repo (free)" goes to the install wizard, "Try Slatebox
//      free" to sign-up, and no join offer nor the team's name shows (review 2026-12-06); the breadcrumbs name
//      the slate (trail.visitor), never a bare "Slate"; an Up or Drill link opens the next view, still
//      read-only and with the bar, and no welcome modal on that drill; the page asks search engines not to list it.
//   B  A private repository's slate (SLATEBOX_ARCH_PRIVATE_SLATE, optional) does not open signed out.
//   C  Request to join with disposable accounts only (no real team is ever asked): an owner makes a team; a
//      developer cannot ask to join it by its id alone (only from that team's own public architecture slate);
//      a teammate who is not an admin cannot list requests; the owner sees the empty Requests to join card.
//      All deleted at the end. Approval itself is covered by scripts/architecture-public.test.mjs.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com SLATEBOX_ARCH_SLATE=<share id> npx playwright test -c playwright.config.mjs arch-public-viewer.spec.mjs
// Run it from roscoe (the Mac's Playwright hangs); never against production (C makes accounts).
import { randomBytes } from 'node:crypto'
import { chromium, expect, test } from '@playwright/test'
import { deleteTeamOn } from './spec-cleanup.mjs'

const ORIGIN = (process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911').replace(/\/$/, '')
const host = new URL(ORIGIN).hostname
const ARCH = process.env.SLATEBOX_ARCH_SLATE || ''
const PRIVATE_ARCH = process.env.SLATEBOX_ARCH_PRIVATE_SLATE || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Makes accounts: a local app or test.slatebox.com only.')
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

const launch = process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {}
let browser = null
let userAgent = null
test.beforeAll(async () => {
  browser = await chromium.launch(launch)
  const page = await browser.newPage()
  userAgent = (await page.evaluate(() => navigator.userAgent)).replace('HeadlessChrome', 'Chrome') + ' slatebox-probe/1'
  await page.close()
})
test.afterAll(async () => { await browser?.close() })

const tag = () => randomBytes(4).toString('hex')
const call = (page, method, ...args) => page.evaluate(async ([m, a]) => {
  try { return await window.Meteor.callAsync(m, ...a) } catch (e) { return { thrown: true, error: e.error, reason: e.reason || e.message } }
}, [method, args])

async function virgin() {
  const context = await browser.newContext({ userAgent, viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', (err) => page.errors.push(err.message))
  return { context, page }
}

async function member(label) {
  const { context, page } = await virgin()
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => Boolean(window.Meteor && window.Accounts), null, { timeout: 90000 })
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/meteor/i.test(key)) localStorage.removeItem(key) })
  const email = `archjoin-${label}-${tag()}@example.com`
  const password = randomBytes(18).toString('base64url')
  await page.evaluate(({ e, p, l }) => new Promise((resolve, reject) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'Probe', lastName: l } }, (err) => (err ? reject(err) : resolve()))), { e: email, p: password, l: label })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  return { context, page, email }
}

async function cleanup(who) {
  if (!who) return
  const user = await who.page.evaluate(() => window.Meteor.user()).catch(() => null)
  // deleting the team keeps the account (organizations.delete): then the account's own delete
  if (user?.orgId && user.isOrgOwner) await deleteTeamOn(who.page)
  await call(who.page, 'users.delete', {})
  await who.context.close().catch(() => {})
}

test('A: signed out, a public architecture opens read-only from its GitHub link, with the bar and its links', async () => {
  test.skip(!ARCH, 'SLATEBOX_ARCH_SLATE names a public repository\'s architecture slate on this server.')
  const { context, page } = await virgin()
  try {
    await page.goto(`${ORIGIN}/canvas/${ARCH}?ref=github-arch&probe=1`)
    await page.waitForFunction(() => Boolean(window.Meteor), null, { timeout: 90000 })
    expect(await page.evaluate(() => window.Meteor.userId())).toBeNull()
    const bar = page.locator('[data-arch-viewer-bar]')
    await expect(bar).toBeVisible({ timeout: 60000 })
    await expect(bar).toContainText('kept live by Slatebox')
    await expect(page.locator('[data-arch-make]')).toHaveAttribute('href', '/recipes/install/github-architecture')
    // signed out: no join offer and no team name (the server's answer names no team either)
    await expect(page.locator('[data-arch-join]')).toHaveCount(0)
    await expect(page.locator('[data-arch-try]')).toHaveAttribute('href', '/signup')
    const view = await call(page, 'architecturePublic.view', ARCH)
    expect(view?.team ?? null).toBeNull()
    expect(view?.join ?? null).toBeNull()
    // breadcrumbs: the slate's real name, never the placeholder
    await expect(page.locator('[data-trail-current]')).not.toHaveText(/^Slate$/, { timeout: 30000 })
    // read-only: nothing to add or edit with
    expect(await page.locator('text=Slate is inaccessible').count()).toBe(0)
    const robots = await page.locator('meta[name="robots"]').first().getAttribute('content').catch(() => null)
    expect(robots).toBe('noindex')
    // the server's answer for this browser: read only
    const opened = await call(page, 'slates.open', { shareId: ARCH })
    expect(opened?.accessLevel).toBe('READ')
    // the team's own parts stay with the team: no call on the slate
    expect((await call(page, 'daily.join', { shareId: ARCH })).thrown).toBe(true)
    // a link to another view of the same architecture (a Drill or Up note) opens it, still read-only
    const next = await page.evaluate(() => {
      const anchors = [...document.querySelectorAll('a[href*="/canvas/"]')].map((a) => a.getAttribute('href'))
      return anchors.find((h) => !h.includes(location.pathname.split('/')[2])) || null
    })
    if (next) {
      await page.goto(new URL(next, ORIGIN).href)
      await expect(page.locator('[data-arch-viewer-bar]')).toBeVisible({ timeout: 60000 })
      // the welcome shows a visitor at most once (canvas-welcome.mjs): not again on the next view
      await page.waitForTimeout(3000)
      expect(await page.getByText('Welcome to Slatebox!').count()).toBe(0)
    }
    expect(page.errors.filter((e) => !/ResizeObserver/.test(e))).toEqual([])
  } finally {
    await context.close()
  }
})

test('B: a private repository\'s architecture does not open signed out', async () => {
  test.skip(!PRIVATE_ARCH, 'SLATEBOX_ARCH_PRIVATE_SLATE names a private repository\'s architecture slate.')
  const { context, page } = await virgin()
  try {
    await page.goto(`${ORIGIN}/canvas/${PRIVATE_ARCH}?ref=github-arch&probe=1`)
    await page.waitForFunction(() => Boolean(window.Meteor), null, { timeout: 90000 })
    expect(await call(page, 'slates.open', { shareId: PRIVATE_ARCH })).toBeNull()
    expect(await call(page, 'architecturePublic.view', PRIVATE_ARCH)).toBeNull()
  } finally {
    await context.close()
  }
})

test('C: a request to join is refused for a team with no public architecture, and for another team than the slate\'s', async () => {
  // The approval itself (Manage team › Requests to join › Approve) needs a team that keeps a public
  // repository's architecture: it is covered by scripts/architecture-public.test.mjs, never run here
  // against a real team. Here: disposable accounts cannot ask an arbitrary team by its id.
  let owner = null
  let dev = null
  let mate = null
  try {
    owner = await member('owner')
    const made = await call(owner.page, 'organizations.create', { name: `Probe team ${tag()}` })
    expect(made?.thrown).toBeFalsy()
    await owner.page.waitForFunction(() => Boolean(window.Meteor.user()?.orgId), null, { timeout: 30000 })
    const orgId = await owner.page.evaluate(() => window.Meteor.user().orgId)

    dev = await member('dev')
    // no slate, a made-up slate, or the public slate of another team: all refused, nothing sent
    for (const options of [{}, { via: 'slatebox/slatebox' }, { shareId: 'nope-not-a-slate' }, ...(ARCH ? [{ shareId: ARCH }] : [])]) {
      const asked = await call(dev.page, 'joinRequests.request', orgId, options)
      expect(asked.thrown, JSON.stringify(options)).toBe(true)
    }
    // nobody but its managers lists or answers
    mate = await member('mate')
    expect((await call(mate.page, 'joinRequests.list', orgId)).thrown).toBe(true)
    expect((await call(dev.page, 'joinRequests.decide', 'nope', 'approve')).thrown).toBe(true)
    // the owner's card is there, empty
    await owner.page.goto(`${ORIGIN}/team?requests=1`)
    const card = owner.page.locator('[data-team-join-requests]')
    await expect(card).toBeVisible({ timeout: 60000 })
    await expect(card.locator('[data-join-request]')).toHaveCount(0)
  } finally {
    await cleanup(dev)
    await cleanup(mate)
    await cleanup(owner)
  }
})
