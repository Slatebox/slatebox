// Swap and Before / After in a browser, with the ice pop of a finished design: the panel in all its states, the page showing each
// choice, one Undo, the words in Ask Slatebox; a phone, dark, 320 wide and large text; the keyboard. Against a running app whose
// design switch is on (SLATEBOX_DESIGN=1):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test swap.spec.mjs       (SLATEBOX_SHOTS=<folder>: pictures)
// No model is called: the three are drawn by a stand-in here. What a guest is told is the server's own answer.
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { cone, crop, tub } from './fixtures/pops.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
const desk = { viewport: { width: 1440, height: 900 } }
const phone = (width = 390) => ({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(240000)
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/swap-${name}.png` }) } }

const placeOf = (page, id) => page.evaluate((one) => { const { v2 } = window.slate, o = v2.getNode(one).options, x = o.x ?? o.xPos, y = o.y ?? o.yPos, a = v2.worldToClient({ x, y }), b = v2.worldToClient({ x: x + o.width, y: y + o.height }); return { left: a.x, top: a.y, right: b.x, bottom: b.y } }, id)
const drawings = (page) => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => o).filter((o) => o.artwork && o.svgContent && !/^preview-/.test(o.id)).map((o) => ({ id: o.id, svg: o.svgContent, x: o.x })).sort((a, b) => a.x - b.x))
/** Whether the page shows something else in the old one's place. */
const inPlace = (page) => page.evaluate(() => document.querySelectorAll('[data-in-place]').length)
const hidden = (page, id) => page.evaluate((one) => window.slate.v2.nodes.one(one).svgGroup.node.style.opacity === '0', id)

async function opened(browser, view, { dark = false, stand = true, big = false } = {}) {
  const context = await browser.newContext({ ...view, colorScheme: dark ? 'dark' : 'light' }), page = await context.newPage(), errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript((mode) => window.localStorage.setItem('mui-mode', mode), dark ? 'dark' : 'light')
  await page.goto(`${ORIGIN}/new?make=post`)
  test.skip(!(await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: 60000 }).then(() => page.evaluate(() => window.Meteor.settings.public.design?.on === true))), 'designs are off here')
  const card = page.locator('[data-make-starter="pistachio-bar"]')
  // (our drawn ones are offered while nothing is said yet)
  await expect(page.locator('textarea[data-first-text]')).toBeVisible({ timeout: 60000 })
  await expect(card).toBeEnabled({ timeout: 30000 })
  await card.click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes?.().some((n) => n.options.artwork && n.options.svgContent), null, { timeout: 90000 })
  await page.waitForTimeout(1500)
  if (stand) await page.evaluate((three) => {
    const real = window.Meteor.callAsync.bind(window.Meteor)
    window.standIn = { asked: [], stopped: 0, hold: false, here: 0, answer: null }
    window.Meteor.callAsync = async (method, ...args) => {
      const now = window.standIn
      if (method === 'designSwap.start') { now.asked.push(args[2]); now.here = 0; return { id: 'AAAAAAAAAAAAAAAAA', free: true } }
      if (method === 'designSwap.stop') { now.stopped += 1; return true }
      if (method === 'designDrawings.keep') return true
      if (method !== 'designSwap.progress') return real(method, ...args)
      if (now.answer) return now.answer
      const seen = args[1]
      if (now.hold || seen >= now.here) return { state: 'drawing', here: seen, made: [], close: 0, reason: null }
      return { state: now.here >= 3 ? 'done' : 'drawing', here: now.here, made: three.slice(seen, now.here), close: 0, reason: null }
    }
  }, [cone, tub, crop].map((art, i) => ({ ...art, candidateId: `c${i + 1}`, width: 400, height: 300 })))
  if (big) await page.addStyleTag({ content: '.sb-swap, .sb-swap * { font-size: 26px !important }' })
  // the ice cream bar on the first page, not the ground that lies behind it
  const pop = (await drawings(page)).filter(({ svg }) => /<title>[^<]*ice cream bar/i.test(svg))[0]
  expect(pop, 'the bar is there').toBeTruthy()
  return { context, page, errors, pop }
}
const come = (page, here) => page.evaluate((n) => { window.standIn.here = n }, here)
const select = (page, id) => page.evaluate((one) => { const v2 = window.slate.v2; v2.selectNodes([v2.getNode(one)]) }, id)
async function openSwap(page, id) {
  await select(page, id)
  const bar = page.locator('[data-thing-bar="drawing"]')
  await expect(bar).toBeVisible({ timeout: 30000 })
  await bar.getByRole('button', { name: /^Swap/ }).click()
  await expect(page.locator('[data-swap-panel]')).toBeVisible({ timeout: 30000 })
}
const panel = (page) => page.locator('[data-swap-panel]')
/** Everything of the panel is on the screen from side to side, and nothing in it is wider than it. */
const fits = (page) => page.evaluate(() => { const el = document.querySelector('[data-swap-panel]'), r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth })

for (const dark of [false, true]) test(`Swap opens choices beside what is there, 1440${dark ? ', dark' : ''}`, async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, desk, { dark }), name = dark ? 'dark-1440' : '1440'
  await openSwap(page, pop.id)
  expect(await page.evaluate(() => window.standIn.asked), 'a press starts nothing').toEqual([])
  await expect(page.locator('[data-swap-choice]').first()).toBeVisible({ timeout: 30000 })
  await shot(page, `01-open-${name}`)
  await page.locator('[data-swap-choice]').first().click()
  await expect.poll(() => inPlace(page)).toBe(1)
  expect(await hidden(page, pop.id)).toBe(true)
  const [now, next] = [await page.locator('[data-swap-side="now"]').boundingBox(), await page.locator('[data-swap-side="new"]').boundingBox()]
  expect(Math.abs(now.width - next.width) < 1 && now.width >= 190 && Math.abs(now.y - next.y) < 1).toBe(true)
  await page.waitForTimeout(400)
  const [seen, box, tools] = [await placeOf(page, pop.id), await panel(page).boundingBox(), await page.locator('.slatebox-zoom-slider').boundingBox()]
  expect(seen.left >= 0 && (seen.right <= box.x || seen.left >= box.x + box.width), `the whole drawing beside the panel: ${JSON.stringify([seen, box])}`).toBe(true)
  expect(box.y + box.height <= tools.y || box.x + box.width <= tools.x || box.x >= tools.x + tools.width, `and nothing over the panel: ${JSON.stringify([box, tools])}`).toBe(true)
  await shot(page, `02-ours-${name}`)
  await page.locator('[data-swap-side="now"]').click()
  await expect.poll(() => inPlace(page)).toBe(0)
  expect(await hidden(page, pop.id)).toBe(false)
  await shot(page, `03-look-back-${name}`)
  await page.locator('[data-swap-words]').fill('a double scoop cone')
  await page.locator('[data-swap-draw]').click()
  await expect(page.locator('[data-swap-wait]')).toContainText('Drawing “a double scoop cone”')
  await expect(page.locator('[data-swap-wait]')).toContainText('about a minute')
  await shot(page, `04-drawing-${name}`)
  await come(page, 1)
  await expect(page.locator('[data-swap-wait]')).toContainText('1 of 3 is here')
  await expect.poll(() => inPlace(page)).toBe(1)
  await shot(page, `05-first-${name}`)
  await come(page, 3)
  await expect(page.locator('[data-swap-wait]')).toHaveCount(0)
  await shot(page, `06-three-${name}`)
  expect((await drawings(page)).find(({ id }) => id === pop.id).svg, 'nothing on the slate moved yet').toBe(pop.svg)
  await page.locator('[data-swap-use]').click()
  await expect(page.locator('[data-swap-title]')).toHaveText(/^The pistachio.* is a double scoop cone now\.$/)
  await expect.poll(async () => (await drawings(page)).find(({ id }) => id === pop.id).svg).not.toBe(pop.svg)
  expect(await inPlace(page)).toBe(0)
  await shot(page, `07-done-${name}`)
  await page.locator('[data-swap-done]').click()
  await expect(panel(page)).toHaveCount(0)
  if (!(await page.locator('[data-conversation-history]').isVisible())) await page.locator('[data-conversation-toggle]').first().click()
  await expect(page.locator('[data-conversation-history]')).toContainText('is a double scoop cone now.')
  await expect(page.locator('[data-conversation-history]')).not.toContainText('draw it again')
  await shot(page, `08-said-${name}`)
  await page.evaluate(() => window.slate.v2.undo())
  await expect.poll(async () => (await drawings(page)).find(({ id }) => id === pop.id).svg, 'one Undo').toBe(pop.svg)
  expect(errors).toEqual([])
  await context.close()
})

test('Cancel, near copies only, and Keep the old one leave the slate as it was', async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, desk), before = await page.evaluate(() => JSON.stringify(window.slate.v2.getAllNodes().map((n) => n.options)))
  await openSwap(page, pop.id)
  await page.locator('[data-swap-draw]').click()
  await expect(page.locator('[data-swap-wait]')).toContainText('other ideas for the pistachio')
  // the slate can be moved under it meanwhile
  await page.mouse.move(80, 500)
  for (let i = 0; i < 6; i += 1) { await page.mouse.wheel(0, 12); await page.waitForTimeout(60) }
  await page.waitForTimeout(700)
  await expect(page.locator('[data-swap-wait]')).toBeVisible()
  expect(await page.evaluate(() => window.standIn.stopped)).toBe(0)
  await page.locator('[data-swap-cancel]').click()
  await expect(page.locator('[data-swap-problem]')).toContainText('Nothing changed, and it did not count.')
  expect(await page.evaluate(() => window.standIn.stopped)).toBe(1)
  await shot(page, '09-canceled-1440')
  await page.evaluate(() => { window.standIn.answer = { state: 'none', here: 0, made: [], close: 6, reason: 'close' } })
  await page.locator('[data-swap-words]').fill('the same but bigger')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-swap-problem]')).toContainText('looked almost like the one you have')
  await shot(page, '10-too-close-1440')
  await page.locator('[data-swap-choice]').first().click()
  await expect.poll(() => inPlace(page)).toBe(1)
  await page.locator('[data-swap-keep-old]').click()
  await expect(panel(page)).toHaveCount(0)
  expect(await inPlace(page)).toBe(0)
  expect(await page.evaluate(() => JSON.stringify(window.slate.v2.getAllNodes().map((n) => n.options)))).toBe(before)
  expect(errors).toEqual([])
  await context.close()
})

test('a guest is told before anything is drawn, and ours stay', async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, desk, { stand: false })
  await openSwap(page, pop.id)
  await page.locator('[data-swap-words]').fill('a double scoop cone')
  await page.locator('[data-swap-draw]').click()
  await expect(page.locator('[data-swap-problem]')).toBeVisible({ timeout: 30000 })
  await expect(page.locator('[data-swap-choice]').first()).toBeVisible()
  await shot(page, '11-guest-1440')
  expect(errors).toEqual([])
  await context.close()
})

test('the whole of it with the keyboard', async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, desk)
  await select(page, pop.id)
  const button = page.locator('[data-thing-swap]')
  await expect(button).toBeVisible({ timeout: 30000 })
  await button.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-swap-choice]').first()).toBeVisible({ timeout: 30000 })
  expect(await page.evaluate(() => Boolean(document.activeElement.closest('#sb-pop-swap'))), 'the keyboard is in it').toBe(true)
  await page.locator('[data-swap-choice]').first().focus()
  await page.keyboard.press('Enter')
  await page.locator('[data-swap-side="new"]').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('[data-swap-side="now"]')).toBeFocused()
  await expect(page.locator('[data-swap-side="now"]')).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('ArrowRight')
  await page.locator('[data-swap-use]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-swap-done]')).toBeFocused()
  await page.locator('[data-swap-undo]').click()
  await expect.poll(async () => (await drawings(page)).find(({ id }) => id === pop.id).svg).toBe(pop.svg)
  // taken back, the panel goes, and the drawing is still the one selected, with the keyboard at its Swap
  await expect(panel(page)).toHaveCount(0)
  await expect(button).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-swap-side="now"]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(button).toBeFocused()
  expect(errors).toEqual([])
  await context.close()
})

for (const [name, view, how] of [['390', phone(), {}], ['320', phone(320), {}], ['390-dark', phone(), { dark: true }], ['390-large', phone(), { big: true }]]) test(`a phone, ${name}: a sheet, and the drawing in sight above it`, async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, view, how)
  const edit = page.getByRole('button', { name: 'Edit', exact: true })
  if (await edit.isVisible().catch(() => false)) await edit.click()
  await openSwap(page, pop.id)
  await expect(page.locator('[data-swap-choice]').first()).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(900)
  expect(await fits(page)).toBe(true)
  await shot(page, `20-open-${name}`)
  await page.locator('[data-swap-choice]').first().click()
  await expect.poll(() => inPlace(page)).toBe(1)
  const seen = await page.evaluate(() => { const top = document.querySelector('.sb-sheet').getBoundingClientRect().top, art = document.querySelector('[data-in-place]').getBoundingClientRect(); return Math.min(art.bottom, top) - Math.max(art.top, 0) })
  expect(seen, 'what is chosen is seen above the sheet').toBeGreaterThan(80)
  await shot(page, `21-choice-${name}`)
  await page.locator('[data-swap-words]').fill('a double scoop cone')
  await page.locator('[data-swap-draw]').click()
  await expect(page.locator('[data-swap-wait]')).toBeVisible()
  await shot(page, `22-drawing-${name}`)
  await come(page, 3)
  await expect(page.locator('[data-swap-choice="c3"]')).toBeAttached({ timeout: 15000 })
  await page.locator('[data-swap-use]').scrollIntoViewIfNeeded()
  await page.locator('[data-swap-use]').click()
  await expect(page.locator('[data-swap-done]')).toBeVisible()
  expect(await fits(page)).toBe(true)
  await shot(page, `23-done-${name}`)
  expect(errors).toEqual([])
  await context.close()
})

for (const [name, view, how] of [['1440', desk, {}], ['1440-dark', desk, { dark: true }], ['390', phone(), {}]]) test(`Before and After beside Keep, ${name}`, async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, view, how)
  if (!(await page.locator('form[aria-label="Message Slatebox"]').first().isVisible())) await page.locator('[data-conversation-toggle]').first().click()
  await page.evaluate(() => {
    const stored = (o) => { const { x, y, ...rest } = JSON.parse(JSON.stringify(o)); return { ...rest, xPos: x ?? o.xPos, yPos: y ?? o.yPos } }
    const all = window.slate.v2.getAllNodes().map((n) => stored(n.options)), paper = all.find((o) => o.page), words = all.filter((o) => o.pageId && String(o.text ?? '').trim()).sort((a, b) => b.fontSize - a.fontSize || a.xPos - b.xPos).find((o) => o.pageId === paper.id)
    const real = window.Meteor.callAsync.bind(window.Meteor)
    window.changedNote = words.id
    window.Meteor.callAsync = async (method, ...args) => (/^(?:canvasConversation|nativeCanvas)\.preview$/.test(method) ? { id: args[2] ?? 'p1', mode: 'draw', format: 'drawing', provider: 'ai', labels: ['Moves or restyles 1 note'], links: 0, removed: [], warnings: [], calls: [],
      changes: [{ id: words.id, before: words.text, after: 'Back in July' }], what: [`The heading says “Back in July” instead of “${words.text.replace(/\s+/g, ' ').replace(/\.$/, '')}”.`, 'The page gets other colors.'],
      canvas: { nodes: [], links: [], changed: [{ options: { ...paper, backgroundColor: '#ffd9a8' }, asIs: true }, { options: { ...words, text: 'Back in July' }, asIs: true }] } } : real(method, ...args))
  })
  const field = page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
  await field.fill('please rewrite the words so that they feel like summer, and warm up everything about it')
  await field.press('Enter')
  const look = page.locator('[data-before-after]').first()
  await expect(look).toBeVisible({ timeout: 30000 })
  await expect(page.locator('[data-what-changed]')).toContainText('The heading says “Back in July”')
  const old = await page.evaluate(() => window.changedNote)
  await expect.poll(() => hidden(page, old)).toBe(true)
  await shot(page, `30-after-${name}`)
  await look.getByRole('radio', { name: 'Before' }).click()
  await expect.poll(() => hidden(page, old)).toBe(false)
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-conversation-preview]')].every((el) => getComputedStyle(el).visibility === 'hidden'))).toBe(true)
  await shot(page, `31-before-${name}`)
  await look.getByRole('radio', { name: 'Before' }).press('ArrowRight')
  await expect(look.getByRole('radio', { name: 'After' })).toBeFocused()
  await expect.poll(() => hidden(page, old)).toBe(true)
  await page.getByRole('button', { name: /^Discard/ }).first().click()
  await expect.poll(() => hidden(page, old)).toBe(false)
  expect((await drawings(page)).find(({ id }) => id === pop.id).svg).toBe(pop.svg)
  expect(errors).toEqual([])
  await context.close()
})
