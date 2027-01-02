// Owner, 2026-12-23: the original sticky note (its lower left corner curling up) is what a new slate's notes are, with
// the post-it shadow and no border; a border's "None" comes first, and one press brings a visible border back.
// In the real app, a fresh guest slate, 1440 and 390, light and dark:
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test original-sticky-note.spec.mjs
// SLATEBOX_SHOTS=<dir> saves pictures. SLATEBOX_BEFORE=1 only takes them (an older build, for comparing).
import { expect, test } from '@playwright/test'
import { alignPackage } from '../web/app/imports/api/common/note-style.mjs'
import { askBox } from './ask-box.mjs'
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
  // Ask Slatebox opens beside a new slate: closed, so the slate itself is what is looked at.
  await page.getByRole('button', { name: 'Close conversation' }).click({ timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(1200)
  return { context, page, errors }
}

const shot = (page, name, clip) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, ...(clip && { clip }) }) : null)
// (a slate being opened may be made twice: the one there is asked, once there is one)
const slateRun = async (page, fn, arg) => {
  await page.waitForFunction(() => window.__slateboxInstances?.some((s) => s.element.id === 'slateCanvas'), null, { timeout: 30000 })
  return page.evaluate(`(${fn.toString()})(window.__slateboxInstances.findLast((s) => s.element.id === 'slateCanvas'), ${JSON.stringify(arg ?? null)})`)
}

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

/** A press on empty canvas: words being typed are kept, and nothing is selected. */
const pressEmpty = async (page) => {
  await page.mouse.click(...(page.viewportSize().width > 600 ? [700, 170] : [40, 100]))
  await page.waitForTimeout(500)
}

/** The first note, as a person makes it: "Add a note" on the welcome, and words typed into it. */
async function firstNote(page, words) {
  const before = await notes(page)
  await page.getByRole('button', { name: 'Add a note', exact: true }).first().click({ timeout: 20000 })
  const [note] = await newest(page, before)
  await page.waitForTimeout(500)
  if (words) await page.keyboard.type(words, { delay: 12 })
  await page.waitForTimeout(400)
  return note
}

async function doubleClickNote(page, at, words) {
  const before = await notes(page)
  await page.mouse.dblclick(at.x, at.y)
  const [note] = await newest(page, before)
  await page.waitForTimeout(500)
  await page.keyboard.type(words, { delay: 12 })
  await page.waitForTimeout(400)
  return note
}

