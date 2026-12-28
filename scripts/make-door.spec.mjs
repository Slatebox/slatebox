// "What should we make?" (/new, New slate, the empty slate, Ask Slatebox) and the page's bar, against a running app whose
// design switch is on (SLATEBOX_DESIGN=1); where it is off, only the last test runs: everything as it was.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test make-door.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps a picture of each screen. No agent is called: nothing here sends a message to one.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const { PDFDocument } = createRequire(new URL('../web/app/package.json', import.meta.url))('pdf-lib')
deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const WORDS = 'A wedding invitation for Wren and Otis, September 18, in the orchard'
test.use({ viewport: { width: 1440, height: 900 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(180000)

let designs = null
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage()
  await page.goto(ORIGIN + '/new')
  await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: 60000 })
  designs = await page.evaluate(() => window.Meteor.settings.public.design?.on === true)
  await page.close()
})
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const heading = (page) => page.getByRole('heading', { level: 1, name: 'What should we make?' })
/** How much of the canvas's height the page the slate shows takes, and whether all of it is in sight. */
const seenPage = (page, id) => page.evaluate((id) => { const v2 = window.slate.v2, o = (id ? v2.getNode(id) : v2.getAllNodes().find((n) => n.options.page)).options, x = o.x ?? o.xPos, y = o.y ?? o.yPos, a = v2.worldToClient({ x, y }), b = v2.worldToClient({ x: x + o.width, y: y + o.height }), r = document.querySelector('#slateCanvas').getBoundingClientRect(); return { whole: a.x >= r.left - 1 && b.x <= r.right + 1 && a.y >= r.top - 1 && b.y <= r.bottom + 1, share: (b.y - a.y) / r.height } }, id)
/** The page's bar stands clear of the zoom, undo and add buttons, all of it in the canvas. */
const barClear = async (page) => expect.poll(() => page.evaluate(() => { const b = document.querySelector('[data-page-bar]')?.getBoundingClientRect(); return !b ? 'no bar' : [...document.querySelectorAll('.slatebox-zoom-slider, .sb-undo-redo, .sb-add-dock .MuiSpeedDial-fab')].filter((el) => { const c = el.getBoundingClientRect(); return c.width && b.left < c.right && b.right > c.left && b.top < c.bottom && b.bottom > c.top }).map((el) => String(el.className.baseVal ?? el.className).slice(0, 40)).join(', ') }), { timeout: 10000 }).toBe('')
const box = (page) => page.locator('textarea[data-first-text]')
const door = async (page, search = '') => {
  await page.goto(ORIGIN + '/new' + search)
  await expect(heading(page)).toBeVisible({ timeout: 60000 })
  await expect(page.locator('[data-make-tiles], [data-make-designs]').first()).toBeVisible({ timeout: 60000 })
}
const onCanvas = async (page) => {
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
  await expect(page.locator('#slateCanvas svg[viewBox]').first()).toBeVisible({ timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2, null, { timeout: 60000 })
}
const notes = (page) => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => ({ id: o.id, text: o.text, page: o.page ?? null, width: o.width, height: o.height, family: o.fontFamily, fill: o.backgroundColor })))
const selectPage = (page) => page.evaluate(() => { const v2 = window.slate.v2; v2.selectNodes([v2.getAllNodes().find((n) => n.options.page)]) })
const wideOfPage = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const errorsOf = (page) => { const list = []; page.on('pageerror', (e) => list.push(e.message)); return list }

for (const [name, view] of [['1440', { viewport: { width: 1440, height: 900 } }], ['1024', { viewport: { width: 1024, height: 768 } }], ['390', phone]]) for (const colorScheme of ['light', 'dark']) {
  test(`the question, its box and the choices at ${name}, ${colorScheme}`, async ({ browser }) => {
    test.skip(!designs, 'designs are off here')
    const context = await browser.newContext({ ...view, colorScheme })
    await context.addInitScript((mode) => localStorage.setItem('mui-mode', mode), colorScheme)
    const page = await context.newPage(), errors = errorsOf(page)
    await door(page)
    await expect(page.locator('[data-make]')).toHaveCount(await page.locator('[data-make-tiles] li').count())
    expect(await page.locator('[data-make]').count()).toBeGreaterThanOrEqual(8)
    await expect(page.locator('[data-make] svg').first()).toBeVisible({ timeout: 20000 })
    expect(await wideOfPage(page)).toBeLessThanOrEqual(0)
    // equal cards, no name or line cut
    const tiles = await page.locator('[data-make]').evaluateAll((all) => all.map((el) => ({ id: el.dataset.make, h: Math.round(el.getBoundingClientRect().height), w: Math.round(el.getBoundingClientRect().width), cut: [...el.querySelectorAll('span')].some((s) => s.scrollWidth > s.clientWidth + 1 && getComputedStyle(s).overflow === 'hidden') })))
    expect(new Set(tiles.map(({ h }) => h)).size, JSON.stringify(tiles)).toBe(1)
    expect(tiles.filter(({ cut }) => cut)).toEqual([])
    await page.waitForTimeout(600)
    await shot(page, `door-${name}-${colorScheme}`)
    await box(page).fill(WORDS)
    await expect(page.locator('[data-make="invitation"][data-make-on]')).toBeVisible()
    await shot(page, `door-typed-${name}-${colorScheme}`)
    expect(errors).toEqual([])
    await context.close()
  })
}

