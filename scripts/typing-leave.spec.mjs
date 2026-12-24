// The page goes away while words are being typed in a note (loaded again, or its tab closed): they are on the note afterwards,
// also with the slate open on another device, and only for someone who may still edit it.
// Against a local build with its relay (disposable .invalid accounts, removed at the end):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs typing-leave.spec.mjs
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
const WIDE = { viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' }
test.use(WIDE)
test.setTimeout(240000)
deleteDisposableAccounts(test)

const call = (page, name, ...args) => page.evaluate(([method, input]) => window.Meteor.callAsync(method, ...input), [name, args])
const plain = (text) => String(text ?? '').replace(/<[^>]+>/g, '')
const ready = async (page) => {
  await page.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= 2 && document.documentElement.classList.contains('sb-drawn'), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 2000 }).catch(() => null)
}
const inRoom = (page) => page.waitForFunction(() => window.slate?.collab?.isCollabConnected?.(), null, { timeout: 40000 })
const onPage = async (page) => (await page.evaluate(() => window.slate.v2.nodes.allNodes.map((node) => node.options.text))).map(plain).sort()
const stored = async (page, shareId) => (await call(page, 'slates.open', { shareId })).slateBase.nodes.map((node) => plain(node.options.text)).sort()
async function person(page, name) {
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate(([email, password, firstName]) => new Promise((ok, no) => { window.Accounts.createUser({ email, password, profile: { firstName, lastName: 'P' } }, (error) => (error ? no(error) : ok())) }),
    [`typing-leave-${randomUUID()}@qa.slatebox.invalid`, randomBytes(12).toString('hex'), name])
  await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()))
}
/** A slate of two notes, opened and in its room. */
async function start(page) {
  await person(page, 'Pia')
  const { shareId } = await call(page, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: 'Plan' })
  await page.goto(`${ORIGIN}/canvas/${shareId}`)
  await ready(page)
  await inRoom(page)
  await page.waitForTimeout(2500)
  return { shareId, slateId: await page.evaluate(() => window.slate.v2.options.id) }
}
const middleOf = (page, word) => page.evaluate((start) => {
  const id = window.slate.v2.nodes.allNodes.find((node) => String(node.options.text).includes(start)).options.id
  const box = document.querySelector(`#slateCanvas [data-node-id="${id}"]`).getBoundingClientRect()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}, word)
/** Opens the note `One` for typing and adds words; the box stays open. */
async function type(page, words = ' halfway') {
  const at = await middleOf(page, 'One')
  await page.mouse.dblclick(at.x, at.y)
  await expect(page.locator('.sb-inline-editor')).toBeVisible()
  await page.keyboard.press('End')
  await page.keyboard.type(words, { delay: 20 })
}
const sameAccount = async (page, browser, shareId) => {
  const other = await (await browser.newContext({ ...WIDE, storageState: await page.context().storageState() })).newPage()
  await other.goto(`${ORIGIN}/canvas/${shareId}`)
  await ready(other)
  await inRoom(other)
  await other.waitForTimeout(2500)
  return other
}
const NEW = ['One halfway', 'Two']

test('a second device has the slate open: after a reload the words are there on both, and the room does not bring the old ones back', async ({ page, browser }) => {
  const { shareId } = await start(page)
  const other = await sameAccount(page, browser, shareId)
  await type(page)
  expect(await onPage(other)).toEqual(['One', 'Two'])
  await page.reload()
  await ready(page)
  await inRoom(page)
  for (const [when, wait] of [['at once', 1500], ['later', 12000]]) {
    await page.waitForTimeout(wait)
    const now = { page: await onPage(page), other: await onPage(other), stored: await stored(page, shareId) }
    console.log(`SECOND DEVICE ${when}`, JSON.stringify(now))
    expect.soft(now, when).toEqual({ page: NEW, other: NEW, stored: NEW })
  }
  // the other device goes on and saves: the words stay
  await other.evaluate(() => { const two = window.slate.v2.nodes.allNodes.find((node) => /Two/.test(node.options.text)); const { collab } = window.slate.v2; collab.invoke({ type: 'onNodeTextChanged', data: { id: two.options.id, text: 'Two on' } }); window.slate.v2.broadcast('onNodeTextChanged', { id: two.options.id, text: 'Two on' }) })
  await other.waitForTimeout(6000)
  const end = { page: await onPage(page), other: await onPage(other), stored: await stored(page, shareId) }
  console.log('SECOND DEVICE goes on', JSON.stringify(end))
  expect(end).toEqual({ page: ['One halfway', 'Two on'], other: ['One halfway', 'Two on'], stored: ['One halfway', 'Two on'] })
})

test('alone on the slate: a reload keeps the words, and so does closing the tab', async ({ page, browser }) => {
  const { shareId } = await start(page)
  await type(page)
  await page.reload()
  await ready(page)
  await page.waitForTimeout(3000)
  expect([await onPage(page), await stored(page, shareId)]).toEqual([NEW, NEW])
  const tab = await sameAccount(page, browser, shareId)
  await page.goto(`${ORIGIN}/`)
  await type(tab, ' there')
  await tab.close({ runBeforeUnload: true })
  await page.waitForFunction(() => Boolean(window.Meteor?.userId() && window.Meteor.user()), null, { timeout: 60000 })
  // (the start page may move on to My slates meanwhile)
  await expect.poll(() => stored(page, shareId).catch((error) => String(error.message).split('\n')[0]), { timeout: 20000 }).toEqual(['One halfway there', 'Two'])
})

