// Being in more than one team, in a deployed app (web/app/server/teams; owner ask 2026-12-02). Two
// disposable accounts, each the owner of its own team:
//   1. B invites A's address: A is not in B until A accepts, from the account menu's Teams part; A's
//      current team stays A, and the menu then lists both teams
//   2. A switches to B from the header: the page reloads into B (Manage team shows B and its owner,
//      Team slates shows what B shared with A, not A's), and the choice is A's on a new browser too
//   3. A's API token, made in A, acts only while A is A's current team (401 in B, back again in A)
//   4. refused from the console: switching into a team A is not in, accepting someone else's
//      invitation, B's owner accepting A's
//   5. A switches back from the account menu; B's owner removes A: A's account, team and slate stay,
//      B is gone from A's teams, and the drive A made in B is no longer A's
// Needs SLATEBOX_MULTI_TEAM=1 (or settings.teams.multi) on the deployment: the run stops at once
// when it is off. Single sign-on and Slatebox Business seats are covered by the unit tests
// (scripts/team-memberships.test.mjs). Disposable .invalid accounts, their teams and slates are
// deleted at the end; ?probe=1 marks the traffic; the user agent stays the browser's own.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test multi-team.spec.mjs
// SLATEBOX_LIVE_MONGO_URL names the app's database where it mails confirmations (spec-confirm.mjs).
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteOwnAccount } from './spec-cleanup.mjs'
import { confirmAddress } from './spec-confirm.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Disposable accounts: a local app or test only.')

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.describe.configure({ mode: 'serial' })
test.setTimeout(300000)

const run = Date.now().toString(36)
const people = {}
const call = (page, name, ...args) => page.evaluate(([n, a]) => window.Meteor.callAsync(n, ...a), [name, args])
const refused = (page, name, ...args) => page.evaluate(async ([n, a]) => {
  try { await window.Meteor.callAsync(n, ...a); return null } catch (error) { return error?.error || error?.message || 'refused' }
}, [name, args])
// Who is signed in and their current team. The team comes with users.me, after the login itself, so it is read once this
// page's own subscription to it is ready and before that is let go: never in the moment before, or between two others.
const me = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const handle = window.Meteor.subscribe('me', {
    onReady: () => {
      const user = window.Meteor.user()
      resolve({ id: window.Meteor.userId(), orgId: user?.orgId ?? null })
      setTimeout(() => handle.stop(), 0)
    },
    onStop: (error) => { if (error) reject(new Error(error.reason || error.message)) },
  })
}))

// An id that is never the one given: its last character changed (a fixed one is now and then the real one).
const otherId = (id) => id.slice(0, -1) + (id.endsWith('x') ? 'y' : 'x')

async function ready(page, path) {
  await page.goto(ORIGIN + path)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId?.() && window.Meteor.user()?.emails), null, { timeout: 60000 })
}

// A new account in its own browser, signed in, the owner of its own new team.
async function owner(browser, label) {
  const context = await browser.newContext()
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', (error) => page.errors.push(error.message))
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => Boolean(window.Accounts && window.Meteor), null, { timeout: 60000 })
  const multi = await page.evaluate(() => window.Meteor.settings?.public?.teams?.multi === true)
  if (!multi) throw new Error(`Multiple teams are off on ${ORIGIN}: set SLATEBOX_MULTI_TEAM=1 on the deployment first.`)
  const email = `multi-team-${label}-${randomUUID()}@qa.slatebox.invalid`
  const password = randomBytes(18).toString('hex')
  await page.evaluate(({ email: e, password: p, label: l }) => new Promise((resolve, reject) =>
    window.Accounts.createUser({ email: e, password: p, profile: { firstName: `Probe ${l}`, lastName: 'Multi' } }, (error) => (error ? reject(error) : resolve()))), { email, password, label })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  const teamName = `Team ${label.toUpperCase()} ${run}`
  const orgId = await call(page, 'organizations.create', { name: teamName })
  await page.waitForFunction((id) => window.Meteor.user()?.orgId === id, orgId)
  const person = { context, page, email, password, teamName, orgId, id: (await me(page)).id }
  people[label] = person
  return person
}

async function signIn(browser, person, path) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => Boolean(window.Meteor), null, { timeout: 60000 })
  await page.evaluate(({ email, password }) => new Promise((resolve, reject) =>
    window.Meteor.loginWithPassword(email, password, (error) => (error ? reject(error) : resolve()))), { email: person.email, password: person.password })
  await ready(page, path)
  return { context, page }
}

