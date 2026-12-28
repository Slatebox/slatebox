// A diagram link, start to finish, as someone who has never used Slatebox (skills/draw-diagram, /draw):
//   1. the link draws the diagram; no guest, no slate, and nothing of the diagram leaves the browser
//   2. a press on a note keeps it: a guest, a private slate, the canvas, editable
//   3. the words they change are saved; the same link opened again is the same slate, with the change
//   4. Share opens the share dialog; a teammate with the edit link sees the change, as a guest
//   5. a broken link and a hostile one say so or draw harmlessly
//   6. two presses, two tabs and Back make one slate; one they deleted is made again beside it, and can still be restored
//   7. a member's goes to the team they are in, and the one they made in another team is left alone
//   8. on a phone: the mark, the buttons and the diagram's name fit; in dark mode its words still read
//   9. the diagram is there before the app is, and the app starts only when something asks for it; without the page's own
//      files the app draws the link
//  10. the first page's drawing is the engine's: every note, word and line in the same place, and every shape and its shadow
//      the same on the screen, wide and on a phone
//  11. the app's code comes ahead of Edit, unrun, with nothing of the diagram; not for someone saving data
//  12. the app's script is gone at Edit (a deploy while the page was open): loaded again, and the press carried out; with
//      no connection they are told, and can press again
// The link is written by the skill's own script. Against a local app or TEST, with disposable guests removed at the end:
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs draw-link.spec.mjs
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { hold } from './spec-lost-answer.mjs'
import { deleteAccountOn } from './spec-cleanup.mjs'
import { DIAGRAMS, fragmentOf } from './draw-page-diagrams.mjs'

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
// (Zebrafolk: a word no code of ours holds, so finding it anywhere is finding the diagram: the engine names a Zebra)
const LINK = linkTo(`flowchart LR
  shopper[Zebrafolk shoppers]:::actor --> web[Storefront]:::web-app
  web --> api[Orders API]:::api
  api --> db[(Orders)]:::database
  api -->|charge| pay[Stripe]:::external`, 'Checkout architecture')

