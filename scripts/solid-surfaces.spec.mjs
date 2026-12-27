// What a note is made of, chosen by hand in the 3D card, in a browser at 1440 and 390 wide: glossy, glass, metal and glow each
// change the picture at once, Automatic brings the old one back, a slate without a surface never asks for what draws them, the
// choice is there after a reload, a shape that only shows while presenting says so beside the list, and on a phone the chosen
// note stands clear of its card.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs solid-surfaces.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own). SLATEBOX_SHOTS=<dir> saves pictures.
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Guest probes: a local app or test only.')
test.use({ launchOptions: { ...(process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : { channel: 'chromium' }), args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', ...(process.env.GL === 'metal' ? ['--use-angle=metal'] : [])] } })
test.setTimeout(300000)

const hex = (n) => randomBytes(n).toString('hex')
const n = (id, x, y, width, height, more = {}) => ({ options: { id, text: id, xPos: x, yPos: y, width, height, shape: 'rectangle', vectorPath: 'rectangle', borderWidth: 0, backgroundColor: '#7c9cc4', fontColor: '#1b1b1b', fontSize: 24, ...more }, relationships: { associations: [] } })
const NODES = () => [n('Shelf', 150, 60, 420, 90, { backgroundColor: '#fca5a5' }), n('Crate', 120, 220, 240, 150, { backgroundColor: '#3b82f6', fontColor: '#ffffff' }), n('Card', 430, 215, 200, 160, { backgroundColor: '#ffffff' })]
const SIZES = [{ viewport: { width: 1440, height: 900 } }, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]
const SURFACES = ['glossy', 'glass', 'metal', 'glow']

async function open(browser, size, nodes = NODES()) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...size }), page = await context.newPage(), errors = [], asked = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (/made of could not be loaded|WebGL.*(error|invalid)|shader/i.test(message.text()) && message.type() !== 'info') errors.push(message.text().slice(0, 300)) })
  // (a built app names the parts it asks for in the request's body only)
  page.on('request', (request) => { if (/solid-surfaces/.test(request.url() + (request.postData() ?? ''))) asked.push(request.url()) })
  await page.goto(`${ORIGIN}/new?probe=1`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.Meteor?.status?.().connected && window.Accounts, null, { timeout: 60000 })
  await page.evaluate(async (startKey) => { const { token } = await window.Meteor.callAsync('users.createAnonymous', { startKey }); await new Promise((done, fail) => window.Meteor.loginWithToken(token, (error) => (error ? fail(error) : done()))) }, hex(16))
  const shareId = hex(5), address = `${ORIGIN}/canvas/${shareId}?probe=1&view=3d`
  await page.evaluate((slate) => window.Meteor.callAsync('slates.update', { slate }), { shareId, options: { id: hex(10), name: 'Surfaces', containerStyle: { backgroundColor: '#ffffff' } }, nodes })
  const settle = async () => { await page.waitForFunction(() => document.querySelector('.sb-solid-stage[data-settled]'), null, { timeout: 90000 }); await page.waitForTimeout(1800) }
  await page.goto(address)
  await settle()
  for (const later of ['[data-agent-starters-later]', '[data-cookie-notice] button']) { const button = page.locator(later).first(); if (await button.count() && await button.isVisible()) await button.click() }
  return { page, errors, asked, reload: async () => { await page.goto(address); await settle() }, shot: (name) => SHOTS && page.screenshot({ path: `${SHOTS}/surfaces-${name}-${size.viewport.width}.png` }), end: () => context.close() }
}
const choose = async (page, id) => { await page.evaluate((one) => { window.slate.v2.clearSelection?.(); window.slate.v2.selectNodes([window.slate.v2.getNode(one)]) }, id); await page.locator('.sb-solid-form').waitFor(); await page.waitForTimeout(1200) }
/** Where a note is seen on the page: the box round its eight corners, read from the page's own 3D (nothing of the app is changed). */
const boxOf = (page, id) => page.evaluate((id) => {
  const root = document.querySelector('.sbv'), host = root.parentElement
  for (let fiber = host[Object.keys(host).find((key) => key.startsWith('__reactFiber$'))]; fiber; fiber = fiber.return) for (let hook = fiber.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
    const view = hook.memoizedState?.current?.view
    if (!view?.content) continue
    const camera = view.scene.camera, m = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements, r = root.getBoundingClientRect()
    const at = view.content.corners(new Set([id])).map(([x, y, z]) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [r.left + ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2 * r.width, r.top + (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2 * r.height] })
    const xs = at.map(([x]) => x), ys = at.map(([, y]) => y), x = Math.min(...xs), y = Math.min(...ys)
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
  }
  throw new Error('the 3D view was not found')
}, id)
/** The share of what is seen in `clip` that is more than 12 of 255 apart in two pictures. */
const apart = (page, one, two) => page.evaluate(async (both) => {
  const [a, b] = await Promise.all(both.map(async (data) => { const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode(); const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const pen = c.getContext('2d'); pen.drawImage(image, 0, 0); return pen.getImageData(0, 0, c.width, c.height).data }))
  let far = 0
  for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 12) far++
  return far / (a.length / 4)
}, [one.toString('base64'), two.toString('base64')])
/**
 * The share of two pictures that is not the same, for a note that may lie a part of a pixel elsewhere in one of them (its edges
 * and letters are drawn a little differently then): a pixel is another one only if it is more than 12 outside the darkest and
 * brightest of the nine round it in the other picture, in any color. Asked both ways; the larger share.
 */
