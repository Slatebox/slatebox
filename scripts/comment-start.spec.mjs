// Comments for whoever may comment and not edit, in the running app, by a slate's own link and by a project's: a press on
// a bubble opens it and they answer; "Add Comment" is written first, on a mark of their own page, and lands on every open
// page once posted; it stays through the owner's Undo, the owner's next save and a reload. A bubble moves for an editor
// who drags it. A project's link for viewing opens nothing. An owner without a team has "Comment" in "+".
// The accounts are deleted after each test (spec-cleanup.mjs).
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs comment-start.spec.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)
test.use({ actionTimeout: 30000, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)
const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
const share = (page, input) => call(page, 'projects.share', input).catch((error) => {
  if (!/confirm/i.test(error.message)) throw error
  return call(page, 'projects.share', { ...input, confirm: true })
})

async function person(browser, first, size) {
  const page = await (await browser.newContext({ ...size, serviceWorkers: 'block' })).newPage()
  page.errors = []
  page.on('pageerror', (error) => page.errors.push(error.message))
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 90000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(new Error(e.reason || e.message)) : ok()))),
    { email: `start-${first.toLowerCase()}-${randomBytes(6).toString('hex')}@probe.invalid`, password: randomBytes(18).toString('hex'), profile: { firstName: first, lastName: 'Note' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()))
  return page
}
async function open(page, address) {
  await page.goto(`${ORIGIN}${address}`)
  await page.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= 2 && document.documentElement.classList.contains('sb-drawn'), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 2000 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1000 }).catch(() => {})
  // the view has settled
  await page.waitForTimeout(1500)
}
const drawer = (page) => page.locator('.MuiDrawer-paper').filter({ hasText: 'Comment' })
const box = (page) => drawer(page).getByPlaceholder("Mention team members using '@'").first()
const go = (page) => drawer(page).getByRole('button', { name: 'Go' })
const listed = (page) => page.locator('[data-comment-text]').allInnerTexts()
const close = async (page) => { await page.waitForTimeout(800); await page.keyboard.press('Escape'); await expect(drawer(page)).toBeHidden({ timeout: 10000 }) }
const bubbles = (page) => page.evaluate(() => window.slate.v2.nodes.allNodes.filter((n) => n.options.isComment).map((n) => ({ id: n.id, x: Math.round(n.options.x ?? n.options.xPos), y: Math.round(n.options.y ?? n.options.yPos) })))
const stored = (page, shareId) => page.evaluate(async (s) => (await window.Meteor.callAsync('slates.open', { shareId: s })).slateBase.nodes.map((n) => ({ id: n.options.id, comment: n.options.isComment === true, x: Math.round(n.options.xPos ?? n.options.x), text: n.options.text })), shareId)
/** The middle of a bubble on screen, brought into the free part of the view first. */
async function middle(page, id) {
  await page.evaluate((one) => window.slate.v2.camera.flyTo({ nodeIds: [one], fill: 0.12 }, { arc: 'cut', reduced: true }), id)
  await page.waitForTimeout(600)
  // "2 people worked on this together" shows once to an owner without a team, and on a phone it lies over the bubble
  await page.locator('[data-together-card]').getByRole('button', { name: 'Dismiss' }).click({ timeout: 1000 }).catch(() => {})
  const at = await page.locator(`#slateCanvas [data-node-id="${id}"]`).boundingBox()
  return { x: at.x + at.width / 2, y: at.y + at.height / 2 }
}
async function press(page, id, phone) {
  const at = await middle(page, id)
  if (phone) await page.touchscreen.tap(at.x, at.y)
  else await page.mouse.click(at.x, at.y)
}
/** An owner with no team, and a slate of hers in a project, two notes on it. */
async function slateOf(browser, size) {
  const owner = await person(browser, 'Ada', size)
  const { projectId } = await call(owner, 'projects.create', { name: 'Field school' })
  const { shareId } = await call(owner, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: 'Plan', projectId })
  await open(owner, `/canvas/${shareId}`)
  const slateId = await owner.evaluate(() => window.slate.v2.options.id)
  return { owner, projectId, shareId, slateId }
}
/** The owner's own bubble, from "+", with a comment on it. */
async function ownersBubble(owner, shareId, phone) {
  if (phone) await owner.locator('.sb-add').click()
  else await owner.locator('.sb-add-dock .MuiSpeedDial-fab').hover()
  const button = phone ? owner.locator('#sb-add-sheet').getByRole('button', { name: 'Comment' }) : owner.locator('.sb-add-dock').getByText('Comment', { exact: true })
  await expect(button, 'an owner without a team has Comment in "+"').toBeVisible({ timeout: 10000 })
  await button.click()
  await expect(box(owner)).toBeVisible({ timeout: 20000 })
  const [{ id }] = await bubbles(owner)
  await expect.poll(async () => (await stored(owner, shareId)).some((n) => n.id === id), { timeout: 30000 }).toBe(true)
  await box(owner).fill('From the owner')
  await go(owner).click()
  await expect.poll(() => listed(owner), { timeout: 15000 }).toEqual(['From the owner'])
  await close(owner)
  return id
}

