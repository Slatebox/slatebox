// The guest save card on a phone is small (phone-save-card, 2026-12-17: r31/r32 walks measured the old card at 312x305 on a
// 390x844 phone, 29% of the screen, over the canvas the guest had just made). At 360x780 and 390x844, each a fresh guest:
//   - two notes added with + Add bring the card (the edit rule), never while a note is in hand (its bar up);
//   - the card is at most 12% of the screen's height, above the bar under the canvas and clear of the zoom column;
//   - the canvas under it still pans with a finger, and its middle is canvas, not card;
//   - every control on it is a finger's size (44px), the X last in focus order;
//   - a tap on a note puts the card aside; putting the note down brings it back;
//   - a swipe down puts it away into the small Save button; a share tried brings it back (the next save moment);
//   - the funnel counts are the ones the wide card sends (growth.prompt shown, growth.saveCard shown/outcome);
// and, in a narrow window without touch (where Google opens a popup): Continue with Google with the popup blocked says
// so, and counts clicked google, outcome google and method google-failed, as before.
//
// Against a running app (fresh contexts, every guest deleted after; spec-cleanup.mjs):
//   cd scripts && SLATEBOX_ORIGIN=http://localhost:3000 npx playwright test save-card-phone.spec.mjs
// The blocked-popup test needs Google sign-in set up on that app (any client id: the popup never opens).
// SLATEBOX_SHOTS=<dir> also saves pictures.
import { devices, expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(240000)

const SIZES = [[360, 780], [390, 844]]
const MAX_SHARE = 0.12
const card = page => page.locator('[data-guest-save-nudge]')
const canvasSvg = page => page.locator('#slateCanvas svg[viewBox]').first()
const gotIt = async (page) => {
  await page.locator('[data-cookie-notice] button').click({ timeout: 2500 }).catch(() => {})
  for (const name of ['Got it', 'OK']) await page.getByRole('button', { name, exact: true }).click({ timeout: 1500 }).catch(() => {})
}
// growth.* calls the page makes (the funnel), recorded in the page
const recordFunnel = page => page.evaluate(() => {
  window.__funnel = []
  const call = window.Meteor.callAsync.bind(window.Meteor)
  window.Meteor.callAsync = (name, ...args) => {
    if (/^growth\./.test(name)) window.__funnel.push([name, args[0]])
    return call(name, ...args)
  }
})
const funnel = page => page.evaluate(() => window.__funnel.map(([name, a]) => name === 'growth.prompt'
  ? `prompt ${a.moment} ${a.stage}${a.offer ? ` ${a.offer}` : ''}` : `saveCard ${a.step} ${a.kind}`))

async function newGuestSlate(page) {
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => window.Meteor?.userId?.() && window.slate?.v2, null, { timeout: 90000 })
  expect(await page.evaluate(() => window.Meteor.user()?.isAnonymous)).toBe(true)
  await gotIt(page)
  await recordFunnel(page)
}

/** A point on empty canvas (no note, no chrome) in the canvas's middle band. */
const emptyCanvasPoint = page => page.evaluate(() => {
  const area = document.querySelector('#slateCanvas').getBoundingClientRect()
  for (let fy = 0.3; fy < 0.7; fy += 0.04) for (let fx = 0.15; fx < 0.85; fx += 0.07) {
    const x = area.left + area.width * fx; const y = area.top + area.height * fy
    const hit = document.elementFromPoint(x, y)
    if (hit && hit.closest('#slateCanvas') && hit.tagName.toLowerCase() === 'svg') return { x, y }
  }
  return null
})