test('the three design links in tips leave every filter visible on a small phone', async ({ browser }) => {
  test.skip(!designs, 'designs are off here')
  const context = await browser.newContext({ ...phone, viewport: { width: 320, height: 720 } })
  try {
    const page = await context.newPage()
    for (const kind of ['poster', 'invitation', 'post']) {
      await door(page, '?make=' + kind)
      await expect(page.locator('[data-make-designs]')).toHaveAccessibleName(new RegExp('^' + kind + ' designs$', 'i'))
      await expect(page.locator('[data-make-starter]').first()).toBeEnabled({ timeout: 20000 })
      await page.evaluate(() => document.fonts.ready)
      const filters = await page.evaluate(() => { const { infographics, startGoals, env } = window.Meteor.settings.public; return infographics?.on && (startGoals?.infographic || ['dev', 'test', 'stage'].includes(env)) ? 6 : 5 })
      await expect(page.locator('[data-make-group]')).toHaveCount(filters)
      expect(await wideOfPage(page)).toBeLessThanOrEqual(0)
      expect(await page.locator('[data-make-group]').evaluateAll((chips) => chips.every((chip) => {
        const { left, right, height } = chip.getBoundingClientRect()
        const label = chip.querySelector('.MuiChip-label')
        return left >= 0 && right <= document.documentElement.clientWidth && height >= 44 && label.scrollWidth <= label.clientWidth
      }))).toBe(true)
    }
  } finally { await context.close() }
})

test('a design picked and typed shows their words, opens filled in under a second, and is real notes', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await door(page)
  await page.locator('[data-make="invitation"]').click()
  const first = page.locator('[data-make-starter]').first()
  await expect(first).toBeEnabled({ timeout: 20000 })
  await box(page).fill('Wren and Otis, September 18, in the orchard')
  await expect(first).toContainText(/./)
  await expect(page.locator('[data-make-starter] [data-starter-page]').first()).toContainText('Wren')
  await page.waitForTimeout(800)
  await shot(page, 'designs-1440')
  // what they pressed is on the screen at once, and stays until the slate is there
  const [took] = await Promise.all([
    page.evaluate(() => new Promise((resolve) => {
      let from = 0
      document.addEventListener('pointerdown', () => { from = performance.now() }, { once: true, capture: true })
      const look = () => { const main = [...document.querySelectorAll('main')].find((el) => el.textContent.includes('Opening your design')); if (from && main && /Wren/.test(main.textContent)) requestAnimationFrame(() => resolve(performance.now() - from)); else requestAnimationFrame(look) }
      look()
    })),
    first.click(),
  ])
  const from = Date.now()
  await onCanvas(page)
  await expect.poll(async () => (await notes(page)).filter((n) => n.page).length, { timeout: 60000 }).toBeGreaterThan(0)
  console.log(`[speed] picked design on screen after ${Math.round(took)} ms; its slate, editable, after ${Date.now() - from} ms`)
  expect(took).toBeLessThan(1000)
  const all = await notes(page)
  expect(all.map((n) => n.text).join(' ')).toMatch(/Wren/)
  expect(all.map((n) => n.text).join(' ')).toMatch(/orchard/i)
  await page.waitForTimeout(2500)
  await shot(page, 'design-open-1440')
  const seen = await page.evaluate(() => { const v2 = window.slate.v2, o = v2.getAllNodes().find((n) => n.options.id === window.slate.options.openOn)?.options, a = v2.worldToClient({ x: o.x ?? o.xPos, y: o.y ?? o.yPos }), b = v2.worldToClient({ x: (o.x ?? o.xPos) + o.width, y: (o.y ?? o.yPos) + o.height }), r = document.querySelector('#slateCanvas').getBoundingClientRect(); return { whole: a.x >= r.left - 1 && b.x <= r.right + 1 && a.y >= r.top - 1 && b.y <= r.bottom + 1, share: (b.y - a.y) / r.height } })
  expect(seen.whole, JSON.stringify(seen)).toBe(true)
  expect(seen.share).toBeGreaterThan(0.6)
  // what is missing is said, and no line of ours stands on it: nobody typed the knot (make-starters.test.mjs)
  await expect(page.locator('aside[aria-label="Ask Slatebox"]')).toContainText('You did not say what time it starts and who to reply to')
  expect(all.map((n) => n.text).join(' ')).not.toMatch(/knot/i)
  expect(errors).toEqual([])
})

