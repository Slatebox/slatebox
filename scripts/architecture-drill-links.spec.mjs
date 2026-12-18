// Living architecture's drill links and the slate's recipe chips, in a real browser on a deployed app
// (owner 2026-12-02, prod slate "Containers — Slatebox": a click on "Up: System context: Slatebox ›"
// selected the legend card's 7 notes and showed "These 7 notes update automatically" instead of opening
// the slate; the "Synced with … / Save to repo now" panel covered "Database startup job").
//
// One disposable guest (marked as a probe) makes two slates: B (the level above) and A, a small linked
// architecture drawn the way the recipe draws it: a legend card (one group: box, title, "Up: … ›" linking
// to B, "As of …"), a part "App server / [Node] / 3 components ›" linking to B, and boxes out to the
// corners. The recipe answers for A (recipes.notesOn: the card's notes are kept by two recipes;
// recipes.syncedOn: A is synced with a .mmd file) are stood in for in the page, so the chips show as on
// the owner's slate without a GitHub connection. Then, at 1440 (a mouse, edit mode) and at 390 (a
// finger, the phone's view):
//   - the docked chips never overlap the diagram's bounding box, as opened and after Fit to screen;
//   - a click or tap on "Up: … ›" opens B in this tab, with no recipe notice;
//   - a click or tap on the part's "3 components ›" line opens B; a click on its name selects it (editing),
//     a tap on it opens B in this tab (viewing on a phone).
// The guest is deleted at the end.
//
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs architecture-drill-links.spec.mjs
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
let A = null
let B = null
let ids = null

const shareIdOf = (page) => new URL(page.url()).pathname.split('/')[2]

// The browser's own User-Agent with the probe mark (never a made-up one: the service worker fetches with the real one).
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

// The recipes' answers for this slate, stood in for in the page (every other call goes to the server).
async function standInRecipes(page, noteIds) {
  await page.evaluate((kept) => {
    const M = window.Package.meteor.Meteor
    if (!M.__drillRealCall) M.__drillRealCall = M.callAsync
    const real = M.__drillRealCall
    const at = Date.now() - 60000
    M.callAsync = function (name, ...args) {
      if (name === 'recipes.syncedOn') {
        return Promise.resolve({ synced: [{ instanceId: 'drill-sync', repo: 'Slatebox/slatebox', path: 'docs/architecture/c4/containers/slatebox.mmd', commit: 'cd2fe5f0000000', state: 'active', pending: true, canSave: true }] })
      }
      if (name === 'recipes.notesOn') {
        return Promise.resolve({ recipes: [
          { instanceId: 'drill-arch', agentName: 'GitHub architect', integration: 'github', noteIds: kept, lastRunAt: at, state: 'active' },
          { instanceId: 'drill-keeper', agentName: 'Diagram keeper', integration: 'github', noteIds: kept.slice(0, 1), lastRunAt: at, state: 'active' },
        ] })
      }
      return real.call(this, name, ...args)
    }
  }, noteIds)
}

// In-app navigation (the router), so the stand-in stays; the canvas opens the slate afresh.
async function openInApp(page, shareId) {
  await page.evaluate((path) => { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate', { state: {} })) }, `/canvas/${shareId}`)
  await page.waitForURL(new RegExp(`/canvas/${shareId}$`))
}

async function drawn(page, noteId) {
  await page.locator(`#slateCanvas [data-node-id="${noteId}"]`).first().waitFor({ state: 'visible', timeout: 90000 })
}

// The diagram's bounding box (every note on the canvas) and the boxes docked over the canvas.
async function overlap(page) {
  return page.evaluate(() => {
    const box = (e) => e.getBoundingClientRect()
    const notes = [...document.querySelectorAll('#slateCanvas [data-node-id]')].map(box).filter((r) => r.width > 0 && r.height > 0)
    const diagram = {
      left: Math.min(...notes.map((r) => r.left)), top: Math.min(...notes.map((r) => r.top)),
      right: Math.max(...notes.map((r) => r.right)), bottom: Math.max(...notes.map((r) => r.bottom)),
    }
    const docked = [...document.querySelectorAll('[data-recipes-dock], [data-live]')].map(box).filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }))
    const hits = docked.filter((d) => d.left < diagram.right && diagram.left < d.right && d.top < diagram.bottom && diagram.top < d.bottom)
    return { notes: notes.length, diagram, docked, hits }
  })
}

