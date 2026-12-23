// Owner, 2026-12-23: the original sticky note (its lower left corner curling up) is what a new slate's notes are, with
// the post-it shadow and no border; a border's "None" comes first, and one press brings a visible border back.
// In the real app, a fresh guest slate, 1440 and 390, light and dark:
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test original-sticky-note.spec.mjs
// SLATEBOX_SHOTS=<dir> saves pictures. SLATEBOX_BEFORE=1 only takes them (an older build, for comparing).
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
const BEFORE = Boolean(process.env.SLATEBOX_BEFORE)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(240000)

const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }]
const WHAT = (viewport, scheme) => `${viewport.width}-${scheme}`

async function freshSlate(browser, viewport, colorScheme) {
  const context = await browser.newContext({ viewport, colorScheme, deviceScaleFactor: SHOTS ? 2 : 1 })
  await context.addInitScript((mode) => localStorage.setItem('mui-mode', mode), colorScheme)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(ORIGIN + '/new?empty=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 90000 })
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 5000 }).catch(() => {})
  await page.waitForFunction(() => window.__slateboxInstances?.some((s) => s.element.id === 'slateCanvas'), null, { timeout: 60000 })
  await page.waitForTimeout(1500)
  return { context, page, errors }
}

const shot = (page, name, clip) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, ...(clip && { clip }) }) : null)
const slateRun = (page, fn, arg) => page.evaluate(`(${fn.toString()})(window.__slateboxInstances.find((s) => s.element.id === 'slateCanvas'), ${JSON.stringify(arg ?? null)})`)

const notes = (page) => slateRun(page, (slate) => slate.nodes.filter(() => true).map(({ id, options: o, svgGroup }) => {
  const outline = svgGroup.node.querySelector('path')
  const box = outline?.getBBox()
  return {
    id, text: o.text, shape: o.shape, vectorPath: String(o.vectorPath).slice(0, 40), x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: Math.round(o.width), height: Math.round(o.height),
    backgroundColor: String(o.backgroundColor).toLowerCase(), borderWidth: Number(o.borderWidth), borderOpacity: Number(o.borderOpacity ?? 1), borderColor: o.borderColor, effect: o.filters?.vect || null,
    d: outline?.getAttribute('d') || '', box: box && { width: box.width, height: box.height },
  }
}))

const isSticky = (note) => {
  expect([note.shape, note.vectorPath, note.effect]).toEqual(['stickynote', 'stickynote-curl', 'postItNote'])
  expect(note.borderWidth === 0 || note.borderOpacity === 0).toBe(true)
}

async function newest(page, before, count = 1) {
  await expect.poll(async () => (await notes(page)).length, { timeout: 15000 }).toBeGreaterThanOrEqual(before.length + count)
  const ids = new Set(before.map((n) => n.id))
  return (await notes(page)).filter((n) => !ids.has(n.id))
}

const select = async (page, ids) => {
  await slateRun(page, (slate, keys) => { slate.selectNodes([]); slate.selectNodes(keys.map((k) => slate.nodes.one(k))) }, ids)
  await expect(page.locator('.sb-style-bar')).toBeVisible({ timeout: 10000 })
  await page.waitForTimeout(400)
}

/** A double-click on empty canvas, and words typed into what it makes. */
async function doubleClickNote(page, at, words) {
  const before = await notes(page)
  await page.mouse.dblclick(at.x, at.y)
  const [note] = await newest(page, before)
  if (words) { await page.waitForTimeout(500); await page.keyboard.type(words, { delay: 12 }) }
  return note
}

