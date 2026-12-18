// A diagram link, start to finish, as someone who has never used Slatebox (skills/draw-diagram, /draw):
//   1. the link draws the diagram; no guest, no slate, and nothing of the diagram leaves the browser
//   2. a press on a note keeps it: a guest, a private slate, the canvas, editable
//   3. the words they change are saved; the same link opened again is the same slate, with the change
//   4. Share opens the share dialog; a teammate with the edit link sees the change, as a guest
//   5. a broken link and a hostile one say so or draw harmlessly
// The link is written by the skill's own script. Against a local app or TEST, with disposable guests removed at the end:
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs draw-link.spec.mjs
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable guests: a local app or test only.')
test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {}),
  viewport: { width: 1440, height: 900 },
})
test.describe.configure({ mode: 'serial' })
test.setTimeout(180000)

const SCRIPT = fileURLToPath(new URL('../skills/draw-diagram/scripts/link.mjs', import.meta.url))
const linkTo = (mermaid, title) => {
  const { stdout, stderr, status } = spawnSync(process.execPath, [SCRIPT, '-', '--title', title, '--origin', ORIGIN], { input: mermaid, encoding: 'utf8' })
  if (status !== 0) throw new Error(stderr)
  return stdout.trim()
}
const LINK = linkTo(`flowchart LR
  shopper[Zebra shoppers]:::actor --> web[Storefront]:::web-app
  web --> api[Orders API]:::api
  api --> db[(Orders)]:::database
  api -->|charge| pay[Stripe]:::external`, 'Checkout architecture')

const drawing = (page) => page.getByTestId('draw-link-drawing')
const drawn = (page) => expect(drawing(page)).toHaveAttribute('data-state', 'drawn', { timeout: 60000 })
const canvasReady = (page) => page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 8, null, { timeout: 90000 })
const who = (page) => page.evaluate(() => ({ id: window.Meteor?.userId?.() ?? null, anonymous: window.Meteor?.user?.()?.isAnonymous }))
const shareKey = (page) => new URL(page.url()).pathname.split('/')[2]
const remove = (page) => page.evaluate(() => window.Meteor.userId() && window.Meteor.callAsync('users.delete')).catch(() => null)
const noteAt = (page, words) => page.evaluate((text) => {
  const note = window.slate.v2.nodes.allNodes.find((n) => `${n.options.text}`.startsWith(text))
  const box = note && document.querySelector(`#slateCanvas [data-node-id="${note.options.id}"]`)?.getBoundingClientRect()
  return box && { id: note.options.id, x: box.x + box.width / 2, y: box.y + box.height * 0.7 }
}, words)
const wordsOnPage = (page, words) => drawing(page).locator('[data-node-id]').filter({ hasText: words }).first()

// Everything the page sends: addresses, bodies and socket frames.
function sent(page) {
  const all = []
  page.on('request', (request) => all.push(`${request.url()} ${request.postData() ?? ''}`))
  page.on('websocket', (socket) => socket.on('framesent', (frame) => all.push(`${frame.payload}`)))
  return all
}

const shot = (page, name) => (process.env.SLATEBOX_SHOTS ? page.screenshot({ path: `${process.env.SLATEBOX_SHOTS}/${name}.png` }) : null)

const shared = {}
test.beforeAll(async ({ browser }) => {
  shared.context = await browser.newContext()
  shared.page = await shared.context.newPage()
})
test.afterAll(async () => {
  if (shared.page) await remove(shared.page)
  await shared.context?.close()
})

