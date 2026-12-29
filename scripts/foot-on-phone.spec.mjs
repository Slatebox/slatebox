// On a phone nothing ends under the zoom bar, Undo or the people here (web/app/imports/api/client/canvas-reserve.mjs, the one
// place that says how much of the screen is taken). At 390, 360 and 320 px, and with the phone held on its side, a fresh guest:
//   1. opens Ask Slatebox with the cookie notice still there: the zoom bar stands whole in the strip over it, or steps aside;
//   2. asks for three steps: all three are on the screen and free, with the conversation open and once it is closed;
//   3. presses Fit to screen on a slate with notes to every side: all of them are free;
//   4. touches a note that fills the screen: each of its tools at the foot can be pressed, Delete too, and those of a note with a picture;
//   5. opens a tall slate of its own to edit it: it is as large as the canvas allows, whatever stands over it;
//   6. writes a card that is too long, low on a board: the line that says so is free.
// Against a running app: cd scripts && SLATEBOX_ORIGIN=http://localhost:18840 npx playwright test foot-on-phone.spec.mjs
// SLATEBOX_SHOTS=<dir> also saves pictures.
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { boardCard, studioOn } from './start-door.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
test.setTimeout(240000)
/** Notes a fault and goes on, so that one walk names them all. */
const noted = expect.configure({ soft: true })

const SIZES = { 390: [390, 844], 360: [360, 740], 320: [320, 640], sideways: [844, 390] }
const TOOLS = '.slatebox-zoom-slider, .sb-undo-redo, [data-corner-presence]'
const STEPS = ['Plan', 'Build', 'Ship']
const panel = (page) => page.locator('aside[aria-label="Ask Slatebox"]')
const box = (page) => panel(page).getByRole('textbox', { name: 'Message Slatebox' }).or(panel(page).getByRole('combobox', { name: 'Message Slatebox' })).first()
const gotIt = (page) => page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})

/** The canvas's boxes, the tools that can be seen, and what of `boxes` lies under one or outside the canvas. */
const look = (page, find) => page.evaluate(({ TOOLS, find }) => {
  const at = (el) => { const { left, top, right, bottom } = el.getBoundingClientRect(); return { left: Math.round(left), top: Math.round(top), right: Math.round(right), bottom: Math.round(bottom) } }
  const canvas = at(document.querySelector('#slateCanvas')), css = getComputedStyle(document.documentElement)
  canvas.bottom = Math.min(canvas.bottom, innerHeight - (parseFloat(css.getPropertyValue('--sb-canvas-bottom')) || 0))
  const tools = [...document.querySelectorAll(TOOLS)].filter((el) => getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length).map((el) => ({ name: el.className || 'people', ...at(el) }))
  const things = find.texts ? window.slate.v2.nodes.allNodes.filter((node) => find.texts.includes(node.options.text)).map((node) => ({ name: node.options.text, ...at(node.svgGroup.node.querySelector('[data-node-background-path]') ?? node.svgGroup.node) }))
    : [...document.querySelectorAll(find.query)].map((el) => ({ name: find.query, ...at(el) }))
  const meets = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
  return { canvas, tools, things, under: things.flatMap((one) => tools.filter((tool) => meets(one, tool)).map((tool) => `${one.name} under ${tool.name}`)),
    out: things.filter((one) => one.left < canvas.left - 1 || one.right > canvas.right + 1 || one.top < canvas.top - 1 || one.bottom > canvas.bottom + 1).map(({ name }) => name) }
}, { TOOLS, find })
const free = async (page, find, what, count) => {
  await noted.poll(async () => { const { under, out, things } = await look(page, find); return { under, out, count: things.length } }, { message: what, timeout: 15000 }).toEqual({ under: [], out: [], count })
}