test('the page bar: size, exact size, look, name, another page, files, delete, and one step back each', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await door(page)
  await page.locator('[data-make="empty"], [data-start-empty]').first().click()
  await onCanvas(page)
  // Add > Page
  await page.locator('.sb-add-dock .MuiSpeedDial-fab').click()
  await page.getByRole('button', { name: 'Page', exact: true }).click()
  const bar = page.locator('[data-page-bar]')
  await expect(bar).toBeVisible({ timeout: 30000 })
  await expect(page.locator('[data-page-panel="size"]')).toBeVisible()
  await page.waitForTimeout(500)
  await shot(page, 'page-size-1440')
  // no name or number of a size is cut
  const cut = await page.locator('[data-page-size]').evaluateAll((rows) => rows.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent))
  expect(cut).toEqual([])
  await page.locator('[data-page-size="invitation-5x7"]').click()
  await expect.poll(async () => { const [one] = (await notes(page)).filter((n) => n.page); return `${one.page.w} ${one.page.h} ${one.page.unit}` }).toBe('5 7 in')
  await page.locator('[data-page-width]').fill('4.25')
  await page.locator('[data-page-height]').fill('6')
  await page.locator('[data-page-height]').press('Enter')
  await expect.poll(async () => { const [one] = (await notes(page)).filter((n) => n.page); return `${one.page.w} ${one.page.h} ${Math.round(one.width)} ${Math.round(one.height)}` }).toBe('4.25 6 408 576')
  // the bar came up with the smaller page: its open panel is still all in the canvas, and in reach
  await expect.poll(() => page.evaluate(() => { const p = document.querySelector('#sb-pop-size').getBoundingClientRect(), c = document.querySelector('#slateCanvas').getBoundingClientRect(); return p.top >= c.top && p.bottom <= c.bottom && p.left >= c.left && p.right <= c.right })).toBe(true)
  await page.locator('[data-page-width]').fill('0')
  await page.locator('[data-page-set]').click({ timeout: 10000 })
  await expect(page.locator('[data-page-panel="size"] [role="alert"]')).toContainText('Each side')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-page-panel]')).toHaveCount(0)
  // the look
  await bar.getByRole('button', { name: /^Look/ }).click()
  await page.waitForTimeout(400)
  await shot(page, 'page-look-1440')
  const before = (await notes(page)).find((n) => n.page).fill
  await page.locator('[data-page-palette][aria-checked="false"]').first().click()
  await expect.poll(async () => (await notes(page)).find((n) => n.page).fill).not.toBe(before)
  await page.keyboard.press('Escape')
  // its name
  await bar.getByRole('button', { name: /: page name$/ }).click()
  await page.locator('[data-page-name-field]').fill('Front')
  await page.locator('[data-page-name-field]').press('Enter')
  await expect(bar).toHaveAttribute('aria-label', /Front, 4.25/)
  await expect(page.locator('[data-design-tag="page"]')).toContainText('Front, 4.25') // and what is said next is about the page as it is now
  // its files, at their real size
  await bar.getByRole('button', { name: /^Download/ }).click()
  await page.waitForTimeout(300)
  await shot(page, 'page-download-1440')
  for (const [label, head, check] of [['PNG', [0x89, 0x50], (b) => [b.readUInt32BE(16), b.readUInt32BE(20)]], ['JPEG', [0xff, 0xd8]], ['PDF', [0x25, 0x50]]]) {
    await page.locator('[data-page-panel="download"]').getByRole('radio', { name: label }).click()
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('[data-page-download]').click()])
    const bytes = readFileSync(await file.path())
    expect([...bytes.subarray(0, 2)], label).toEqual(head)
    expect(file.suggestedFilename()).toMatch(/Front\.(png|jpg|pdf)$/)
    if (check) expect(check(bytes)).toEqual([1275, 1800])
    // (the PDF packs its objects, so its page size is read by a PDF reader)
    if (label === 'PDF') {
      const pdf = await PDFDocument.load(bytes)
      expect(pdf.getPages().map((sheet) => sheet.getSize())).toEqual([{ width: 306, height: 432 }])
    }
  }
  await page.keyboard.press('Escape')
  // another, and gone again by its More
  await bar.getByRole('button', { name: 'Add page' }).click()
  await expect.poll(async () => (await notes(page)).filter((n) => n.page).length).toBe(2)
  // (what is done within half a second is one step to undo: a person takes longer than that between the two)
  await page.waitForTimeout(800)
  await bar.getByRole('button', { name: 'More' }).click()
  await page.locator('[data-page-row="delete"]').click()
  await expect.poll(async () => (await notes(page)).filter((n) => n.page).length).toBe(1)
  // undo gives it back
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(async () => (await notes(page)).filter((n) => n.page).length).toBe(2)
  expect(errors).toEqual([])
})

