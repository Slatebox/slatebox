// The comment drawer on a shared slate, in real browsers (2026-12-17: its "@" list came from an async tracker, so it
// was a promise and no name was ever offered). Each person in a fresh context (no cookies, no storage):
//   1. the owner (a member, with a team of their own) makes a slate with a comment note and shares it by link with the
//      comment role;
//   2. the owner opens the thread (?note=), comments, and sees the comment listed;
//   3. a member of another team opens the link: "@" offers the owner by name, and picking it posts a comment that
//      names them and tells them (a notification); both comments are listed, newest first;
//   4. that member marks the thread resolved; the owner's open drawer shows it resolved, live;
//   5. after a reload (the thread's address again) the owner still sees both comments, resolved;
//   6. a guest (no account) on the link reads both comments and "Resolved", after a reload too; in the input's place one
//      line says commenting needs a free account, with the button to make one.
// And by a project's link (/canvas/<slate>?p=<key>, 2026-12-22): on a link for commenting a person from outside posts and the
// owner sees it, a guest reads and is told an account is all they need; the owner lowers the link to viewing, and both open
// drawers empty by themselves, with the words typed in one still there; after a reload the same.
//
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs comment-drawer.spec.mjs
// SLATEBOX_SHOTS names a folder for screenshots; SLATEBOX_CHROMIUM a Chromium executable. Accounts are on .invalid
// addresses or guests, deleted after the test (spec-cleanup.mjs). The owner's team goes with the owner: users.delete
// refuses an account in a team (it answers false), so deleteAccountOn deletes the team first (organizations.delete).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteAccountOn, deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const PROBE = process.env.SLATEBOX_PROBE === '1' || /test\.slatebox\.com|app\.slatebox\.com/.test(ORIGIN)
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const WIDE = { viewport: { width: 1280, height: 860 } }
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(300000)

const RUN = randomBytes(3).toString('hex')
const P = (u) => (PROBE ? u + (u.includes('?') ? '&' : '?') + 'probe=1' : u)
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)