const drawing = (page) => page.getByTestId('draw-link-drawing')
const drawn = (page) => expect(drawing(page)).toHaveAttribute('data-state', 'drawn', { timeout: 60000 })
/** What the page that got stuck shows and heard: kept with the failure (the run's own picture is of the first page only). */
const heardOn = new WeakMap()
const watched = (page) => {
  const heard = []
  const began = Date.now()
  const note = (words) => { if (heard.length < 200) heard.push(`${((Date.now() - began) / 1000).toFixed(1)} ${words}`) }
  heardOn.set(page, heard)
  page.on('response', (r) => { if (r.status() >= 400) note(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`) })
  page.on('requestfailed', (r) => note(`lost ${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`))
  page.on('websocket', (w) => { const { pathname } = new URL(w.url()); note(`socket ${pathname}`); w.on('close', () => note(`socket closed ${pathname}`)) })
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) note(`at ${new URL(page.url()).pathname}`) })
  page.on('pageerror', (error) => note(`error ${error.message.slice(0, 200)}`))
  page.on('console', (message) => { if (message.type() === 'error') note(`console ${message.text().slice(0, 200)}`) })
  return page
}
const orKeep = (page, waiting) => waiting.catch(async (error) => {
  const state = await page.evaluate(() => ({ at: location.pathname, words: document.body.innerText.slice(0, 600), connection: window.Meteor?.status?.(), signedIn: Boolean(window.Meteor?.userId?.()),
    transport: window.Meteor?.connection?._stream?.socket?.transport, notes: window.slate?.v2?.nodes?.allNodes?.length ?? null,
    unanswered: (window.Meteor?.connection?._outstandingMethodBlocks ?? []).flatMap((block) => block.methods.map((m) => `${m._message?.method}${m.sentMessage ? ' sent' : ' waiting'}`)) })).catch((e) => ({ unreadable: e.message }))
  await test.info().attach('stuck-page.json', { body: JSON.stringify({ ...state, heard: heardOn.get(page) ?? [] }, null, 1), contentType: 'application/json' }).catch(() => {})
  const picture = await page.screenshot().catch(() => null)
  if (picture) await test.info().attach('stuck-page.png', { body: picture, contentType: 'image/png' }).catch(() => {})
  throw error
})
const canvasReady = (page) => orKeep(page, page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 8, null, { timeout: 90000 }))
// (the first page runs no app: there, the account this browser keeps)
const who = (page) => page.evaluate(() => ({ id: window.Meteor?.userId?.() ?? localStorage.getItem('Meteor.userId'), anonymous: window.Meteor?.user?.()?.isAnonymous }))
const shareKey = (page) => new URL(page.url()).pathname.split('/')[2]
// (with the teams it owns first: users.delete answers false, and deletes nothing, for an account still in a team)
const remove = async (page) => {
  await withApp(page).catch(() => {})
  return deleteAccountOn(page)
}
// On a page where someone signed in has the app to call: /draw runs none until it is asked to.
async function withApp(page) {
  if (!(await page.evaluate(() => !window.Meteor && Boolean(localStorage.getItem('Meteor.userId'))))) return
  await page.goto(`${ORIGIN}/library`)
  await page.waitForFunction(() => window.Meteor?.userId?.() && !window.Meteor.loggingIn(), null, { timeout: 30000 })
}
const noteAt = (page, words) => page.evaluate((text) => {
  const note = window.slate.v2.nodes.allNodes.find((n) => `${n.options.text}`.startsWith(text))
  const box = note && document.querySelector(`#slateCanvas [data-node-id="${note.options.id}"]`)?.getBoundingClientRect()
  return box && { id: note.options.id, x: box.x + box.width / 2, y: box.y + box.height * 0.7 }
}, words)
const wordsOnPage = (page, words) => drawing(page).locator('[data-node-id]').filter({ hasText: words }).first()

// Everything the page sends: addresses, bodies and socket frames.
function sent(page) {
  const all = []
  page.on('request', (request) => all.push(`${request.url()} ${JSON.stringify(request.headers())} ${request.postData() ?? ''}`))
  page.on('websocket', (socket) => socket.on('framesent', (frame) => all.push(`${frame.payload}`)))
  return all
}

// Everything this browser keeps for the app: storage, cookies, caches and databases, as text.
const keptHere = (page) => page.evaluate(async () => {
  const kept = [JSON.stringify(localStorage), JSON.stringify(sessionStorage), document.cookie, document.title]
  for (const name of await caches.keys()) {
    const cache = await caches.open(name)
    for (const request of await cache.keys()) kept.push(request.url, (await cache.match(request))?.url ?? '')
  }
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise((resolve, reject) => { const open = indexedDB.open(name); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error) })
    for (const store of db.objectStoreNames) kept.push(JSON.stringify(await new Promise((resolve) => { const all = db.transaction(store).objectStore(store).getAll(); all.onsuccess = () => resolve(all.result); all.onerror = () => resolve(null) })))
    db.close()
  }
  return kept.join('\n')
})
const errorsOf = (page) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}
const pressEdit = async (page) => {
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await orKeep(page, page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 }))
  return shareKey(page)
}
const openSlate = (page, shareId) => page.evaluate((id) => window.Meteor.callAsync('slates.open', { shareId: id }).then((a) => a?.slateBase ?? null), shareId)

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
  const errors = errorsOf(page)
  await page.goto(LINK)
  await drawn(page)
  await page.waitForTimeout(300)
  await shot(page, 'drawn')
  await expect(page.getByRole('heading', { name: 'Checkout architecture' })).toBeVisible()
  await expect(page, 'a title goes to history: it never names the diagram').toHaveTitle('Diagram | Slatebox')
  await expect(page.getByText('This diagram came in a link. Nothing is saved until you edit or share it. No sign-up.')).toBeVisible()
  await expect(wordsOnPage(page, 'Orders API')).toBeVisible()
  const brand = page.getByRole('link', { name: 'Slatebox home' })
  await expect(brand).toBeVisible()
  await expect(brand).toHaveText('Slatebox')
  expect(new URL(await brand.evaluate((el) => el.href)).href).toBe(`${ORIGIN}/`)
  expect(await brand.locator('img').evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true)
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
  expect(Math.abs(after.x - before.x), 'the drag moved the view').toBeGreaterThan(10)
  expect(Math.abs((after.x - before.x) - (otherAfter.x - other.x)), 'the notes keep their places').toBeLessThan(2)
  expect(new URL(page.url()).pathname).toBe('/draw')
  expect((await who(page)).id).toBeNull()
  const data = new URL(LINK).hash.slice(5, 60)
  expect(out.length).toBeGreaterThan(3)
  expect(out.filter((line) => line.includes('Zebrafolk') || line.includes(data) || line.includes('drawLink.keep') || line.includes('createAnonymous'))).toEqual([])
  expect(out.filter((line) => line.includes('/draw#'))).toEqual([])
  // the counter, where it runs (Slatebox Cloud): the step and where the browser came from, and nothing else
  for (const line of out.filter((one) => one.includes('growth.drawLink'))) expect(line).not.toMatch(/Checkout|note|size|kind/i)
  const kept = await keptHere(page)
  expect([kept.includes('Zebrafolk'), kept.includes(data), kept.includes('Checkout architecture')]).toEqual([false, false, false])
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
  expect(stored.words).toContain('Zebrafolk shoppers')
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
  const teammate = watched(await context.newPage())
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
    await expect(wordsOnPage(page, '<svg onload=alert(1)>'), 'drawn, as words').toBeVisible()
    await expect(page.getByRole('heading', { name: '<img src=x onerror=alert(1)>' })).toBeVisible()
    expect(await drawing(page).locator('a, img, script, foreignObject img').count()).toBe(0)
    expect(out.filter((line) => line.includes('evil.example'))).toEqual([])
    expect((await who(page)).id).toBeNull()
  } finally { await context.close() }
})