test('a note pressed on a page keeps its own bar, and a note added after a page is a plain note', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  await door(page, '?make=flyer')
  await box(page).fill('Open day at Alder & Finch, October 8')
  await page.locator('[data-make-starter]:enabled').first().click()
  await onCanvas(page)
  await expect.poll(async () => (await notes(page)).filter((n) => n.page).length, { timeout: 60000 }).toBeGreaterThan(0)
  await selectPage(page)
  await expect(page.locator('[data-page-bar]')).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(700)
  await barClear(page)
  await shot(page, 'page-bar-1440')
  await page.evaluate(() => { const v2 = window.slate.v2; v2.selectNodes([v2.getAllNodes().find((n) => !n.options.page && String(n.options.text).trim())]) })
  await expect(page.locator('[data-page-bar]')).toHaveCount(0)
  await expect(page.locator('.sb-style-bar')).toBeVisible()
  const pages = (await notes(page)).filter((n) => n.page).length
  await page.locator('.sb-add-dock .MuiSpeedDial-fab').click()
  await page.getByRole('button', { name: 'Add Text' }).click()
  await page.waitForTimeout(800)
  expect((await notes(page)).filter((n) => n.page).length).toBe(pages)
})

test('the empty slate asks the same question, and Ask Slatebox asks what a design needs', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await page.goto(ORIGIN + '/new?empty=1')
  await onCanvas(page)
  const pane = page.locator('[data-make-door="pane"]'), card = page.locator('[data-slate-welcome="card"]')
  await expect(pane.or(card).first()).toBeVisible({ timeout: 60000 })
  await page.waitForTimeout(1500)
  await shot(page, 'empty-slate-1440')
  expect(await page.getByText('What should we make?').locator('visible=true').count()).toBe(1)
  if (await card.isVisible()) await card.locator('[data-make="invitation"]').click()
  else await pane.locator('[data-make="invitation"]').click()
  // the conversation asks what the invitation is for; the designs stand behind their own answer
  await expect(page.locator('[data-goal-asked="invitation"]')).toBeVisible({ timeout: 30000 })
  await page.locator('[data-make-show]').click()
  const asked = page.locator('[data-make-asked="invitation"]')
  await expect(asked).toBeVisible({ timeout: 30000 })
  await expect(asked.locator('[data-make-starter]').first()).toBeEnabled({ timeout: 20000 })
  await page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first().fill('Wren and Otis, September 18, in the orchard')
  await expect(asked.locator('[data-starter-page]').first()).toContainText('Wren')
  await page.waitForTimeout(800)
  await shot(page, 'asked-1440')
  await asked.locator('[data-make-starter]').first().click()
  await expect.poll(async () => (await notes(page)).filter((n) => n.page).length, { timeout: 30000 }).toBeGreaterThan(0)
  await page.waitForTimeout(2000)
  await shot(page, 'asked-open-1440')
  // the page that was picked, whole, though a card may have come up since; and the slate has its name
  const seen = await seenPage(page)
  expect(seen.whole, JSON.stringify(seen)).toBe(true)
  expect(seen.share).toBeGreaterThan(0.6)
  const title = page.getByText('Wren and Otis, invitation', { exact: true }).first()
  await expect(title).toBeVisible({ timeout: 15000 })
  expect((await notes(page)).map((n) => n.text).join(' ')).toMatch(/Wren/)
  // all of it is saved, its name too
  await page.waitForTimeout(2500)
  await page.reload()
  await onCanvas(page)
  await expect(title).toBeVisible({ timeout: 60000 })
  await expect.poll(async () => (await notes(page)).filter((n) => n.page).length, { timeout: 60000 }).toBe(2)
  expect(errors).toEqual([])
})