async function center(page, selector) {
  const b = await page.locator(selector).first().boundingBox()
  expect(b, selector).toBeTruthy()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

test.beforeAll(async ({ browser }) => {
  ua = await probeAgent(browser)
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: ua })
  const page = await context.newPage()
  desktop = { context, page, errors: [] }
  page.on('pageerror', (e) => desktop.errors.push(e.message))
  // A virgin session: no login carried in.
  await page.goto(P(ORIGIN + '/login'))
  expect(await page.evaluate(() => localStorage.getItem('Meteor.loginToken'))).toBeNull()

  B = await newSlate(page)
  await page.evaluate(() => {
    const v2 = window.slate.v2
    v2.addNode({ x: 10000, y: 10000, width: 240, height: 90, text: 'Drill test\nthe system', shape: 'roundedrectangle' })
  })
  await expect.poll(() => stored(page, B), { timeout: 30000 }).toBeGreaterThan(0)

  A = await newSlate(page)
  expect(A).not.toBe(B)
  ids = await page.evaluate((target) => {
    const v2 = window.slate.v2
    const link = { show: true, type: 'url', data: `${location.origin}/canvas/${target}` }
    const group = `legend-${Date.now().toString(36)}`
    const add = (o) => v2.addNode({ shape: 'rectangle', ...o }).options.id
    const made = {}
    made.card = add({ x: 9000, y: 9000, width: 300, height: 150, text: '', groupId: group })
    made.title = add({ x: 9010, y: 9008, width: 280, height: 34, text: 'Containers: Drill test', groupId: group })
    made.up = add({ x: 9010, y: 9050, width: 280, height: 34, text: 'Up: System context: Drill test ›', groupId: group, link })
    made.asof = add({ x: 9010, y: 9092, width: 280, height: 34, text: 'As of drill/test @ 1234567', groupId: group })
    made.app = add({ x: 9600, y: 9200, width: 240, height: 140, text: 'App server\n[Node]\n3 components ›', shape: 'roundedrectangle', link })
    made.router = add({ x: 10300, y: 9000, width: 220, height: 110, text: 'Request router\n[caddy]', shape: 'roundedrectangle' })
    made.db = add({ x: 9000, y: 9700, width: 220, height: 110, text: 'Database startup job\n[mongo]', shape: 'roundedrectangle' })
    made.store = add({ x: 10300, y: 9700, width: 220, height: 110, text: 'MongoDB\n[mongo]', shape: 'roundedrectangle' })
    return made
  }, B)
  await expect.poll(() => stored(page, A), { timeout: 30000 }).toBeGreaterThanOrEqual(8)
  await standInRecipes(page, [ids.card, ids.title, ids.up, ids.asof])
  storage = await context.storageState()
})

test.afterAll(async () => {
  if (!desktop) return
  const { page } = desktop
  // Remove the guest (and with it its slates).
  const gone = await page.evaluate(async () => {
    const M = window.Package.meteor.Meteor
    const call = M.__drillRealCall || M.callAsync
    try { const answer = await call.call(M, 'users.delete'); return answer === true ? 'deleted' : `not deleted: users.delete answered ${answer}` } catch (e) { return `not deleted: ${e?.reason || e?.message}` }
  }).catch((e) => `not deleted: ${e.message}`)
  console.log(`cleanup: guest ${gone}`)
  await desktop.context.close()
})