for (const viewport of SIZES) for (const scheme of ['light', 'dark']) {
  const name = WHAT(viewport, scheme)
  const wide = viewport.width > 600

  test(`${name}: a new slate's first note, and the ones after it, are the sticky note`, async ({ browser }) => {
    const { context, page, errors } = await freshSlate(browser, viewport, scheme)
    const first = await doubleClickNote(page, wide ? { x: 420, y: 330 } : { x: 195, y: 300 }, 'Book the venue')
    await page.waitForTimeout(400)
    await shot(page, `first-note-typing-${name}`)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(700)
    await shot(page, `first-note-selected-${name}`)
    if (!BEFORE) isSticky((await notes(page)).find((n) => n.id === first.id))
    // The next from the first (its plus, or its key).
    let had = await notes(page)
    await select(page, [first.id])
    await slateRun(page, (slate, key) => slate.nodes.one(key).svgGroup.node.dispatchEvent(new MouseEvent('mouseenter')), first.id)
    const plug = page.locator('#slateCanvas .connection-handle-right').filter({ visible: true }).first()
    if (await plug.isVisible().catch(() => false)) {
      await plug.dispatchEvent('click')
      const [next] = await newest(page, had)
      if (!BEFORE) isSticky(next)
      await page.waitForTimeout(500)
      await page.keyboard.type('Invite speakers', { delay: 12 })
      await page.keyboard.press('Escape')
    }
    // The + menu.
    had = await notes(page)
    await page.mouse.move(40, 450)
    if (wide) {
      await page.locator('.MuiSpeedDial-fab').hover()
      await expect(page.locator('.MuiSpeedDial-root [aria-label="stickyNote"]')).toBeVisible({ timeout: 15000 })
    } else {
      await slateRun(page, (slate) => slate.selectNodes([]))
      await page.waitForTimeout(300)
      await page.locator('button.sb-add').click()
      await expect(page.locator('#sb-add-sheet')).toBeVisible({ timeout: 15000 })
    }
    await page.waitForTimeout(700)
    await shot(page, `add-menu-${name}`)
    await (wide ? page.locator('.MuiSpeedDial-root [aria-label="stickyNote"]') : page.locator('#sb-add-sheet').getByRole('button', { name: 'Sticky Note' })).click()
    const [added] = await newest(page, had)
    if (!BEFORE) isSticky(added)
    await page.mouse.move(40, 450)
    await page.waitForTimeout(500)
    await slateRun(page, (slate) => { slate.selectNodes([]); slate.centerContent?.() })
    await page.waitForTimeout(900)
    await shot(page, `three-notes-${name}`)
    if (!BEFORE) expect(errors).toEqual([])
    await context.close()
  })

  test(`${name}: every size, words inside the curl, lines on the edge`, async ({ browser }) => {
    const { context, page, errors } = await freshSlate(browser, viewport, scheme)
    const first = await doubleClickNote(page, wide ? { x: 420, y: 330 } : { x: 195, y: 300 }, 'A')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    const texts = [
      ['The usual size', 160, 150, 0, 0], ['A wide sticky note keeps the same curl', 440, 150, 220, 0],
      ['Tall, and the words sit in the middle', 160, 360, 0, 210], ['A large note, with its curl only a little larger than the small one beside it', 400, 300, 220, 210],
      ['Small', 70, 66, 700, 0], ['Internationalization and incomprehensibilities', 160, 150, 700, 110], ['Words at the bottom left, near the curl of the note', 200, 180, 700, 330],
    ]
    await slateRun(page, (slate, rows) => {
      const base = { ...slate.nodes.filter(() => true)[0].options }
      rows.forEach(([text, width, height, x, y], i) => {
        const o = {}
        for (const k of ['shape', 'vectorPath', 'shapeHint', 'backgroundColor', 'fontColor', 'foregroundColor', 'fontFamily', 'fontSize', 'borderWidth', 'borderOpacity', 'borderColor', 'filters']) if (base[k] !== undefined) o[k] = base[k]
        slate.v2.addNode({ ...o, id: 'size' + i, text, width, height, x, y, ...(i === 6 && { textXAlign: 'left', textYAlign: 'bottom' }) })
      })
      slate.v2.nodes?.one?.('size0')
    }, texts)
    await slateRun(page, (slate, key) => {
      slate.selectNodes([])
      const one = slate.nodes.one(key)
      one.del ? one.del() : slate.v2.removeNode?.(key)
    }, first.id).catch(() => {})
    await slateRun(page, (slate) => slate.centerContent())
    await page.waitForTimeout(900)
    await shot(page, `sizes-${name}`)
    const drawn = (await notes(page)).filter((n) => n.id.startsWith('size'))
    if (!BEFORE) for (const n of drawn) {
      isSticky(n)
      // Drawn at the note's own size: the outline is not one path stretched to every note.
      expect(Math.abs(n.box.width - n.width)).toBeLessThan(2)
      expect(Math.abs(n.box.height - n.height)).toBeLessThan(2)
    }
    if (!BEFORE) expect(new Set(drawn.map((n) => n.d)).size).toBeGreaterThan(4)
    await select(page, ['size3'])
    await shot(page, `selected-${name}`)
    if (!BEFORE) expect(errors).toEqual([])
    await context.close()
  })

  test(`${name}: border None and back in one press, and the shadow off`, async ({ browser }) => {
    const { context, page, errors } = await freshSlate(browser, viewport, scheme)
    const note = await doubleClickNote(page, wide ? { x: 620, y: 300 } : { x: 195, y: 260 }, 'Book the venue')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    await select(page, [note.id])
    const now = async () => (await notes(page)).find((n) => n.id === note.id)
    const openBorder = async () => {
      if (wide) await page.locator('.sb-style-bar').getByRole('button', { name: /^Border/ }).click()
      else {
        await page.locator('.sb-style-bar').getByRole('button', { name: 'More' }).click()
        await page.getByRole('button', { name: /^Border/ }).first().click()
      }
      await page.waitForTimeout(500)
    }
    if (!wide) {
      await page.locator('.sb-style-bar').getByRole('button', { name: 'Style' }).click()
      await page.waitForTimeout(500)
      await shot(page, `style-sheet-${name}`)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      await select(page, [note.id])
    }
    await openBorder()
    await shot(page, `border-none-${name}`)
    if (BEFORE) { await context.close(); return }
    const pick = (group, option) => page.getByRole('radiogroup', { name: group }).getByRole('radio', { name: option, exact: false })
    await expect(pick('Thickness', 'None')).toBeChecked()
    await pick('Thickness', 'Medium').click()
    await expect.poll(async () => { const n = await now(); return [n.borderWidth, n.borderOpacity] }).toEqual([3, 1])
    await page.waitForTimeout(300)
    await shot(page, `border-medium-${name}`)
    await pick('Thickness', 'None').click()
    await expect.poll(async () => (await now()).borderWidth).toBe(0)
    await pick(/^Border line/, 'Dashed').click()
    await expect.poll(async () => { const n = await now(); return n.borderWidth > 0 && n.borderOpacity === 1 }).toBe(true)
    await pick('Thickness', 'None').click()
    await pick('Note shadow', 'None').click()
    await expect.poll(async () => (await now()).effect).toBe(null)
    await page.waitForTimeout(300)
    await shot(page, `no-border-no-shadow-${name}`)
    await pick('Note shadow', 'Sticky note').click()
    await expect.poll(async () => (await now()).effect).toBe('postItNote')
    expect(errors).toEqual([])
    await context.close()
  })
}

