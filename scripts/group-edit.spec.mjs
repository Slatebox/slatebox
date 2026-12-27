// Editing inside a group on an infographic copy, in a browser (owner report 2026-12-07, a copy of the SOC 2 path
// infographic: "how do I edit these individually?" — dots on the card and the page, dots that grew with the zoom,
// a line's ends showing between the numbers, and titles that would not open for typing). A fresh visitor with no
// login token, asserted before anything is done (AGENTS.md: a reused session silently resumes a login):
//   1. the library item's read-only view shows no plug dots and no line ends;
//   2. on a page of this person's own, laid out from the same facts as a numbered path (the library's own is drawn as
//      a poster, with no step lines): the engine's stylesheet is in, so no line end shows until its line is hovered,
//      and hovering a step line shows only that line's two ends;
//   3. one click on a title selects its group; a double-click goes inside on that title with its editor open, the
//      chip at the top names it, and the words typed are saved (they survive a reload); Exit group steps out;
//      a description edits the same way;
//   4. inside the group, only the hovered note shows dots, four, 9 screen px at two zooms, 12 px from its edge; the
//      section card and the page show none; outside the group its members show none;
//   5. a line added, deleted and added again leaves the dots and the line ends as they were.
//
// Against a running app that makes infographics (SLATEBOX_INFOGRAPHICS=1; a local Meteor run, never TEST or PROD for
// this walk; TEST only after a ship):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3991 npx playwright test -c playwright.config.mjs group-edit.spec.mjs
// SLATEBOX_ITEM names the library item (default soc-2-path-in-8-steps); SLATEBOX_SHOTS a folder for screenshots;
// SLATEBOX_CHROMIUM a Chromium executable.
import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { SOC2_PATH } from '../web/app/imports/api/common/library-infographics/index.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3991'
const ITEM = process.env.SLATEBOX_ITEM || 'soc-2-path-in-8-steps'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.use({ ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {}), viewport: { width: 1440, height: 900 } })
test.setTimeout(300000)
test.describe.configure({ mode: 'serial' })

const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)

/** No login token and no user: a true visitor. */
async function assertVisitor(page) {
  await page.goto(`${ORIGIN}/library`)
  await page.evaluate(() => { localStorage.removeItem('Meteor.loginToken'); localStorage.removeItem('meteor_token') })
  await page.reload()
  await page.waitForFunction(() => window.Package?.meteor?.Meteor?.status?.().connected, null, { timeout: 120000 })
  expect(await page.evaluate(() => localStorage.getItem('Meteor.loginToken'))).toBeNull()
  expect(await page.evaluate(() => window.Package.meteor.Meteor.userId())).toBeNull()
}

/** The line ends and plug dots a person can see in `root` (opacity and display as the page draws them). */
const chrome = (page, root = '#slateCanvas') => page.evaluate((root) => {
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (!r.width) return false
    for (let e = el; e && e instanceof Element; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
    }
    return true
  }
  const all = (sel) => [...document.querySelectorAll(`${root} ${sel}`)]
  return {
    ends: all('.connector-handle').length,
    endsShown: all('.connector-handle').filter(shown).length,
    endsTakePointer: all('.connector-handle').filter((el) => getComputedStyle(el).pointerEvents !== 'none').length,
    marksShown: all('.connector-handle-glyph').filter(shown).length,
    dots: all('.connection-handle').filter(shown).map((el) => {
      const r = el.getBoundingClientRect()
      return { cls: el.getAttribute('class'), w: Math.round(r.width * 10) / 10, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }
    }),
  }
}, root)

/** The note with these words (trimmed), its id and its place on screen. */
const noteByText = (page, text) => page.evaluate((text) => {
  const n = window.slate.v2.nodes.allNodes.find((x) => String(x.options.text || '').trim() === text)
  if (!n) return null
  const r = n.svgGroup.node.getBoundingClientRect()
  return { id: n.options.id, groupId: n.options.groupId || null, role: n.options.sbRole || null, x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }
}, text)

/** A point over a note of this role that no other note covers (the topmost note there is that one). */
const openPointOf = (page, role) => page.evaluate((role) => {
  const n = window.slate.v2.nodes.allNodes.find((x) => x.options.sbRole === role)
  if (!n) return null
  const r = n.svgGroup.node.getBoundingClientRect()
  for (let fy = 0.04; fy < 1; fy += 0.04) {
    for (let fx = 0.04; fx < 1; fx += 0.04) {
      const x = r.x + r.width * fx, y = r.y + r.height * fy
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue
      const top = document.elementFromPoint(x, y)?.closest?.('[data-node-id]')
      if (top?.getAttribute('data-node-id') === n.options.id) return { id: n.options.id, x, y }
    }
  }
  return null
}, role)

