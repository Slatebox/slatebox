// Drilling between stacked slates, in a real browser on a deployed app (owner 2026-12-03, Living architecture: "it
// would be cool if the slates stacked on each other, and we kept using the zoom effect for drilling in and out
// between the stacks? There is a navigation component right now in the upper left that is a breadcrumb - text
// alignment there could be better").
//
// One disposable guest (marked as a probe) makes three slates, each opening the next: Top ("Containers ›" opens
// Middle, plus a note linking to a web page), Middle ("Components ›" opens Leaf), and Leaf. Then, at 1440:
//   - the note that opens a slate is a pile (no blue dot), the web link's badge is outlined, and the hint over the
//     pile says what is inside;
//   - two levels in and back out (a click, a focused pile and Enter, Alt+↑, a crumb, the browser's Back): each step
//     zooms (the camera's view changes over many frames), a veil covers the canvas between the two slates, the
//     loading screen never shows without it, and the status line says where you are;
//   - the breadcrumb's words sit centered in its pill (within 1.5 px), the slate above is named as it was shown,
//     and no note sits under the breadcrumb;
// and with reduced motion: the same steps with no zoom (the view is set at once). The guest is deleted at the end.
//
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs drill-zoom.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome). SLATEBOX_SHOTS=<dir> saves pictures.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
const P = (u) => u + (u.includes('?') ? '&' : '?') + 'probe=1'
const launch = process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }
test.use(launch)
test.describe.configure({ mode: 'serial' })
test.setTimeout(300000)

let ua = null
let desktop = null
let storage = null
const S = {}
const N = {}

const shareIdOf = (page) => new URL(page.url()).pathname.split('/')[2]

async function probeAgent(browser) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const own = await page.evaluate(() => navigator.userAgent)
  await context.close()
  return own.replace('HeadlessChrome', 'Chrome') + ' slatebox-probe/1'
}

async function newSlate(page) {
  await page.goto(P(ORIGIN + '/new?empty=1'))
  await page.waitForURL(/\/canvas\/[A-Za-z0-9_-]+$/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.addNode && window.Package?.meteor?.Meteor?.userId(), null, { timeout: 90000 })
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 4000 }).catch(() => {})
  return shareIdOf(page)
}

async function stored(page, shareId) {
  return page.evaluate(async (id) => {
    const found = await window.Package.meteor.Meteor.callAsync('slates.open', { shareId: id }).catch(() => null)
    return found?.slateBase?.nodes?.length ?? 0
  }, shareId)
}

async function openInApp(page, shareId) {
  await page.evaluate((path) => { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }, `/canvas/${shareId}`)
  await page.waitForURL(new RegExp(`/canvas/${shareId}$`))
}

async function drawn(page, noteId) {
  await page.locator(`#slateCanvas [data-node-id="${noteId}"]`).first().waitFor({ state: 'visible', timeout: 90000 })
}

