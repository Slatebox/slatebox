// A phone makes a slate (the owner's decision, 2026-12-03: "let's allow simple slate creation"; web/app/imports/ui/
// common/phoneView.mjs). On an iPhone 13 and a Pixel 7, each a fresh visitor:
//   - /new is the start page (no "bigger screen" note), and one of its tiles builds a slate. Which page it is depends on
//     the server's design switch: "What should we make?" where the studio is on, else "What should your first slate do?".
//     The run reads the switch, expects that page and no other, and makes the same sales board from it;
//   - the slate opens editing, fitted to the screen; a finger pans it and two fingers pinch it;
//   - "+ Add" adds a note (the simple tools: no Line, Draw, Custom shape or boards, and one quiet hint);
//   - the note bar's Text opens a sheet sized for the phone; Save changes the words, saved;
//   - Connect (2026-12-12) in the note bar, then a tap on another note, makes one plain line, saved; the chip says
//     "Connecting." with Cancel until then;
//   - Delete removes the note, saved; no line grows from a note's handles on a phone;
//   - Ask Slatebox opens over the canvas; Share opens the share sheet, filling the screen;
//   - the controls a thumb uses are at least 44px tall;
//   - /new#build (a smart component) still says it needs a larger screen, and makes no guest.
// A desktop window (and a narrow desktop window, a fine pointer) keeps the full tools.
//
// Against a running app (fresh contexts each run, every guest deleted after):
//   cd scripts && SLATEBOX_ORIGIN=http://localhost:18840 npx playwright test phone-create.spec.mjs
// SLATEBOX_SHOTS=<dir> also saves pictures; SLATEBOX_PHONE_SIZE=390x844 sets every phone's viewport to that size (the
// device profiles leave room for the browser's own bars: the iPhone 13's is 390x664).
import { devices, expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { boardCard, questions, studioOn } from './start-door.mjs'
import { ARRIVAL_SETTLE_MS } from '../web/app/imports/api/common/conversation-toggle.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(300000)

const phones = [['iPhone 13', 'iphone13'], ['Pixel 7', 'pixel7']]
const sized = /^(\d+)x(\d+)$/.exec(process.env.SLATEBOX_PHONE_SIZE || '')
const phoneProfile = (device) => {
  const { defaultBrowserType, ...profile } = devices[device]
  return sized ? { ...profile, viewport: { width: Number(sized[1]), height: Number(sized[2]) } } : profile
}
const canvas = page => page.locator('#slateCanvas svg[viewBox]').first()
const viewBox = page => canvas(page).getAttribute('viewBox')
const noteCount = page => page.evaluate(() => window.slate?.v2?.nodes?.allNodes?.length ?? -1)
const gotIt = page => page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
const shareIdOf = page => page.url().split('/').pop().split('?')[0]
const saved = (page, check) => page.evaluate(async ({ shareId, check }) => {
  const found = await window.Meteor.callAsync('slates.open', { shareId }).catch(() => null)
  const nodes = found?.slateBase?.nodes ?? []
  if (check.text) return nodes.some(n => n.options?.text === check.text)
  // a slate whose only note was deleted has none left; an answer without its notes proves nothing
  if (check.gone) return Array.isArray(found?.slateBase?.nodes) && !nodes.some(n => n.options?.id === check.gone)
  if (check.line) return nodes.some(n => n.options?.id === check.line[0] && (n.relationships?.associations || []).some(a => a.childId === check.line[1]))
  return false
}, { shareId: shareIdOf(page), check })

/** A finger taps a note (in the canvas's own area). */
async function tapNote(page, id) {
  const at = await page.evaluate((nid) => {
    const r = window.slate.v2.getNode(nid).svgGroup.node.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  }, id)
  await page.touchscreen.tap(at.x, at.y)
  await page.waitForTimeout(400)
}

/** Every visible control in `scope` is at least 44px tall (and wide). */
async function thumbSized(scope, what) {
  const boxes = await scope.locator('button:visible, [role="button"]:visible, a:visible').evaluateAll(els => els.map(el => {
    const r = el.getBoundingClientRect()
    return { name: el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) }
  }))
  expect(boxes.length, what).toBeGreaterThan(0)
  for (const b of boxes) expect(Math.min(b.w, b.h), `${what}: ${b.name} ${b.w}x${b.h}`).toBeGreaterThanOrEqual(44)
}

