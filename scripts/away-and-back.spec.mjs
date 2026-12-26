// A page that was away for longer than the server keeps its session (page-away.mjs), in a browser: a laptop closed on the
// team page and opened when its owner is in no team any more; a canvas whose sign-in ended meanwhile; a team deleted as the
// connection dropped. Back again, each shows what is true now and takes in what is new. Before 2026-12-25 a subscription
// that answered nothing at all ("return null", without ready) kept the page waiting for it, and everything new with it.
// Disposable accounts on .invalid addresses; a local app only, with its own database:
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:5047 SLATEBOX_LIVE_MONGO_URL=mongodb://… npx playwright test away-and-back.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps the pictures.
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { closeAll, registeredUser } from './ddp-client.mjs'
import { canGoAway, LONG_MS, NOTHING, sessionOf, waitingFor } from './page-away.mjs'
import { findDriver } from './rooms-mongo.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || ''
const MONGO = process.env.SLATEBOX_LIVE_MONGO_URL || ''
const SHOTS = process.env.SLATEBOX_SHOTS || ''
process.env.SLATEBOX_APP_URL ||= ORIGIN
test.skip(!ORIGIN || !MONGO || new URL(ORIGIN).hostname !== '127.0.0.1', 'NOT RUN: a local app and its own database only')
test.setTimeout(180000)
test.describe.configure({ mode: 'default' })

const run = randomBytes(3).toString('hex')
let mongo, db
const owners = []
test.beforeAll(async () => {
  const { MongoClient } = createRequire(import.meta.url)(findDriver())
  mongo = await new MongoClient(MONGO).connect()
  db = mongo.db()
})
test.afterAll(async () => {
  // the teams a case left (their owners are alone in them by then)
  for (const { person, orgId } of owners) if (await db.collection('organizations').countDocuments({ _id: orgId })) expect((await person.call('organizations.deleteTeam', orgId)).success).toBe(true)
  closeAll()
  await mongo?.close()
})
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, animations: 'disabled' }) : null)

/** A page signed in as this person, that can go away. */
async function pageOf(browser, person, path, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const away = await canGoAway(page)
  // anything this tab ever says, kept across its loads: "not deleted" must never be among it
  await page.addInitScript(() => {
    const look = () => { if (/was not deleted/.test(document.body?.innerText || '')) sessionStorage.setItem('walk.sawNotDeleted', '1') }
    addEventListener('DOMContentLoaded', () => { new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true }) })
  })
  await page.goto(`${ORIGIN}/login`)
  await page.evaluate(({ id, token }) => {
    window.localStorage.setItem('Meteor.loginToken', token)
    window.localStorage.setItem('Meteor.loginTokenExpires', new Date(Date.now() + 864e5).toString())
    window.localStorage.setItem('Meteor.userId', id)
  }, { id: person.userId, token: person.token })
  await page.goto(ORIGIN + path)
  await page.waitForFunction(() => Boolean(window.Meteor?.user?.()?.emails), null, { timeout: 60000 })
  return { context, page, away }
}
const subscribed = (page, name) => page.waitForFunction((one) => Object.values(window.Meteor.connection._subscriptions).some((sub) => sub.name === one && sub.ready), name, { timeout: 60000 })

/** An owner of a team of their own (no company sign-on). */
async function owner(label) {
  const person = await registeredUser(label)
  const teamName = `${label} team ${run}`
  const orgId = await person.call('organizations.create', { name: teamName, createdByUserId: person.userId })
  owners.push({ person, orgId })
  return { person, orgId, teamName }
}