const state = (page) => page.evaluate(() => {
  const v2 = window.slate.v2
  return {
    entered: v2.getEnteredGroupId(),
    selected: v2.getSelectedNodes().map((n) => String(n.options.text || '').trim()),
    editors: document.querySelectorAll('#slateCanvas .sb-inline-editor').length,
    crumb: document.querySelector('.sb-group-crumb')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    outline: document.querySelectorAll('#slateCanvas .sb-entered-group').length,
  }
})

/** Park the pointer off the slate, then hover (x, y) and let the dots settle. */
async function hover(page, x, y) {
  await page.mouse.move(4, 896)
  await page.waitForTimeout(300)
  await page.mouse.move(x, y, { steps: 4 })
  await page.waitForTimeout(400)
}

let shared = null
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  shared = { context, page, errors, shareId: null }
})
test.afterAll(async () => {
  if (!shared) return
  const gone = await shared.page.evaluate(async () => {
    try { const answer = await window.Package.meteor.Meteor.callAsync('users.delete'); return answer === true ? 'deleted' : `not deleted: users.delete answered ${answer}` } catch (e) { return `not deleted: ${e?.reason || e?.message}` }
  }).catch((e) => `not deleted: ${e.message}`)
  console.log(`cleanup: guest ${gone}; page errors: ${shared.errors.length ? shared.errors.join(' | ') : 'none'}`)
  await shared.context.close()
})

test('1. the read-only library view shows no plug dots and no line ends', async () => {
  const { page } = shared
  await assertVisitor(page)
  await page.goto(`${ORIGIN}/library/${ITEM}`)
  const live = page.locator('[data-library-live-slate]')
  await expect(live).toHaveAttribute('data-state', 'ready', { timeout: 60000 })
  const box = await live.boundingBox()
  for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.45], [0.2, 0.6]]) {
    await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 3 })
    await page.waitForTimeout(300)
    const seen = await chrome(page, '[data-library-live-slate]')
    expect(seen.dots, 'no plug dots on a read-only slate').toEqual([])
    expect(seen.endsShown + seen.marksShown, 'no line ends on a read-only slate').toBe(0)
  }
  await shot(page, '1-library-view')
})

test('2. on their own page no line end shows until its line is hovered, and then only that line\'s two', async () => {
  const { page } = shared
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => Boolean(window.Accounts), null, { timeout: 60000 })
  await page.evaluate(({ email, password }) => new Promise((resolve, reject) => window.Accounts.createUser({ email, password, profile: { firstName: 'Group', lastName: 'Editor' } }, (err) => (err ? reject(err) : resolve()))),
    { email: `group-edit-${randomBytes(4).toString('hex')}@slatebox.invalid`, password: randomBytes(12).toString('hex') + 'A1!' })
  await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()), null, { timeout: 30000 })
  const made = await page.evaluate((input) => window.Meteor.callAsync('infographics.create', input).catch((e) => ({ outcome: e.reason || e.message })), { content: SOC2_PATH.content, ...SOC2_PATH.look })
  expect(made.outcome).toBe('saved')
  shared.shareId = made.shareId
  await page.goto(`${ORIGIN}/canvas/${shared.shareId}`)
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 20 && window.Package?.meteor?.Meteor?.userId(), null, { timeout: 90000 })
  await page.waitForTimeout(2500)
  await page.mouse.move(4, 896)
  await page.waitForTimeout(300)
  const atRest = await chrome(page)
  console.log(`at rest: ${JSON.stringify({ ...atRest, dots: atRest.dots.length })}`)
  expect(atRest.ends, 'the step lines have ends').toBeGreaterThan(0)
  expect(atRest.endsShown, 'no line end shows at rest').toBe(0)
  expect(atRest.marksShown, 'no end mark shows at rest').toBe(0)
  expect(atRest.endsTakePointer, 'no hidden line end catches the pointer').toBe(0)
  await shot(page, '2-copy-at-rest')

  // Hover the middle of the step line from 3 to 4: its two ends show, nothing else.
  const mid = await page.evaluate(() => {
    const v2 = window.slate.v2
    const id = (t) => v2.nodes.allNodes.find((x) => String(x.options.text || '').trim() === t && x.options.sbRole === 'badge')?.options.id
    const line = document.querySelector(`#slateCanvas path[data-source-node-id="${id('3')}"][data-target-node-id="${id('4')}"]`)
      || document.querySelector(`#slateCanvas [data-source-node-id="${id('3')}"]`)
    if (!line?.getTotalLength) return null
    const p = line.getPointAtLength(line.getTotalLength() / 2)
    const s = new DOMPoint(p.x, p.y).matrixTransform(line.getScreenCTM())
    return { x: s.x, y: s.y }
  })
  expect(mid, 'the 3 to 4 step line').not.toBeNull()
  await hover(page, mid.x, mid.y)
  const onLine = await chrome(page)
  expect(onLine.endsShown, 'that line\'s two ends').toBe(2)
  expect(onLine.marksShown).toBeLessThanOrEqual(2)
  await shot(page, '2b-hover-step-line')
})

