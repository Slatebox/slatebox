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
      if (now.lost) throw Object.assign(new Error('The connection was lost.'), { error: 'network' })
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

// ---- somebody else on the slate, a drawing that may not be changed, a connection that goes --------------------------------------

/** The same slate in front of a second person, with a link that lets them change it, or only look. */
async function second(browser, page, permission = 'EDIT') {
  const id = await page.evaluate(() => window.slate.v2.options.id)
  const { accessKey } = await page.evaluate(([slateId, how]) => window.Meteor.callAsync('slateAccess.configureLink', { slateId, type: 'unlisted', permission: how }), [id, permission])
  const context = await browser.newContext(desk), other = await context.newPage()
  await other.goto(`${ORIGIN}/canvas/${accessKey}`)
  await other.waitForFunction(() => window.slate?.v2?.getAllNodes?.().some((n) => n.options.artwork), null, { timeout: 90000 })
  await other.waitForTimeout(2500)
  return { other, close: () => context.close() }
}
const svgOf = async (page, id) => (await drawings(page)).find((one) => one.id === id)?.svg ?? null
/** What a drawing looks like: its picture and the colors it is painted in. */
const lookOf = (page, id) => page.evaluate((one) => { const o = window.slate.v2.getNode(one)?.options; return o ? JSON.stringify([o.svgContent, o.artwork?.tokens ?? null]) : null }, id)

test('somebody else changes the drawing while it is being compared: Before is what is there now, and theirs is what stays', async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, desk)
  await expect(page.locator('[data-in-place]')).toHaveCount(0)
  const { other, close } = await second(browser, page)
  await openSwap(page, pop.id)
  await page.locator('[data-swap-choice]').first().click()
  await expect.poll(() => inPlace(page)).toBe(1)
  await page.waitForTimeout(1500)
  expect(await inPlace(other), 'nobody else sees what is only being looked at').toBe(0)
  expect(await svgOf(other, pop.id)).toBe(pop.svg)
  const picture = () => page.locator('[data-swap-side="now"] img').getAttribute('src'), old = await picture(), was = await lookOf(page, pop.id)
  await select(other, pop.id)
  await other.locator('[data-thing-bar="drawing"]').getByRole('button', { name: /^Colors/ }).click()
  await other.locator('.sb-thing-chip').nth(1).click()
  await expect.poll(() => lookOf(page, pop.id), { timeout: 20000 }).not.toBe(was)
  const theirs = await lookOf(page, pop.id)
  await expect(panel(page), 'the panel stays').toBeVisible()
  await expect.poll(picture, 'Before is theirs').not.toBe(old)
  await expect.poll(() => inPlace(page), 'the choice is still on the page').toBe(1)
  expect(await hidden(page, pop.id), 'and theirs is not under it').toBe(true)
  await shot(page, '40-theirs-1440')
  await page.locator('[data-swap-keep-old]').click()
  await expect.poll(() => inPlace(page)).toBe(0)
  expect(await hidden(page, pop.id)).toBe(false)
  expect(await lookOf(page, pop.id), 'theirs stays').toBe(theirs)
  // used after all: it reaches them, and one Undo brings theirs back
  await openSwap(page, pop.id)
  await page.locator('[data-swap-choice]').first().click()
  await page.locator('[data-swap-use]').click()
  await expect(page.locator('[data-swap-done]')).toBeVisible()
  await expect.poll(() => lookOf(other, pop.id), { timeout: 20000 }).not.toBe(theirs)
  await page.locator('[data-swap-undo]').click()
  await expect.poll(() => lookOf(page, pop.id)).toBe(theirs)
  await expect.poll(() => lookOf(other, pop.id), { timeout: 20000 }).toBe(theirs)
  expect(errors).toEqual([])
  await close(); await context.close()
})