test('6. two presses, two tabs and Back make one slate; a deleted one is made again beside it', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = errorsOf(page)
  const out = sent(page)
  try {
    await page.goto(LINK)
    await drawn(page)
    await page.getByRole('button', { name: 'Edit', exact: true }).dblclick()
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
    const first = shareKey(page)
    expect(out.filter((line) => line.includes('drawLink.keep')), 'two presses, one call').toHaveLength(1)
    expect(out.filter((line) => line.includes('users.createAnonymous')), 'and one guest').toHaveLength(1)
    const guest = (await who(page)).id
    await canvasReady(page)
    // Back is the link's drawing again, and reloading it makes nothing
    await page.goBack()
    await drawn(page)
    await page.reload()
    await drawn(page)
    expect((await who(page)).id).toBe(guest)
    // another diagram, pressed in two tabs at once
    const other = linkTo('flowchart LR\n  quagga[Quagga]:::api --> b[Two]:::api', 'Two tabs')
    const tabs = [await context.newPage(), await context.newPage()]
    for (const tab of tabs) { await tab.goto(other); await drawn(tab) }
    const keys = await Promise.all(tabs.map(pressEdit))
    expect(keys[0]).toBe(keys[1])
    expect(keys[0]).not.toBe(first)
    for (const tab of tabs) await tab.close()
    // deleted, then opened from the link again: a new slate, and the one in the trash is still there to restore
    await withApp(page)
    const before = await openSlate(page, first)
    await page.evaluate((id) => window.Meteor.callAsync('slates.remove', { slateIds: [id] }), before._id)
    await page.goto('about:blank')
    await page.goto(LINK)
    await drawn(page)
    const second = await pressEdit(page)
    expect(second).not.toBe(first)
    await canvasReady(page)
    const after = await openSlate(page, second)
    expect(after._id).not.toBe(before._id)
    await page.evaluate((shareId) => window.Meteor.callAsync('trash.restore', { shareId }), first)
    expect((await openSlate(page, first))._id).toBe(before._id)
    expect(errors).toEqual([])
  } finally {
    await remove(page)
    await context.close()
  }
})

