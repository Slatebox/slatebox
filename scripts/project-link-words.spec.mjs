// What is written about a slate reaches those who may open it, in the running app:
//   1. a teammate who cannot read a slate's comments is marked in the "@" list; naming them says they were not told, and their bell
//      stays empty. Once the slate is shared with them the mark goes with no reload, and the next mention tells them; the first
//      one is not in their bell then either: nothing was written for them.
//   2. someone who came by a project's edit link goes on at the slate's own address, without the key: they write and comment
//      there. Once the link is off, neither the page nor the server takes more.
// The accounts and their team are deleted when the pages close (spec-cleanup.mjs). Test 1 needs SLATEBOX_MULTI_TEAM=1.
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs project-link-words.spec.mjs
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { deleteAccountOn, deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)
const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
const refused = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i).then(() => 'done', (e) => String(e.error)), [method, input])
const share = (page, input) => call(page, 'projects.share', input).catch((error) => {
  if (!/confirm/i.test(error.message)) throw error
  return call(page, 'projects.share', { ...input, confirm: true })
})

async function person(browser, first) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' })).newPage()
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 90000 })
  const email = `words-${first.toLowerCase()}-${randomBytes(6).toString('hex')}@probe.invalid`
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(new Error(e.reason || e.message)) : ok()))),
    { email, password: randomBytes(18).toString('hex'), profile: { firstName: first, lastName: 'Note' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()))
  return { page, email, id: await page.evaluate(() => window.Meteor.userId()) }
}
const ready = async (page) => {
  await page.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= 2 && document.documentElement.classList.contains('sb-drawn'), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 2000 }).catch(() => {})
}
const drawer = (page) => page.locator('.MuiDrawer-paper').filter({ hasText: 'Comment' })
const input = (page) => drawer(page).getByPlaceholder("Mention team members using '@'").first()
const go = (page) => drawer(page).getByRole('button', { name: 'Go' }).click()
const listed = (page) => page.locator('[data-comment-text]').allInnerTexts()
/** The lowest contrast of the words in `at` against what is behind them (4.5 is readable). */
const contrast = (at) => at.evaluate((root) => {
  const rgba = (color) => { const [r, g, b, a = 1] = color.match(/[\d.]+/g).map(Number); return { rgb: [r, g, b], a } }
  // a see-through tint (the picked row's) as it lands on what is behind it
  const behind = (el) => {
    if (!el) return [255, 255, 255]
    const { rgb, a } = rgba(getComputedStyle(el).backgroundColor)
    if (a === 1) return rgb
    const under = behind(el.parentElement)
    return rgb.map((c, i) => c * a + under[i] * (1 - a))
  }
  const light = (rgb) => { const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const words = [...root.querySelectorAll('*')].filter((el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim()))
  return Math.min(...words.map((el) => {
    const back = behind(el)
    const { rgb, a } = rgba(getComputedStyle(el).color)
    let seen = a
    for (let one = el; one && one !== root.parentElement; one = one.parentElement) seen *= Number(getComputedStyle(one).opacity)
    const [x, y] = [light(rgb.map((c, i) => c * seen + back[i] * (1 - seen))), light(back)].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
  }))
})
const saved = async (page, shareId) => JSON.stringify((await call(page, 'slates.open', { shareId })).slateBase.nodes)

/** Ada's slate in a project of hers, with a comment thread open on her page. */
async function slateOf(ada) {
  const { projectId } = await call(ada.page, 'projects.create', { name: 'Field school' })
  const { shareId } = await call(ada.page, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: 'Plan', projectId })
  await ada.page.goto(`${ORIGIN}/canvas/${shareId}`)
  await ready(ada.page)
  const thread = await ada.page.evaluate(() => window.slate.v2.addNode({ x: 500, y: 180, width: 40, height: 40, text: '', shape: 'rectangle', isComment: true }).options.id)
  await expect.poll(() => saved(ada.page, shareId), { timeout: 30000 }).toContain(thread)
  await ada.page.goto(`${ORIGIN}/canvas/${shareId}?note=${thread}`)
  await ready(ada.page)
  await expect(input(ada.page)).toBeVisible({ timeout: 20000 })
  return { projectId, shareId, thread }
}

