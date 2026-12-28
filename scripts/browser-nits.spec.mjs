// Two things only one browser drew wrong (seen 2026-12-19), each looked at in Chromium, Firefox and WebKit, 1280 and 390 px:
//   - Firefox: the zoom slider's handle was a gray circle 40px across, taller than the pill it sits in (main.css gave
//     Firefox's handle a size and no color of its own);
//   - Safari: in Ask Slatebox, "Browse" ran over the third picture of "Add to this slate" and past the panel's edge (the
//     button gave up its width before the pictures did). Restated (chat that flows, 2026-12-26): the three pictures stand in the tray
//     under the message box (AskTools.jsx), with Browse all over them, right of the group's name.
// A guest's new slate, removed at the end. On a local app or TEST only.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:4751 npx playwright test browser-nits.spec.mjs
//   (npx playwright install chromium firefox webkit, once; SLATEBOX_SHOTS=<folder> keeps the pictures)
// Heavy (browsers): run through scripts/heavy-lock.sh where agents share a machine.
import { chromium, expect, firefox, test, webkit } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable guests: a local app or test only.')
test.setTimeout(180000)

/** How tall the slider's handle is drawn: the longest run of its own color down any column of a picture of the pill. */
const handleIn = (page, png) => page.evaluate(async (data) => {
  const image = new Image()
  image.src = `data:image/png;base64,${data}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  const px = context.getImageData(0, 0, image.width, image.height).data
  const near = (i, [r, g, b]) => Math.abs(px[i] - r) + Math.abs(px[i + 1] - g) + Math.abs(px[i + 2] - b) < 24
  // the longest run of a color down one column
  const tallest = (color) => {
    let most = 0
    for (let x = 0; x < image.width; x += 1) {
      let run = 0
      for (let y = 0; y < image.height; y += 1) { run = near((y * image.width + x) * 4, color) ? run + 1 : 0; most = Math.max(most, run) }
    }
    return most
  }
  // the app's amber, and the grays a browser gives a handle nobody colored (Firefox's own)
  return { amber: tallest([247, 192, 115]), gray: Math.max(tallest([233, 233, 237]), tallest([240, 240, 240]), tallest([143, 143, 157])) }
}, png.toString('base64'))

for (const [name, type] of Object.entries({ chromium, firefox, webkit })) {
  for (const width of [1280, 390]) {
    test(`${name} ${width}px: the zoom slider's handle fits its pill, and Browse stays clear of the pictures`, async () => {
      const browser = await type.launch()
      const page = await (await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 860 } })).newPage()
      try {
        await page.goto(`${ORIGIN}/new?empty=1&probe=1`)
        await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
        const pill = page.locator('#slateCanvas .slatebox-zoom-slider')
        await expect(pill).toBeVisible({ timeout: 60000 })

        const slider = pill.locator('input[type=range]')
        if (width === 390) await expect(slider, 'a phone pinches: no slider').toHaveCount(0)
        else {
          await expect(slider).toBeVisible()
          const box = await slider.boundingBox()
          // with room round it: a handle taller than the pill is seen whole
          const around = { x: box.x, y: box.y + box.height / 2 - 24, width: box.width, height: 48 }
          const { amber, gray } = await handleIn(page, await page.screenshot({ clip: around, scale: 'css' }))
          expect(amber, 'the handle, in px').toBeGreaterThanOrEqual(9)
          expect(amber, 'the handle, in px').toBeLessThanOrEqual(14)
          expect(gray, 'no handle of the browser\'s own').toBeLessThan(10)
          // and it still zooms
          await slider.focus()
          await page.keyboard.press('ArrowRight')
          await expect(pill.locator('.slatebox-zoom-label')).not.toHaveText('100%')
        }

        // (in the tray, once the slate holds something: Tools opens it)
        await page.waitForFunction(() => window.slate?.v2?.addNode, null, { timeout: 60000 })
        await page.evaluate(() => { window.slate.v2.addNode({ x: 40, y: 40, width: 160, height: 80, text: 'Plan the launch' }) })
        const strip = page.getByRole('group', { name: 'Add to this slate' })
        const tools = page.locator('[data-ask-tools]')
        if (!await tools.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) await page.locator('[data-conversation-toggle]').first().click()
        await expect(tools).toBeVisible({ timeout: 30000 })
        if (await tools.getAttribute('aria-expanded') !== 'true') await tools.click()
        await expect(strip).toBeVisible({ timeout: 30000 })
        await page.waitForTimeout(600)
        const placed = await strip.evaluate((group) => {
          const browse = [...group.querySelectorAll('button')].find((one) => one.textContent.startsWith('Browse'))
          const words = document.createRange()
          words.selectNodeContents(browse)
          const [text, all] = [words.getBoundingClientRect(), group.getBoundingClientRect()]
          const pictures = [...group.querySelectorAll('img')].map((one) => one.parentElement.getBoundingClientRect())
          return { pictures: pictures.length, gap: Math.min(...pictures.map((one) => one.top)) - text.bottom, over: text.right - all.right, smallest: Math.min(...pictures.map((one) => one.width)) }
        })
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/nits-${name}-${width}.png` })
        expect(placed.pictures).toBe(3)
        expect(placed.gap, 'Browse all, over the pictures, in px').toBeGreaterThanOrEqual(3)
        expect(placed.over, 'Browse, past the strip, in px').toBeLessThanOrEqual(0.5)
        expect(placed.smallest, 'a finger\'s width').toBeGreaterThanOrEqual(43.5)
      } finally {
        await page.evaluate(() => window.Meteor?.callAsync('users.delete')).catch(() => null)
        await browser.close()
      }
    })
  }
}