const hex = (n) => randomBytes(n).toString('hex')
const note = (text, x, y, width, height, more = {}) => ({ options: { id: hex(4), text, xPos: x, yPos: y, width, height, shape: 'rectangle', vectorPath: 'rectangle', borderWidth: 0, backgroundColor: '#7c9cc4', fontColor: '#1b1b1b', fontSize: 28, ...more }, relationships: { associations: [] } })
/** A fresh guest opens a slate of their own with these notes, to edit it. */
async function ownSlate(page, name, nodes) {
  await page.goto(`${ORIGIN}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes && window.Meteor?.userId?.(), null, { timeout: 60000 })
  await gotIt(page)
  const shareId = hex(5)
  await page.evaluate((slate) => window.Meteor.callAsync('slates.update', { slate }), { shareId, options: { id: hex(10), name, containerStyle: { backgroundColor: '#ffffff' } }, nodes })
  await page.goto(`${ORIGIN}/canvas/${shareId}`)
  await page.waitForFunction((count) => window.slate?.v2?.nodes?.allNodes?.length === count, nodes.length, { timeout: 60000 })
  const mode = page.locator('.sb-canvas-bar [data-phone-mode]').first()
  if (await mode.count() && (await mode.textContent()) === 'Edit') await mode.tap()
  await page.waitForTimeout(2000)
}

/** The note called `text` fills the screen, so its tools stand at the foot: each can be pressed at its left, its middle and its right. → their names */
async function toolsAreFree(page, text, step, shot) {
  await page.evaluate((text) => {
    const { v2 } = window.slate, node = v2.nodes.allNodes.find((one) => one.options.text === text), at = node.svgGroup.node.getBoundingClientRect()
    const area = document.querySelector('#slateCanvas').getBoundingClientRect(), a = v2.clientToWorld({ x: at.left, y: at.top }), b = v2.clientToWorld({ x: at.right, y: at.bottom })
    const high = (b.y - a.y) / 1.3, wide = (high * area.width) / area.height
    v2.canvas.viewbox((a.x + b.x - wide) / 2, (a.y + b.y - high) / 2, wide, high)
    v2.frameViewChanged?.()
  }, text)
  await page.waitForTimeout(500)
  const { canvas } = await look(page, { texts: [] }), bar = page.locator('.sb-style-bar[data-mode="phone"]')
  await page.touchscreen.tap((canvas.left + canvas.right) / 2, (canvas.top + canvas.bottom) / 2)
  await expect(bar).toBeVisible({ timeout: 10000 })
  await page.waitForTimeout(900)
  await shot(page, step)
  const tools = await bar.locator('> button').evaluateAll((buttons) => buttons.map((button) => {
    const { left, right, top, bottom, width } = button.getBoundingClientRect(), range = document.createRange()
    range.selectNodeContents(button)
    const words = range.getBoundingClientRect()
    return { name: button.textContent, width: Math.round(width), cut: Math.max(left - words.left, words.right - right) > 0.6, covered: [left + 3, (left + right) / 2, right - 3].filter((x) => !button.contains(document.elementFromPoint(x, (top + bottom) / 2))).length }
  }))
  expect(tools.length, JSON.stringify(tools)).toBeGreaterThanOrEqual(5)
  noted(tools.filter(({ covered, width, cut }) => covered || cut || width < 39), 'covered, cut, or too narrow for a finger').toEqual([])
  return tools.map(({ name }) => name)
}

for (const [name, [width, height]] of Object.entries(SIZES)) test.describe(name, () => {
  test.use({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const shot = (page, step) => (SHOTS ? page.screenshot({ path: `${SHOTS}/foot-${name}-${step}.png` }) : null)

  test('the zoom bar over the conversation, a new drawing, and Fit to screen', async ({ page }) => {
    await page.goto(`${ORIGIN}/new?empty=1`)
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
    await page.waitForFunction(() => window.slate?.v2?.getAllNodes && window.Meteor?.userId?.(), null, { timeout: 60000 })
    if (!await panel(page).waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) await page.locator('[data-conversation-toggle]').first().tap()
    await expect(box(page)).toBeVisible({ timeout: 30000 })
    await expect(page.locator('[data-cookie-notice]')).toBeVisible({ timeout: 15000 })
    await page.waitForTimeout(1500)
    const strip = await look(page, { query: '.slatebox-zoom-slider' })
    await shot(page, '1-conversation-and-cookie-notice')
    for (const tool of strip.tools) noted(tool.top >= strip.canvas.top - 1 && tool.bottom <= strip.canvas.bottom + 1, `${tool.name} stands whole in the strip: ${JSON.stringify(strip)}`).toBe(true)

    await gotIt(page)
    await box(page).fill(STEPS.join(' → ')); await box(page).press('Enter')
    await page.waitForFunction((texts) => texts.every((text) => window.slate.v2.nodes.allNodes.some((node) => node.options.text === text)), STEPS, { timeout: 60000 })
    await page.waitForTimeout(1200)
    await shot(page, '2-drawing')
    await free(page, { texts: STEPS }, 'the three steps as they are drawn', 3)
    const drawn = await look(page, { texts: STEPS }), side = [Math.min(...drawn.things.map((one) => one.left)) - drawn.canvas.left, drawn.canvas.right - Math.max(...drawn.things.map((one) => one.right))]
    noted(Math.abs(side[0] - side[1]), `they stand in the middle: ${side}`).toBeLessThanOrEqual(24)
    // (a drawing too small to read above the conversation has the screen already: keptDrawing.mjs)
    if (await panel(page).isVisible()) await panel(page).getByRole('button', { name: /^Close/ }).first().tap()
    await page.waitForTimeout(1200)
    await shot(page, '3-drawing-conversation-closed')
    await free(page, { texts: STEPS }, 'the three steps, the conversation closed', 3)

    // notes in every corner of a large slate, then Fit
    await page.evaluate((texts) => {
      const at = [[0, 0], [700, 900], [0, 900]], { nodes } = window.slate.v2
      nodes.moveNodes({ nodes: texts.map((text, i) => ({ id: nodes.allNodes.find((one) => one.options.text === text).options.id, x: at[i][0], y: at[i][1] })), dur: 0 })
    }, STEPS)
    await page.waitForTimeout(300)
    const fit = page.locator('.slatebox-zoom-slider').getByRole('button', { name: 'Fit to screen' })
    await fit.tap()
    await page.waitForTimeout(800)
    await shot(page, '4-fit')
    await free(page, { texts: STEPS }, 'after Fit to screen', 3)

    await toolsAreFree(page, STEPS[1], '6-tools-of-a-large-note', shot)
  })

  test('a tall slate that is edited opens as large as ever', async ({ page }) => {
    const names = ['Plan the week', 'Order the parts', 'Fit the pump', 'Call the client']
    await ownSlate(page, 'Tall', names.map((text, i) => note(text, 100, 100 + i * 430, 700, 110)))
    await shot(page, '7-tall-slate-opened')
    const got = await page.evaluate(() => {
      const { v2 } = window.slate, all = v2.nodes.allNodes.map((node) => node.options), area = document.querySelector('#slateCanvas').getBoundingClientRect()
      const wide = Math.max(...all.map((o) => o.x + o.width)) - Math.min(...all.map((o) => o.x)), high = Math.max(...all.map((o) => o.y + o.height)) - Math.min(...all.map((o) => o.y))
      return { wide, high, zoom: v2.getZoom(), whole: Math.min(area.width / (wide + 100), area.height / (high + 100), 1) }
    })
    expect(got.zoom, JSON.stringify(got)).toBeGreaterThanOrEqual(got.whole * 0.99)
  })

  test('a note with a picture has one tool more', async ({ page }) => {
    await page.route('**/files/foot.svg', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#246b45"/></svg>' }))
    await ownSlate(page, 'Picture', [note('The pump room', 100, 100, 420, 420, { image: '/files/foot.svg' })])
    const tools = await toolsAreFree(page, 'The pump room', '8-tools-of-a-picture', shot)
    if (await studioOn(page)) expect(tools).toContain('Replace')
  })

  test('the line under a card that is too long', async ({ page }) => {
    await page.goto(`${ORIGIN}/new`)
    const studio = await studioOn(page)
    await gotIt(page)
    await (await boardCard(page, 'week', studio)).tap()
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]{10}$/, { timeout: 90000 })
    await page.waitForFunction(() => document.querySelectorAll('[data-add-card]').length > 0, null, { timeout: 90000 })
    await gotIt(page)
    await page.waitForTimeout(1500)
    const id = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('[data-add-card]')], button = buttons[buttons.length - 1], { v2 } = window.slate
      const canvas = document.querySelector('#slateCanvas').getBoundingClientRect(), { top } = button.querySelector('rect').getBoundingClientRect()
      v2.panBy({ x: 0, y: v2.clientToWorld({ x: 0, y: top }).y - v2.clientToWorld({ x: 0, y: canvas.bottom - 70 }).y })
      return button.getAttribute('data-add-card')
    })
    const spot = await page.locator(`[data-add-card="${id}"] rect`).boundingBox()
    await page.touchscreen.tap(spot.x + spot.width / 2, spot.y + spot.height / 2)
    await expect(page.locator('.sb-new-card')).toBeFocused({ timeout: 10000 })
    await page.keyboard.type('Call the landlord about the heating in the back room before the first cold days of the year')
    await expect(page.locator('.sb-new-card-say')).toHaveText(/of 80 characters/)
    await page.waitForTimeout(500)
    await shot(page, '5-too-long')
    await free(page, { query: '.sb-new-card-say' }, 'the line', 1)
  })
})