const api = (person, path, init = {}) => fetch(ORIGIN + '/api/v1' + path, {
  ...init, headers: { authorization: `Bearer ${person.token}`, 'content-type': 'application/json', 'user-agent': 'slatebox-probe/1', ...(init.headers || {}) },
})

async function slateBy(person, brief) {
  const made = await api(person, '/slates', { method: 'POST', headers: { 'idempotency-key': randomUUID() }, body: JSON.stringify({ kind: 'diagram', brief }) })
  expect(made.status, await made.clone().text()).toBeLessThan(300)
  const { shareId } = await made.json()
  const listed = await (await api(person, '/slates?scope=mine&limit=100')).json()
  const slate = listed.slates.find((row) => row.shareId === shareId)
  expect(slate, 'the new slate is listed').toBeTruthy()
  return slate
}

const openAccountMenu = async (page) => {
  await page.locator('button[aria-label^="Account,"]').first().click()
  await expect(page.getByRole('menu', { name: 'Account' }).or(page.getByRole('dialog', { name: 'Account' }))).toBeVisible()
}

test('two owners, each with a team and a token', async ({ browser }) => {
  for (const label of ['a', 'b']) {
    const person = await owner(browser, label)
    person.token = (await call(person.page, 'apiTokens.create', { name: 'multi-team probe', scopes: ['slates:read', 'slates:write'] }, { teamId: person.orgId })).token
    expect(person.token).toMatch(/^sbx_/)
  }
  people.a.slate = await slateBy(people.a, `Alpha ${run} -> Alpha done`)
  people.b.slate = await slateBy(people.b, `Beta ${run} -> Beta done`)
})

test('B invites A: A joins only by accepting in the account menu, and A stays in A', async () => {
  const { a, b } = people
  await confirmAddress(a)
  const sent = await call(b.page, 'users.invite', { orgId: b.orgId, invites: [{ email: a.email, firstName: 'Probe', lastName: 'A' }] })
  expect(sent.sent).toBe(1)
  // not in B until A says so: B's owner cannot look A up as a member
  expect(await call(b.page, 'users.get', { _id: a.id, includeSlateCounts: true })).toBeNull()
  expect((await me(a.page)).orgId).toBe(a.orgId)

  await ready(a.page, '/team')
  await openAccountMenu(a.page)
  const invitation = a.page.locator(`[data-team-invitation="${b.orgId}"]`)
  await expect(invitation).toBeVisible()
  await expect(invitation).toContainText(b.teamName)
  await invitation.locator('[data-team-accept]').click()
  await expect(invitation).toBeHidden()
  await expect(a.page.locator(`[data-team-switch="${b.orgId}"]`)).toBeVisible()
  await expect(a.page.locator(`[data-team-switch="${a.orgId}"][aria-checked="true"]`)).toBeVisible()
  await a.page.keyboard.press('Escape')
  expect((await me(a.page)).orgId).toBe(a.orgId)
  // now a member of B, as B sees it
  const seen = await call(b.page, 'users.get', { _id: a.id, includeSlateCounts: true })
  expect(seen?.[0]?.user?._id).toBe(a.id)
  expect(seen[0].slateCount, 'only A\'s slates in B are counted, never A\'s own team\'s').toBe(0)
})

test('A switches to B from the header: the page is B\'s, and stays B on a new browser', async ({ browser }) => {
  const { a, b } = people
  await ready(a.page, '/team')
  await expect(a.page.locator('[data-team-page]')).toContainText(a.teamName)
  await a.page.locator('[data-team-switcher]').click()
  await a.page.locator(`[role="menu"] [data-team-switch="${b.orgId}"]`).click()
  await a.page.waitForFunction((id) => window.Meteor?.user()?.orgId === id, b.orgId, { timeout: 60000 })
  await ready(a.page, '/team')
  await expect(a.page.locator('[data-team-page]')).toContainText(b.teamName)
  await expect(a.page.locator('[data-team-page]')).not.toContainText(a.teamName)
  await expect(a.page.locator('[data-team-switcher]')).toContainText(b.teamName)
  // a member, not an admin, of B: no Team settings in the navigation, and no Brand kit link anywhere
  // (the brand kit lives in Team settings > Branding)
  await expect(a.page.locator('a[href="/team/settings"]')).toHaveCount(0)
  await expect(a.page.locator('a[href="/team/branding"]')).toHaveCount(0)
  // B's team, never A's, in what the page holds and what the server answers
  const held = await a.page.evaluate((teams) => ({
    inA: window.Meteor.users.find({ orgId: teams.a }).count(),
    inB: window.Meteor.users.find({ orgId: teams.b }).fetch().map((u) => u._id),
  }), { a: a.orgId, b: b.orgId })
  expect(held.inA).toBe(0)
  expect(held.inB).toContain(a.id)
  expect((await call(a.page, 'organizations.get'))?._id).toBe(b.orgId)
  // a drive A makes while in B is B's (removal below must not leave A owning it)
  const drive = await call(a.page, 'projects.create', { name: `B drive by A ${run}` })
  expect(drive.orgId).toBe(b.orgId)
  a.driveInB = drive.projectId
  // Team slates: B's, never A's own team's
  await ready(a.page, '/team/slates')
  await expect(a.page.locator('[data-slates-page="team"]')).toBeVisible()
  await expect(a.page.getByRole('button', { name: `Open ${a.slate.name}` })).toHaveCount(0)
  // the same account on a new browser: still B
  const again = await signIn(browser, a, '/team')
  expect((await me(again.page)).orgId).toBe(b.orgId)
  await expect(again.page.locator('[data-team-page]')).toContainText(b.teamName)
  await again.context.close()
})