test('1. the link draws the diagram, makes no guest and sends nothing of it', async () => {
  const { page } = shared
  const out = sent(page)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(LINK)
  await drawn(page)
  await page.waitForTimeout(300)
  await shot(page, 'drawn')
  await expect(page.getByRole('heading', { name: 'Checkout architecture' })).toBeVisible()
  await expect(page).toHaveTitle(/Checkout architecture/)
  await expect(page.getByText('Nothing is saved until you edit or share it. No sign-up.')).toBeVisible()
  await expect(wordsOnPage(page, 'Orders API')).toBeVisible()
  // a drag moves the view, never a note, and keeps nothing
  const before = await wordsOnPage(page, 'Storefront').boundingBox()
  const other = await wordsOnPage(page, 'Orders API').boundingBox()
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  await page.mouse.move(before.x + 120, before.y + 140, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(1500)
  const after = await wordsOnPage(page, 'Storefront').boundingBox()
  const otherAfter = await wordsOnPage(page, 'Orders API').boundingBox()
  expect(Math.abs((after.x - before.x) - (otherAfter.x - other.x)), 'the notes keep their places').toBeLessThan(2)
  expect(new URL(page.url()).pathname).toBe('/draw')
  expect((await who(page)).id).toBeNull()
  const data = new URL(LINK).hash.slice(5, 60)
  expect(out.length).toBeGreaterThan(3)
  expect(out.filter((line) => line.includes('Zebra') || line.includes(data) || line.includes('drawLink'))).toEqual([])
  expect(errors).toEqual([])
})

test('2. a press on a note keeps it: a guest with a private slate, open to edit', async () => {
  const { page } = shared
  await page.goto(LINK)
  await page.reload()
  await drawn(page)
  const note = await wordsOnPage(page, 'Orders API').boundingBox()
  await page.mouse.click(note.x + note.width / 2, note.y + note.height * 0.7)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
  await canvasReady(page)
  shared.shareId = shareKey(page)
  await expect.poll(async () => (await who(page)).anonymous, { timeout: 20000 }).toBe(true)
  const stored = await page.evaluate(async (shareId) => {
    const { slateBase } = await window.Meteor.callAsync('slates.open', { shareId })
    return { name: slateBase.options.name, isPrivate: slateBase.options.isPrivate, words: slateBase.nodes.map((n) => n.options.text) }
  }, shared.shareId)
  expect(stored.name).toBe('Checkout architecture')
  expect(stored.isPrivate).toBe(true)
  expect(stored.words).toContain('Zebra shoppers')
})

test('3. a change is saved, and the same link is the same slate with the change', async () => {
  const { page } = shared
  const at = await noteAt(page, 'Orders API')
  await page.mouse.dblclick(at.x, at.y)
  await page.waitForTimeout(500)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Checkout API')
  await page.keyboard.press('Enter')
  const savedWords = () => page.evaluate(async ({ shareId, id }) => {
    const answer = await window.Meteor.callAsync('slates.open', { shareId })
    return answer.slateBase.nodes.find((n) => n.options.id === id)?.options.text
  }, { shareId: shared.shareId, id: at.id })
  await expect.poll(savedWords, { timeout: 30000 }).toBe('Checkout API')
  // the link again, in another tab of the same browser, kept with Edit this time
  const again = await shared.context.newPage()
  await again.goto(LINK)
  await drawn(again)
  await again.getByRole('button', { name: 'Edit', exact: true }).click()
  await again.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
  expect(shareKey(again)).toBe(shared.shareId)
  await canvasReady(again)
  expect(await noteAt(again, 'Checkout API')).toBeTruthy()
  await again.close()
})

test('4. Share opens the share dialog, and a teammate with the edit link sees the change as a guest', async ({ browser }) => {
  const { page } = shared
  await page.goto(LINK)
  await page.reload()
  await drawn(page)
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
  expect(shareKey(page)).toBe(shared.shareId)
  const dialog = page.getByRole('dialog', { name: 'Share this slate' })
  await expect(dialog).toBeVisible({ timeout: 60000 })
  await dialog.getByRole('button', { name: 'Create edit link' }).click()
  const field = dialog.getByLabel('Invitation link').first()
  await expect(field).toHaveValue(/\/canvas\//, { timeout: 20000 })
  const invite = new URL(await field.inputValue())
  const context = await browser.newContext()
  const teammate = await context.newPage()
  try {
    await teammate.goto(ORIGIN + invite.pathname)
    await canvasReady(teammate)
    expect(await noteAt(teammate, 'Checkout API')).toBeTruthy()
  } finally {
    await remove(teammate)
    await context.close()
  }
})

test('5. a broken link says so; a hostile one draws its words and runs nothing', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    for (const [hash, words] of [['#d=1.notadiagram', /incomplete or was changed/], ['', /no diagram in it/], ['#mermaid=sequenceDiagram%0AA-%3E%3EB%3A%20hi', /sequence/]]) {
      await page.goto('about:blank')
      await page.goto(`${ORIGIN}/draw${hash}`)
      await expect(page.getByRole('heading', { name: 'This diagram link did not open' })).toBeVisible({ timeout: 60000 })
      await expect(page.getByRole('alert')).toHaveText(words)
      await expect(page.getByRole('link', { name: 'Start a new slate' })).toBeVisible()
    }
    await page.addInitScript(() => { window.ran = 0; window.alert = () => { window.ran += 1 } })
    const out = sent(page)
    await page.goto('about:blank')
    await page.goto(linkTo(`flowchart LR
  a["<img src=https://evil.example/x.png onerror=alert(1)>"]:::api --> b["<svg onload=alert(1)>"]
  click a "https://evil.example/click" _blank`, '<img src=x onerror=alert(1)>'))
    await drawn(page)
    await page.waitForTimeout(1000)
    expect(await page.evaluate(() => window.ran)).toBe(0)
    expect(await drawing(page).locator('a, img, script, foreignObject img').count()).toBe(0)
    expect(out.filter((line) => line.includes('evil.example'))).toEqual([])
    expect((await who(page)).id).toBeNull()
  } finally { await context.close() }
})
