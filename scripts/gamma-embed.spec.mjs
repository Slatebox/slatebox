// A gamma shown in place (2026-12-03): the note Gamma's finished deck, doc or webpage lands as on a slate
// is a media note that opens Gamma's own embed (https://gamma.app/embed/<id>) where it sits.
//   1. a gamma's address given to the canvas (as a pasted address is) becomes a 16:9 note with its
//      caption ("Gamma · gamma.app/docs/...") and loads nothing from Gamma
//   2. pressing it opens a sandboxed iframe to gamma.app/embed/<id>; Gamma answers it (200, and its
//      headers let any page frame it: no X-Frame-Options, no frame-ancestors)
//   3. "Open in Gamma" sits beside the close button; closing takes the frame away
//   4. a gamma's generation page (gamma.app/generations/...) never becomes a note
// It spends no Gamma credits and never signs in to Gamma: the gamma is one the owner already made (its
// embed answers whether or not it is shared by link). A fresh guest, marked as a probe (?probe=1); the
// user agent stays the browser's own. Run from roscoe:
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs gamma-embed.spec.mjs
// It prints the guest's id ("guest: <id>") so the disposable guest can be removed afterwards.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'https://test.slatebox.com'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const GAMMA_ID = process.env.SLATEBOX_GAMMA_ID || 'lg9f1v9utl0f2pj'
const GAMMA_DOC = `https://gamma.app/docs/Quarterly-roadmap-July-to-September-${GAMMA_ID}`

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(240000)

const shot = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {})
}
const mediaNotes = (page) => page.evaluate(() => (window.slate?.v2?.nodes?.allNodes || []).filter((n) => n.options?.media).map((n) => ({ id: n.options.id, media: n.options.media, width: n.options.width, height: n.options.height })))

test('a gamma lands as a note that opens Gamma\'s embed in place, with Open in Gamma; a generation page never does', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const gammaRequests = []
  page.on('request', (request) => {
    if (/(^|\.)gamma\.app$/.test(new URL(request.url()).hostname)) gammaRequests.push(request.url())
  })

  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => Boolean(window.slate?.v2?.mediaInput) && Boolean(window.Meteor?.userId()), null, { timeout: 90000 })
  console.log('guest:', await page.evaluate(() => window.Meteor.userId()))
  await page.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})

  // 4. the generation page is not a gamma
  expect(await page.evaluate(() => window.slate.v2.mediaInput.add('https://gamma.app/generations/gen_3EX2nj3PC9WxuD9LndXHT?source=mcp&client=slatebox'))).toBe(false)

  // 1. the gamma's own address: a 16:9 note, its caption, nothing loaded from Gamma yet
  expect(await page.evaluate((url) => window.slate.v2.mediaInput.add(url), GAMMA_DOC)).toBe(true)
  await expect.poll(() => mediaNotes(page), { timeout: 30000 }).toHaveLength(1)
  const [note] = await mediaNotes(page)
  expect(note.media).toMatchObject({ provider: 'gamma', id: GAMMA_ID, url: GAMMA_DOC })
  expect(note.width / note.height).toBeCloseTo(16 / 9, 2)
  await expect(page.locator('svg [data-media-note="gamma"]')).toHaveCount(1)
  await expect(page.locator('svg [data-media-note="gamma"] .media-note-overlay text').nth(1)).toContainText('Gamma · gamma.app/docs/')
  expect(gammaRequests, 'nothing from Gamma loads before it is pressed').toEqual([])
  await shot(page, 'gamma-embed-1-card')

  // 2. pressed: Gamma's embed, sandboxed, answered with headers any page may frame
  const embedResponse = page.waitForResponse((response) => response.url() === `https://gamma.app/embed/${GAMMA_ID}`, { timeout: 60000 })
  await page.locator('svg [data-media-note="gamma"] .media-note-play').first().dispatchEvent('pointerup')
  const frame = page.locator('svg .media-note-player iframe')
  await expect(frame).toHaveCount(1)
  await expect(frame).toHaveAttribute('src', `https://gamma.app/embed/${GAMMA_ID}`)
  await expect(frame).toHaveAttribute('sandbox', /allow-scripts/)
  await expect(frame).toHaveAttribute('title', /^Gamma/)
  const answered = await embedResponse
  expect(answered.status()).toBe(200)
  const headers = answered.headers()
  expect(headers['x-frame-options'], 'Gamma lets its embed be framed').toBeUndefined()
  expect(headers['content-security-policy'] || '').not.toMatch(/frame-ancestors/)
  await page.waitForTimeout(4000)
  await shot(page, 'gamma-embed-2-open')

  // 3. Open in Gamma beside the close button; close takes the frame away
  const open = page.locator('svg .media-note-open')
  await expect(open).toHaveAttribute('role', 'link')
  await expect(open).toHaveAttribute('aria-label', 'Open in Gamma (opens a new tab)')
  await page.locator('svg .media-note-close').first().dispatchEvent('pointerup')
  await expect(frame).toHaveCount(0)
  await expect(open).toHaveCount(0)

  // the note is saved: a fresh load still shows it as a gamma
  await page.reload()
  await page.waitForFunction(() => document.querySelectorAll('svg [data-media-note="gamma"]').length === 1, null, { timeout: 90000 })

  expect(errors, errors.join('\n')).toEqual([])
  await context.close()
})