test('3. a double-click goes inside the group on a title with its editor open; the words are saved; Exit steps out', async () => {
  const { page } = shared
  const title = await noteByText(page, 'Pick criteria')
  expect(title, 'the "Pick criteria" title').not.toBeNull()
  expect(title.groupId, 'it is in a group').toBeTruthy()

  // One click: the whole group.
  await page.mouse.click(title.cx, title.cy)
  await page.waitForTimeout(600)
  const one = await state(page)
  expect(one.entered).toBeNull()
  expect(one.selected.length).toBeGreaterThan(1)

  // A double-click: inside the group, on the title, its editor open, the chip naming it.
  await page.mouse.move(4, 896)
  await page.waitForTimeout(500)
  const again = await noteByText(page, 'Pick criteria')
  await page.mouse.dblclick(again.cx, again.cy)
  await page.waitForTimeout(400)
  const inside = await state(page)
  expect(inside.entered).toBe(title.groupId)
  expect(inside.selected).toEqual(['Pick criteria'])
  expect(inside.editors, 'the editor opened in the same gesture').toBe(1)
  expect(inside.outline, 'the group is outlined').toBe(1)
  expect(inside.crumb).toContain('Group')
  expect(inside.crumb).toContain('Pick criteria')
  expect(inside.crumb).toContain('Exit group')
  await shot(page, '3-editing-title')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Pick your criteria')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate((id) => window.slate.v2.nodes.allNodes.find((x) => x.options.id === id)?.options.text, title.id)).toBe('Pick your criteria')
  await expect.poll(async () => page.evaluate(async ({ shareId, id }) => {
    const answer = await window.Package.meteor.Meteor.callAsync('slates.open', { shareId })
    return answer?.slateBase?.nodes?.find((x) => x.options.id === id)?.options.text
  }, { shareId: shared.shareId, id: title.id }), { timeout: 30000 }).toBe('Pick your criteria')

  // Exit group: back to the whole group, the chip and the outline gone.
  await page.locator('.sb-group-crumb-exit').click()
  await page.waitForTimeout(300)
  const out = await state(page)
  expect(out.entered).toBeNull()
  expect(out.crumb).toBeNull()
  expect(out.outline).toBe(0)
  expect(out.selected.length).toBeGreaterThan(1)

  // A description edits the same way (the group is selected: a double-click goes straight in).
  const body = await noteByText(page, 'Security, plus any of the other four you need.')
  expect(body).not.toBeNull()
  await page.mouse.dblclick(body.cx, body.cy)
  await page.waitForTimeout(400)
  expect((await state(page)).editors).toBe(1)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Security, and any others you need.')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate((id) => window.slate.v2.nodes.allNodes.find((x) => x.options.id === id)?.options.text, body.id)).toBe('Security, and any others you need.')
  await expect.poll(async () => page.evaluate(async ({ shareId, id }) => {
    const answer = await window.Package.meteor.Meteor.callAsync('slates.open', { shareId })
    return answer?.slateBase?.nodes?.find((x) => x.options.id === id)?.options.text
  }, { shareId: shared.shareId, id: body.id }), { timeout: 30000 }).toBe('Security, and any others you need.')

  // Escape steps back: the note, then the group, then nothing.
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  expect((await state(page)).entered).toBeNull()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  expect((await state(page)).selected).toEqual([])

  // The words survive a reload.
  await page.reload()
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 20, null, { timeout: 90000 })
  expect(await noteByText(page, 'Pick your criteria')).not.toBeNull()
  expect(await noteByText(page, 'Security, and any others you need.')).not.toBeNull()
})

