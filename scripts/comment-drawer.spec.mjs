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
// And the "@" list itself: its words measured on their row (4.5 to 1 or more), light and dark, on a light and a dark slate, at
// 1440 and 390 px, the row picked by keyboard and by mouse, in the box for a new comment and in the one being changed. And
// Delete: on one's own comments; on other people's too for the owner of the slate's team (who holds "Remove comments"
// there), asked first by name; never for someone who holds it in another team.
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

/** Each row of an open list: its words' contrast with what is painted under them, whether it is picked, and whether it is all on screen. */
const rowsOf = (list) => list.evaluate((el) => {
  const rgba = (c) => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return [r, g, b, a] }
  const light = (c) => { const [r, g, b] = c.map((v) => { const n = v / 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const under = (node) => {
    const layers = []
    for (let n = node; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] === 1) break }
    return layers.reverse().reduce((base, [r, g, b, a]) => base.map((v, i) => v * (1 - a) + [r, g, b][i] * a), [255, 255, 255])
  }
  const card = JSON.stringify(under(el))
  return [...el.querySelectorAll('[role="option"]')].map((row) => {
    const ratios = [...row.querySelectorAll('*'), row].filter((n) => [...n.childNodes].some((t) => t.nodeType === 3 && t.textContent.trim())).map((n) => {
      const paper = under(n), [r, g, b, a] = rgba(getComputedStyle(n).color)
      const [hi, lo] = [light(paper), light(paper.map((v, i) => v * (1 - a) + [r, g, b][i] * a))].sort((x, y) => y - x)
      return (hi + 0.05) / (lo + 0.05)
    })
    const box = row.getBoundingClientRect()
    return { text: row.innerText, ratio: Math.min(...ratios), picked: row.getAttribute('aria-selected') === 'true', tinted: JSON.stringify(under(row)) !== card, inside: box.left >= 0 && box.right <= innerWidth }
  })
})

