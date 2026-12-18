// A map of a public GitHub repository, on a running app (docs/repo-maps.md): signed out, with no account made by
// looking; the code behind a box; panning and zooming; the sizes it must be good at; the embed, the picture and the
// badge; and Edit a copy, which makes one guest and one slate.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs repo-map.spec.mjs
// SLATEBOX_MAP_REPO names another repository. The app must have maps on and reach github.com. Never against production
// (the last test makes a guest).
import { chromium, expect, test } from '@playwright/test'

const ORIGIN = (process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911').replace(/\/$/, '')
const REPO = process.env.SLATEBOX_MAP_REPO || 'GoogleCloudPlatform/microservices-demo'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Makes a guest: a local app or test.slatebox.com only.')
test.describe.configure({ mode: 'serial' })
test.setTimeout(120000)

let browser = null
let userAgent = null
test.beforeAll(async () => {
  browser = await chromium.launch(process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {})
  const page = await browser.newPage()
  userAgent = (await page.evaluate(() => navigator.userAgent)).replace('HeadlessChrome', 'Chrome') + ' slatebox-probe/1'
  await page.close()
})
test.afterAll(async () => { await browser?.close() })

async function open(path, { width = 1280, height = 800, ...more } = {}) {
  const context = await browser.newContext({ userAgent, viewport: { width, height }, ...more })
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()) })
  await page.addInitScript(() => {
    window.shift = 0
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.shift += e.value }).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto(ORIGIN + path)
  return { context, page }
}
const map = (page) => page.locator('.view:visible')

test('pasting an address shows its map, with no account and nothing kept in the browser', async () => {
  const { context, page } = await open('/map')
  await page.getByRole('textbox', { name: 'A public GitHub repository' }).fill(`https://github.com/${REPO}/tree/main`)
  await page.getByRole('button', { name: 'Map it' }).click()
  await expect(map(page).locator('[data-box]').first()).toBeVisible({ timeout: 40000 })
  expect(new URL(page.url()).pathname.toLowerCase()).toBe(`/map/${REPO}`.toLowerCase())
  expect(await map(page).locator('[data-box]').count()).toBeGreaterThan(5)
  expect(await context.cookies()).toEqual([])
  expect(await page.evaluate(() => Object.keys(localStorage).length)).toBe(0)
  await context.close()
})

for (const [width, height] of [[390, 844], [768, 1024], [1280, 800]]) {
  for (const colorScheme of ['light', 'dark']) {
    test(`at ${width} px, ${colorScheme}: whole on the screen, nothing moves, the card is balanced`, async () => {
      const { context, page } = await open(`/map/${REPO}`, { width, height, colorScheme })
      await page.waitForTimeout(1800)
      const seen = await page.evaluate(() => ({ shift: window.shift, over: document.documentElement.scrollWidth - innerWidth }))
      expect(seen.shift).toBeLessThanOrEqual(0.005)
      expect(seen.over).toBeLessThanOrEqual(0)
      await map(page).locator('.rm-box').first().click()
      const card = page.locator('#card')
      await expect(card).toBeVisible()
      await expect(card.locator('.proof a').first()).toHaveAttribute('href', /^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/[0-9a-f]{40}\//)
      const even = await card.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const inner = el.querySelector('.open').getBoundingClientRect()
        const x = el.querySelector('.x').getBoundingClientRect()
        const kind = el.querySelector('.kind').getBoundingClientRect()
        return { left: inner.left - r.left, right: r.right - inner.right, off: Math.abs((x.top + x.bottom) / 2 - (kind.top + kind.bottom) / 2), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }
      })
      expect(Math.abs(even.left - even.right)).toBeLessThanOrEqual(1)
      expect(even.off).toBeLessThanOrEqual(1.5)
      expect(even.inside).toBe(true)
      await page.keyboard.press('Escape')
      await expect(card).toBeHidden()
      expect(page.errors).toEqual([])
      await context.close()
    })
  }
}