for (const how of ['locked', 'taken away']) test(`${how} by somebody else while three are drawn: the panel goes, the drawing stops, nothing is left on the page`, async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, desk)
  const { other, close } = await second(browser, page)
  await openSwap(page, pop.id)
  await page.locator('[data-swap-words]').fill('a double scoop cone')
  await page.locator('[data-swap-draw]').dblclick()
  await come(page, 1)
  await expect.poll(() => inPlace(page)).toBe(1)
  expect(await page.evaluate(() => window.standIn.asked), 'pressed twice is asked once').toEqual(['a double scoop cone'])
  await select(other, pop.id)
  await other.locator('[data-thing-bar="drawing"]').getByRole('button', { name: 'More' }).click()
  await other.locator(`[data-thing-row="${how === 'locked' ? 'lock' : 'delete'}"]`).click()
  await expect(panel(page)).toHaveCount(0, { timeout: 20000 })
  await expect.poll(() => inPlace(page)).toBe(0)
  await expect.poll(() => page.evaluate(() => window.standIn.stopped)).toBeGreaterThan(0)
  await shot(page, `41-${how === 'locked' ? 'locked' : 'gone'}-1440`)
  if (how === 'locked') {
    expect(await hidden(page, pop.id)).toBe(false)
    expect(await svgOf(page, pop.id)).toBe(pop.svg)
    await select(page, pop.id)
    await page.waitForTimeout(600)
    await expect(page.locator('[data-thing-swap]'), 'a locked drawing has no Swap').toHaveCount(0)
  }
  expect(errors).toEqual([])
  await close(); await context.close()
})

test('closed in the middle, the drawing stops and what had come is kept; only this page changes; a viewer has no Swap', async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, desk), others = (await drawings(page)).filter(({ id }) => id !== pop.id)
  expect(others.length, 'the design has more than one page').toBeGreaterThan(0)
  await openSwap(page, pop.id)
  await page.locator('[data-swap-draw]').click()
  await come(page, 2)
  await expect(page.locator('[data-swap-choice="c2"]')).toBeVisible()
  await page.locator('.sb-swap-x').click()
  await expect(panel(page)).toHaveCount(0)
  expect(await inPlace(page)).toBe(0)
  expect(await page.evaluate(() => window.standIn.stopped)).toBe(1)
  expect(await svgOf(page, pop.id)).toBe(pop.svg)
  await openSwap(page, pop.id)
  await expect(page.locator('[data-swap-choice="c2"]'), 'they are there again').toBeVisible()
  await page.locator('[data-swap-choice="c2"]').click()
  await page.locator('[data-swap-use]').dblclick()
  await expect(page.locator('[data-swap-done]')).toBeVisible()
  expect((await drawings(page)).filter(({ id }) => id !== pop.id), 'the other pages stay').toEqual(others)
  await page.locator('[data-swap-done]').click()
  await page.evaluate(() => window.slate.v2.undo())
  await expect.poll(() => svgOf(page, pop.id), 'pressed twice is one step').toBe(pop.svg)
  const { other, close } = await second(browser, page, 'READ')
  await select(other, pop.id).catch(() => {})
  await other.waitForTimeout(800)
  await expect(other.locator('[data-thing-swap]')).toHaveCount(0)
  await shot(other, '42-viewer-1440')
  expect(errors).toEqual([])
  await close(); await context.close()
})

test('the connection goes while three are drawn: it is said, and nothing has changed', async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, desk)
  await openSwap(page, pop.id)
  await page.locator('[data-swap-words]').fill('a double scoop cone')
  await page.locator('[data-swap-draw]').click()
  await expect(page.locator('[data-swap-wait]')).toBeVisible()
  await page.evaluate(() => { window.standIn.lost = true })
  await expect(page.locator('[data-swap-problem]')).toBeVisible({ timeout: 40000 })
  await shot(page, '43-lost-1440')
  expect(await svgOf(page, pop.id)).toBe(pop.svg)
  await expect(page.locator('[data-swap-words]'), 'their words are there to send again').toHaveValue('a double scoop cone')
  expect(errors).toEqual([])
  await context.close()
})

test('Escape with a choice on the page: the old one is there again', async ({ browser }) => {
  const { context, page, errors, pop } = await opened(browser, desk)
  await openSwap(page, pop.id)
  await page.locator('[data-swap-choice]').first().click()
  await expect.poll(() => inPlace(page)).toBe(1)
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  expect(await inPlace(page)).toBe(0)
  expect(await hidden(page, pop.id)).toBe(false)
  await expect(page.locator('[data-thing-bar="drawing"]'), 'and it is still selected').toBeVisible()
  expect(errors).toEqual([])
  await context.close()
})