// What the page saw between two slates: the veil, the loading screen without it, and the view's width each frame.
async function watch(page) {
  await page.evaluate(() => {
    const w = (window.__drillWatch = { veil: 0, bare: 0, widths: [], live: true })
    const look = () => {
      const veil = document.querySelector('[data-drill-veil]')
      if (veil) w.veil += 1
      if (!veil && [...document.querySelectorAll('body *')].some((el) => el.childElementCount === 0 && el.textContent === 'Opening your slate…')) w.bare += 1
      const vb = window.slate?.v2?.canvas?.viewbox?.()
      if (vb?.width) w.widths.push(Math.round(vb.width * 100) / 100)
      if (w.live) requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
}
async function watched(page) {
  return page.evaluate(() => {
    const w = window.__drillWatch
    w.live = false
    return { veil: w.veil, bare: w.bare, distinct: new Set(w.widths).size }
  })
}

async function settled(page, noteId) {
  await drawn(page, noteId)
  await page.waitForFunction(() => !document.querySelector('[data-drill-veil]'), null, { timeout: 10000 })
  await page.waitForTimeout(900)
}

const spoken = (page) => page.locator('[role="status"][aria-live="polite"]').filter({ hasText: /Opened|Back to/ }).first()

// The breadcrumb: each item's words centered in the pill, and no note under it.
async function trailLayout(page) {
  return page.evaluate(() => {
    const nav = document.querySelector('[data-slate-trail]')
    if (!nav) return null
    const n = nav.getBoundingClientRect()
    const mid = n.top + n.height / 2
    const words = [...nav.querySelectorAll('li span:not([aria-hidden]), button span, [data-trail-current] span')]
      .filter((el) => el.textContent.trim() && el.getBoundingClientRect().height > 0)
      .map((el) => { const r = el.getBoundingClientRect(); return { text: el.textContent.trim(), off: Math.abs(r.top + r.height / 2 - mid) } })
    const notes = [...document.querySelectorAll('#slateCanvas [data-node-id]')].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0)
    const under = notes.filter((r) => r.left < n.right && n.left < r.right && r.top < n.bottom && n.top < r.bottom).length
    return { words, under, crumbs: [...nav.querySelectorAll('li')].map((li) => li.textContent.replace('›', '').trim()) }
  })
}

test.beforeAll(async ({ browser }) => {
  ua = await probeAgent(browser)
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: ua })
  const page = await context.newPage()
  desktop = { context, page, errors: [] }
  page.on('pageerror', (e) => desktop.errors.push(e.message))
  await page.goto(P(ORIGIN + '/login'))
  expect(await page.evaluate(() => localStorage.getItem('Meteor.loginToken'))).toBeNull()

  const make = async (key, notes) => {
    S[key] = await newSlate(page)
    const made = await page.evaluate((list) => {
      const v2 = window.slate.v2
      const out = {}
      for (const [name, o] of list) {
        const link = o.to ? { show: true, type: 'url', data: o.to.startsWith('http') ? o.to : `${location.origin}/canvas/${o.to}` } : undefined
        out[name] = v2.addNode({ shape: 'roundedrectangle', width: 240, height: 100, ...o, to: undefined, link }).options.id
      }
      return out
    }, notes)
    Object.assign(N, made)
    await expect.poll(() => stored(page, S[key]), { timeout: 30000 }).toBeGreaterThanOrEqual(notes.length)
  }
  await make('leaf', [['leafA', { x: 0, y: 0, text: 'Router' }], ['leafB', { x: 400, y: 0, text: 'Store' }]])
  await make('middle', [['toLeaf', { x: 0, y: 0, text: 'Components ›', backgroundColor: '#dbeafe', to: S.leaf }], ['midB', { x: 400, y: 200, text: 'Worker' }]])
  await make('top', [
    ['toMiddle', { x: 300, y: 300, text: 'Containers ›', backgroundColor: '#fde68a', to: S.middle }],
    ['web', { x: 700, y: 300, text: 'Source on GitHub', to: 'https://github.com/Slatebox/slatebox' }],
    ['corner', { x: -200, y: -150, text: 'Synced from drill/test @ 1234567', width: 300, height: 60 }],
  ])
  storage = await context.storageState()
})

test.afterAll(async () => {
  if (!desktop) return
  const gone = await desktop.page.evaluate(async () => {
    const M = window.Package.meteor.Meteor
    try { const answer = await M.callAsync('users.delete'); return answer === true ? 'deleted' : `not deleted: users.delete answered ${answer}` } catch (e) { return `not deleted: ${e?.reason || e?.message}` }
  }).catch((e) => `not deleted: ${e.message}`)
  console.log(`cleanup: guest ${gone}`)
  await desktop.context.close()
})