test('7. a member\'s goes to the team they are in, and one from another team is left alone', async ({ browser }) => {
  const context = await browser.newContext()
  const page = watched(await context.newPage())
  const call = (name, ...args) => page.evaluate(([method, given]) => window.Meteor.callAsync(method, ...given), [name, args])
  const team = (orgId) => page.waitForFunction((id) => window.Meteor.user()?.orgId === id, orgId, { timeout: 30000 })
  // the page loads itself again in a team it has just moved to, which can cut a page opened meanwhile: off the app first
  const away = () => page.goto('about:blank').catch((error) => {
    if (!/ERR_ABORTED|interrupted by another navigation/.test(error.message)) throw error
    return page.goto('about:blank')
  })
  const keep = async () => {
    await away()
    await page.goto(LINK)
    await drawn(page)
    const shareId = await pressEdit(page)
    return { shareId, orgId: (await openSlate(page, shareId)).orgId }
  }
  try {
    await page.goto(`${ORIGIN}/login?probe=1`)
    await page.waitForFunction(() => Boolean(window.Accounts && window.Meteor), null, { timeout: 60000 })
    await page.evaluate((id) => new Promise((resolve, reject) => {
      window.Accounts.createUser({ email: `draw-link-${id}@qa.slatebox.invalid`, password: crypto.randomUUID(), profile: { firstName: 'Probe', lastName: 'Draw' } }, (error) => (error ? reject(error) : resolve()))
    }), randomUUID())
    const alone = await keep()
    expect(alone.orgId).toBeUndefined()
    const id = (await who(page)).id
    const first = await call('organizations.create', { name: 'Draw team one' })
    await team(first)
    // the one they made before the team is theirs still, and the same link opens it
    expect((await keep()).shareId).toBe(alone.shareId)
    const other = linkTo('flowchart LR\n  okapi[Okapi]:::api --> b[Two]:::api', 'Teams')
    await away()
    await page.goto(other)
    await drawn(page)
    const inFirst = await pressEdit(page)
    expect((await openSlate(page, inFirst)).orgId).toBe(first)
    const multi = await page.evaluate(() => window.Meteor.settings?.public?.teams?.multi === true)
    if (multi) {
      const second = await call('organizations.create', { name: 'Draw team two' }).catch(() => null)
      if (second && second !== first) {
        await team(second)
        await away()
        await page.goto(other)
        await drawn(page)
        const inSecond = await pressEdit(page)
        expect(inSecond).not.toBe(inFirst)
        expect((await openSlate(page, inSecond)).orgId).toBe(second)
      }
    }
    expect((await who(page)).id).toBe(id)
  } finally {
    await remove(page)
    await context.close()
  }
})

for (const dark of [false, true]) {
  test(`8. on a phone, ${dark ? 'dark' : 'light'}: the mark, the buttons and the name fit, and everything reads`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const page = await context.newPage()
    try {
      if (dark) await page.addInitScript(() => localStorage.setItem('mui-mode', 'dark'))
      await page.goto(LINK)
      await drawn(page)
      await shot(page, `phone-${dark ? 'dark' : 'light'}`)
      const header = await page.locator('header').boundingBox()
      expect(header.height).toBeLessThan(130)
      const brand = await page.getByRole('link', { name: 'Slatebox home' }).boundingBox()
      const name = await page.getByRole('heading', { name: 'Checkout architecture' }).boundingBox()
      const buttons = [await page.getByRole('button', { name: 'Share', exact: true }).boundingBox(), await page.getByRole('button', { name: 'Edit', exact: true }).boundingBox()]
      expect(name.y, 'the name is under the mark').toBeGreaterThanOrEqual(brand.y + brand.height - 8)
      for (const button of buttons) {
        expect(Math.abs((button.y + button.height / 2) - (brand.y + brand.height / 2)), 'the mark and the buttons share a line').toBeLessThan(3)
        expect(button.x + button.width).toBeLessThanOrEqual(390)
        expect(button.x).toBeGreaterThan(brand.x + brand.width)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
      // the canvas is the app's, and every line shows on it (WCAG 1.4.11)
      const canvas = await page.locator('#draw-link-canvas').evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(canvas).toBe(dark ? 'rgb(20, 32, 27)' : 'rgb(255, 255, 255)')
      const lines = await page.locator('#draw-link-canvas [data-connection-id]').evaluateAll((all) => [...new Set(all.map((el) => getComputedStyle(el).stroke))])
      const light = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      expect(lines.length).toBeGreaterThan(0)
      for (const line of lines) expect((Math.max(light(line), light(canvas)) + 0.05) / (Math.min(light(line), light(canvas)) + 0.05), `${line} on ${canvas}`).toBeGreaterThan(3)
      // the words of the header against what is behind them (WCAG AA)
      const contrast = await page.locator('header').evaluate((el) => {
        const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number)
        const light = (c) => { const [r, g, b] = rgb(c).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
        const behind = light(getComputedStyle(el).backgroundColor)
        return [...el.querySelectorAll('h1, p, span')].filter((one) => one.textContent.trim() && !one.closest('button')).map((one) => { const at = light(getComputedStyle(one).color); return (Math.max(at, behind) + 0.05) / (Math.min(at, behind) + 0.05) })
      })
      expect(contrast.length).toBeGreaterThanOrEqual(3)
      expect(Math.min(...contrast)).toBeGreaterThan(4.5)
    } finally { await context.close() }
  })
}

