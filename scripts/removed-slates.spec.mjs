// Someone is removed from a team, in a real browser: their slates and projects go to the team's owner, and the window says so.
//   the owner removes Sam at 1440 (the window says "go to you"), Mia, an admin, removes Kim on a phone (it names Dana Reed)
//   a window that is out of date removes nothing and is read again; Sam's own page, open on a team slate, closes
//   what they made outside the team stays theirs, and they stay signed in
// Needs SLATEBOX_MULTI_TEAM=1 on a local app of its own (it deletes the accounts and teams it made at the end, the owner last):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 SLATEBOX_MONGO=mongodb://127.0.0.1:3913/meteor npx playwright test removed-slates.spec.mjs
// SLATEBOX_MONGO: that app's database (without it, the port two above the app's): it only confirms the owner's address there,
// as the link in the mail does. SLATEBOX_SHOTS: a folder for its pictures.
import { randomBytes, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { findDriver } from './rooms-mongo.mjs'
import { deleteAccountOn } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1'].includes(new URL(ORIGIN).hostname), 'It makes accounts: a local app only.')
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

const TEAM = 'Acme'
const MONGO = process.env.SLATEBOX_MONGO || `mongodb://127.0.0.1:${Number(new URL(ORIGIN).port) + 2}/meteor`
const people = {}
const call = (page, name, ...args) => page.evaluate(([n, a]) => window.Meteor.callAsync(n, ...a)
  .catch((error) => { throw new Error(`${n}: ${error?.reason || error?.message || error?.error}`) }), [name, args])
const refused = (page, name, ...args) => page.evaluate(async ([n, a]) => {
  try { const got = await window.Meteor.callAsync(n, ...a); return got?.slateBase ? null : 'closed' } catch (error) { return String(error?.error || error?.message) }
}, [name, args])
const shot = async (page, name) => { if (process.env.SLATEBOX_SHOTS) await page.screenshot({ path: join(process.env.SLATEBOX_SHOTS, `${name}.png`) }) }
const orgIs = (page, orgId) => page.waitForFunction((id) => window.Meteor?.user?.()?.orgId === id, orgId, { timeout: 60000 })

async function ready(page, path) {
  await page.goto(ORIGIN + path)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId?.() && window.Meteor.user()?.emails), null, { timeout: 60000 })
}

async function account(browser, firstName, lastName, phone = false) {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true } : { viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', (error) => page.errors.push(error.message))
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => Boolean(window.Accounts && window.Meteor), null, { timeout: 60000 })
  const email = `${firstName.toLowerCase()}-${randomUUID().slice(0, 8)}@qa.slatebox.invalid`
  await page.evaluate((who) => new Promise((done, fail) => { window.Accounts.createUser(who, (error) => (error ? fail(error) : done())) }),
    { email, password: randomBytes(18).toString('hex'), profile: { firstName, lastName } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  const person = { context, page, email, firstName, lastName, name: `${firstName} ${lastName}`, id: await page.evaluate(() => window.Meteor.userId()) }
  people[firstName] = person
  return person
}

/** A private slate saved the way the canvas saves it, in the person's current team. */
async function slate(person, name) {
  const id = randomBytes(8).toString('hex'), shareId = randomBytes(5).toString('hex')
  await call(person.page, 'slates.update', { slate: { shareId, options: { id, name, isPublic: false, isPrivate: true, isUnlisted: false },
    nodes: [{ options: { id: 'n', text: name, xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }] } })
  return { shareId, name }
}

async function confirmed(person) {
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost):/.test(MONGO)) throw new Error('a database on this machine only')
  const { MongoClient } = createRequire(import.meta.url)(findDriver())
  const client = await new MongoClient(MONGO, { directConnection: true }).connect()
  try {
    const { matchedCount } = await client.db().collection('users').updateOne({ _id: person.id, 'emails.address': person.email }, { $set: { 'emails.$.verified': true } })
    expect(matchedCount, 'the account is in this database').toBe(1)
  } finally { await client.close() }
}