test('someone else takes away the note while words are being typed in it, and the page is loaded again: what else was changed is kept, and the note stays away', async ({ page, browser }) => {
  const { shareId } = await start(page)
  const other = await sameAccount(page, browser, shareId)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await type(page)
  await other.evaluate(() => { const { v2 } = window.slate; v2.selectNodes([v2.nodes.allNodes.find((node) => /One/.test(node.options.text))]) })
  await other.keyboard.press('Delete')
  await expect.poll(() => onPage(other), { timeout: 10000 }).toEqual(['Two'])
  await page.waitForTimeout(1500)
  const before = { page: await onPage(page), open: await page.locator('.sb-inline-editor').count() }
  await page.evaluate(() => { const { v2 } = window.slate; const { id } = v2.nodes.allNodes.find((node) => /Two/.test(node.options.text)).options; v2.collab.invoke({ type: 'onNodeColorChanged', data: { id, color: '#ffcc00', opacity: 1 } }) })
  await page.reload()
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length, null, { timeout: 90000 })
  await page.waitForTimeout(6000)
  const { slateBase } = await call(page, 'slates.open', { shareId })
  const now = { page: await onPage(page), other: await onPage(other), stored: slateBase.nodes.map((node) => [plain(node.options.text), node.options.backgroundColor]) }
  console.log('NOTE TAKEN AWAY', JSON.stringify({ before, now, errors }))
  expect(now).toEqual({ page: ['Two'], other: ['Two'], stored: [['Two', '#ffcc00']] })
})

test('looking at another tab leaves the text box open, with nothing sent', async ({ page }) => {
  const { shareId } = await start(page)
  await type(page)
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')) })
  await page.waitForTimeout(3000)
  expect(await stored(page, shareId)).toEqual(['One', 'Two'])
  await expect(page.locator('.sb-inline-editor')).toHaveText('One halfway')
})

test('a reload while a change of access is under way keeps the words, and the access is what was chosen', async ({ page, browser }) => {
  const { shareId, slateId } = await start(page)
  const other = await sameAccount(page, browser, shareId)
  await type(page)
  await other.evaluate((id) => { window.asked = window.Meteor.callAsync('slateAccess.configureLink', { slateId: id, type: 'public', permission: 'READ', source: 'dialog-link' }).then(() => 'done', (error) => String(error?.reason ?? error)) }, slateId)
  await page.reload()
  await ready(page)
  await page.waitForTimeout(4000)
  expect(await other.evaluate(() => window.asked)).toBe('done')
  expect([await onPage(page), await stored(page, shareId)]).toEqual([NEW, NEW])
  expect((await call(page, 'slates.open', { shareId })).slateBase.options.isPublic).toBe(true)
})

for (const told of [true, false]) {
  test(`someone's link is lowered to viewing while they type, ${told ? 'and their page knows' : 'and their page is told nothing'}: once the change is through, their page going puts nothing on the slate`, async ({ page, browser }) => {
    const { shareId, slateId } = await start(page)
    const link = (permission) => call(page, 'slateAccess.configureLink', { slateId, type: 'public', permission, source: 'dialog-link' })
    await link('EDIT')
    const ben = await (await browser.newContext(WIDE)).newPage()
    await person(ben, 'Ben')
    await ben.goto(`${ORIGIN}/canvas/${shareId}`)
    await ready(ben)
    await inRoom(ben)
    await ben.waitForTimeout(2500)
    await type(ben)
    if (!told) await ben.evaluate(() => window.Meteor.disconnect())
    await link('READ')
    if (told) await expect(ben.locator('.sb-inline-editor')).toHaveCount(0, { timeout: 15000 })
    else { await ben.waitForTimeout(4000); await expect(ben.locator('.sb-inline-editor')).toHaveCount(1) }
    await ben.reload()
    await page.waitForTimeout(6000)
    const now = { page: await onPage(page), stored: await stored(page, shareId) }
    console.log(`LOWERED ${told ? 'told' : 'not told'}`, JSON.stringify(now))
    expect(now).toEqual({ page: ['One', 'Two'], stored: ['One', 'Two'] })
  })
}

test('the slate is taken down with words in an open text box (Back, inside the app): the page going later removes nothing', async ({ page }) => {
  const { shareId } = await start(page)
  await page.goto(`${ORIGIN}/`)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId() && window.Meteor.user()), null, { timeout: 60000 })
  await page.locator(`[data-slate-card="${shareId}"]`).getByRole('button', { name: /^Open / }).first().click({ timeout: 60000 })
  await page.waitForURL(`**/canvas/${shareId}`)
  await ready(page)
  await page.waitForTimeout(2500)
  await type(page)
  await page.goBack()
  await page.locator(`[data-slate-card="${shareId}"]`).waitFor({ timeout: 30000 })
  await page.reload()
  await page.waitForFunction(() => Boolean(window.Meteor?.userId() && window.Meteor.user()), null, { timeout: 60000 })
  await page.waitForTimeout(3000)
  const now = await stored(page, shareId)
  console.log('TAKEN DOWN', JSON.stringify(now))
  expect(now).toHaveLength(2)
  expect(now[1]).toBe('Two')
  expect(['One', 'One halfway']).toContain(now[0])
})