// The app's bundle, run or waiting (server/first-load/bundle-after-paint.mjs).
const appStarted = (page) => page.evaluate(() => Boolean(window.Meteor) || [...document.scripts].some((one) => /meteor_js_resource/.test(one.src) && one.type !== 'text/plain'))

test('9. the diagram is there before the app, which starts when it is asked for, or when the first page cannot draw', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = errorsOf(page)
  try {
    const html = await (await page.request.get(`${ORIGIN}/draw`)).text()
    expect(html).toContain('This diagram came in a link. Nothing is saved until you edit or share it. No sign-up.')
    expect(html).toContain('<title>Diagram | Slatebox</title>')
    await page.goto(LINK)
    await drawn(page)
    await page.waitForTimeout(6000)
    expect(await appStarted(page), 'nothing starts the app by itself').toBe(false)
    // another link in the same tab is drawn in place
    await page.evaluate((hash) => { window.location.hash = hash }, fragmentOf('flowchart LR\n  a[Numbat] --> b[Two]', 'Second'))
    await expect(page.getByRole('heading', { name: 'Second' })).toBeVisible()
    await expect(wordsOnPage(page, 'Numbat')).toBeVisible()
    expect(await appStarted(page)).toBe(false)
    // the app starts under the drawing, which stays until the slate is there
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Opening', exact: true })).toBeDisabled()
    await expect(wordsOnPage(page, 'Numbat')).toBeVisible()
    await page.waitForURL(/\/canvas\//, { timeout: 60000 })
    await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length >= 2, null, { timeout: 90000 })
    await expect(page.locator('#sb-draw'), 'gone once the canvas has its notes').toHaveCount(0, { timeout: 5000 })
    // Back: the app draws it
    await page.goBack()
    await drawn(page)
    await expect(wordsOnPage(page, 'Numbat')).toBeVisible()
    expect(errors).toEqual([])
  } finally { await remove(page); await context.close() }
  for (const missing of [/\/draw-link\/page\./, /\/draw-link\/layout\./]) {
    const bare = await browser.newContext()
    const other = await bare.newPage()
    try {
      await other.route(missing, (route) => route.abort())
      await other.goto(LINK)
      await drawn(other)
      expect(await appStarted(other), `${missing}`).toBe(true)
      await expect(wordsOnPage(other, 'Orders API')).toBeVisible()
      expect(await other.locator('#sb-draw').count()).toBe(0)
    } finally { await bare.close() }
  }
})

const isCode = (url) => /\/draw-link\/modules\.[0-9a-f]{32}\.js$/.test(url)
const keptModules = (page) => page.evaluate(() => new Promise((resolve) => {
  const open = indexedDB.open('MeteorDynamicImportCache')
  open.onerror = () => resolve(0)
  open.onsuccess = () => {
    const db = open.result
    if (!db.objectStoreNames.contains('sourcesByVersion')) { db.close(); resolve(0); return }
    const count = db.transaction(['sourcesByVersion']).objectStore('sourcesByVersion').count()
    count.onsuccess = () => { db.close(); resolve(count.result) }
  }
}))