for (const [name, view] of [['1440', { viewport: { width: 1440, height: 900 } }], ['390', phone]]) test(`the empty slate, a design and its page bar in dark at ${name}`, async ({ browser }) => {
  test.skip(!designs, 'designs are off here')
  const context = await browser.newContext({ ...view, colorScheme: 'dark' })
  await context.addInitScript(() => localStorage.setItem('mui-mode', 'dark'))
  const page = await context.newPage()
  await page.goto(ORIGIN + '/new?empty=1')
  await onCanvas(page)
  await expect(page.locator('[data-make-door="pane"], [data-slate-welcome="card"]').first()).toBeVisible({ timeout: 60000 })
  await page.waitForTimeout(1500)
  await shot(page, `empty-slate-${name}-dark`)
  await door(page, '?make=post')
  await page.locator('[data-make-starter]:enabled').first().click()
  await onCanvas(page)
  await expect.poll(async () => (await notes(page)).filter((n) => n.page).length, { timeout: 60000 }).toBeGreaterThan(0)
  await page.waitForTimeout(2000)
  await shot(page, `post-open-${name}-dark`)
  await selectPage(page)
  await expect(page.locator('[data-page-bar]')).toBeVisible({ timeout: 30000 })
  if (name === '1440') await barClear(page)
  // the design's words are as designed; only the page's label is painted for the dark canvas
  expect(await page.evaluate(() => [...document.querySelectorAll('#slateCanvas [data-node-id] > text')].filter((t) => t.style.fill).length)).toBe(0)
  await page.locator('[data-page-bar]').getByRole('button', { name: /^Look/ }).click()
  await expect(page.locator('[data-page-panel="look"]')).toBeVisible()
  await page.waitForTimeout(500)
  await shot(page, `page-look-${name}-dark`)
  await context.close()
})

test('by keyboard alone: type, move over the choices, pick, take it off again', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  await door(page)
  await box(page).focus()
  await page.keyboard.type('a flyer')
  await expect(page.locator('[data-make="flyer"][data-make-on]')).toBeVisible()
  await box(page).fill('')
  const tile = page.locator('[data-make-tiles] button[tabindex="0"]')
  await expect(tile).toHaveCount(1)
  await tile.focus()
  const was = await page.evaluate(() => document.activeElement.dataset.make)
  await page.keyboard.press('ArrowRight')
  const next = await page.evaluate(() => document.activeElement.dataset.make)
  expect(next).toBeTruthy()
  expect(next).not.toBe(was)
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowDown')
  expect(await page.evaluate(() => Boolean(document.activeElement.dataset.make))).toBe(true)
  await page.locator('[data-make="flyer"]').focus()
  await page.keyboard.press('Enter')
  await expect(box(page)).toBeFocused()
  await expect(box(page)).toHaveAttribute('aria-label', /^Flyer\./)
  await expect(page.locator('[role="status"][data-make-line]')).not.toBeEmpty()
  await page.keyboard.press('Backspace')
  await expect(box(page)).toHaveAttribute('aria-label', 'What should we make?')
})