async function fresh(browser, errors, label) {
  const context = await browser.newContext(WIDE)
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`))
  return page
}

/** A member: a new account on a .invalid address, signed in. */
async function member(page, first) {
  await page.goto(P(ORIGIN + '/login'))
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 120000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(e) : ok()))),
    { email: `comments-${first.toLowerCase()}-${RUN}@comments.invalid`, password: randomBytes(16).toString('hex'), profile: { firstName: first, lastName: 'Note' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
}

async function ready(page) {
  await page.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= 2, null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1500 }).catch(() => {})
}

const drawer = (page) => page.locator('.MuiDrawer-paper').filter({ hasText: 'Comment' })
const input = (page) => drawer(page).getByPlaceholder("Mention team members using '@'").first()
const switchOf = (page) => drawer(page).locator('input[type="checkbox"]')

/** The thread's comments as the drawer lists them, top to bottom. */
const listed = (page) => page.locator('[data-comment-text]').allInnerTexts()

test('comments on a shared slate: add, see, mention, resolve and reload, for the owner, another member and a guest', async ({ browser }) => {
  const errors = []
  // 1. The owner's slate: a note and a comment note, shared by link with the comment role.
  const owner = await fresh(browser, errors, 'owner')
  await commentsOnASharedSlate(browser, errors, owner)
  // the owner's team and account (logged, as every disposable account is). Not in a finally: on a failure,
  // deleteDisposableAccounts' afterEach keeps what the pages showed (before-cleanup-<i>) first, then removes the
  // owner the same way (removeAccount deletes the team it owns), so deleting here would sign the page out first.
  const gone = await deleteAccountOn(owner)
  expect(errors, 'no page errors').toEqual([])
  // gone, team first (it leaves the account), then the account: users.delete alone answers false for a team's owner,
  // which once counted as deleted
  expect(gone, JSON.stringify(gone)).toMatchObject({ deleted: true, via: 'users.delete' })
})

async function commentsOnASharedSlate(browser, errors, owner) {
  await member(owner, 'Ada')
  // a team of the owner's own: its slate's visitors are offered its people after "@" (orgUsersForGuest)
  const orgId = await owner.evaluate((name) => window.Meteor.callAsync('organizations.create', { name }), `Comments ${RUN}`)
  await owner.waitForFunction((id) => window.Meteor.user()?.orgId === id, orgId, { timeout: 30000 })
  // the new team loaded on a fresh page first (going to /new straight after making it once ended on My slates)
  await owner.goto(P(ORIGIN + '/'))
  await owner.waitForFunction((id) => window.Meteor?.user()?.orgId === id, orgId, { timeout: 60000 })
  await owner.goto(P(ORIGIN + '/new?empty=1'))
  await owner.getByRole('button', { name: 'Start with an empty slate' }).click({ timeout: 15000 }).catch(() => {})
  await owner.waitForURL(/\/canvas\/[A-Za-z0-9_-]+/, { timeout: 120000 })
  await owner.waitForFunction(() => window.slate?.v2?.addNode, null, { timeout: 90000 })
  const shareId = new URL(owner.url()).pathname.split('/')[2]
  const { thread, slateId } = await owner.evaluate(() => {
    window.slate.v2.addNode({ x: 200, y: 200, width: 240, height: 90, text: 'Plan the launch', shape: 'rectangle' })
    const comment = window.slate.v2.addNode({ x: 500, y: 180, width: 40, height: 40, text: '', shape: 'rectangle', isComment: true })
    return { thread: comment.options.id, slateId: window.slate.v2.options.id }
  })
  await expect.poll(() => owner.evaluate(async (s) => (await window.Meteor.callAsync('slates.open', { shareId: s }).catch(() => null))?.slateBase?.nodes?.length ?? 0, shareId), { timeout: 30000 }).toBeGreaterThanOrEqual(2)
  const { accessKey } = await owner.evaluate((id) => window.Meteor.callAsync('slateAccess.configureLink', { slateId: id, type: 'unlisted', permission: 'COMMENT' }), slateId)
  expect(accessKey).toBeTruthy()

  // 2. The owner comments in the thread and sees it.
  await owner.goto(P(`${ORIGIN}/canvas/${shareId}?note=${thread}`))
  await ready(owner)
  await expect(input(owner)).toBeVisible({ timeout: 20000 })
  await input(owner).fill(`Owner first ${RUN}`)
  await drawer(owner).getByRole('button', { name: 'Go' }).click()
  await expect.poll(() => listed(owner), { timeout: 15000 }).toEqual([`Owner first ${RUN}`])
  await expect(input(owner)).toHaveValue('')

  // 3. A member of another team on the link: "@" offers the owner by name; the comment names them.
  const other = await fresh(browser, errors, 'member')
  await member(other, 'Max')
  await other.goto(P(`${ORIGIN}/canvas/${accessKey}?note=${thread}`))
  await ready(other)
  await expect.poll(() => listed(other), { timeout: 20000 }).toEqual([`Owner first ${RUN}`])
  await input(other).click()
  await input(other).pressSequentially('Thanks @Ad', { delay: 40 })
  const option = other.getByRole('option', { name: /Ada Note/ })
  await expect(option, 'the "@" list offers the owner').toBeVisible({ timeout: 15000 })
  await shot(other, 'comment-drawer-mention')
  await option.click()
  await input(other).pressSequentially(` looks good ${RUN}`, { delay: 20 })
  await drawer(other).getByRole('button', { name: 'Go' }).click()
  // newest first, on both screens (the owner's drawer is live)
  await expect.poll(() => listed(other), { timeout: 15000 }).toEqual([`Thanks @Ada Note looks good ${RUN}`, `Owner first ${RUN}`])
  await expect.poll(() => listed(owner), { timeout: 15000 }).toEqual([`Thanks @Ada Note looks good ${RUN}`, `Owner first ${RUN}`])
  // the owner, named, is told: a notification for that comment, from the server
  await expect.poll(() => owner.evaluate((r) => (window.Meteor.connection._mongo_livedata_collections.messages?.find({ commentId: { $exists: true } }).fetch() || [])
    .filter((m) => m.text.includes(`looks good ${r}`)).map((m) => m.text.replace(/^\[[^\]]*\] /, '')), RUN), { timeout: 15000 })
    .toEqual([`from Max Note: Thanks @Ada Note looks good ${RUN}`])

  // 4. Resolve, from the member's drawer; the owner's switch follows.
  await expect(switchOf(other)).not.toBeChecked()
  await switchOf(other).click()
  await expect(switchOf(other)).toBeChecked({ timeout: 15000 })
  await expect(switchOf(owner)).toBeChecked({ timeout: 15000 })
  await shot(owner, 'comment-drawer-resolved')

  // 5. The owner reloads: both comments, resolved.
  await owner.reload()
  await ready(owner)
  await expect.poll(() => listed(owner), { timeout: 20000 }).toEqual([`Thanks @Ada Note looks good ${RUN}`, `Owner first ${RUN}`])
  await expect(switchOf(owner)).toBeChecked()

  // 6. A guest on the link reads both and sees them resolved, after a reload too.
  const guest = await fresh(browser, errors, 'guest')
  await guest.goto(P(`${ORIGIN}/canvas/${accessKey}?note=${thread}`))
  await ready(guest)
  for (let i = 0; i < 2; i++) {
    await expect.poll(() => listed(guest), { timeout: 20000 }).toEqual([`Thanks @Ada Note looks good ${RUN}`, `Owner first ${RUN}`])
    // a guest reads: whether the thread is resolved, never the switch or the input (commenting needs an account)
    await expect(drawer(guest).getByText('Resolved', { exact: true })).toBeVisible()
    await expect(drawer(guest).getByText('Commenting needs a free account.')).toBeVisible()
    // (a visitor's is a link to the sign-up page, a guest account's a button)
    await expect(drawer(guest).locator('[data-comment-account]').getByText('Create a free account')).toBeVisible()
    await expect(switchOf(guest)).toHaveCount(0)
    await expect(drawer(guest).getByPlaceholder("Mention team members using '@'")).toHaveCount(0)
    await shot(guest, `comment-drawer-guest-${i}`)
    if (i === 0) { await guest.reload(); await ready(guest) }
  }
}

test('comments by a project\'s link: post and read on a link for commenting; lowered to viewing, open drawers stop', async ({ browser }) => {
  const errors = []
  const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
  const link = (page, projectId, role) => page.evaluate(async ([projectId, link]) => {
    const input = { projectId, link }
    try { return await window.Meteor.callAsync('projects.share', input) } catch (error) {
      if (error.error !== 'confirmation_required') throw error
      return window.Meteor.callAsync('projects.share', { ...input, confirm: true })
    }
  }, [projectId, role])
  const owner = await fresh(browser, errors, 'owner')
  await member(owner, 'Ada')
  const { projectId } = await call(owner, 'projects.create', { name: `Field school ${RUN}` })
  const made = await call(owner, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: `Plan ${RUN}`, projectId })
  const shareId = made.shareId
  expect(shareId, JSON.stringify(made).slice(0, 300)).toBeTruthy()
  await owner.goto(P(`${ORIGIN}/canvas/${shareId}`))
  await owner.waitForFunction(() => window.slate?.v2?.addNode, null, { timeout: 90000 })
  const thread = await owner.evaluate(() => window.slate.v2.addNode({ x: 500, y: 180, width: 40, height: 40, text: '', shape: 'rectangle', isComment: true }).options.id)
  await expect.poll(() => owner.evaluate(async (s) => (await window.Meteor.callAsync('slates.open', { shareId: s }).catch(() => null))?.slateBase?.nodes?.length ?? 0, shareId), { timeout: 30000 }).toBeGreaterThanOrEqual(3)
  const key = (await link(owner, projectId, 'commenter')).link.url.split('/p/')[1]
  await owner.goto(P(`${ORIGIN}/canvas/${shareId}?note=${thread}`))
  await ready(owner)
  await input(owner).fill(`Owner ${RUN}`)
  await drawer(owner).getByRole('button', { name: 'Go' }).click()
  await expect.poll(() => listed(owner), { timeout: 15000 }).toEqual([`Owner ${RUN}`])

  // someone from outside, with an account
  const at = P(`${ORIGIN}/canvas/${shareId}?note=${thread}&p=${key}`)
  const other = await fresh(browser, errors, 'member')
  await member(other, 'Max')
  await other.goto(at)
  await ready(other)
  await expect.poll(() => listed(other), { timeout: 20000 }).toEqual([`Owner ${RUN}`])
  await input(other).fill(`From outside ${RUN}`)
  await drawer(other).getByRole('button', { name: 'Go' }).click()
  const both = [`From outside ${RUN}`, `Owner ${RUN}`]
  await expect.poll(() => listed(other), { timeout: 15000 }).toEqual(both)
  await expect.poll(() => listed(owner), { timeout: 15000 }).toEqual(both)
  await input(other).fill(`Not posted ${RUN}`)

  // someone new: a guest, who reads
  const guest = await fresh(browser, errors, 'guest')
  await guest.goto(at)
  await ready(guest)
  await expect.poll(() => listed(guest), { timeout: 20000 }).toEqual(both)
  await expect(drawer(guest).locator('[data-comment-account]').getByText('Create a free account')).toBeVisible()
  await expect(input(guest)).toHaveCount(0)

  // lowered to viewing: both open drawers stop by themselves, and a reload brings nothing back
  await link(owner, projectId, 'viewer')
  for (const [page, words] of [[other, true], [guest, false]]) for (const again of [false, true]) {
    if (again) { await page.reload(); await ready(page) }
    await expect(drawer(page).getByText('This link does not show comments.', { exact: false })).toBeVisible({ timeout: 30000 })
    expect(await listed(page)).toEqual([])
    if (words) await expect(drawer(page)).toContainText(`Not posted ${RUN}`)
    await expect(drawer(page).getByRole('button', { name: 'Go' })).toHaveCount(0)
    await shot(page, `comment-drawer-view-link-${words ? 'member' : 'guest'}-${again ? 'again' : 'live'}`)
  }
  // the owner's own drawer goes on
  expect(await listed(owner)).toEqual(both)
  expect(errors, 'no page errors').toEqual([])
})