test('a first look: a main path, where there is one, is numbered from 1; a box says why it is what it is, with the place; whose map it is is said at the top', async () => {
  const { context, page } = await open(`/map/${REPO}`)
  const steps = await map(page).locator('.rm-step text').allTextContents()
  expect([...steps].sort()).toEqual(steps.map((_, i) => String(i + 1)))
  expect(await page.locator('.legend .k-way').count()).toBe(steps.length ? 1 : 0)
  await expect(page.locator('.intro .by')).toContainText('not by the repository\'s owners')
  await expect(page.locator('#about-map')).toContainText('you would rather it had no map')
  await map(page).locator('.rm-box').first().click()
  await expect(page.locator('#card .proof span').first()).toBeVisible()
  await context.close()
})

test('zoom, pan and fit; a drag is not a press; the keyboard opens a box', async () => {
  const { context, page } = await open(`/map/${REPO}`)
  const svg = map(page).locator('svg').first()
  const home = await svg.getAttribute('viewBox')
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const near = await svg.getAttribute('viewBox')
  expect(Number(near.split(' ')[2])).toBeLessThan(Number(home.split(' ')[2]))
  const box = await map(page).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2 - 40, { steps: 4 })
  await page.mouse.up()
  expect(await svg.getAttribute('viewBox')).not.toBe(near)
  await expect(page.locator('#card')).toBeHidden()
  await page.getByRole('button', { name: 'Fit the whole map' }).click()
  expect(await svg.getAttribute('viewBox')).toBe(home)
  await map(page).locator('.rm-box').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#card')).toBeVisible()
  await context.close()
})

test('reduced motion: drawn at once', async () => {
  const { context, page } = await open(`/map/${REPO}`, { reducedMotion: 'reduce' })
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  await context.close()
})

test('the embed frames elsewhere, the page does not; the picture and the badge', async () => {
  const { context, page } = await open(`/map/${REPO}/embed?theme=dark`, { width: 800, height: 500 })
  await expect(map(page).locator('.rm-box').first()).toBeVisible()
  const get = (path) => context.request.get(ORIGIN + path)
  expect((await get(`/map/${REPO}/embed`)).headers()['content-security-policy']).toContain('frame-ancestors *')
  expect((await get(`/map/${REPO}`)).headers()['content-security-policy']).toContain("frame-ancestors 'none'")
  const png = await (await get(`/map/${REPO}/og.png`)).body()
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
  const badge = await get(`/map/${REPO}/badge.svg`)
  expect(badge.headers()['cache-control']).toContain('public')
  await context.close()
})

test('a repository that is not there is said so', async () => {
  const { context, page } = await open('/map/slatebox/no-such-repository-here')
  await expect(page.getByRole('heading', { name: 'No public repository there' })).toBeVisible({ timeout: 20000 })
  await context.close()
})

test('Edit a copy: a guest gets a slate of their own, with the map on it', async () => {
  const { context, page } = await open(`/map/${REPO}`)
  const boxes = await page.locator('.wide .rm-box').count()
  await page.getByRole('link', { name: 'Edit a copy' }).first().click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
  await page.waitForFunction(() => Boolean(window.Meteor?.userId()), null, { timeout: 30000 })
  const shareId = new URL(page.url()).pathname.split('/')[2]
  // (the words wrap on the note, so they are matched without their spaces)
  const svg = page.locator('svg').filter({ hasText: /Not\s*made\s*or\s*endorsed\s*by\s*its\s*owners/ }).first()
  await expect(svg).toBeAttached({ timeout: 60000 })
  expect(shareId).toBeTruthy()
  expect(boxes).toBeGreaterThan(5)
  // the first look is the map's: the agent's card beside the canvas waits until the person does something
  const starters = page.locator('[data-agent-starters=chip]')
  await page.waitForTimeout(6000)
  await expect(starters).toHaveCount(0)
  await page.keyboard.press('Shift')
  await expect(starters).toBeVisible({ timeout: 10000 })
  await page.evaluate(() => window.Meteor.callAsync('users.delete', {})).catch(() => {})
  await context.close()
})