test('11. the app\'s code comes ahead of Edit, unrun, and nothing of the diagram goes with it', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = errorsOf(page)
  const asked = []
  context.on('request', (request) => asked.push({ url: request.url(), method: request.method(), body: request.postData() ?? '', headers: JSON.stringify(request.headers()) }))
  try {
    const hash = fragmentOf('flowchart LR\n  a[Numbat] --> b[Two]', 'Wombat')
    await page.goto(`${ORIGIN}/draw${hash}`)
    await drawn(page)
    await expect.poll(() => keptModules(page), { timeout: 60000 }).toBeGreaterThan(500)
    expect(asked.filter(({ url }) => isCode(url))).toHaveLength(1)
    expect(await appStarted(page), 'and none of it runs').toBe(false)
    // nothing of the diagram was sent or kept
    const secrets = ['Numbat', 'Wombat', hash.slice(5, 40)]
    const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, document.title, history.state]))
    for (const secret of secrets) {
      expect(kept).not.toContain(secret)
      for (const one of asked) expect(JSON.stringify(one)).not.toContain(secret)
    }
    // another link in the tab asks for no more
    await page.evaluate((other) => { window.location.hash = other }, fragmentOf('flowchart LR\n  a[Quoll] --> b[Two]', 'Second'))
    await expect(wordsOnPage(page, 'Quoll')).toBeVisible()
    // at Edit, only what is not the canvas's is still to come
    const before = asked.length
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.waitForURL(/\/canvas\//, { timeout: 60000 })
    await page.waitForFunction(() => document.querySelectorAll('#slateCanvas [data-node-id]').length >= 2, null, { timeout: 90000 })
    for (const { method, body } of asked.slice(before)) if (method === 'POST') expect(body).not.toMatch(/"Canvas\.jsx"|"DrawLink\.jsx"/)
    expect(errors).toEqual([])
  } finally { await remove(page); await context.close() }
  for (const link of [{ saveData: true, effectiveType: '4g' }, { saveData: false, effectiveType: '2g' }]) {
    const saving = await browser.newContext()
    const other = await saving.newPage()
    const urls = []
    other.on('request', (request) => urls.push(request.url()))
    await other.addInitScript((value) => Object.defineProperty(navigator, 'connection', { value }), link)
    await other.goto(LINK)
    await drawn(other)
    await other.waitForTimeout(6000)
    expect(urls.filter((url) => isCode(url) || /meteor_js_resource/.test(url)), JSON.stringify(link)).toEqual([])
    await saving.close()
  }
})

test('12. the app\'s script did not arrive at Edit: asked again, loaded again and carried out, or said', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const page = await context.newPage()
  const app = /meteor_js_resource/
  try {
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } })) // (no copy of it here)
    // a deploy: its name is gone, until the page is loaded again
    let gone = 0
    let loads = 0
    page.on('load', () => { loads += 1 })
    await page.route(app, (route) => { gone += 1; return loads < 2 && gone <= 3 ? route.fulfill({ status: 404, body: '' }) : route.continue() })
    await page.goto(LINK)
    await drawn(page)
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.waitForURL(/\/canvas\//, { timeout: 60000 })
    expect(gone).toBeGreaterThan(3)
    await canvasReady(page)
  } finally { await remove(page); await context.close() }
  // one answer lost (a proxy's 502): asked again, with no reload
  const blip = await browser.newContext({ serviceWorkers: 'block' })
  const once = await blip.newPage()
  try {
    await once.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))
    let asked = 0
    let loads = 0
    once.on('load', () => { loads += 1 })
    await once.route(app, (route) => { asked += 1; return asked === 1 ? route.fulfill({ status: 502, body: '' }) : route.continue() })
    await once.goto(LINK)
    await drawn(once)
    await pressEdit(once)
    await canvasReady(once)
    expect([asked, loads]).toEqual([2, 1])
  } finally { await remove(once); await blip.close() }
  // a server that answers a missing file with a page; and it stays gone: said once, not loaded again and again
  const other = await browser.newContext({ serviceWorkers: 'block' })
  const stuck = await other.newPage()
  try {
    await stuck.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))
    await stuck.route(app, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><p>no' }))
    let loads = 0
    stuck.on('load', () => { loads += 1 })
    await stuck.goto(LINK)
    await drawn(stuck)
    await stuck.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(stuck.getByRole('alert').filter({ hasText: 'Slatebox did not load' })).toBeVisible({ timeout: 30000 })
    expect(loads).toBe(2)
    await expect(wordsOnPage(stuck, 'Orders API')).toBeVisible()
    // no connection: the same words, the diagram stays, and the button can be pressed again
    await other.setOffline(true)
    await stuck.getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(stuck.getByRole('button', { name: 'Edit', exact: true })).toBeEnabled()
    await expect(stuck.getByRole('alert').filter({ hasText: 'Check your connection' })).toBeVisible()
    expect(loads).toBe(2)
  } finally { await other.close() }
})