test('the "@" list can be read: light and dark, on a light and a dark slate, wide and on a phone, by keyboard and mouse; Delete is on your own comments, and on others\' for who holds "Remove comments" in the slate\'s team', async ({ browser }) => {
  const errors = []
  const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
  const owner = await fresh(browser, errors, 'owner')
  await member(owner, 'Ada')
  const orgId = await owner.evaluate((name) => window.Meteor.callAsync('organizations.create', { name }), `Lists ${RUN}`)
  await owner.waitForFunction((id) => window.Meteor.user()?.orgId === id, orgId, { timeout: 30000 })
  const slates = {}
  for (const [name, color] of [['light', '#fdf6e3'], ['dark', '#101820']]) {
    const { shareId } = await call(owner, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: `${name} ${RUN}` })
    await owner.goto(P(`${ORIGIN}/canvas/${shareId}`))
    await owner.waitForFunction(() => window.slate?.v2?.addNode, null, { timeout: 90000 })
    const { thread, slateId } = await owner.evaluate((backgroundColor) => {
      const note = window.slate.v2.addNode({ x: 500, y: 180, width: 40, height: 40, text: '', shape: 'rectangle', isComment: true })
      window.slate.v2.options.containerStyle = { ...window.slate.v2.options.containerStyle, backgroundColor }
      const board = document.getElementById('slateCanvas')
      if (board) board.style.backgroundColor = backgroundColor
      return { thread: note.options.id, slateId: window.slate.v2.options.id }
    }, color)
    await expect.poll(() => owner.evaluate(async (s) => (await window.Meteor.callAsync('slates.open', { shareId: s }).catch(() => null))?.slateBase?.nodes?.length ?? 0, shareId), { timeout: 30000 }).toBeGreaterThanOrEqual(3)
    const { accessKey } = await call(owner, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'COMMENT' })
    await call(owner, 'comments.add', { shareId, noteId: thread, text: `From Ada ${RUN}` })
    slates[name] = { shareId, thread, color, at: `${ORIGIN}/canvas/${accessKey}?note=${thread}` }
  }

  // someone who owns a team of their own (so holds every right there) and may comment here
  const other = await fresh(browser, errors, 'member')
  await member(other, 'Max')
  const own = await other.evaluate((name) => window.Meteor.callAsync('organizations.create', { name }), `Other ${RUN}`)
  await other.waitForFunction((id) => window.Meteor.user()?.orgId === id, own, { timeout: 30000 })
  for (const { thread, at } of Object.values(slates)) await call(other, 'comments.add', { shareId: new URL(at).pathname.split('/')[2], noteId: thread, text: `From Max ${RUN}` })

  const deletable = (page) => page.locator('[data-comment-text]').evaluateAll((all) => all
    .filter((el) => el.closest('[class*="-container"]').querySelector('[data-testid="DeleteIcon"]')).map((el) => el.innerText))
  const measured = []
  for (const mode of ['light', 'dark']) for (const [size, viewport] of [['wide', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    // the same person in a page of that size and color
    const context = await browser.newContext({ viewport, storageState: await other.context().storageState(), ...(size === 'phone' && { hasTouch: true, isMobile: true }) })
    await context.addInitScript((value) => { if (location.href !== 'about:blank') localStorage.setItem('mui-mode', value) }, mode)
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(`${mode} ${size}: ${e.message}`))
    for (const [name, { at, color }] of Object.entries(slates)) {
      const label = `${mode}-${size}-on-${name}`
      await page.goto(P(at))
      await ready(page)
      await page.evaluate((backgroundColor) => { document.getElementById('slateCanvas').style.backgroundColor = backgroundColor }, color)
      await expect.poll(() => listed(page), { timeout: 20000 }).toEqual([`From Max ${RUN}`, `From Ada ${RUN}`])
      // (the comments may be there before the page has signed its person in again)
      await expect.poll(() => deletable(page), { message: `${label}: only their own comment can go`, timeout: 15000 }).toEqual([`From Max ${RUN}`])
      // a list long enough to scroll, with a long name in it
      await page.evaluate(() => ['Bartholomew Featherstonehaugh', 'Cy Lee', 'Dee Fox', 'Eli Ray', 'Fay Orr', 'Gus Poe', 'Hal Roe', 'Ida Sun'].forEach((n, i) => {
        const [firstName, lastName] = n.split(' ')
        window.Meteor.users._collection.insert({ _id: `look-${i}`, profile: { firstName, lastName } })
      }))
      const check = async (what) => {
        const rows = await rowsOf(page.locator('[role="listbox"]'))
        expect(rows.length, `${label} ${what}`).toBeGreaterThan(5)
        for (const row of rows) {
          expect(row.ratio, `${label} ${what}: ${row.text}`).toBeGreaterThanOrEqual(4.5)
          expect(row.inside, `${label} ${what}: ${row.text} on screen`).toBe(true)
          expect(row.tinted, `${label} ${what}: ${row.text} is tinted when picked, and only then`).toBe(row.picked)
        }
        expect(rows.filter((row) => row.picked)).toHaveLength(1)
        measured.push(Math.min(...rows.map((row) => row.ratio)))
        return rows.findIndex((row) => row.picked)
      }
      await input(page).click()
      // (the pointer away from where the list opens: a row that opens under it is picked by it, not by the keys)
      await page.mouse.move(5, 300)
      await input(page).pressSequentially('Hi @', { delay: 30 })
      await expect(page.getByRole('option').first()).toBeVisible({ timeout: 15000 })
      const typed = await input(page).evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el.closest('.MuiDrawer-paper')).color])
      expect(typed[0], `${label}: typed words in the drawer's ink`).toBe(typed[1])
      expect(await check('first')).toBe(0)
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('ArrowDown')
      expect(await check('by keyboard')).toBe(2)
      await shot(page, `mention-${label}-keyboard`)
      if (size === 'wide') {
        await page.getByRole('option').nth(3).hover()
        expect(await check('by mouse')).toBe(3)
        await shot(page, `mention-${label}-mouse`)
      }
      await page.getByRole('option').nth(3).click()
      await expect(page.getByRole('listbox')).toHaveCount(0)
      await expect(input(page)).toHaveValue(/^Hi \S/)
      await input(page).fill('')
      // the box of a comment being changed has the same list
      await drawer(page).locator('[data-testid="EditIcon"]').click()
      const edit = drawer(page).locator('textarea:not([aria-hidden="true"])').nth(1)
      await edit.click()
      await edit.press('End')
      await edit.pressSequentially(' @', { delay: 30 })
      await expect(page.getByRole('option').first()).toBeVisible({ timeout: 15000 })
      await check('in an edit')
      await shot(page, `mention-${label}-edit`)
      await page.keyboard.press('Escape')
      await drawer(page).locator('[data-testid="CancelIcon"]').click()
      expect(await deletable(page), `${label}: still only their own`).toEqual([`From Max ${RUN}`])
    }
    // (never closed here: closing a page deletes the account signed in on it, which the next size needs: spec-cleanup.mjs)
    await page.goto('about:blank')
  }
  console.log(`lowest contrast of ${measured.length} lists: ${Math.min(...measured).toFixed(2)}`)

  // the owner of the team the slate belongs to holds "Remove comments" there: Delete is on both, and asks before Max's goes
  const { shareId, thread } = slates.light
  await other.goto(P(slates.light.at))
  await ready(other)
  const both = [`From Max ${RUN}`, `From Ada ${RUN}`]
  const question = (page) => page.getByRole('dialog', { name: "Remove Max Note's comment?" })
  for (const mode of ['light', 'dark']) for (const [size, viewport] of [['wide', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, storageState: await owner.context().storageState(), ...(size === 'phone' && { hasTouch: true, isMobile: true }) })
    await context.addInitScript((value) => { if (location.href !== 'about:blank') localStorage.setItem('mui-mode', value) }, mode)
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(`owner ${mode} ${size}: ${e.message}`))
    await page.goto(P(`${ORIGIN}/canvas/${shareId}?note=${thread}`))
    await ready(page)
    await expect.poll(() => listed(page), { timeout: 20000 }).toEqual(both)
    await expect.poll(() => deletable(page), { timeout: 15000 }).toEqual(both)
    await shot(page, `comment-drawer-owner-${mode}-${size}`)
    await drawer(page).locator('[data-testid="DeleteIcon"]').first().click()
    await expect(question(page)).toBeVisible({ timeout: 15000 })
    await expect(question(page)).toContainText("This can't be undone.")
    await page.waitForTimeout(400) // the dialog has faded in
    await shot(page, `comment-remove-${mode}-${size}`)
    const last = mode === 'dark' && size === 'phone'
    if (last) {
      // closed without an answer: nothing goes
      await page.keyboard.press('Escape')
      await expect(question(page)).toHaveCount(0)
      expect(await listed(page)).toEqual(both)
      await drawer(page).locator('[data-testid="DeleteIcon"]').first().click()
      await expect(question(page)).toBeVisible({ timeout: 15000 })
    }
    await question(page).getByRole('button', { name: last ? 'Remove' : 'Keep it', exact: true }).click()
    await expect(question(page)).toHaveCount(0)
    // removed for everyone, also in the drawer its author has open; Ada's own goes with no question
    if (last) {
      for (const open of [page, other]) await expect.poll(() => listed(open), { timeout: 15000 }).toEqual([`From Ada ${RUN}`])
      await drawer(page).locator('[data-testid="DeleteIcon"]').click()
      await expect.poll(() => listed(page), { timeout: 15000 }).toEqual([])
    } else expect(await listed(page)).toEqual(both)
    await page.goto('about:blank')
  }
  expect(errors, 'no page errors').toEqual([])
  for (const page of [other, owner]) expect(await deleteAccountOn(page)).toMatchObject({ deleted: true })
})