test('a laptop closed on the team page, removed from the only team, opened again: out of the team, and it takes in what is new', async ({ browser }) => {
  const { orgId, teamName } = await owner('lid')
  const member = await registeredUser('lid-member')
  await db.collection('users').updateOne({ _id: member.userId }, { $set: { orgId, isOrgOwner: false, teams: [{ orgId, owner: false, joinedAt: new Date(), via: 'invite' }] } })
  const { context, page, away } = await pageOf(browser, member, '/')
  await page.waitForFunction((id) => window.Meteor.user()?.orgId === id, orgId, { timeout: 60000 })
  await subscribed(page, 'organizations')
  const before = await sessionOf(page)
  expect(before).toBeTruthy()
  const loadedAgain = page.waitForEvent('load', { timeout: LONG_MS + 45000 }).then(() => true, () => false)
  away.leave()
  // out of the team as a removal leaves them (teams/memberships.mjs leaveUpdate); their account and session stay
  const { leaveUpdate } = await import('../web/app/server/teams/memberships.mjs')
  await db.collection('users').updateOne({ _id: member.userId }, leaveUpdate(await db.collection('users').findOne({ _id: member.userId }), orgId).modifier)
  await page.waitForTimeout(LONG_MS)
  await away.comeBack()
  // (with the old session this proves nothing)
  await expect.poll(async () => { const now = await sessionOf(page); return Boolean(now) && now !== before }, { timeout: 30000, message: 'a new session' }).toBe(true)
  // everything it was subscribed to has answered: a team page follows the loss of its team by loading again
  await expect.poll(() => waitingFor(page).catch(() => null), { timeout: 30000, message: 'what the page still waits for' }).toEqual(NOTHING)
  expect(await loadedAgain, 'the page followed the loss of the team').toBe(true)
  await expect.poll(() => page.evaluate(() => window.Meteor.user()?.orgId ?? null).catch(() => 'loading'), { timeout: 30000 }).toBeNull()
  await expect(page.getByText(teamName)).toHaveCount(0)
  await db.collection('users').updateOne({ _id: member.userId }, { $set: { 'profile.firstName': 'Renamed' } })
  await expect.poll(() => page.evaluate(() => window.Meteor.user()?.profile?.firstName).catch(() => null), { timeout: 15000 }).toBe('Renamed')
  await shot(page, 'laptop-opened-no-team-1440')
  await context.close()
})

test('a canvas left open, the sign-in ended while it was away: signed out, and it takes in what is new', async ({ browser }) => {
  const person = await registeredUser('canvas')
  const shareId = randomBytes(5).toString('hex')
  await person.call('slates.update', { slate: { shareId, options: { id: randomBytes(8).toString('hex'), name: `Left open ${run}`, isPublic: false, isPrivate: true, isUnlisted: false },
    nodes: [{ options: { id: 'n', text: 'Left open', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }] } })
  const { context, page, away } = await pageOf(browser, person, `/canvas/${shareId}`)
  await subscribed(page, 'shareableSlate')
  const before = await sessionOf(page)
  expect(before).toBeTruthy()
  away.leave()
  await db.collection('users').updateOne({ _id: person.userId }, { $set: { 'services.resume.loginTokens': [] } })
  await page.waitForTimeout(LONG_MS)
  await away.comeBack()
  // (with the old session this proves nothing)
  await expect.poll(async () => { const now = await sessionOf(page); return Boolean(now) && now !== before }, { timeout: 30000, message: 'a new session' }).toBe(true)
  await expect.poll(() => page.evaluate(() => window.Meteor.userId()).catch(() => 'loading'), { timeout: 30000 }).toBeNull()
  await expect.poll(() => waitingFor(page).catch(() => null), { timeout: 30000, message: 'what the page still waits for' }).toEqual(NOTHING)
  await shot(page, 'canvas-signed-out-1440')
  await context.close()
})

for (const [kind, name, wait] of [['for a moment', 'moment', 0], ['for longer than the server keeps a session', 'long', LONG_MS]]) {
  test(`the connection drops as the team is deleted, ${kind}: "was deleted", never "not deleted"`, async ({ browser }) => {
    const { person, orgId, teamName } = await owner(`drop-${name}`)
    const { context, page, away } = await pageOf(browser, person, '/team/settings?section=danger')
    await page.locator('[data-team-delete-open]').click({ timeout: 60000 })
    const dialog = page.locator('[role="dialog"]')
    await dialog.locator('[data-testid="delete-team-typed"]').fill(teamName)
    let gone = false
    away.sent((message) => { if (!gone && message.includes('organizations.delete')) { gone = true; away.leave() } })
    await dialog.locator('[data-team-delete-confirm]').click()
    await expect.poll(() => gone, { timeout: 15000 }).toBe(true)
    // the server is done before the page is back
    await expect.poll(() => db.collection('organizations').countDocuments({ _id: orgId }), { timeout: 30000 }).toBe(0)
    if (wait) await page.waitForTimeout(wait)
    await away.comeBack()
    // (looked for first: the words stay for 20 seconds)
    await expect(page.getByText(`${teamName} was deleted.`, { exact: true })).toBeVisible({ timeout: 45000 })
      .catch(async (error) => { console.log('it still waits for', JSON.stringify(await waitingFor(page).catch(() => null))); throw error })
    await shot(page, `deleted-away-${name}-1440`)
    expect(await page.evaluate(() => sessionStorage.getItem('walk.sawNotDeleted'))).toBeNull()
    await context.close()
  })
}