async function joins(person, dana) {
  const own = await call(person.page, 'organizations.create', { name: `${person.firstName}'s team` })
  await orgIs(person.page, own)
  person.own = own
  person.kept = await slate(person, `${person.firstName} at home`)
  expect((await call(dana.page, 'users.invite', { orgId: dana.orgId, invites: [{ email: person.email, firstName: person.firstName, lastName: person.lastName }] })).sent).toBe(1)
  const { invitations } = await call(person.page, 'teams.mine')
  const mine = invitations.find((one) => one.orgId === dana.orgId)
  await call(person.page, 'teams.accept', mine._id)
  await call(person.page, 'teams.switch', dana.orgId)
  await ready(person.page, '/team')
  await orgIs(person.page, dana.orgId)
}

const removeFrom = async (page, person) => {
  await page.getByRole('button', { name: new RegExp(`^More actions for ${person.firstName}`) }).click()
  await page.getByRole('menuitem', { name: /^Remove from/ }).click()
  await expect(page.locator('[data-team-remove-plan="ready"]')).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.getByRole('alertdialog').evaluate((node) => Promise.all(node.closest('.MuiDialog-root').getAnimations({ subtree: true }).map((one) => one.finished.catch(() => null))))
}
const shown = (page, words) => page.getByText(words).filter({ visible: true }).first()
const lines = (page) => page.locator('[data-team-remove-goes-to]').allTextContents()
/** The window fits its screen, and none of its words are cut off. */
const fits = async (page) => expect(await page.getByRole('alertdialog').evaluate((node) => {
  const box = node.getBoundingClientRect()
  return { inside: box.left >= 0 && box.right <= window.innerWidth + 1 && box.top >= 0 && box.bottom <= window.innerHeight + 1, wide: document.documentElement.scrollWidth <= window.innerWidth + 1 }
})).toEqual({ inside: true, wide: true })

test('a team with an admin and two members, each with private slates', async ({ browser }) => {
  const dana = await account(browser, 'Dana', 'Reed')
  dana.orgId = await call(dana.page, 'organizations.create', { name: TEAM })
  await orgIs(dana.page, dana.orgId)
  await confirmed(dana)
  for (const [first, last, phone] of [['Sam', 'Park'], ['Kim', 'Lowe'], ['Mia', 'Stone', true]]) await joins(await account(browser, first, last, phone), dana)
  const { Sam, Kim, Mia } = people
  Sam.slates = [await slate(Sam, 'Sam plan one'), await slate(Sam, 'Sam plan two')]
  Sam.project = (await call(Sam.page, 'projects.create', { name: 'Sam project' })).projectId
  await call(Sam.page, 'projects.moveSlate', { shareId: Sam.slates[1].shareId, projectId: Sam.project })
  Kim.slates = [await slate(Kim, 'Kim plan')]
  await ready(dana.page, '/team')
  await dana.page.getByRole('combobox', { name: /^Role for Mia/ }).first().click()
  await dana.page.getByRole('option', { name: /^Admin/ }).click()
  await expect(dana.page.locator(`[data-team-member="${Mia.id}"]`)).toHaveAttribute('data-member-role', 'admin')
})