test('under a filter: one to make, and finished ones of the library to take or to copy', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await door(page)
  const row = page.locator('[data-ready-row]')
  await expect(row.locator('[data-ready]').first()).toBeVisible({ timeout: 30000 })
  await expect(row.locator('a[href*="/play?run=quick"]')).toHaveCount(1)
  await expect(page.locator('[data-quick-runs]')).toHaveCount(0)
  // the infographic and the presentation there are two of our best, each with its own picture
  await expect(row.locator('img[src^="/images/ready/"]')).toHaveCount(2)
  await expect.poll(() => row.locator('img').evaluateAll((all) => all.every((img) => img.complete && img.naturalWidth > 0)), { timeout: 15000 }).toBe(true)
  for (const [id, words] of [['courses', 'Quick run, 10 min'], ['presentations', 'Open a copy'], ['designs', 'Open a copy']]) {
    await page.locator(`[data-make-group="${id}"]`).click()
    await expect(page.locator('[data-make-tiles] [data-make]').first()).toBeVisible()
    const ready = page.locator(`[data-ready-group="${id}"]`)
    await expect(ready.locator('[data-ready]').first()).toBeVisible({ timeout: 30000 })
    await expect(ready.locator('[data-ready-act]').first()).toHaveText(words)
    const heights = await ready.locator('[data-ready]').evaluateAll((all) => all.filter((el) => el.offsetParent).map((el) => Math.round(el.getBoundingClientRect().height)))
    expect(new Set(heights).size, JSON.stringify(heights)).toBe(1)
    expect(await wideOfPage(page)).toBeLessThanOrEqual(0)
    await shot(page, `ready-${id}-1440`)
  }
  // Open a copy goes to that one's own page in the library, which makes the copy. Not here: a driven browser asks for none by
  // itself (LibraryItem.jsx automatedBrowser), so this says where the press goes, not that a copy was made.
  const slug = await page.locator('[data-ready-group="designs"] [data-ready]').first().getAttribute('data-ready')
  await expect(page.locator('[data-ready-group="designs"] [data-ready-act]').first()).toHaveAttribute('href', `/library/${slug}?copy=1`)
  await page.locator('[data-ready-group="designs"] [data-ready-act]').first().click()
  await expect(page).toHaveURL(new RegExp(`/library/${slug}`), { timeout: 30000 })
  // All boards: the library on boards alone, however many newer designs it holds
  await door(page, '?group=boards')
  await page.locator('[data-ready-group="boards"] [data-ready-all]').click()
  await expect(page.locator('[data-library-format="board"]')).toHaveText('Boards', { timeout: 30000 })
  await expect(page.locator('[data-library-card]').first()).toBeVisible({ timeout: 30000 })
  await expect(page.locator('[data-library-card]').filter({ hasText: 'Make & print' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('all the boards: one of each group on the first page, all of them under Boards, and the words in the box narrow them', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await door(page)
  await expect(page.locator('[data-boards-all]')).toHaveText(/^All \d+ boards$/, { timeout: 30000 })
  await expect(page.locator('[data-board-strip] [data-board]')).toHaveCount(6)
  const count = Number((await page.locator('[data-boards-all]').textContent()).match(/\d+/)[0])
  await page.locator('[data-boards-all]').click()
  const boards = page.locator('[data-ready-group="boards"] [data-board]')
  await expect(boards).toHaveCount(count)
  await expect(page.locator('[data-make-group="boards"]')).toBeFocused()
  const seen = await boards.evaluateAll((all) => all.map((el) => [el.dataset.board, Math.round(el.getBoundingClientRect().height)]))
  expect(new Set(seen.map(([slug]) => slug)).size, 'none twice').toBe(count)
  expect(new Set(seen.map(([, high]) => high)).size, JSON.stringify(seen)).toBe(1)
  expect(await wideOfPage(page)).toBeLessThanOrEqual(0)
  await shot(page, 'ready-boards-1440')
  await box(page).fill('swot')
  await expect(boards).toHaveCount(1)
  await expect(page.locator('[data-boards-said]')).toHaveText(`1 of ${count} boards`)
  await expect(boards).toHaveAttribute('href', '/library/swot-analysis?copy=1')
  await expect(boards.locator('img')).toHaveJSProperty('complete', true)
  expect(await boards.locator('img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0)
  await boards.click()
  await expect(page).toHaveURL(/\/library\/swot-analysis/, { timeout: 30000 })
  expect(errors).toEqual([])
})

test('a new board holds nothing that explains it', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  await door(page)
  await page.locator('[data-make="week"]').click()
  await onCanvas(page)
  await expect.poll(async () => (await notes(page)).length, { timeout: 60000 }).toBeGreaterThan(3)
  expect(JSON.stringify(await notes(page))).not.toMatch(/how (this|it) (board )?works|drag|ask slatebox|undo/i)
})

test('on a phone a board just made is ready to change, with no notice over it', async ({ browser }) => {
  test.skip(!designs, 'designs are off here')
  const context = await browser.newContext(phone), page = await context.newPage()
  await door(page)
  await page.locator('[data-make="week"]').tap()
  await onCanvas(page)
  await expect(page.locator('.sb-canvas-bar [data-phone-mode="edit"]')).toHaveText('Done', { timeout: 30000 })
  expect(await page.evaluate(() => window.slate.v2.isReadOnly())).toBe(false)
  await expect(page.getByTestId('phone-app-banner')).toHaveCount(0)
  await shot(page, 'board-made-390')
  await context.close()
})

test('the keyboard goes from card to card and never into a picture; Back brings the filter and the words', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  await door(page, '?group=boards')
  await expect(page.locator('[data-ready-group="boards"] a[data-board]').first()).toBeVisible({ timeout: 30000 })
  await page.locator('[data-ready-all]').focus()
  for (const group of await page.locator('[data-board-group]').evaluateAll((all) => all.map((el) => el.dataset.boardGroup))) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement.closest('[data-board-group]')?.dataset.boardGroup), 'one stop for each group').toBe(group)
  }
  for (const id of ['presentations', 'designs']) {
    await door(page, '?group=' + id)
    await expect(page.locator(`[data-ready-group="${id}"] [data-ready]`).first()).toBeVisible({ timeout: 30000 })
    await page.locator('[data-ready-all]').focus()
    const stops = await page.locator(`[data-ready-group="${id}"] [data-ready]`).evaluateAll((all) => all.filter((el) => el.offsetParent).length * 2)
    for (let i = 0; i < stops; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => document.activeElement.matches('[data-ready-open], [data-ready-act]')), `${id}: press ${i + 1}`).toBe(true)
    }
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => Boolean(document.activeElement.closest('[data-ready-group]'))), `${id}: past the cards`).toBe(false)
  }
  await door(page)
  await page.locator('[data-make-group="boards"]').click()
  await box(page).fill('retro')
  await page.locator('[data-ready-group="boards"] a[data-board]').first().click()
  await expect(page).toHaveURL(/\/library\//, { timeout: 30000 })
  await page.goBack()
  await expect(page.locator('[data-make-group="boards"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 30000 })
  await expect(box(page)).toHaveValue('retro')
})

for (const [name, view] of [['1440', { viewport: { width: 1440, height: 900 } }], ['768', { viewport: { width: 768, height: 1024 } }], ['390', phone]]) {
  test(`a link to a filter moves nothing as its finished ones come, at ${name}`, async ({ browser }) => {
    test.skip(!designs, 'designs are off here')
    for (const id of ['courses', 'presentations', 'designs', 'boards']) {
      const context = await browser.newContext(view), page = await context.newPage()
      await page.addInitScript(() => { window.__moved = []; new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__moved.push([e.value, e.sources.map((s) => (s.node?.textContent ?? '').slice(0, 60))]) }).observe({ type: 'layout-shift', buffered: true }) })
      await door(page, '?group=' + id)
      await expect(page.locator(`[data-ready-group="${id}"] [data-ready]`).first()).toBeVisible({ timeout: 30000 })
      await expect(page.locator('[data-start-picture]')).toBeVisible()
      await page.waitForTimeout(800)
      const moved = await page.evaluate(() => window.__moved)
      expect(moved.reduce((sum, [value]) => sum + value, 0), `${id}: ${JSON.stringify(moved)}`).toBeLessThanOrEqual(0.005)
      await context.close()
    }
  })
}

