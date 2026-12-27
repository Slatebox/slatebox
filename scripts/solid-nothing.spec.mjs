// 3D on a slate where nothing stands up, in a browser at 1440, 1024 and 390: with a board, only words or one picture the slate
// is in sight and turns under the pointer, one quiet line says what stands up, clear of the controls; an empty slate has
// the card; the line goes when the first solid note comes in while someone looks.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs solid-nothing.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own). SLATEBOX_SHOTS=<dir> saves pictures.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Guest probes: a local app or test only.')
if (process.env.SLATEBOX_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } })
test.setTimeout(400000)
const LINE = 'Boards, words and pictures stay flat in 3D. Notes with a fill color stand up.'
const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const FLAT = {
  words: { text: 'Only words', backgroundColor: 'transparent' }, picture: { text: '', image: DOT, backgroundColor: 'transparent' },
}

for (const size of [{ viewport: { width: 1440, height: 900 } }, { viewport: { width: 1024, height: 768 } }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]) {
  for (const kind of ['board', 'words', 'picture', 'empty']) {
    test(`3D on a slate with ${kind === 'empty' ? 'nothing' : kind === 'board' ? 'only a board' : `only ${kind}`} (${size.viewport.width})`, async ({ browser }) => {
      const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } }), owner = await desk.newPage()
      await owner.goto(ORIGIN + '/new?empty=1')
      await owner.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
      await owner.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
      let id = new URL(owner.url()).pathname.split('/')[2]
      if (kind === 'board') id = await owner.evaluate(() => window.Meteor.callAsync('library.fork', { itemId: 'builtin-team-board' }).then((made) => made.shareId))
      if (FLAT[kind]) await owner.evaluate((note) => { window.slate.v2.addNode({ x: 300, y: 300, width: 240, height: 140, shape: 'rectangle', ...note }) }, FLAT[kind])
      if (kind !== 'board') await expect.poll(() => owner.evaluate((s) => window.Meteor.callAsync('slates.open', { shareId: s }).then((o) => (o?.slateBase ? o.slateBase.nodes?.length ?? 0 : -1), () => -1), id), { timeout: 60000 }).toBe(kind === 'empty' ? 0 : 1)

      const context = await browser.newContext({ ...size, storageState: await desk.storageState() }), page = await context.newPage(), errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      // a slate with something on it never says it is empty, not even while it loads
      await page.addInitScript(() => { window.__saidEmpty = false; new MutationObserver(() => { if (document.querySelector('.sb-solid-empty')) window.__saidEmpty = true }).observe(document, { childList: true, subtree: true }) })
      await page.goto(`${ORIGIN}/canvas/${id}?view=3d`)
      await page.waitForFunction(() => document.querySelector('.sb-solid-stage[data-settled]'), null, { timeout: 90000 })
      const card = page.locator('.sb-solid-empty'), line = page.locator('.sb-solid-flat')
      if (kind === 'empty') {
        await expect(card).toContainText('This slate is empty')
        await expect(line).toHaveCount(0)
      } else {
        await expect(line).toHaveText(LINE)
        await expect(card).toHaveCount(0)
        expect(await page.evaluate(() => window.__saidEmpty), 'never called empty').toBe(false)
        // clear of 3D's own controls and the zoom control, and inside the canvas
        const at = await line.boundingBox(), canvas = await page.locator('.sb-solid-stage').boundingBox()
        expect(at.x >= canvas.x && at.y >= canvas.y && at.x + at.width <= canvas.x + canvas.width && at.y + at.height <= canvas.y + canvas.height, JSON.stringify({ at, canvas })).toBe(true)
        for (const other of ['.slatebox-zoom-slider', '.sb-solid-switch', '.sb-solid-views', '.sb-undo-redo', '[data-canvas-chrome]', '[data-corner-dock]', '[data-corner-presence]', '[data-made-with-chip]', '[data-cookie-notice]', '[data-slate-trail]', '[data-check-bar]', '[data-question-strip]']) for (const el of await page.locator(other).all()) {
          const box = await el.isVisible() ? await el.boundingBox() : null
          if (box) expect(box.x < at.x + at.width && at.x < box.x + box.width && box.y < at.y + at.height && at.y < box.y + box.height, `${other} ${JSON.stringify({ at, box })}`).toBe(false)
        }
        // the slate is in sight, and turns: the picture changes under a drag that starts where the card used to lie
        const middle = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height * 0.44 }
        expect(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.sb-solid-host')), middle), 'the slate is under the pointer in the middle').toBe(true)
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/nothing-${kind}-${size.viewport.width}.png` })
        // only the middle is looked at, away from every control; it stands still before the drag
        const middlePicture = () => page.screenshot({ clip: { x: middle.x - 150, y: middle.y - 120, width: 300, height: 240 } })
        let before = await middlePicture()
        await expect.poll(async () => { await page.waitForTimeout(400); const now = await middlePicture(), still = Buffer.compare(before, now) === 0; before = now; return still }, { timeout: 20000, message: 'it stands still' }).toBe(true)
        await page.mouse.move(middle.x, middle.y); await page.mouse.down({ button: 'right' }); await page.mouse.move(middle.x + 90, middle.y + 40, { steps: 8 }); await page.mouse.up({ button: 'right' })
        await page.waitForTimeout(900)
        expect(Buffer.compare(before, await middlePicture()), 'it turned').not.toBe(0)
        if (kind === 'words') {
          // the first solid note, from somebody else, while we look
          await owner.evaluate(() => { window.slate.v2.addNode({ x: 640, y: 300, width: 200, height: 140, shape: 'rectangle', text: 'Solid', backgroundColor: '#336699' }) })
          await expect(line).toHaveCount(0, { timeout: 30000 })
          await expect(card).toHaveCount(0)
        } else {
          await line.getByRole('button', { name: 'Close' }).click()
          await expect(line).toHaveCount(0)
          await page.reload()
          await page.waitForFunction(() => document.querySelector('.sb-solid-stage[data-settled]'), null, { timeout: 90000 })
          await page.waitForTimeout(1500)
          await expect(line, 'closed for the visit').toHaveCount(0)
        }
      }
      expect(errors).toEqual([])
      await page.goto('about:blank')
      await context.close()
      await desk.close()
    })
  }
}