// What is on the screen: where each note, its words and each line are, and how they look.
const picture = (page) => page.evaluate(() => {
  const box = (el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height] }
  const svg = document.querySelector('[data-testid="draw-link-drawing"] svg[viewBox]')
  const notes = [...svg.querySelectorAll('[data-node-id]')].map((g) => {
    const shape = g.querySelector('[data-node-background-path]') || g.querySelector('rect,ellipse,circle')
    const text = g.querySelector('text')
    const look = getComputedStyle(shape)
    return { id: g.dataset.nodeId, at: box(shape), look: [shape.getAttribute('fill')?.startsWith('url') ? 'picture' : look.fill, look.stroke, look.strokeWidth, look.strokeDasharray], words: text ? [...text.querySelectorAll('tspan')].map((one) => one.textContent).filter(Boolean) : [], wordsAt: text?.textContent ? box(text) : [], ink: text?.textContent ? getComputedStyle(text).fill : '' }
  })
  const lines = [...svg.querySelectorAll('[data-connection-id]')].map((line) => {
    const look = getComputedStyle(line)
    return { id: line.dataset.connectionId, d: (line.getAttribute('d').match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number), look: [look.stroke, look.strokeWidth, look.strokeDasharray, line.hasAttribute('marker-start'), line.hasAttribute('marker-end')] }
  })
  const labels = [...svg.querySelectorAll('text')].filter((one) => !one.closest('[data-node-id]')).map((one) => ({ words: one.textContent, at: box(one) }))
  return { notes, lines, labels, order: [...svg.querySelectorAll('[data-node-id],[data-connection-id]')].map((el) => el.dataset.nodeId || el.dataset.connectionId) }
})
/** Every number that differs by more than a pixel, and everything else that differs at all. */
function unlike(a, b, at = '') {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) > 1 ? [`${at}: ${a} and ${b}`] : []
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((key) => unlike(a[key], b[key], `${at}.${key}`))
  }
  return a === b ? [] : [`${at}: ${a} and ${b}`]
}

// The shapes and their shadows alone, each page's drawing on the same blank page: in two pages, Chromium smooths the same
// drawing's edges two ways. `picture` reads places and colors, and a shadow is neither: the first page's had another size
// than the engine's (2026-12-19, up to 9,000 px of a picture), and nothing here saw it.
const shapesOf = async (page, blank) => {
  const drawing = await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="draw-link-drawing"] svg[viewBox]')
    const { x, y, width, height } = svg.getBoundingClientRect()
    return { svg: svg.outerHTML, x, y, width, height }
  })
  await blank.evaluate(({ svg, x, y, width, height }) => {
    document.body.innerHTML = `<style>body{margin:0;background:#fff}svg[viewBox]{visibility:hidden}[data-node-id] :not(text,tspan){visibility:visible}</style><div style="position:absolute;left:${x}px;top:${y}px;width:${width}px;height:${height}px">${svg}</div>`
    return Promise.all([...document.querySelectorAll('image')].map(async (one) => { const icon = new Image(); icon.src = one.href.baseVal; await icon.decode() }))
  }, drawing)
  await blank.waitForTimeout(150)
  return (await blank.screenshot({ animations: 'disabled' })).toString('base64')
}
/** Two screenshots → how many pixels differ by more than a twentieth of the contrast, and how many are not the background. */
const differing = (page, shots) => page.evaluate(async (pictures) => {
  const [a, b] = await Promise.all(pictures.map(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, image.width, image.height)
  }))
  if (a.width !== b.width || a.height !== b.height) return { differ: Infinity, drawn: 0 }
  let [differ, drawn] = [0, 0]
  for (let i = 0; i < a.data.length; i += 4) {
    const by = Math.max(...[0, 1, 2].map((k) => Math.abs(a.data[i + k] - b.data[i + k])))
    if (by > 12) differ += 1
    if (a.data[i] + a.data[i + 1] + a.data[i + 2] < 753) drawn += 1
  }
  return { differ, drawn }
}, shots)