test('a token made in A acts only while A is the current team', async () => {
  const { a } = people
  expect((await api(a, '/slates?scope=mine')).status, 'current team B: the token made in A waits').toBe(401)
})

test('refused from the console: a team you are not in, someone else\'s invitation', async () => {
  const { a, b } = people
  expect(await refused(a.page, 'teams.switch', 'not-a-team-' + run)).toBe('not-in-team')
  expect(await refused(a.page, 'teams.switch', { $ne: null })).toBeTruthy()
  expect(await refused(a.page, 'teams.leave', otherId(b.orgId))).toBe('not-in-team')
  // an invitation id that is not B's owner's own: refused, whatever it names
  expect(await refused(b.page, 'teams.accept', 'not-an-invitation')).toBe('invitation-gone')
  expect(await refused(b.page, 'teams.accept', { $ne: null })).toBeTruthy()
  // the owner stays with their team
  expect(await refused(b.page, 'teams.leave', b.orgId)).toBe('owner-stays')
  // the token B made in B reads B's slates, never A's
  const bList = await (await api(b, '/slates?scope=team&limit=100')).json()
  expect(bList.slates.some((row) => row.shareId === a.slate.shareId)).toBe(false)
})

test('A switches back from the account menu; the token works again; B\'s owner removes A and A keeps everything of A', async () => {
  const { a, b } = people
  await ready(a.page, '/team')
  await openAccountMenu(a.page)
  await a.page.locator(`[data-team-switch="${a.orgId}"]`).click()
  await a.page.waitForFunction((id) => window.Meteor?.user()?.orgId === id, a.orgId, { timeout: 60000 })
  await ready(a.page, '/team')
  await expect(a.page.locator('[data-team-page]')).toContainText(a.teamName)
  expect((await api(a, '/slates?scope=mine')).status, 'back in A: the token acts again').toBe(200)

  await call(b.page, 'organizations.removeMember', a.id, { teamId: b.orgId })
  await ready(a.page, '/team')
  expect((await me(a.page)).orgId).toBe(a.orgId)
  const mine = await call(a.page, 'teams.mine')
  expect(mine.teams.map((t) => t.orgId)).toEqual([a.orgId])
  expect((await api(a, '/slates?scope=mine')).status).toBe(200)
  const listed = await (await api(a, '/slates?scope=mine&limit=100')).json()
  expect(listed.slates.some((row) => row.shareId === a.slate.shareId), 'A\'s slate in A stays').toBe(true)
  expect(await refused(a.page, 'teams.switch', b.orgId)).toBe('not-in-team')
  // the drive A made in B is not A's any more: a drive's owner reads every slate in it, whatever their team
  expect(await refused(a.page, 'projects.get', { projectId: a.driveInB }), 'A no longer reaches B\'s drive').toBeTruthy()
  for (const person of [a, b]) expect(person.page.errors, `${person.email} page errors`).toEqual([])
})

test.afterAll(async () => {
  const { a, b } = people
  // B removes A (if still there), then each owner deletes their team, and their account after it
  if (b?.page && a?.id) await call(b.page, 'organizations.removeMember', a.id, { teamId: b.orgId }).catch(() => null)
  for (const person of [a, b].filter(Boolean)) {
    const page = person.page
    const left = await page.evaluate(() => window.Meteor.userId()).catch(() => null)
    if (!left) continue
    await call(page, 'teams.switch', person.orgId).catch(() => null)
    if ((await deleteOwnAccount(page, person.email)).deleted) console.log(`cleanup ${person.email}: team and account deleted`) // eslint-disable-line no-console
  }
  for (const person of [a, b].filter(Boolean)) await person.context.close().catch(() => null)
})
