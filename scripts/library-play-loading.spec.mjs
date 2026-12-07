// The wait before a library item plays, walked in a browser (owner 2026-12-07: "put the Slatebox loading icon in here
// until the course finishes loading"): a fresh visitor, no login token, cold cache, 1440 wide. From the first paint
// until the first step is drawn the page always shows the Slatebox mark (the boot splash, then the player's
// [data-play-loading] status, "Loading course"), never an empty screen or the course bar alone; once the first step
// is drawn the mark is gone. The same for a presentation's Play and a slate's full view.
//
// Against a running app (a local Meteor run, or TEST after a ship; it enrolls a guest in the course):
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test library-play-loading.spec.mjs
// SLATEBOX_COURSE (default gpt-from-scratch), SLATEBOX_PRESENTATION (default zero-trust-explained) and SLATEBOX_SLATE
// (default: the presentation) name the items; SLATEBOX_CHROMIUM a Chromium executable.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3977'
const COURSE = process.env.SLATEBOX_COURSE || 'gpt-from-scratch'
const PRESENTATION = process.env.SLATEBOX_PRESENTATION || 'zero-trust-explained'
const SLATE = process.env.SLATEBOX_SLATE || PRESENTATION
test.use({ ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }), viewport: { width: 1440, height: 900 } })
test.setTimeout(180000)

/** What the page shows now: the boot splash, the player's mark (and its words), the first step drawn. */
const look = (page, drawnSelector) => page.evaluate((drawn) => {
  const boot = document.getElementById('sb-boot')
  const mark = document.querySelector('[data-play-loading]')
  return {
    splash: Boolean(boot && getComputedStyle(boot).display !== 'none'),
    mark: Boolean(mark),
    words: mark?.textContent || '',
    role: mark?.getAttribute('role') || '',
    drawn: document.querySelectorAll(drawn).length > 0,
  }
}, drawnSelector).catch(() => null)

/** Opens `path` cold and watches it until the first step is drawn: every look shows the mark or the step. */
async function walk(page, path, drawnSelector, words) {
  // a fresh visitor (Playwright's own new context: no login token to resume, AGENTS.md session-reuse hazard)
  await page.goto(`${ORIGIN}/robots.txt`).catch(() => {})
  expect(await page.evaluate(() => localStorage.getItem('Meteor.loginToken'))).toBe(null)
  const client = await page.context().newCDPSession(page)
  await client.send('Network.setCacheDisabled', { cacheDisabled: true })
  const looks = []
  page.goto(ORIGIN + path).catch(() => {})
  const deadline = Date.now() + 120000
  for (;;) {
    const now = await look(page, drawnSelector)
    if (now) looks.push(now)
    if (now?.drawn) break
    expect(Date.now() < deadline, `${path} drew its first step`).toBe(true)
    await page.waitForTimeout(40)
  }
  const blank = looks.filter((l) => !l.splash && !l.mark && !l.drawn)
  expect(blank.length, `${path}: no empty screen before the first step`).toBe(0)
  const marked = looks.filter((l) => l.mark)
  expect(marked.length, `${path}: the Slatebox mark while it loads`).toBeGreaterThan(0)
  expect(marked.every((l) => l.role === 'status')).toBe(true)
  expect(marked.some((l) => l.words === words), `${path}: says "${words}"`).toBe(true)
  // drawn: the mark is gone
  await expect(page.locator('[data-play-loading]')).toHaveCount(0, { timeout: 15000 })
}

test('a course: the mark from the first paint until the first stop is drawn', async ({ page }) => {
  await walk(page, `/library/${COURSE}/play?step=~overview`, '[data-course-stage] g[data-node-id]', 'Loading course')
})

test('a presentation: the mark until the stage has drawn', async ({ page }) => {
  await walk(page, `/library/${PRESENTATION}/play`, '#presentMain svg g[data-node-id], #presentMain svg image, #presentMain svg text', 'Loading presentation')
})

test('a slate\'s full view: the mark until the live slate is drawn', async ({ page }) => {
  await walk(page, `/library/${SLATE}/slate`, '[data-library-live-slate][data-state="ready"]', 'Loading slate')
})