for (const viewport of SIZES) for (const scheme of ['light', 'dark']) {
  const name = WHAT(viewport, scheme)
  const wide = viewport.width > 600

  test(`${name}: a new slate's first note, and the ones after it, are the sticky note`, async ({ browser }) => {
    const { context, page, errors } = await freshSlate(browser, viewport, scheme)
    const check = async (id, words) => {
      if (BEFORE) return
      const note = (await notes(page)).find((n) => n.id === id)
      isSticky(note)
      if (words) expect(note.text).toBe(words)
    }
    const first = await firstNote(page, 'Book the venue')
    await shot(page, `first-note-typing-${name}`)
    await pressEmpty(page)
    await check(first.id, 'Book the venue')
    await select(page, [first.id])
    await shot(page, `first-note-selected-${name}`)
    // The next from the first, by its plus.
    let had = await notes(page)
    await slateRun(page, (slate, key) => slate.nodes.one(key).svgGroup.node.dispatchEvent(new MouseEvent('mouseenter')), first.id)
    const plug = page.locator('#slateCanvas .connection-handle-right').filter({ visible: true }).first()
    await expect(plug).toBeVisible({ timeout: 10000 })
    await plug.dispatchEvent('click')
    const [next] = await newest(page, had)
    await check(next.id)
    // The + menu.
    await pressEmpty(page)
    had = await notes(page)
    if (wide) {
      await page.locator('.sb-add-dock .MuiSpeedDial-fab').click()
      await expect(page.locator('.MuiSpeedDial-root [aria-label="Sticky Note"]')).toBeVisible({ timeout: 15000 })
    } else {
      await page.locator('button.sb-add').click()
      await expect(page.locator('#sb-add-sheet')).toBeVisible({ timeout: 15000 })
    }
    await page.waitForTimeout(700)
    await shot(page, `add-menu-${name}`)
    await (wide ? page.locator('.MuiSpeedDial-root [aria-label="Sticky Note"]') : page.locator('#sb-add-sheet').getByRole('button', { name: 'Sticky Note' })).click()
    const [added] = await newest(page, had)
    await check(added.id)
    await page.mouse.move(wide ? 700 : 200, wide ? 170 : 130)
    await page.waitForTimeout(600)
    // A double-click, and more words than a new note holds: it grows and they stay inside it.
    await pressEmpty(page)
    const long = 'A longer idea keeps growing its note as it is typed, and every word stays inside the curl'
    const typed = await doubleClickNote(page, wide ? { x: 300, y: 620 } : { x: 195, y: 190 }, long)
    if (!BEFORE) {
      // While they are typed, too.
      const [words, paper] = await slateRun(page, (slate, key) => {
        const group = slate.nodes.one(key).svgGroup.node
        const range = document.createRange()
        range.selectNodeContents(group.querySelector('.sb-inline-editor'))
        const paper = [...group.querySelectorAll('path')].map((p) => p.getBoundingClientRect()).sort((a, b) => b.height - a.height)[0]
        return [range.getBoundingClientRect(), paper].map((r) => ({ top: r.top, bottom: r.bottom, left: r.left, right: r.right }))
      }, typed.id)
      expect(words.top).toBeGreaterThan(paper.top)
      expect(words.bottom).toBeLessThan(paper.bottom)
      expect(words.left).toBeGreaterThan(paper.left)
      expect(words.right).toBeLessThan(paper.right)
    }
    await shot(page, `long-words-typing-${name}`)
    await pressEmpty(page)
    await check(typed.id, long)
    if (!BEFORE) expect((await notes(page)).find((n) => n.id === typed.id).height).toBeGreaterThan(150)
    await page.getByRole('button', { name: 'Fit to screen' }).first().click()
    await page.waitForTimeout(900)
    await shot(page, `new-notes-${name}`)
    if (!BEFORE) expect(errors).toEqual([])
    await context.close()
  })

  test(`${name}: every size, words inside the curl`, async ({ browser }) => {
    const { context, page, errors } = await freshSlate(browser, viewport, scheme)
    const first = await firstNote(page, 'The usual size')
    await pressEmpty(page)
    // text, width, height, and where, from the first note
    const rows = [
      ['A wide sticky note keeps the same curl', 440, 150, 200, 0], ['Tall, and its words sit in the middle', 160, 330, 0, 190],
      ['A large note: its curl is only a little larger than the small one beside it', 440, 330, 200, 190],
      ['Small', 80, 75, 680, 0], ['Internationalization and incomprehensibilities', 160, 150, 680, 110], ['Words at the bottom left, near the curl', 200, 200, 680, 300],
    ]
    await slateRun(page, (slate, given) => {
      const base = slate.nodes.one(given.first).options
      const at = { x: base.x ?? base.xPos, y: base.y ?? base.yPos }
      given.rows.forEach(([text, width, height, x, y], i) => {
        const o = {}
        for (const k of ['shape', 'vectorPath', 'shapeHint', 'backgroundColor', 'fontColor', 'foregroundColor', 'fontFamily', 'fontSize', 'borderWidth', 'borderOpacity', 'borderColor', 'filters']) if (base[k] !== undefined) o[k] = base[k]
        slate.addNode({ ...o, id: 'size' + i, text, width, height, x: at.x + x, y: at.y + y, ...(i === 5 && given.corner) })
      })
    }, { first: first.id, rows, corner: alignPackage({ x: 'left', y: 'bottom' }, { shape: 'stickynote', textXAlign: 'center' }).data })
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: 'Fit to screen' }).first().click()
    await page.waitForTimeout(900)
    await pressEmpty(page)
    await shot(page, `sizes-${name}`)
    const drawn = (await notes(page)).filter((n) => n.id.startsWith('size'))
    if (!BEFORE) {
      for (const n of drawn) {
        isSticky(n)
        // Drawn at the note's own size: the outline is not one path stretched to every note.
        expect(Math.abs(n.box.width - n.width), n.text).toBeLessThan(2)
        expect(Math.abs(n.box.height - n.height), n.text).toBeLessThan(2)
      }
      expect(new Set(drawn.map((n) => n.d)).size).toBeGreaterThan(4)
    }
    await select(page, ['size2'])
    await shot(page, `selected-${name}`)
    if (!BEFORE) expect(errors).toEqual([])
    await context.close()
  })

  test(`${name}: border None and back in one press, and the shadow off`, async ({ browser }) => {
    const { context, page, errors } = await freshSlate(browser, viewport, scheme)
    const note = await firstNote(page, 'Book the venue')
    await pressEmpty(page)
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

test('a long word at the lower left ends inside the note, and a border taken off leaves a line shape its own', async ({ browser }) => {
  test.skip(BEFORE, 'the new note only')
  const { context, page, errors } = await freshSlate(browser, SIZES[0], 'light')
  const first = await firstNote(page, 'Internationalization now')
  await pressEmpty(page)
  await slateRun(page, (slate, given) => {
    const o = slate.nodes.one(given.id).options
    const at = { x: o.x ?? o.xPos, y: o.y ?? o.yPos }
    slate.addNode({ id: 'plain', text: 'Plain', x: at.x - 260, y: at.y, width: 160, height: 80, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor: '#ffffff', borderWidth: 3, borderColor: '#000000' })
    slate.addNode({ id: 'line', text: '', x: at.x - 260, y: at.y + 200, width: 160, height: 1, vectorPath: 'M 0 0 L 160 0', shapeHint: 'line', backgroundColor: '#ffffff', borderWidth: 3, borderColor: '#333333' })
  }, { id: first.id })
  // Left, then bottom, from the bar's own buttons.
  await select(page, [first.id])
  await page.locator('.sb-style-bar').getByRole('button', { name: 'Alignment' }).click()
  await page.getByRole('radiogroup', { name: 'Across' }).getByRole('radio', { name: 'Left' }).click()
  await page.getByRole('radiogroup', { name: 'Up and down' }).getByRole('radio', { name: 'Bottom' }).click()
  await page.waitForTimeout(500)
  await pressEmpty(page)
  await shot(page, 'long-word-lower-left')
  const word = await slateRun(page, (slate, id) => {
    const { svgGroup, options } = slate.nodes.one(id)
    const box = (el) => el.getBoundingClientRect()
    const [outline, text] = [box(svgGroup.node.querySelector('path')), box(svgGroup.node.querySelector('text'))]
    const scale = outline.width / options.width
    return { x: options.textXAlign, y: options.textYAlign, left: (text.left - outline.left) / scale, right: (outline.right - text.right) / scale, foot: (outline.bottom - text.bottom) / scale }
  }, first.id)
  expect([word.x, word.y]).toEqual(['left', 'bottom'])
  expect(word.right, JSON.stringify(word)).toBeGreaterThan(3)
  expect(word.left, JSON.stringify(word)).toBeGreaterThan(3)
  expect(word.foot, JSON.stringify(word)).toBeGreaterThan(3)

  const widths = () => slateRun(page, (slate) => Object.fromEntries(['plain', 'line'].map((id) => [id, Number(slate.nodes.one(id).options.borderWidth)])))
  const thickness = page.getByRole('radiogroup', { name: 'Border thickness' })
  const openBorder = async () => {
    await page.locator('.sb-style-bar').getByRole('button', { name: /^Border/ }).click()
    await expect(thickness).toBeVisible()
  }
  await select(page, ['line'])
  await openBorder()
  await expect(thickness.getByRole('radio')).toHaveText(['Thin', 'Medium', 'Thick'])
  await shot(page, 'line-shape-thickness')
  await page.keyboard.press('Escape')
  await pressEmpty(page)
  await select(page, ['plain', 'line'])
  await openBorder()
  await thickness.getByRole('radio', { name: 'None' }).click()
  await expect.poll(widths).toEqual({ plain: 0, line: 3 })
  await thickness.getByRole('radio', { name: 'Medium' }).click()
  await expect.poll(widths).toEqual({ plain: 3, line: 3 })
  await page.keyboard.press('Escape')
  await pressEmpty(page)
  await page.waitForTimeout(2500) // saved: the chat reads the slate as it is stored

  // Asked as a question, by a guest, with the one note selected.
  await select(page, ['plain'])
  const panel = page.locator('aside[aria-label="Ask Slatebox"]')
  if (!(await panel.isVisible().catch(() => false))) await page.locator('[data-conversation-toggle]').first().click()
  const said = askBox(panel)
  await said.fill('can you remove the border?')
  await said.press('Enter')
  const keep = panel.getByRole('button', { name: 'Keep changes' })
  await expect(keep).toBeVisible({ timeout: 30000 })
  await shot(page, 'chat-border-preview')
  await keep.click()
  await expect.poll(widths, { timeout: 15000 }).toEqual({ plain: 0, line: 3 })
  await shot(page, 'chat-border-off')
  expect(errors).toEqual([])
  await context.close()
})

test('a line dropped on empty canvas, a copy, a duplicate and a reload all give the same sticky note', async ({ browser }) => {
  test.skip(BEFORE, 'the new note only')
  const { context, page, errors } = await freshSlate(browser, SIZES[0], 'light')
  const first = await firstNote(page, 'One')
  await pressEmpty(page)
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
  await pressEmpty(page)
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