for (const [width, height] of SIZES) {
  test(`${width}x${height} phone: a small card that leaves the canvas usable, steps aside, swipes away and comes back`, async ({ browser }) => {
    const { defaultBrowserType, ...iphone } = devices['iPhone 13']
    const context = await browser.newContext({ ...iphone, viewport: { width, height } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    const cdp = await context.newCDPSession(page)
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x: Math.round(x), y: Math.round(y), id })) })
    const drag = async ([x, y], [dx, dy], steps = 10) => {
      await touch('touchStart', [[x, y]])
      for (let i = 1; i <= steps; i++) await touch('touchMove', [[x + dx * i / steps, y + dy * i / steps]])
      await touch('touchEnd', [])
    }
    const shot = name => (SHOTS ? page.screenshot({ path: `${SHOTS}/save-card-${width}-${name}.png` }) : null)

    await newGuestSlate(page)
    const bar = page.locator('.sb-canvas-bar')
    await expect(bar.locator('.sb-add')).toBeVisible({ timeout: 30000 })
    // changes count once the slate has settled (guest-save.mjs EDIT_SETTLE_MS)
    await page.waitForTimeout(3500)
    const count = () => page.evaluate(() => window.slate.v2.nodes.allNodes.length)
    for (let i = 0; i < 2; i++) {
      const before = await count()
      await bar.locator('.sb-add').tap()
      await page.locator('#sb-add-sheet').getByRole('button', { name: 'Note', exact: true }).tap()
      await expect.poll(count, { timeout: 15000 }).toBe(before + 1)
      await page.waitForTimeout(300)
    }
    // a new note may be in hand (its bar up): no card over it until it is put down
    if (await page.locator('.sb-style-anchor').count()) {
      await page.waitForTimeout(2500)
      await expect(card(page), 'never shown while a note is in hand').toHaveCount(0)
      const spot = await emptyCanvasPoint(page)
      expect(spot, 'empty canvas to tap').not.toBeNull()
      await page.touchscreen.tap(spot.x, spot.y)
    }
    await expect(card(page)).toBeVisible({ timeout: 20000 })
    await expect(card(page)).toHaveAttribute('data-guest-save-reason', 'edit')
    await expect(card(page)).toHaveAttribute('data-guest-save-armed', '', { timeout: 3000 })
    await page.waitForTimeout(400)
    await shot('card')

    // Size and place.
    const geo = await page.evaluate(() => {
      const box = (el) => { const r = el?.getBoundingClientRect(); return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null }
      return {
        card: box(document.querySelector('[data-guest-save-nudge]')),
        bar: box(document.querySelector('.sb-canvas-bar')),
        zoom: box(document.querySelector('.slatebox-zoom-slider')),
        canvas: box(document.querySelector('#slateCanvas')),
        vw: innerWidth, vh: innerHeight,
      }
    })
    const areaPct = Math.round(1000 * geo.card.width * geo.card.height / (geo.vw * geo.vh)) / 10
    console.log(`${width}x${height} card ${Math.round(geo.card.width)}x${Math.round(geo.card.height)} at ${Math.round(geo.card.left)},${Math.round(geo.card.top)}: ${areaPct}% of the screen, ${Math.round(100 * geo.card.height / geo.vh)}% of its height`)
    expect(geo.card.height, 'at most 12% of the screen\'s height').toBeLessThanOrEqual(geo.vh * MAX_SHARE)
    expect(areaPct, 'a small share of the screen').toBeLessThan(10)
    expect(geo.card.bottom, 'above the bar under the canvas').toBeLessThanOrEqual(geo.bar.top)
    if (geo.zoom && geo.zoom.width > 0 && geo.zoom.top < geo.card.bottom) expect(geo.card.right, 'clear of the zoom column').toBeLessThanOrEqual(geo.zoom.left)
    expect(geo.card.left).toBeGreaterThanOrEqual(0)
    expect(geo.card.right).toBeLessThanOrEqual(geo.vw)

    // One short line, the save, More ways, the X: each a finger's size, the X last in focus order.
    const parts = await card(page).evaluate(el => ({
      line: el.querySelector('[data-guest-save-line]')?.getBoundingClientRect().height ?? 0,
      controls: [...el.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => {
        const r = b.getBoundingClientRect()
        return { name: b.getAttribute('aria-label') || b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) }
      }),
    }))
    expect(parts.line, 'one line').toBeLessThanOrEqual(26)
    expect(parts.controls.length).toBeGreaterThanOrEqual(2)
    for (const c of parts.controls) expect(Math.min(c.w, c.h), `${c.name} ${c.w}x${c.h}`).toBeGreaterThanOrEqual(44)
    expect(parts.controls.at(-1).name, 'the X is last in focus order').toBe('Not now')
    await expect(card(page).getByRole('button', { name: 'Not now' })).toBeVisible()
    await expect(page.getByRole('region', { name: /^Keep / })).toBeVisible()

    // The canvas under it: its middle is canvas, and a finger pans it while the card is up.
    const mid = await page.evaluate(({ c }) => {
      const x = c.left + c.width / 2; const y = c.top + c.height / 2
      return Boolean(document.elementFromPoint(x, y)?.closest('#slateCanvas'))
    }, { c: geo.canvas })
    expect(mid, 'the canvas\'s middle is canvas').toBe(true)
    const start = await emptyCanvasPoint(page)
    expect(start).not.toBeNull()
    const before = await canvasSvg(page).getAttribute('viewBox')
    await drag([start.x, start.y], [-60, -80])
    await page.waitForTimeout(600)
    expect(await canvasSvg(page).getAttribute('viewBox'), 'a finger pans the canvas while the card is up').not.toBe(before)
    await expect(card(page)).toBeVisible()

    // A note in hand: the card steps aside; put down, it comes back.
    const note = await page.evaluate(() => {
      const area = document.querySelector('#slateCanvas').getBoundingClientRect()
      const cardBox = document.querySelector('[data-guest-save-nudge]').getBoundingClientRect()
      for (const n of window.slate.v2.nodes.allNodes) {
        const r = n.svgGroup.node.getBoundingClientRect()
        const x = r.x + r.width / 2; const y = r.y + r.height / 2
        if (r.width > 0 && y > area.top + 20 && y < cardBox.top - 20 && x > area.left && x < area.right) return { x, y }
      }
      return null
    })
    if (note) {
      await page.touchscreen.tap(note.x, note.y)
      await expect(page.locator('.sb-style-anchor')).toHaveCount(1, { timeout: 5000 })
      await expect(card(page), 'aside while a note is in hand').toHaveCount(0, { timeout: 3000 })
      await shot('note-in-hand')
      const spot = await emptyCanvasPoint(page)
      await page.touchscreen.tap(spot.x, spot.y)
      await expect(page.locator('.sb-style-anchor')).toHaveCount(0, { timeout: 5000 })
      await expect(card(page), 'back once the note is put down').toBeVisible({ timeout: 5000 })
      await expect(card(page)).toHaveAttribute('data-guest-save-armed', '', { timeout: 3000 })
    }

    // A swipe down puts it away into the small Save button.
    const at = await card(page).boundingBox()
    await drag([at.x + at.width * 0.35, at.y + 14], [4, 90])
    await expect(card(page)).toHaveCount(0, { timeout: 5000 })
    await expect(page.locator('[data-guest-save-pill]')).toBeVisible()
    const pill = await page.locator('[data-guest-save-pill]').boundingBox()
    expect(pill.height).toBeLessThanOrEqual(48)

    // The next save moment (a share tried): it comes back.
    await page.getByRole('button', { name: 'Share', exact: true }).first().tap()
    await expect(page.locator('.MuiDialog-root, [role="dialog"]').first()).toBeVisible({ timeout: 15000 })
    await page.keyboard.press('Escape')
    await expect(page.locator('.MuiDialog-root')).toHaveCount(0, { timeout: 10000 })
    await expect(card(page), 'back at the next save moment').toBeVisible({ timeout: 15000 })
    await expect(card(page)).toHaveAttribute('data-guest-save-reason', 'share')
    await shot('back')
    // the X puts it away too
    await expect(card(page)).toHaveAttribute('data-guest-save-armed', '', { timeout: 3000 })
    await card(page).getByRole('button', { name: 'Not now' }).tap()
    await expect(card(page)).toHaveCount(0)

    // The funnel: the same counts the wide card sends.
    const sent = await funnel(page)
    console.log(`${width}x${height} funnel: ${sent.join(' | ')}`)
    expect(sent).toContain('prompt save-after-edit shown')
    expect(sent.some(s => /^saveCard shown edit-phone-lt(30s|2m)$/.test(s)), 'shown, on a phone').toBe(true)
    expect(sent).toContain('saveCard outcome edit-later-phone')
    expect(sent).toContain('prompt save-after-share shown')
    expect(sent.some(s => /^saveCard shown share-phone-/.test(s))).toBe(true)
    expect(sent).toContain('saveCard outcome share-later-phone')
    expect(errors).toEqual([])
    await context.close()
  })

  test(`${width}x${height} narrow window: Continue with Google with the popup blocked says so and is counted`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await newGuestSlate(page)
    const shareId = page.url().split('/canvas/')[1].split(/[?#]/)[0]
    await page.waitForTimeout(3500)
    // the guest's own changes, as the canvas says them (Canvas.jsx markGuestEdit)
    await page.evaluate(async (id) => {
      const fire = () => window.dispatchEvent(new CustomEvent('slatebox:guest-edit', { detail: { shareId: id, at: Date.now() } }))
      fire(); await new Promise(r => setTimeout(r, 2600)); fire()
    }, shareId)
    await expect(card(page)).toBeVisible({ timeout: 15000 })
    await expect(card(page)).toHaveAttribute('data-guest-save-armed', '', { timeout: 3000 })
    const geo = await card(page).boundingBox()
    expect(geo.height).toBeLessThanOrEqual(height * MAX_SHARE)
    const google = card(page).locator('[data-guest-save-google]')
    await expect(google, 'Google sign-in is set up on this app').toHaveCount(1)
    // the browser blocks the popup (Meteor's OAuth.showPopup throws)
    await page.evaluate(() => { window.open = () => null })
    await google.click()
    const message = page.getByText('Your browser blocked the Google window. Allow pop-ups for this site, or try again.')
    await expect(message).toBeVisible({ timeout: 10000 })
    // the message is readable: the card does not lie over it
    const box = await message.boundingBox()
    const covered = await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('[data-guest-save-nudge]')), { x: box.x + box.width / 2, y: box.y + box.height / 2 })
    expect(covered, 'the message is not under the card').toBe(false)
    expect(await page.evaluate(() => sessionStorage.getItem('slatebox:guest-save-nudge:pending')), 'no save under way').toBeNull()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/save-card-${width}-blocked.png` })
    const sent = await funnel(page)
    console.log(`${width}x${height} blocked funnel: ${sent.join(' | ')}`)
    expect(sent).toContain('prompt save-after-edit clicked google')
    expect(sent).toContain('saveCard outcome edit-google-phone')
    expect(sent).toContain('saveCard method google-failed-phone')
    expect(errors).toEqual([])
    await context.close()
  })
}