test('a line dropped on empty canvas, a copy, a duplicate and a reload all give the same sticky note', async ({ browser }) => {
  test.skip(BEFORE, 'the new note only')
  const { context, page, errors } = await freshSlate(browser, SIZES[0], 'light')
  const first = await doubleClickNote(page, { x: 420, y: 330 }, 'One')
  await page.keyboard.press('Escape')
  await select(page, [first.id])
  let had = await notes(page)
  await page.locator('#slateCanvas').focus().catch(() => {})
  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  isSticky((await newest(page, had))[0])
  had = await notes(page)
  await page.keyboard.press('ControlOrMeta+d')
  await page.waitForTimeout(800)
  for (const n of (await notes(page)).filter((x) => !had.some((h) => h.id === x.id))) isSticky(n)
  // Pull a line off the first note and let go over nothing.
  await page.keyboard.press('Escape')
  await select(page, [first.id])
  await slateRun(page, (slate, key) => slate.nodes.one(key).svgGroup.node.dispatchEvent(new MouseEvent('mouseenter')), first.id)
  const plug = page.locator('#slateCanvas .connection-handle-bottom').filter({ visible: true }).first()
  if (await plug.isVisible().catch(() => false)) {
    had = await notes(page)
    const b = await plug.boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + 40, b.y + 120, { steps: 8 })
    await page.mouse.move(b.x + 60, b.y + 240, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(800)
    for (const n of (await notes(page)).filter((x) => !had.some((h) => h.id === x.id))) isSticky(n)
    await shot(page, 'line-dropped-1440-light')
  }
  await page.waitForTimeout(2500)
  const url = page.url()
  await page.goto(url)
  await page.waitForFunction((id) => !!window.__slateboxInstances?.find((s) => s.element.id === 'slateCanvas')?.nodes.one(id), first.id, { timeout: 60000 })
  for (const n of await notes(page)) isSticky(n)
  expect(errors).toEqual([])
  await context.close()
})