test('the owner removes Sam: the window says what goes to them, and a window out of date removes nothing', async () => {
  const { Dana, Sam } = people
  await ready(Sam.page, `/canvas/${Sam.slates[0].shareId}`)
  await expect(shown(Sam.page, 'Sam plan one')).toBeVisible({ timeout: 60000 })
  await ready(Dana.page, '/team')
  await removeFrom(Dana.page, Sam)
  expect(await lines(Dana.page)).toEqual([
    `Their 2 slates and 1 project in ${TEAM}, private ones too, go to you.`, 'Slates other people put in that project stay with those people.', `If they come back to ${TEAM}, these stay with you.`])
  await expect(Dana.page.getByRole('alertdialog')).not.toContainText(/delete|undone/i)
  await fits(Dana.page)
  await shot(Dana.page, '1-owner-window')

  // Sam makes one more while the window is open
  Sam.slates.push(await slate(Sam, 'Sam plan three'))
  await Dana.page.locator('[data-team-remove-confirm]').click()
  await expect(Dana.page.locator('[data-team-remove-changed]')).toBeVisible()
  await expect(Dana.page.locator('[data-team-remove-goes-to]').first()).toHaveText(`Their 3 slates and 1 project in ${TEAM}, private ones too, go to you.`)
  await shot(Dana.page, '2-owner-window-changed')
  expect((await call(Dana.page, 'organizations.isMember', Sam.id, Dana.orgId)).inTeam).toBe(true)

  // (Sam's page says it for a few seconds only)
  const told = shown(Sam.page, 'This slate is private').waitFor({ timeout: 45000 }).then(() => shot(Sam.page, '4-sam-page')).then(() => null, (error) => error)
  await Dana.page.locator('[data-team-remove-confirm]').click()
  await expect(Dana.page.getByRole('alertdialog')).toBeHidden({ timeout: 30000 })
  await expect(Dana.page.getByText(`Sam Park was removed from ${TEAM}.`)).toBeVisible()
  await expect(Dana.page.locator(`[data-team-member="${Sam.id}"]`)).toHaveCount(0)
  await shot(Dana.page, '3-owner-after')
  expect(await told, 'Sam\'s open page closed and said why').toBeNull()
})

test('Sam: nothing of the team opens, what they made elsewhere is there', async () => {
  const { Sam } = people
  await ready(Sam.page, '/')
  await orgIs(Sam.page, Sam.own)
  for (const { shareId } of Sam.slates) expect(await refused(Sam.page, 'slates.open', { shareId })).not.toBeNull()
  expect(await refused(Sam.page, 'slates.open', { shareId: Sam.kept.shareId })).toBeNull()
})

test('the owner has Sam\'s slates in their list, opens one, and has the project', async () => {
  const { Dana, Sam } = people
  await ready(Dana.page, '/')
  for (const { name } of Sam.slates) await expect(Dana.page.getByRole('button', { name: `Open ${name}` }).first()).toBeVisible({ timeout: 30000 })
  await shot(Dana.page, '5-owner-slates')
  await ready(Dana.page, `/projects/${Sam.project}`)
  await expect(Dana.page.getByText('Sam project').first()).toBeVisible({ timeout: 30000 })
  await expect(Dana.page.getByText('Sam plan two').first()).toBeVisible()
  await shot(Dana.page, '6-owner-project')
  await ready(Dana.page, `/canvas/${Sam.slates[0].shareId}`)
  await expect(shown(Dana.page, 'Sam plan one')).toBeVisible({ timeout: 60000 })
})

test('Mia, an admin on a phone, removes Kim: the window names Dana Reed', async () => {
  const { Dana, Kim, Mia } = people
  await ready(Mia.page, '/team')
  await removeFrom(Mia.page, Kim)
  expect(await lines(Mia.page)).toEqual([`Their 1 slate in ${TEAM}, private or not, goes to Dana Reed.`, `If they come back to ${TEAM}, it stays with Dana Reed.`])
  await fits(Mia.page)
  await shot(Mia.page, '7-phone-window')
  await Mia.page.locator('[data-team-remove-confirm]').click()
  await expect(Mia.page.getByRole('alertdialog')).toBeHidden({ timeout: 30000 })
  await expect(Mia.page.locator(`[data-team-member="${Kim.id}"]`)).toHaveCount(0)
  await shot(Mia.page, '8-phone-after')
  expect(await refused(Dana.page, 'slates.open', { shareId: Kim.slates[0].shareId })).toBeNull()
  expect(await refused(Kim.page, 'slates.open', { shareId: Kim.kept.shareId })).toBeNull()
  for (const { page, firstName } of Object.values(people)) expect(page.errors, `${firstName}: page errors`).toEqual([])
})

// one after another, as each test goes on where the one before ended; Dana last: her team goes once nobody else is in it
test.afterAll(async () => {
  for (const { page, context, firstName } of Object.values(people).sort((a, b) => (a.firstName === 'Dana') - (b.firstName === 'Dana'))) {
    const gone = await deleteAccountOn(page)
    if (!gone?.deleted) console.warn(`${firstName}'s account stayed: ${gone?.kept || 'the page was closed'}`)
    await context.close().catch(() => null)
  }
})