test('at 1440, editing: the chips never cover the diagram; Up and "3 components ›" open the slate above on one click', async () => {
  const { page } = desktop
  // B, then A afresh: A opens with its chips (the stood-in recipe answers).
  await openInApp(page, B)
  // the route change returns before B's slate is on the page: wait for its note, then read its id
  await page.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) > 0 && document.querySelector('#slateCanvas [data-node-id]'), null, { timeout: 90000 })
  await drawn(page, (await page.evaluate(() => window.slate.v2.nodes.allNodes[0].options.id)))
  await openInApp(page, A)
  await drawn(page, ids.app)
  await expect(page.locator('[data-recipes-dock] [data-maintained-notes]')).toBeVisible({ timeout: 30000 })
  await expect(page.locator('[data-recipes-dock] [data-synced-with-repo] button')).toHaveText('Synced: slatebox.mmd @ cd2fe5f')
  await expect(page.locator('[data-recipes-dock] [data-maintained-notes] button')).toHaveText(/Kept up to date by 2 recipes/)
  await page.waitForTimeout(1500)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/drill-1440-opened.png` })
  let o = await overlap(page)
  expect(o.notes).toBeGreaterThanOrEqual(8)
  expect(o.docked.length).toBeGreaterThan(0)
  expect(o.hits, `opened: ${JSON.stringify(o)}`).toEqual([])
  // the details open above the chip and close again; the view does not move
  const before = await page.evaluate(() => window.slate.v2.canvas.viewbox())
  await page.locator('[data-synced-with-repo] button').first().click()
  await expect(page.locator('#synced-with-repo-panel')).toContainText('Synced with Slatebox/slatebox docs/architecture/c4/containers/slatebox.mmd @ cd2fe5f')
  await expect(page.locator('#synced-with-repo-panel').getByRole('button', { name: 'Save to repo now' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#synced-with-repo-panel')).toHaveCount(0)
  expect(await page.evaluate(() => window.slate.v2.canvas.viewbox())).toEqual(before)
  // Fit to screen fits clear of them too
  await page.getByRole('button', { name: 'Fit to screen' }).first().click()
  await page.waitForTimeout(600)
  o = await overlap(page)
  expect(o.hits, `after Fit: ${JSON.stringify(o)}`).toEqual([])

  // a click on the name of the part selects it (and nothing opens)
  const name = page.locator(`#slateCanvas [data-node-id="${ids.app}"] tspan`, { hasText: 'App server' })
  const nb = await name.first().boundingBox()
  await page.mouse.click(nb.x + nb.width / 2, nb.y + nb.height / 2)
  await page.waitForTimeout(800)
  expect(shareIdOf(page)).toBe(A)
  expect(await page.evaluate(() => window.slate.v2.getSelectedNodes().map((n) => n.options.id))).toContain(ids.app)
  await page.mouse.click(5, 450)

  // "Up: … ›" on the legend card: one click opens B here; the card's notes are not selected
  const up = await center(page, `#slateCanvas [data-node-id="${ids.up}"]`)
  await page.mouse.click(up.x, up.y)
  await page.waitForURL(new RegExp(`/canvas/${B}$`), { timeout: 15000 })
  await expect(page.locator('[data-recipe-notice]')).toHaveCount(0)

  // back on A: the part's "3 components ›" line opens B
  await page.goBack()
  await page.waitForURL(new RegExp(`/canvas/${A}$`))
  await drawn(page, ids.app)
  await page.waitForTimeout(800)
  const line = page.locator(`#slateCanvas [data-node-id="${ids.app}"] tspan`, { hasText: '3 components' })
  const lb = await line.first().boundingBox()
  await page.mouse.click(lb.x + lb.width / 2, lb.y + lb.height / 2)
  await page.waitForURL(new RegExp(`/canvas/${B}$`), { timeout: 15000 })
  expect(desktop.errors, 'page errors').toEqual([])
})

test('at 390, a finger: the chip never covers the diagram; a tap on Up and on "3 components ›" opens the slate above', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: ua, storageState: storage })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(P(`${ORIGIN}/canvas/${A}`))
    await page.waitForFunction(() => window.slate?.v2 && window.Package?.meteor?.Meteor?.userId(), null, { timeout: 90000 })
    await standInRecipes(page, [ids.card, ids.title, ids.up, ids.asof])
    await openInApp(page, B)
    await page.waitForTimeout(1500)
    await openInApp(page, A)
    await drawn(page, ids.app)
    await expect(page.locator('[data-recipes-dock] [data-maintained-notes]')).toBeVisible({ timeout: 30000 })
    await page.waitForTimeout(1500)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/drill-390-opened.png` })
    const o = await overlap(page)
    expect(o.docked.length).toBeGreaterThan(0)
    expect(o.hits, `opened at 390: ${JSON.stringify(o)}`).toEqual([])

    const up = await center(page, `#slateCanvas [data-node-id="${ids.up}"]`)
    await page.touchscreen.tap(up.x, up.y)
    await page.waitForURL(new RegExp(`/canvas/${B}$`), { timeout: 15000 })

    await page.goBack()
    await page.waitForURL(new RegExp(`/canvas/${A}$`))
    await drawn(page, ids.app)
    await page.waitForTimeout(1000)
    const line = page.locator(`#slateCanvas [data-node-id="${ids.app}"] tspan`, { hasText: '3 components' })
    const lb = await line.first().boundingBox()
    await page.touchscreen.tap(lb.x + lb.width / 2, lb.y + lb.height / 2)
    await page.waitForURL(new RegExp(`/canvas/${B}$`), { timeout: 15000 })

    // viewing only, a tap anywhere on the part opens it here too (the engine opened a new tab)
    await page.goBack()
    await page.waitForURL(new RegExp(`/canvas/${A}$`))
    await drawn(page, ids.app)
    await page.waitForTimeout(1000)
    if (await page.evaluate(() => Boolean(window.slate.v2.isReadOnly?.()))) {
      const name = page.locator(`#slateCanvas [data-node-id="${ids.app}"] tspan`, { hasText: 'App server' })
      const nb = await name.first().boundingBox()
      await page.touchscreen.tap(nb.x + nb.width / 2, nb.y + nb.height / 2)
      await page.waitForURL(new RegExp(`/canvas/${B}$`), { timeout: 15000 })
      expect(context.pages().length, 'no new tab').toBe(1)
    }
    expect(errors, 'page errors').toEqual([])
  } finally {
    await context.close()
  }
})