for (const [width, size] of [['1440', WIDE], ['390', PHONE]]) for (const way of ['slate', 'project']) {
  test(`a comment by a ${way}'s link at ${width}: open, answer, start, and it stays`, async ({ browser }) => {
    const phone = size === PHONE
    const { owner, projectId, shareId, slateId } = await slateOf(browser, size)
    const first = await ownersBubble(owner, shareId, phone)
    // one press opens it for the owner too
    await press(owner, first, phone)
    await expect.poll(() => listed(owner), { timeout: 15000 }).toEqual(['From the owner'])
    await close(owner)

    const address = way === 'slate'
      ? `/canvas/${(await call(owner, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'COMMENT' })).accessKey}`
      : `/canvas/${shareId}?p=${(await share(owner, { projectId, link: 'commenter' })).link.url.split('/p/')[1]}`
    const max = await person(browser, 'Max', size)
    await open(max, address)
    await press(max, first, phone)
    await expect.poll(() => listed(max), { timeout: 20000 }).toEqual(['From the owner'])
    await box(max).fill('An answer')
    await go(max).click()
    await expect.poll(() => listed(max), { timeout: 15000 }).toEqual(['An answer', 'From the owner'])
    await shot(max, `answer-${way}-${width}`)
    await close(max)

    // start one: a mark until it is posted, then a bubble on both pages
    const before = await stored(owner, shareId)
    await max.getByRole('button', { name: phone ? 'Comment on this slate' : 'Add Comment', exact: true }).click()
    await expect(box(max)).toBeVisible({ timeout: 15000 })
    await expect(max.locator('[data-comment-draft]')).toHaveCount(1)
    expect((await bubbles(max)).length, 'nothing on the slate yet').toBe(1)
    await shot(max, `draft-${way}-${width}`)
    await box(max).fill('Right here')
    const [field, post] = [await box(max).boundingBox(), await go(max).boundingBox()]
    expect(post.y, 'Go stands under the field').toBeGreaterThanOrEqual(field.y + field.height)
    if (phone) expect((await go(max).boundingBox()).height).toBeGreaterThanOrEqual(44)
    await go(max).dblclick()
    // listed as fast as an answer, not at the list's next look (up to ten seconds)
    await expect.poll(async () => (await box(max).inputValue().catch(() => 'moved on')) === 'Right here', { timeout: 15000 }).toBe(false)
    await expect.poll(() => listed(max), { timeout: 1500 }).toEqual(['Right here'])
    await expect(max.locator('[data-comment-draft]')).toHaveCount(0)
    for (const page of [max, owner]) await expect.poll(async () => (await bubbles(page)).length, { timeout: 20000 }).toBe(2)
    const started = (await bubbles(owner)).find((one) => one.id !== first)
    const after = await stored(owner, shareId)
    expect(after.slice(0, before.length), 'the other notes, in their order').toEqual(before)
    expect(after.length).toBe(before.length + 1)
    await close(max)
    await press(owner, started.id, phone)
    await expect.poll(() => listed(owner), { timeout: 15000 }).toEqual(['Right here'])
    await shot(owner, `owner-sees-${way}-${width}`)
    await close(owner)

    // a commenter moves nothing
    if (!phone) {
      const at = await middle(max, started.id)
      await max.mouse.move(at.x, at.y); await max.mouse.down(); await max.mouse.move(at.x + 90, at.y + 60, { steps: 6 }); await max.mouse.up()
      await max.waitForTimeout(1200)
      expect((await bubbles(max)).find((one) => one.id === started.id)).toEqual(started)
      await expect(drawer(max)).toBeHidden()
      // the owner drags it: it moves, and does not open; a double click opens it
      const own = await middle(owner, started.id)
      await owner.mouse.move(own.x, own.y); await owner.mouse.down(); await owner.mouse.move(own.x + 90, own.y + 60, { steps: 6 }); await owner.mouse.up()
      await expect.poll(async () => (await stored(owner, shareId)).find((n) => n.id === started.id)?.x !== started.x, { timeout: 20000 }).toBe(true)
      await expect(drawer(owner)).toBeHidden()
      const now = await middle(owner, started.id)
      await owner.mouse.dblclick(now.x, now.y)
      await expect.poll(() => listed(owner), { timeout: 15000 }).toEqual(['Right here'])
      await owner.waitForTimeout(900)
      await expect(drawer(owner)).toBeVisible()
      await close(owner)
    }
    // the owner changes a note and takes it back: the bubble stays on both pages and on the server
    const note = await owner.evaluate(() => { const n = window.slate.v2.nodes.allNodes.find((one) => !one.options.isComment); n.setText?.('One, changed'); window.slate.v2.emitSlateChange?.('onNodeTextChanged', { id: n.id, text: 'One, changed' }); return n.id })
    expect(note).toBeTruthy()
    for (let i = 0; i < 4; i += 1) { await owner.evaluate(() => window.slate.v2.undo?.()); await owner.waitForTimeout(300) }
    await owner.evaluate(() => window.slate.v2.addNode({ x: 200, y: 700, width: 160, height: 80, text: 'Added later', shape: 'rectangle' }))
    await expect.poll(async () => (await stored(owner, shareId)).some((n) => n.text === 'Added later'), { timeout: 30000 }).toBe(true)
    for (const page of [owner, max]) {
      expect((await bubbles(page)).map((one) => one.id)).toContain(started.id)
      await page.reload()
      await open(page, new URL(page.url()).pathname + new URL(page.url()).search)
      expect((await bubbles(page)).map((one) => one.id)).toContain(started.id)
    }
    // its last comment taken back by the person who started it: the bubble goes, here and there
    await press(max, started.id, phone)
    await expect.poll(() => listed(max), { timeout: 15000 }).toEqual(['Right here'])
    await drawer(max).getByRole('button', { name: 'delete' }).click()
    for (const page of [max, owner]) await expect.poll(async () => (await bubbles(page)).some((one) => one.id === started.id), { timeout: 20000 }).toBe(false)
    expect((await stored(owner, shareId)).some((n) => n.id === started.id)).toBe(false)
    // nor does the owner's next save bring it back, before a reload or after one (the live room still knows the slate with it)
    for (const again of ['One more', 'And one']) {
      await owner.evaluate((text) => window.slate.v2.addNode({ x: 500, y: 700, width: 160, height: 80, text, shape: 'rectangle' }), again)
      await expect.poll(async () => (await stored(owner, shareId)).some((n) => n.text === again), { timeout: 30000 }).toBe(true)
      for (const page of [owner, max]) expect((await bubbles(page)).some((one) => one.id === started.id)).toBe(false)
      expect((await stored(owner, shareId)).some((n) => n.id === started.id)).toBe(false)
      for (const page of [owner, max]) { await page.reload(); await open(page, new URL(page.url()).pathname + new URL(page.url()).search); await page.waitForTimeout(3000) }
      for (const page of [owner, max]) expect((await bubbles(page)).some((one) => one.id === started.id)).toBe(false)
    }
    expect([...owner.errors, ...max.errors]).toEqual([])
  })
}

for (const [width, size] of [['1440', WIDE], ['390', PHONE]]) {
  test(`a project's link for viewing at ${width}: nothing opens and nothing hints`, async ({ browser }) => {
    const phone = size === PHONE
    const { owner, projectId, shareId } = await slateOf(browser, size)
    const first = await ownersBubble(owner, shareId, phone)
    const key = (await share(owner, { projectId, link: 'viewer' })).link.url.split('/p/')[1]
    const max = await person(browser, 'Max', size)
    await open(max, `/canvas/${shareId}?p=${key}`)
    await press(max, first, phone)
    await max.waitForTimeout(1500)
    await expect(drawer(max)).toBeHidden()
    const bubble = max.locator(`#slateCanvas [data-node-id="${first}"]`)
    expect(await bubble.getAttribute('aria-label')).not.toBe('Open comments')
    await bubble.evaluate((el) => el.focus())
    await max.keyboard.press('Enter')
    await max.waitForTimeout(800)
    await expect(drawer(max)).toBeHidden()
    await expect(max.getByRole('button', { name: /^(Add )?Comment( on this slate)?$/ })).toHaveCount(0)
    await shot(max, `view-${width}`)
    expect(max.errors).toEqual([])
  })
}