test('14. printed, the whole drawing is on the paper, and the window is as it was after', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 400 } })
  const page = await context.newPage()
  try {
    await page.goto(LINK)
    await drawn(page)
    const look = () => page.evaluate(() => { const svg = document.querySelector('[data-testid="draw-link-drawing"] svg'); return [svg.getAttribute('preserveAspectRatio'), svg.getAttribute('viewBox')] })
    const before = await look()
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
    expect((await look())[0], 'nothing is cut to the window\'s shape').toBe('xMidYMid meet')
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
    expect(await look()).toEqual(before)
  } finally { await context.close() }
})

// The save from /draw had no limit (2026-12-18): one lost answer, and the button said Opening for ever.
for (const losses of [1, 2]) {
  test(`13. the answer to the save is lost ${losses === 1 ? 'once: connected afresh by itself' : 'twice: it says so, and a second press opens it'}; one guest, one slate`, async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    const seen = await hold(page, 'drawLink.keep', losses)
    try {
      await page.goto(LINK)
      await drawn(page)
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
      if (losses === 2) {
        await expect(page.getByRole('alert')).toHaveText('Slatebox is taking too long to answer. Check your connection and try again.', { timeout: 45000 })
        await expect(wordsOnPage(page, 'Orders API')).toBeVisible()
        await page.getByRole('button', { name: 'Edit', exact: true }).click()
      }
      await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 45000 })
      await canvasReady(page)
      expect(seen.lost).toBe(losses)
      expect(seen.asked.filter((name) => name === 'drawLink.keep').length, 'it was asked again').toBeGreaterThan(1)
      expect(seen.guests.size).toBe(1)
      const mine = await page.evaluate(() => window.Meteor.callAsync('slates.open', { type: 'mine', limit: 10, skip: 0 }))
      expect(mine.counts.total, 'asked again, one slate').toBe(1)
    } finally { await remove(page); await context.close() }
  })
}

for (const [name, options] of [['wide', { viewport: { width: 1280, height: 800 } }], ['on a phone, dark', { viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  test(`10. the first page draws what the engine draws, ${name}`, async ({ browser }) => {
    const open = async (byApp) => {
      const context = await browser.newContext(options)
      if (options.isMobile) await context.addInitScript(() => localStorage.setItem('mui-mode', 'dark'))
      if (byApp) await context.addInitScript(() => { delete window.Worker }) // (draw-shell.mjs: no worker, the app draws it)
      return { context, page: await context.newPage() }
    }
    const [first, engine] = [await open(false), await open(true)]
    const blank = await first.context.newPage()
    await blank.goto(`${ORIGIN}/robots.txt`) // (the icons are this server's)
    try {
      for (const [kind, mermaid] of Object.entries(DIAGRAMS)) {
        const seen = []
        const shapes = []
        for (const { page } of [first, engine]) {
          await page.goto('about:blank')
          await page.goto(`${ORIGIN}/draw${fragmentOf(mermaid, kind)}`)
          await drawn(page)
          await page.waitForTimeout(700)
          seen.push(await picture(page))
          shapes.push(await shapesOf(page, blank))
        }
        expect(await appStarted(first.page)).toBe(false)
        expect(await appStarted(engine.page)).toBe(true)
        expect(seen[0].notes.length).toBeGreaterThan(0)
        expect(unlike(...seen), `${kind}: the first page's, then the engine's`).toEqual([])
        const { differ, drawn: inked } = await differing(blank, shapes)
        expect(inked, `${kind}: the shapes are in the picture`).toBeGreaterThan(500)
        expect(differ, `${kind}: pixels of shapes and shadows that differ (of ${inked} drawn)`).toBe(0)
      }
    } finally { await first.context.close(); await engine.context.close() }
  })
}