test('boards, talks and courses: how many presses', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  await door(page)
  await page.locator('[data-make="week"]').click() // one press, a board
  await onCanvas(page)
  await expect.poll(async () => (await notes(page)).length, { timeout: 60000 }).toBeGreaterThan(3)
  await door(page, '?group=courses')
  await expect(page.locator('[data-make="course"]')).toBeVisible()
  await door(page)
  await page.locator('[data-make="presentation"]').click()
  await expect(box(page)).toBeFocused()
  await expect(box(page)).toHaveAttribute('aria-label', /^Presentation\./)
})

test('on a phone: the empty slate has nothing over it, and a page has its sheets', async ({ browser }) => {
  test.skip(!designs, 'designs are off here')
  const context = await browser.newContext(phone)
  const page = await context.newPage(), errors = errorsOf(page)
  await page.goto(ORIGIN + '/new?empty=1')
  await onCanvas(page)
  const card = page.locator('[data-slate-welcome="card"]')
  await expect(card).toBeVisible({ timeout: 60000 })
  await page.waitForTimeout(1500)
  await shot(page, 'empty-slate-390')
  const over = await card.locator('button:visible, textarea:visible').evaluateAll((all) => all.filter((el) => { const r = el.getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 0) return false; const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return top && !el.contains(top) && !top.contains(el) }).map((el) => el.textContent || el.tagName))
  expect(over).toEqual([])
  expect(await wideOfPage(page)).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Add', exact: true }).tap()
  await page.locator('#sb-add-sheet').getByRole('button', { name: 'Page' }).tap()
  const bar = page.locator('[data-page-bar]')
  // its size is asked first; the bar waits behind the sheet, which covers the place it stands in
  await expect(page.locator('.sb-sheet [data-page-panel="size"]')).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(500)
  await shot(page, 'page-size-390')
  await page.locator('[data-page-size="post"]').tap()
  await page.locator('.sb-sheet-close').tap()
  await expect(bar).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(500)
  await shot(page, 'page-bar-390')
  const inside = await bar.evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth })
  expect(inside).toBe(true)
  for (const [name, panel] of [['Look', 'look'], ['Download', 'download']]) {
    await bar.getByRole('button', { name, exact: true }).tap()
    await expect(page.locator(`[data-page-panel="${panel}"]`)).toBeVisible()
    await page.waitForTimeout(500)
    await shot(page, `page-${panel}-390`)
    await page.locator('.sb-sheet-close').tap()
  }
  expect(errors).toEqual([])
  await context.close()
})