test('at 1440: piles for drill-ins, two levels in and back out with the zoom, a centered breadcrumb clear of the notes', async () => {
  const { page } = desktop
  // A fresh trail at the top slate: the session is emptied, then the top slate is LOADED (as a person opening it in
  // a new tab). beforeAll leaves the page on the top slate already, so an in-app step to the same URL would not
  // reopen it, and the trail's session (the slate and its links) would stay empty: the dive would then start a
  // fresh trail with nothing to announce. The in-app steps below are the drill's own.
  await page.evaluate(() => sessionStorage.clear())
  await page.goto(P(`${ORIGIN}/canvas/${S.top}`))
  await page.waitForFunction(() => window.slate?.v2 && window.Package?.meteor?.Meteor?.userId(), null, { timeout: 90000 })
  // (written once the slate's notes are loaded, a moment after the canvas is there)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('sb-slate-trail') ?? ''), { message: 'the top slate starts its trail', timeout: 30000 }).toContain(S.top)
  await settled(page, N.toMiddle)
  await expect(page.locator('[data-slate-trail]')).toBeVisible({ timeout: 30000 })

  // the pile, the outlined web badge, and the hint
  const pile = page.locator(`#slateCanvas [data-node-id="${N.toMiddle}"] .node-link-badge`)
  await expect(pile).toHaveAttribute('data-link-stack', /[123]/)
  expect(await pile.locator('.node-link-stack-card').count()).toBeGreaterThan(0)
  expect(await pile.locator('circle').count()).toBe(0)
  await expect(page.locator(`#slateCanvas [data-node-id="${N.web}"] .node-link-badge`)).toHaveAttribute('data-link-look', 'outline')
  const box = await page.locator(`#slateCanvas [data-node-id="${N.toMiddle}"]`).first().boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.locator('[data-drill-hint]')).toContainText('›')
  const topLabel = (await page.locator('[data-trail-current]').textContent()).trim()
  let layout = await trailLayout(page)
  expect(layout.under, 'no note under the breadcrumb').toBe(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/drill-top.png` })

  // in: a click on the one-line drill note
  await watch(page)
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForURL(new RegExp(`/canvas/${S.middle}$`), { timeout: 15000 })
  await settled(page, N.toLeaf)
  let w = await watched(page)
  expect(w.veil, 'a veil between the two slates').toBeGreaterThan(0)
  expect(w.bare, 'never the loading screen without the veil').toBe(0)
  expect(w.distinct, 'the camera zoomed (many views)').toBeGreaterThan(6)
  await expect(spoken(page)).toContainText('Opened')
  layout = await trailLayout(page)
  expect(layout.crumbs[0], 'the slate above keeps the name it was shown with').toBe(topLabel)
  expect(layout.crumbs[0]).not.toBe('Slate')
  for (const word of layout.words) expect(word.off, `"${word.text}" centered in the pill`).toBeLessThanOrEqual(1.5)
  expect(layout.under, 'no note under the breadcrumb').toBe(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/drill-middle.png` })

  // in again: the pile focused from the keyboard, Enter
  await watch(page)
  await page.locator(`#slateCanvas [data-node-id="${N.toLeaf}"] .node-link-badge`).focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(new RegExp(`/canvas/${S.leaf}$`), { timeout: 15000 })
  await settled(page, N.leafA)
  w = await watched(page)
  expect(w.bare).toBe(0)
  expect(w.distinct).toBeGreaterThan(6)
  layout = await trailLayout(page)
  expect(layout.crumbs.length).toBe(3)
  for (const word of layout.words) expect(word.off, `"${word.text}" centered in the pill`).toBeLessThanOrEqual(1.5)

  // out: Alt+↑ zooms back to the middle slate
  await watch(page)
  await page.mouse.click(5, 450)
  await page.keyboard.press('Alt+ArrowUp')
  await page.waitForURL(new RegExp(`/canvas/${S.middle}$`), { timeout: 15000 })
  await settled(page, N.toLeaf)
  w = await watched(page)
  expect(w.veil).toBeGreaterThan(0)
  expect(w.bare).toBe(0)
  expect(w.distinct).toBeGreaterThan(6)
  await expect(spoken(page)).toContainText('Back to')

  // out: the top crumb
  await watch(page)
  await page.locator('[data-slate-trail] li a').first().click()
  await page.waitForURL(new RegExp(`/canvas/${S.top}$`), { timeout: 15000 })
  await settled(page, N.toMiddle)
  w = await watched(page)
  expect(w.bare).toBe(0)
  expect(w.distinct).toBeGreaterThan(6)

  // the browser's Back: in again to the middle slate, under the veil
  await watch(page)
  await page.goBack()
  await page.waitForURL(new RegExp(`/canvas/${S.middle}$`), { timeout: 15000 })
  await settled(page, N.toLeaf)
  w = await watched(page)
  expect(w.veil).toBeGreaterThan(0)
  expect(w.bare).toBe(0)
  expect(desktop.errors, 'page errors').toEqual([])
})

test('reduced motion: the same steps, no zoom', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: ua, storageState: storage, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(P(`${ORIGIN}/canvas/${S.top}`))
    await page.waitForFunction(() => window.slate?.v2 && window.Package?.meteor?.Meteor?.userId(), null, { timeout: 90000 })
    await settled(page, N.toMiddle)
    await expect(page.locator('[data-slate-trail]')).toBeVisible({ timeout: 30000 })
    const box = await page.locator(`#slateCanvas [data-node-id="${N.toMiddle}"]`).first().boundingBox()
    await page.waitForTimeout(500)
    await watch(page)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForURL(new RegExp(`/canvas/${S.middle}$`), { timeout: 15000 })
    await settled(page, N.toLeaf)
    let w = await watched(page)
    expect(w.bare).toBe(0)
    // the slate left and the slate arrived at, and at most a fit between: no flight
    expect(w.distinct, 'no zoom').toBeLessThanOrEqual(4)
    await watch(page)
    await page.mouse.click(5, 450)
    await page.keyboard.press('Alt+ArrowUp')
    await page.waitForURL(new RegExp(`/canvas/${S.top}$`), { timeout: 15000 })
    await settled(page, N.toMiddle)
    w = await watched(page)
    expect(w.distinct, 'no zoom').toBeLessThanOrEqual(4)
    await expect(spoken(page)).toContainText('Back to')
    expect(errors, 'page errors').toEqual([])
  } finally {
    await context.close()
  }
})