test('4. dots: only on the hovered note inside the entered group, 9 px at any zoom; none on the card, the page or a closed group', async () => {
  const { page } = shared
  await page.waitForTimeout(1500)
  // Outside the group: a member shows no dots.
  const badge = await noteByText(page, '3')
  await hover(page, badge.cx, badge.cy)
  expect((await chrome(page)).dots, 'a closed group\'s member shows no dots').toEqual([])

  // Inside: the hovered badge shows its four, small, each 12 px out from its edge.
  // (entered on another member, Scope, so badge 3 is only hovered)
  await page.evaluate(() => {
    const v2 = window.slate.v2
    const n = v2.nodes.allNodes.find((x) => String(x.options.text || '').trim() === 'Scope')
    v2.enterGroup(n.options.groupId, n)
  })
  for (const zoom of [null, 1.6]) {
    if (zoom) {
      await page.evaluate((z) => {
        const v2 = window.slate.v2
        const n = v2.nodes.allNodes.find((x) => String(x.options.text || '').trim() === '3' && x.options.sbRole === 'badge')
        const r = n.svgGroup.node.getBoundingClientRect()
        v2.zoomAtPoint(z, { x: r.x + r.width / 2, y: r.y + r.height / 2 })
      }, zoom)
      await page.waitForTimeout(600)
    }
    const b = await noteByText(page, '3')
    await hover(page, b.cx, b.cy)
    const seen = await chrome(page)
    const near = seen.dots.filter((d) => d.cx > b.x - 40 && d.cx < b.x + b.w + 40 && d.cy > b.y - 40 && d.cy < b.y + b.h + 40)
    console.log(`zoom ${zoom ?? 'fit'}: ${seen.dots.length} dots, ${near.length} round badge 3, sizes ${near.map((d) => d.w).join(',')}`)
    expect(near, `four dots round the hovered badge (zoom ${zoom ?? 'fit'})`).toHaveLength(4)
    for (const d of near) expect(Math.abs(d.w - 9), `dot size ${d.w}`).toBeLessThanOrEqual(1)
    const top = near.find((d) => d.cls.includes('connection-handle-top'))
    expect(Math.abs(b.y - top.cy - 12), 'top dot 12 px over the badge').toBeLessThanOrEqual(3)
    // only the hovered note and the selected one may show dots
    expect(seen.dots.length).toBeLessThanOrEqual(8)
    await shot(page, `4-dots-${zoom ?? 'fit'}`)
  }

  // The section card and the page behind it show none, even with the group entered.
  await page.evaluate(() => window.slate.v2.fitToContent())
  await page.waitForTimeout(800)
  for (const role of ['card', 'backdrop']) {
    const at = await openPointOf(page, role)
    expect(at, `an open point on the ${role}`).not.toBeNull()
    await hover(page, at.x, at.y)
    const seen = await chrome(page)
    const sel = await page.evaluate(() => window.slate.v2.getSelectedNodes().map((n) => n.options.id))
    // the selected member keeps its own; the hovered card or page adds none
    expect(seen.dots.length, `no dots from the ${role}`).toBeLessThanOrEqual(sel.length === 1 ? 4 : 0)
    await shot(page, `4b-hover-${role}`)
  }
})

test('5. a line added, deleted and added again leaves the dots and the line ends as they were', async () => {
  const { page } = shared
  await page.evaluate(() => {
    const v2 = window.slate.v2
    v2.clearSelection()
    const n = v2.nodes.allNodes.find((x) => String(x.options.text || '').trim() === '5' && x.options.sbRole === 'badge')
    v2.enterGroup(n.options.groupId, v2.nodes.allNodes.find((x) => String(x.options.text || '').trim() === 'Scope'))
  })
  const look = async () => {
    const b = await noteByText(page, '5')
    await hover(page, b.cx, b.cy)
    const seen = await chrome(page)
    const near = seen.dots.filter((d) => d.cx > b.x - 40 && d.cx < b.x + b.w + 40 && d.cy > b.y - 40 && d.cy < b.y + b.h + 40)
    await page.mouse.move(4, 896)
    await page.waitForTimeout(400)
    const rest = await chrome(page)
    return { dots: near.map((d) => `${d.cls}:${Math.round(d.w)}`).sort().join('|'), endsShown: rest.endsShown, marksShown: rest.marksShown }
  }
  const before = await look()
  expect(before.dots.split('|')).toHaveLength(4)
  const link = (add) => page.evaluate((add) => {
    const v2 = window.slate.v2
    const five = v2.nodes.allNodes.find((x) => String(x.options.text || '').trim() === '5' && x.options.sbRole === 'badge')
    const label = v2.nodes.allNodes.find((x) => String(x.options.text || '').trim() === 'Collect evidence')
    if (add) five.relationships.addAssociation(label)
    else five.relationships.removeAssociation(label.options.id)
    return five.relationships.associations.map((a) => a.childId).includes(label.options.id)
  }, add)
  expect(await link(true)).toBe(true)
  await page.waitForTimeout(500)
  const withLine = await look()
  expect(await link(false)).toBe(false)
  await page.waitForTimeout(500)
  const deleted = await look()
  expect(await link(true)).toBe(true)
  await page.waitForTimeout(500)
  const again = await look()
  console.log(JSON.stringify({ before, withLine, deleted, again }))
  for (const now of [withLine, deleted, again]) expect(now).toEqual(before)
  expect(before.endsShown + before.marksShown).toBe(0)
  await shot(page, '5-line-again')
})