test('on a phone a design opens clear of the zoom buttons, and what it left off is said over it once', async ({ browser }) => {
  test.skip(!designs, 'designs are off here')
  const context = await browser.newContext(phone)
  const page = await context.newPage(), errors = errorsOf(page)
  await door(page, '?make=invitation')
  await box(page).fill('Wren and Otis are getting married, September 18, in the orchard')
  await expect(page.locator('[data-make-starter] [data-starter-page]').first()).toContainText('Wren', { timeout: 30000 })
  await page.locator('[data-make-starter]').first().tap()
  await onCanvas(page)
  await expect.poll(async () => (await notes(page)).filter((n) => n.page).length, { timeout: 60000 }).toBeGreaterThan(0)
  const told = page.locator('[data-made-told]')
  await expect(told).toContainText(/You did not say what time/, { timeout: 20000 })
  await page.waitForTimeout(1500)
  await shot(page, 'design-open-390')
  // the whole design is on the screen, and none of what stands along the foot lies over it
  const at = await page.evaluate(() => { const v2 = window.slate.v2, o = v2.getAllNodes().find((n) => n.options.id === window.slate.options.openOn).options, x = o.x ?? o.xPos, y = o.y ?? o.yPos
    const a = v2.worldToClient({ x, y }), b = v2.worldToClient({ x: x + o.width, y: y + o.height }), foot = ['.slatebox-zoom-slider', '.sb-undo-redo', '[data-corner-presence]']
    return { left: a.x, right: innerWidth - b.x, there: foot.filter((one) => document.querySelector(one)?.checkVisibility()).length,
      over: foot.filter((one) => { const r = document.querySelector(one)?.getBoundingClientRect(); return r && r.left < b.x && a.x < r.right && r.top < b.y && a.y < r.bottom }) } })
  expect(at.left).toBeGreaterThanOrEqual(0)
  expect(at.right).toBeGreaterThanOrEqual(0)
  expect(at).toMatchObject({ there: 3, over: [] })
  await told.getByRole('button', { name: 'Close' }).tap()
  await expect(told).toHaveCount(0)
  expect(errors).toEqual([])
  await context.close()
})

test('an invitation asked for on an empty slate by somebody with no agent: three to choose from', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  await page.goto(ORIGIN + '/new?empty=1')
  await onCanvas(page)
  // as a server with no agent for this person answers
  await page.evaluate(() => { const real = window.Meteor.callAsync.bind(window.Meteor); window.Meteor.callAsync = (method, ...args) => (/\.preview$/.test(method) ? Promise.reject(Object.assign(new Error('off'), { error: 'drafting-off', reason: 'Making something from your words needs the agent.' })) : real(method, ...args)) })
  const field = page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
  if (!(await field.isVisible())) await page.locator('[data-conversation-toggle]').first().click()
  await field.fill(WORDS)
  await field.press('Enter')
  await expect(page.locator('[data-design-take]')).toHaveCount(3, { timeout: 60000 })
  await shot(page, 'empty-three-1440')
  await page.locator('[data-design-use]').click()
  await expect.poll(async () => (await notes(page)).filter((n) => n.page && !/^preview-/.test(n.id)).length, { timeout: 60000 }).toBeGreaterThan(0)
  expect((await notes(page)).map((n) => n.text).join(' ')).toMatch(/Wren/)
})

test('with designs off, everything as it was', async ({ page }) => {
  test.skip(designs, 'designs are on here')
  await page.goto(ORIGIN + '/new')
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 60000 })
  await page.waitForTimeout(1500)
  await expect(heading(page)).toHaveCount(0)
  await expect(page.locator('[data-make]')).toHaveCount(0)
  await shot(page, 'off-new-1440')
  await page.goto(ORIGIN + '/new?empty=1')
  await onCanvas(page)
  await page.waitForTimeout(1500)
  await expect(page.locator('[data-make], [data-make-door]')).toHaveCount(0)
  await shot(page, 'off-empty-1440')
  await page.locator('.sb-add-dock .MuiSpeedDial-fab').click()
  await expect(page.getByRole('button', { name: 'Add Text' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Page', exact: true })).toHaveCount(0)
})