test('a mention tells who can read the comments, and the writer sees who was not told', async ({ browser }) => {
  const ada = await person(browser, 'Ada')
  const ben = await person(browser, 'Ben')
  if (!(await ada.page.evaluate(() => window.Meteor.settings?.public?.teams?.multi === true))) throw new Error(`Multiple teams are off on ${ORIGIN}: set SLATEBOX_MULTI_TEAM=1 on the app first.`)
  const orgId = await call(ada.page, 'organizations.create', { name: 'Field team' })
  await ada.page.waitForFunction((id) => window.Meteor.user()?.orgId === id, orgId, { timeout: 30000 })
  await call(ada.page, 'users.invite', { orgId, invites: [{ email: ben.email, firstName: 'Ben', lastName: 'Note' }] })
  await call(ben.page, 'teams.accept', (await call(ben.page, 'teams.mine')).invitations[0]._id)
  const { projectId, shareId } = await slateOf(ada)
  expect(await call(ben.page, 'slates.open', { shareId }), 'Ben cannot open it: he is answered nothing').toBeNull()

  const option = ada.page.getByRole('option', { name: /Ben Note/ })
  const offered = async (marked, name) => {
    await input(ada.page).click()
    await input(ada.page).pressSequentially('@Be', { delay: 40 })
    await expect(option).toBeVisible({ timeout: 15000 })
    await expect(option.locator('[data-mention-cannot]')).toHaveCount(marked ? 1 : 0)
    await shot(ada.page, name)
    expect(await contrast(option), 'the name and its mark can be read').toBeGreaterThanOrEqual(4.5)
  }
  // in dark mode first: the list, its name and its mark
  const mode = async (value) => {
    await ada.page.evaluate((one) => localStorage.setItem('mui-mode', one), value)
    await ada.page.reload()
    await ready(ada.page)
    await expect(input(ada.page)).toBeVisible({ timeout: 20000 })
  }
  await mode('dark')
  await offered(true, 'mention-marked-dark')
  await input(ada.page).fill('')
  await mode('light')
  const mention = async (words, marked) => {
    await offered(marked, `mention-${marked ? 'marked' : 'open'}`)
    await option.click()
    await input(ada.page).pressSequentially(` ${words}`, { delay: 20 })
    await go(ada.page)
    await expect.poll(async () => (await listed(ada.page))[0], { timeout: 15000 }).toBe(`@Ben Note ${words}`)
  }
  const notTold = ada.page.getByText("Ben Note can't see the comments on this slate, so they weren't told. Share the slate with them first.")
  // what Ben's page has been sent for the bell
  const bell = () => ben.page.evaluate(() => window.Meteor.connection._mongo_livedata_collections.messages?.find({ commentId: { $exists: true } }).fetch().map((m) => m.text) ?? [])
  await ben.page.goto(`${ORIGIN}/slates`)
  await ben.page.waitForFunction(() => window.Meteor?.user?.() && window.Meteor.status().connected, null, { timeout: 60000 })

  await mention('before sharing', true)
  await expect(notTold).toBeVisible({ timeout: 10000 })
  await ada.page.waitForTimeout(700) // it fades in
  await shot(ada.page, 'mention-not-told')
  await ben.page.waitForTimeout(3000)
  expect(await bell()).toEqual([])

  await share(ada.page, { projectId, userId: ben.id, role: 'commenter' })
  await ada.page.waitForTimeout(6000)
  await expect(notTold).toHaveCount(0, { timeout: 15000 })
  await mention('after sharing', false)
  await expect.poll(async () => (await bell()).filter((text) => text.includes('after sharing')).length, { timeout: 20000 }).toBe(1)
  expect(JSON.stringify(await bell())).not.toContain('before sharing')
  await expect(notTold).toHaveCount(0)

  // Nothing was written for Ben the first time, not only kept from his page: he may read the comments now, so a message stored for
  // him then would be in his bell when the page asks for it anew.
  await ben.page.reload()
  await ben.page.waitForFunction(() => window.Meteor?.user?.() && window.Meteor.status().connected, null, { timeout: 60000 })
  await expect.poll(async () => (await bell()).filter((text) => text.includes('after sharing')).length, { timeout: 30000 }).toBe(1)
  await ben.page.waitForTimeout(2000)
  expect(await bell()).toHaveLength(1)

  // Ben first: Ada's account goes with the team she made
  await deleteAccountOn(ben.page)
  expect(await deleteAccountOn(ada.page)).toMatchObject({ deleted: true })
})

test('by a project\'s edit link, the slate\'s own address goes on: writing and comments, until the link is off', async ({ browser }) => {
  const ada = await person(browser, 'Ada')
  const max = await person(browser, 'Max')
  const { projectId, shareId, thread } = await slateOf(ada)
  const key = (await share(ada.page, { projectId, link: 'editor' })).link.url.split('/p/')[1]
  const own = `${ORIGIN}/canvas/${shareId}?note=${thread}`
  expect(await call(max.page, 'slates.open', { shareId }), 'not before the link').toBeNull()
  await max.page.goto(`${ORIGIN}/canvas/${shareId}?p=${key}`)
  await ready(max.page)
  await expect.poll(() => max.page.evaluate(() => !window.slate.v2.isReadOnly()), { timeout: 30000 }).toBe(true)

  await max.page.goto(own)
  await ready(max.page)
  expect(max.page.url()).not.toContain(key)
  await expect.poll(() => max.page.evaluate(() => !window.slate.v2.isReadOnly()), { timeout: 30000 }).toBe(true)
  await max.page.evaluate(() => { window.slate.v2.addNode({ id: 'max', text: 'By Max', x: 160, y: 420, width: 220, height: 80 }) })
  await expect.poll(() => saved(ada.page, shareId), { timeout: 30000 }).toContain('By Max')
  await expect(input(max.page)).toBeVisible({ timeout: 20000 })
  await input(max.page).fill('From Max')
  await go(max.page)
  for (const { page } of [max, ada]) await expect.poll(() => listed(page), { timeout: 15000 }).toEqual(['From Max'])
  await shot(max.page, 'own-address-comment')

  await share(ada.page, { projectId, link: 'none' })
  await expect(max.page, 'the open page leaves the slate').not.toHaveURL(new RegExp(`/canvas/${shareId}`), { timeout: 45000 })
  expect(await refused(max.page, 'comments.add', { shareId, noteId: thread, text: 'Too late' })).not.toBe('done')
  expect(await call(max.page, 'slates.open', { shareId })).toBeNull()
  await max.page.waitForTimeout(2000)
  expect(await listed(ada.page)).toEqual(['From Max'])
  await max.page.goto(own)
  await max.page.waitForTimeout(5000)
  expect(await max.page.evaluate(() => window.slate?.v2?.nodes?.allNodes?.length ?? 0)).toBe(0)
})