for (const [device, tag] of phones) {
  test(`${device}: start prompt, a slate, add / edit / delete a note, Ask Slatebox and Share`, async ({ browser }) => {
    const profile = phoneProfile(device)
    const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${tag}-${name}.png` }) : null)
    const context = await browser.newContext({ ...profile })
    const phone = await context.newPage()
    const errors = []
    phone.on('pageerror', e => errors.push(e.message))
    const cdp = await context.newCDPSession(phone)
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x: Math.round(x), y: Math.round(y), id })) })

    // 1. /new: the start page, not the old note.
    await phone.goto(ORIGIN + '/new')
    const studio = await studioOn(phone)
    const { asks, never } = questions(studio)
    await expect(phone.getByRole('heading', { level: 1, name: asks })).toBeVisible({ timeout: 90000 })
    await expect(phone.getByRole('heading', { name: never })).toHaveCount(0)
    await expect(phone.getByTestId('phone-view-gate')).toHaveCount(0)
    await expect(phone.getByText(/bigger screen/)).toHaveCount(0)
    await gotIt(phone)
    await shot(phone, 'start')

    // 2. A tile builds the slate, the same sales board from either page; it opens editing, fitted to the screen.
    const deals = await boardCard(phone, 'deals', studio)
    await expect(deals).toHaveAccessibleName(studio ? /^Sales pipeline\. / : /^Track deals to a target\. /)
    await deals.tap()
    await phone.waitForURL(/\/canvas\/[A-Za-z0-9]{10}$/, { timeout: 90000 })
    await phone.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) > 3, null, { timeout: 90000 })
    await gotIt(phone)
    const bar = phone.locator('.sb-canvas-bar')
    await expect(bar.locator('[data-phone-mode="edit"]')).toHaveText('Done', { timeout: 30000 })
    expect(await phone.evaluate(() => window.slate.v2.isReadOnly())).toBe(false)
    await expect(bar.locator('.sb-add')).toBeVisible()
    // A built slate gets the screen: Ask Slatebox waits under the canvas, and the board fits the screen's width.
    const chat = phone.locator('aside[aria-label="Ask Slatebox"]')
    await expect(chat).toBeHidden()
    await expect(phone.getByTestId('phone-app-banner'), 'no "view mode" banner over a slate the phone edits').toHaveCount(0)
    await phone.waitForTimeout(1200)
    const landed = await phone.evaluate(() => {
      const area = document.querySelector('#slateCanvas').getBoundingClientRect()
      const rects = window.slate.v2.nodes.allNodes.map(n => n.svgGroup.node.getBoundingClientRect()).filter(r => r.width > 0)
      // nothing on screen is cut at the sides (a board on a phone fits its width and is read by panning down; a note
      // set beside it, such as the first run's how-to, is reached by panning)
      const inView = rects.filter(r => r.bottom > area.top && r.top < area.bottom && r.right > area.left && r.left < area.right)
      const wide = inView.filter(r => r.left < area.left - 2 || r.right > area.right + 2)
      return { wide: wide.map(r => `${Math.round(r.left)}..${Math.round(r.right)}`), seen: inView.length }
    })
    expect(landed.wide, 'the slate fits the screen\'s width on landing').toEqual([])
    expect(landed.seen).toBeGreaterThan(0)
    await phone.locator('.slatebox-zoom-slider').getByRole('button', { name: 'Fit to screen' }).tap()
    await phone.waitForTimeout(1200)
    const fit = await phone.evaluate(() => {
      const area = document.querySelector('#slateCanvas').getBoundingClientRect()
      const out = window.slate.v2.nodes.allNodes.filter(n => {
        const r = n.svgGroup.node.getBoundingClientRect()
        return r.width > 0 && (r.left < area.left - 2 || r.right > area.right + 2 || r.top < area.top - 2 || r.bottom > area.bottom + 2)
      })
      return { out: out.length, all: window.slate.v2.nodes.allNodes.length }
    })
    expect(fit.out, 'every note on screen after Fit to screen').toBe(0)
    // The engine hears the phone's limits per note: no lines from its handles, no turning. A card of the board, by its name:
    // the slate's first note is the board's heading, which stands still.
    expect(await phone.evaluate(() => {
      const card = window.slate.v2.nodes.allNodes.find(n => String(n.options.text ?? '').trim().startsWith('Clinic chain'))
      if (!card) return 'no card called Clinic chain'
      const caps = window.slate.v2.capabilitiesOf(card)
      return { connect: caps.canConnect, rotate: caps.canRotate, move: caps.canMove }
    })).toEqual({ connect: false, rotate: false, move: true })
    await shot(phone, 'slate')
    await thumbSized(bar, 'the bar under the canvas')

    // A finger on empty canvas pans; two fingers pinch.
    const box = await canvas(phone).boundingBox()
    const empty = await phone.evaluate(({ x, y, w, h }) => {
      for (let fy = 0.92; fy > 0.1; fy -= 0.04) for (let fx = 0.08; fx < 0.95; fx += 0.06) {
        const px = x + w * fx; const py = y + h * fy
        const hit = document.elementFromPoint(px, py)
        if (hit && hit.closest('#slateCanvas') && !hit.closest('[id^="node_"], g[data-node-id], .slatebox-node, text') && hit.tagName.toLowerCase() === 'svg') return { x: px, y: py }
      }
      return { x: x + w * 0.5, y: y + h - 40 }
    }, { x: box.x, y: box.y, w: box.width, h: box.height })
    const before = await viewBox(phone)
    await touch('touchStart', [[empty.x, empty.y]])
    for (let i = 1; i <= 10; i++) await touch('touchMove', [[empty.x - 6 * i, empty.y - 8 * i]])
    await touch('touchEnd', [])
    await phone.waitForTimeout(600)
    expect(await viewBox(phone), 'a finger pans').not.toBe(before)
    const width = async () => Number((await viewBox(phone)).split(/\s+/)[2])
    const wide = await width()
    const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await touch('touchStart', [[mid.x - 40, mid.y], [mid.x + 40, mid.y]])
    for (let i = 1; i <= 10; i++) await touch('touchMove', [[mid.x - 40 - 10 * i, mid.y], [mid.x + 40 + 10 * i, mid.y]])
    await touch('touchEnd', [])
    await phone.waitForTimeout(600)
    expect(await width(), 'two fingers pinch').not.toBe(wide)

    // A finger that pans from a board's rule control changes no rule (engine ruleControlsLayer: only a tap is a tap; a
    // second finger on a control is covered by the engine's unit test rule-control-stray-tap.test.ts).
    const rules = () => phone.locator('[data-rule-control]').evaluateAll(els => els.map(el => el.getAttribute('aria-label')).join('|'))
    // A tap on a lane's name shows the board's controls. The pan and the pinch may have left the names outside the screen,
    // so the board is fitted to it first, as a person would.
    await phone.locator('.slatebox-zoom-slider').getByRole('button', { name: 'Fit to screen' }).tap()
    await phone.waitForTimeout(1200)
    const lane = await phone.evaluate(() => {
      const n = window.slate.v2.nodes.allNodes.find(o => /^lane-/.test(o.options?.id || ''))
      const r = n?.svgGroup.node.getBoundingClientRect()
      return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null
    })
    expect(lane, 'a lane\'s name on the slate').not.toBeNull()
    expect(await phone.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('#slateCanvas')), lane), 'the name can be tapped').toBe(true)
    await phone.touchscreen.tap(lane.x, lane.y)
    await expect.poll(() => phone.locator('[data-rule-control^="capacity-"]').count(), { timeout: 10000 }).toBeGreaterThan(0)
    const control = await phone.evaluate(() => {
      const area = document.querySelector('#slateCanvas').getBoundingClientRect()
      for (const el of document.querySelectorAll('[data-rule-control^="capacity-"]')) {
        const r = el.getBoundingClientRect()
        const at = { x: r.x + r.width / 2, y: r.y + r.height / 2 }
        if (r.width > 0 && at.y > area.top + 40 && at.y < area.bottom - 140) return at
      }
      return null
    })
    expect(control, 'a rule control in view').not.toBeNull()
    {
      const ruled = await rules()
      await touch('touchStart', [[control.x, control.y]])
      for (let i = 1; i <= 8; i++) await touch('touchMove', [[control.x - 12 * i, control.y + 12 * i]])
      await touch('touchEnd', [])
      await phone.waitForTimeout(1500)
      expect(await rules(), 'a pan from a rule control changes no rule').toBe(ruled)
    }

    // 3. "+ Add": the simple tools, and the hint once. A new note lands in the middle of the view: the view moves to
    // empty canvas first, so the note is a note (dropped on a board's lane it would become that board's card).
    await phone.evaluate(async () => {
      const v2 = window.slate.v2
      const area = document.querySelector('#slateCanvas').getBoundingClientRect()
      const clear = () => {
        const cx = area.left + area.width / 2; const cy = area.top + area.height / 2
        return !v2.nodes.allNodes.some(n => {
          const r = n.svgGroup.node.getBoundingClientRect()
          return r.width > 0 && cx > r.left - 120 && cx < r.right + 120 && cy > r.top - 120 && cy < r.bottom + 120
        })
      }
      for (const step of [{ x: 600, y: 0 }, { x: -1200, y: 0 }, { x: 600, y: 900 }, { x: 0, y: -1800 }]) {
        if (clear()) return
        v2.panBy(step)
        await new Promise(r => setTimeout(r, 200))
      }
    })
    const notes = await noteCount(phone)
    await bar.locator('.sb-add').tap()
    const sheet = phone.locator('#sb-add-sheet')
    await expect(sheet).toBeVisible()
    for (const name of ['Note', 'Text']) await expect(sheet.getByRole('button', { name, exact: true })).toBeVisible()
    for (const name of ['Line', 'Draw', 'Custom shape']) await expect(sheet.getByRole('button', { name, exact: true })).toHaveCount(0)
    await expect(sheet.locator('.sb-hint')).toHaveText('More tools on a larger screen.')
    await thumbSized(sheet.getByRole('group', { name: 'Add' }), 'the add sheet')
    await shot(phone, 'add')
    await sheet.getByRole('button', { name: 'Note', exact: true }).tap()
    await expect.poll(() => noteCount(phone), { timeout: 15000 }).toBe(notes + 1)
    // An inline editor may open on the new note: Escape keeps whatever it holds.
    if (await phone.locator('.sb-inline-editor').isVisible().catch(() => false)) await phone.keyboard.press('Escape')
    const added = await phone.evaluate(() => {
      const all = window.slate.v2.nodes.allNodes
      return all[all.length - 1].id
    })

    // 4. Text: a tap on the note selects it; its bar's Text opens the words in a sheet sized for the phone.
    await tapNote(phone, added)
    const noteBar = phone.locator('.sb-style-bar[data-mode="phone"][data-simple="true"]')
    await expect(noteBar).toBeVisible({ timeout: 15000 })
    await expect(noteBar.getByRole('button', { name: 'More' })).toHaveCount(0)
    await thumbSized(noteBar, 'the note bar')
    await noteBar.getByRole('button', { name: 'Edit text' }).tap()
    const textSheet = phone.getByRole('dialog', { name: 'Edit text' })
    await expect(textSheet).toBeVisible({ timeout: 15000 })
    const words = `From my phone ${tag}`
    await textSheet.getByLabel('Note text').fill(words)
    await shot(phone, 'text')
    await thumbSized(textSheet.locator('.sb-text-sheet-actions'), 'the text sheet')
    await textSheet.getByRole('button', { name: 'Save' }).tap()
    await expect(textSheet).toHaveCount(0)
    await expect.poll(() => phone.evaluate((id) => window.slate.v2.getNode(id)?.options?.text, added), { timeout: 15000 }).toBe(words)
    await expect.poll(() => saved(phone, { text: words }), { timeout: 30000 }).toBe(true)

    // 4b. Connect to… (2026-12-12): tap the note, Connect, then tap another note: one plain line, saved. The other note
    // is a plain one (not a smart component's card, whose rule takes no line), brought on screen by a pan if needed.
    const other = await phone.evaluate((aid) => {
      const v2 = window.slate.v2
      return v2.nodes.allNodes.find(n => n.id !== aid && !n.options?.isComment && !n.options?.isLocked && !n.options?.sbRole && !v2.governanceOf?.(n))?.id ?? null
    }, added)
    if (other) {
      await tapNote(phone, added)
      await expect(noteBar).toBeVisible({ timeout: 15000 })
      await noteBar.getByRole('button', { name: 'Connect to another note' }).tap()
      const connecting = phone.getByRole('status', { name: 'Connecting notes' })
      await expect(connecting).toBeVisible()
      await expect(connecting).toContainText('Tap the note to connect to.')
      await expect(noteBar).toHaveCount(0)
      await thumbSized(connecting, 'the connecting chip')
      await shot(phone, 'connect')
      // Cancel ends it with no line; Connect again, and the tap on the other note connects
      await connecting.getByRole('button', { name: 'Cancel' }).tap()
      await expect(connecting).toHaveCount(0)
      await tapNote(phone, added)
      await noteBar.getByRole('button', { name: 'Connect to another note' }).tap()
      await expect(connecting).toBeVisible()
      await phone.evaluate(async (bid) => {
        const v2 = window.slate.v2
        const area = document.querySelector('#slateCanvas').getBoundingClientRect()
        // The connecting chip sits over the canvas (bottom 176 px since r2w2's phone fix): the note to tap must be above it,
        // or the tap lands on the chip (a 390-wide phone put the other note under it).
        const chip = document.querySelector('[role="status"][aria-label="Connecting notes"]')?.getBoundingClientRect()
        const floor = Math.min(area.bottom - 140, chip ? chip.top - 40 : Infinity)
        const center = () => { const r = v2.getNode(bid).svgGroup.node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }
        const inside = (p) => p.x > area.left + 20 && p.x < area.right - 20 && p.y > area.top + 80 && p.y < floor
        const middle = () => ({ x: area.left + area.width / 2, y: (area.top + 80 + floor) / 2 })
        for (let tries = 0; tries < 4 && !inside(center()); tries += 1) {
          const at = center()
          const delta = { x: middle().x - at.x, y: middle().y - at.y }
          v2.panBy(delta)
          await new Promise(r => setTimeout(r, 200))
          if (!inside(center()) && Math.hypot(center().x - middle().x, center().y - middle().y) > Math.hypot(delta.x, delta.y)) {
            v2.panBy({ x: -2 * delta.x, y: -2 * delta.y })
            await new Promise(r => setTimeout(r, 200))
          }
        }
      }, other)
      await tapNote(phone, other)
      await expect(connecting).toHaveCount(0)
      await expect.poll(() => phone.evaluate(({ a, b }) => window.slate.v2.getNode(a).relationships.hasAssociationId(`${a}->${b}`), { a: added, b: other }), { timeout: 15000 }).toBe(true)
      await expect.poll(() => saved(phone, { line: [added, other] }), { timeout: 30000 }).toBe(true)
      // the phone's own limit is back: no line from a note's handles
      expect(await phone.evaluate((a) => window.slate.v2.capabilitiesOf(window.slate.v2.getNode(a)).canConnect, added)).toBe(false)
    }

    // 5. Delete. Connect panned the view to the note it connected to (as it should), so the added note is brought back on
    // screen before it is tapped; without this the tap missed and Delete removed the other, selected note (r2w2-1213 walk).
    await phone.evaluate(async (bid) => {
      const v2 = window.slate.v2; const area = document.querySelector('#slateCanvas').getBoundingClientRect()
      const center = () => { const r = v2.getNode(bid).svgGroup.node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }
      const inside = (p) => p.x > area.left + 20 && p.x < area.right - 20 && p.y > area.top + 80 && p.y < area.bottom - 140
      for (let t = 0; t < 4 && !inside(center()); t += 1) { const at = center(); const d = { x: area.left + area.width / 2 - at.x, y: area.top + area.height / 2 - at.y }; v2.panBy(d); await new Promise(r => setTimeout(r, 200))
        if (!inside(center()) && Math.hypot(center().x - (area.left + area.width / 2), center().y - (area.top + area.height / 2)) > Math.hypot(d.x, d.y)) { v2.panBy({ x: -2 * d.x, y: -2 * d.y }); await new Promise(r => setTimeout(r, 200)) } }
      if (!inside(center())) throw new Error('the added note could not be brought on screen before Delete')
    }, added)
    await tapNote(phone, added)
    await expect(noteBar).toBeVisible({ timeout: 15000 })
    await noteBar.getByRole('button', { name: 'Delete' }).tap()
    await expect.poll(() => phone.evaluate((id) => Boolean(window.slate.v2.getNode(id)), added), { timeout: 15000 }).toBe(false)
    await expect.poll(() => saved(phone, { gone: added }), { timeout: 30000 }).toBe(true)

    // 6. Ask Slatebox, through the existing chat.
    await bar.locator('[data-conversation-toggle]').tap()
    await expect(chat).toBeVisible({ timeout: 30000 })
    await expect(chat.getByRole('textbox').first()).toBeVisible({ timeout: 30000 })
    await shot(phone, 'ask')
    await bar.locator('[data-conversation-toggle]').tap()
    await expect(chat).toBeHidden()

    // 7. Share: the existing share sheet, filling the phone's screen.
    const share = phone.locator('.sb-board-share')
    await expect(share).toBeVisible()
    expect((await share.boundingBox()).height).toBeGreaterThanOrEqual(36)
    await share.tap()
    const dialog = phone.getByRole('dialog', { name: 'Share this slate' })
    await expect(dialog).toBeVisible({ timeout: 15000 })
    const paper = await dialog.boundingBox()
    expect(Math.round(paper.width)).toBe(profile.viewport.width)
    expect(Math.round(paper.height)).toBeGreaterThanOrEqual(profile.viewport.height - 2)
    expect((await dialog.getByRole('button', { name: 'Done' }).boundingBox()).height).toBeGreaterThanOrEqual(44)
    await phone.waitForTimeout(500) // the sheet's fade-in, for the picture
    await shot(phone, 'share')
    await dialog.getByRole('button', { name: 'Done' }).tap()
    await expect(dialog).toBeHidden()

    // The slate menu leaves off the larger-screen tools and says so once.
    await phone.getByRole('button', { name: 'Slate settings and actions' }).first().tap()
    const menu = phone.getByRole('dialog', { name: 'Slate' })
    await expect(menu.getByText('Rename', { exact: true })).toBeVisible({ timeout: 10000 })
    for (const name of ['Run a session', 'Vote and timer', 'Private ideas', 'Embed', 'Import a diagram']) await expect(menu.getByText(name, { exact: true })).toHaveCount(0)
    await expect(menu.locator('[data-menu-footer]')).toHaveText('More tools on a larger screen.')
    await menu.getByRole('menuitem', { name: 'Import and export' }).tap()
    await expect(menu.getByRole('menuitem', { name: /^Export/ })).toBeVisible()
    for (const name of ['Embed', 'Import a diagram']) await expect(menu.getByText(name, { exact: true })).toHaveCount(0)
    await phone.keyboard.press('Escape')

    expect(errors).toEqual([])
    await context.close()
  })
}

test('a phone: building a smart component still waits for a larger screen, and makes no guest', async ({ browser }) => {
  const { defaultBrowserType, ...profile } = devices['iPhone 13']
  const context = await browser.newContext({ ...profile })
  const visitor = await context.newPage()
  await visitor.goto(ORIGIN + '/new#build')
  await expect(visitor.getByTestId('phone-view-gate')).toContainText('Building smart components needs a larger screen.', { timeout: 60000 })
  await expect(visitor.getByRole('link', { name: 'Start a slate instead' })).toBeVisible()
  await visitor.waitForTimeout(3000)
  expect(visitor.url()).not.toMatch(/\/canvas\//)
  expect(await visitor.evaluate(() => window.Meteor?.userId?.() ?? null)).toBeNull()
  if (SHOTS) await visitor.screenshot({ path: `${SHOTS}/iphone13-build-gate.png` })
  await context.close()
})

test('a desktop window, wide or narrow (a fine pointer), keeps the full tools', async ({ browser }) => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()
    await page.goto(ORIGIN + '/new?empty=1')
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
    await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 60000 })
    await gotIt(page)
    expect(await page.evaluate(() => window.slate.v2.isReadOnly())).toBe(false)
    await expect(page.locator('[data-phone-mode]')).toHaveCount(0)
    await expect(page.locator('.sb-board-share')).toBeVisible()
    if (viewport.width > 600) {
      await expect(page.locator('.sb-add-dock')).toBeVisible()
      await expect(page.locator('.sb-canvas-bar .sb-add')).toHaveCount(0)
    } else {
      // A narrow desktop window: "+ Add" in the bar with every tool, as before.
      const chat = page.locator('aside[aria-label="Ask Slatebox"]')
      // The slate opens its conversation by itself, and it lies over most of a narrow canvas. A press in the first 0.8 s it
      // is in sight still means "open it" (conversation-toggle.mjs), so it is closed as a person does: seen, then pressed.
      await expect(chat).toBeVisible({ timeout: 30000 })
      await page.waitForTimeout(ARRIVAL_SETTLE_MS + 200)
      await page.locator('.sb-canvas-bar [data-conversation-toggle]').click()
      await expect(chat).toBeHidden()
      await page.locator('.sb-canvas-bar .sb-add').click()
      const sheet = page.locator('#sb-add-sheet')
      for (const name of ['Note', 'Line', 'Draw', 'Custom shape']) await expect(sheet.getByRole('button', { name, exact: true })).toBeVisible()
      await expect(sheet.locator('.sb-hint')).toHaveCount(0)
      await sheet.getByRole('button', { name: 'Close' }).click()
    }
    // A note made with a double-click may still grow lines and turn. The double-click lands on open canvas: what the empty
    // slate says in the middle (SlateWelcome: a card, or with the studio on a card or one button) covers only itself, and a
    // double-click on it makes nothing by design, so the point is the canvas's top left quarter clear of it.
    const box = await canvas(page).boundingBox()
    const at = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3 }
    await expect(page.locator('[data-slate-welcome]').first()).toBeVisible({ timeout: 30000 })
    const card = await page.locator('[data-slate-welcome]').first().evaluate((el, { x, y }) => {
      const over = [...el.querySelectorAll('section, button')].map((one) => one.getBoundingClientRect()).find((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
      return over ? { x: over.left, y: over.top } : null
    }, at)
    if (card) {
      at.x = Math.max(box.x + 12, (box.x + card.x) / 2)
      at.y = Math.max(box.y + 12, (box.y + card.y) / 2)
    }
    await page.mouse.dblclick(at.x, at.y)
    await expect.poll(() => noteCount(page), { timeout: 15000 }).toBeGreaterThan(0)
    await page.keyboard.press('Escape')
    const caps = await page.evaluate(() => window.slate.v2.capabilitiesOf(window.slate.v2.nodes.allNodes[0]))
    expect({ connect: caps.canConnect, rotate: caps.canRotate }).toEqual({ connect: true, rotate: true })
    await context.close()
  }
})