const unlike = (page, one, two) => page.evaluate(async (both) => {
  const [a, b] = await Promise.all(both.map(async (data) => { const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode(); const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const pen = c.getContext('2d'); pen.drawImage(image, 0, 0); return pen.getImageData(0, 0, c.width, c.height) }))
  const { width, height } = a
  if (b.width !== width || b.height !== height) throw new Error('two pictures of one size are wanted')
  const outside = (of, round) => {
    let far = 0
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let i = 0; i < 3; i++) {
      let [low, high] = [255, 0]
      for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) { const seen = round.data[4 * (v * width + u) + i]; low = Math.min(low, seen); high = Math.max(high, seen) }
      const is = of.data[4 * (y * width + x) + i]
      if (is < low - 12 || is > high + 12) { far++; break }
    }
    return far / (width * height)
  }
  return Math.max(outside(a, b), outside(b, a))
}, [one.toString('base64'), two.toString('base64')])

test('what draws surfaces is heard being fetched where a note has one, so that a slate without any can be held to not asking', async ({ browser }) => {
  const { asked, errors, end } = await open(browser, SIZES[0], [...NODES(), n('Lamp', 660, 215, 160, 160, { solidForm: 'glow' })])
  expect(asked.length).toBeGreaterThan(0)
  expect(errors).toEqual([])
  await end()
})

for (const size of SIZES) {
  const at = `(${size.viewport.width})`, phone = Boolean(size.isMobile)
  test(`each surface is seen as soon as it is chosen, and Automatic brings the old picture back ${at}`, async ({ browser }) => {
    const { page, errors, asked, shot, end, reload } = await open(browser, size)
    expect(asked, 'nobody chose a surface').toEqual([])
    const surface = page.locator('.sb-solid-form select').nth(1), shape = page.locator('.sb-solid-form select').first(), card = page.locator(phone ? '.sb-solid-foot' : '.sb-solid-side-card')
    for (const id of ['Crate', 'Card']) {
      await choose(page, id)
      const clip = await boxOf(page, id), { y, height } = await card.boundingBox()
      if (phone) {
        expect(y + height).toBeLessThanOrEqual(size.viewport.height)
        expect(clip.y + clip.height, `${id} stands clear of its card`).toBeLessThanOrEqual(y + 1)
      }
      const plain = await page.screenshot({ clip }), seen = [], changed = []
      for (const word of SURFACES) {
        await surface.selectOption(word)
        await page.waitForTimeout(1500)
        // (the card may grow by a line and send the note up a little: it is looked for again)
        const now = await boxOf(page, id), shown = await page.screenshot({ clip: { ...now, width: clip.width, height: clip.height } }), much = await apart(page, plain, shown)
        console.log(id, word, at, much.toFixed(3))
        await shot(`${id}-${word}`)
        expect(much, `${word} on ${id}`).toBeGreaterThan(0.08)
        changed.push(await unlike(page, plain, shown))
        for (const [i, other] of seen.entries()) expect(await apart(page, other, shown), `${word} is not ${SURFACES[i]}`).toBeGreaterThan(0.05)
        seen.push(shown)
        await expect(page.locator('.sb-solid-form')).toContainText('Print and cutting files leave the surface out. GLB and USDZ keep it.')
        if (phone) expect(now.y + now.height).toBeLessThanOrEqual((await card.boundingBox()).y + 1)
      }
      await surface.selectOption('')
      await page.waitForTimeout(1500)
      const back = await boxOf(page, id)
      const rest = await unlike(page, plain, await page.screenshot({ clip: { ...back, width: clip.width, height: clip.height } }))
      console.log(id, 'Automatic', at, rest.toFixed(4), 'each surface by the same measure', changed.map((much) => much.toFixed(3)).join(' '))
      expect(rest, 'no surface is left').toBeLessThan(0.01)
      // (a measure that saw no surface would prove nothing)
      expect(Math.min(...changed), 'the same measure sees every surface').toBeGreaterThan(0.05)
    }
    expect(asked.length).toBeGreaterThan(0)
    // A shape that is only for presenting: said in the card's own ink, right under the lists.
    expect(await shape.locator('optgroup').evaluateAll((all) => all.map(({ label }) => label))).toEqual(['In 3D and in files', 'Only when presenting'])
    await shape.selectOption('puff')
    await expect(page.locator('.sb-solid-form [data-now]')).toHaveText('Pillow shows when you present. In 3D and in files it stays flat.')
    await shot('pillow')
    if (phone) expect((await card.boundingBox()).height).toBeLessThanOrEqual(400)
    await shape.selectOption('')
    await surface.selectOption('glass')
    await page.waitForTimeout(5000)
    await reload()
    await choose(page, 'Card')
    expect(await page.evaluate(() => window.slate.v2.getNode('Card').options.solidForm)).toBe('glass')
    await expect(surface).toHaveValue('glass')
    await shot('reloaded')
    expect(errors).toEqual([])
    await end()
  })
}
