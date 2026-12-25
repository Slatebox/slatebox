// The cookie notice hidden as ad blockers and "hide cookie notices" extensions do it: a style sheet with display:none,
// visibility or height before the page's own scripts run, the element taken out of the page, or a sheet a moment after
// the page is drawn. A board opens whole and in the middle, on a fresh page and after a reload, the page keeps no room
// for a notice nobody can see, and hidden is never kept as an answer.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test hidden-notice.spec.mjs
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const NOTICE = '[data-cookie-notice]'
const WAYS = {
  'display:none before the page': { css: `${NOTICE}{display:none!important}` },
  'visibility:hidden before the page': { css: `${NOTICE}{visibility:hidden!important}` },
  'height 0 before the page': { css: `${NOTICE}{height:0!important;min-height:0!important;padding:0!important;overflow:hidden!important}` },
  'taken out of the page': { remove: true },
  'display:none 1.5 s after the page': { css: `${NOTICE}{display:none!important}`, late: true },
}

const hideNotice = (context, way) => context.addInitScript(([notice, { css, late, remove }]) => {
  const put = () => { const sheet = document.createElement('style'); sheet.textContent = css; (document.head || document.documentElement).append(sheet) }
  const start = () => { if (remove) new MutationObserver(() => document.querySelector(notice)?.remove()).observe(document.documentElement, { childList: true, subtree: true }); else put() }
  if (late) addEventListener('load', () => setTimeout(put, 1500))
  else if (document.documentElement) start()
  else new MutationObserver((_, watch) => { if (document.documentElement) { watch.disconnect(); start() } }).observe(document, { childList: true })
}, [NOTICE, way])

/** Where the notes are on the canvas, from the view the engine holds (a note out of view is not drawn). */
const view = (page) => page.evaluate(() => {
  const { canvas, nodes } = window.slate.v2, box = canvas.viewbox(), svg = canvas.node.getBoundingClientRect(), zoom = svg.width / box.width
  const at = nodes.allNodes.map(({ options: o }) => ({ l: (o.x - box.x) * zoom, t: (o.y - box.y) * zoom, r: (o.x + o.width - box.x) * zoom, b: (o.y + o.height - box.y) * zoom }))
  const l = Math.min(...at.map((n) => n.l)), r = Math.max(...at.map((n) => n.r)), t = Math.min(...at.map((n) => n.t)), b = Math.max(...at.map((n) => n.b)), page = document.querySelector('.sb-canvas-page')
  return { of: at.length, seen: at.filter((n) => n.r > 0 && n.b > 0 && n.l < svg.width && n.t < svg.height).length, at: [l, t, r, b].map(Math.round), aside: Math.round((l + r) / 2 - svg.width / 2),
    notice: Boolean(document.querySelector('[data-cookie-notice]')?.checkVisibility({ visibilityProperty: true }) && document.querySelector('[data-cookie-notice]').getBoundingClientRect().height > 8),
    kept: [document.cookie.includes('CookieConsent'), localStorage.getItem('sb-cookie-notice')], foot: parseFloat(getComputedStyle(page).paddingBottom) }
})
// Answered: what a slate looks like without the notice. Hidden, it must look the same, up and down as well.
const answered = (context) => context.addInitScript(() => localStorage.setItem('sb-cookie-notice', 'answered'))
/** An ordinary slate with no board on it: a mind map's middle and six branches. */
const mindMap = async (owner) => {
  await owner.evaluate(() => {
    const add = (text, x, y) => window.slate.v2.addNode({ x, y, width: 160, height: 80, text, shape: 'roundedrectangle' })
    add('Launch', 700, 500)
    ;['Why', 'Who', 'What', 'When', 'Where', 'How'].forEach((text, i) => add(text, 700 + Math.round(420 * Math.cos(i * Math.PI / 3)), 500 + Math.round(300 * Math.sin(i * Math.PI / 3))))
  })
  const id = new URL(owner.url()).pathname.split('/')[2]
  await expect.poll(() => owner.evaluate((s) => window.Meteor.callAsync('slates.open', { shareId: s }).then((o) => o?.slateBase?.nodes?.length ?? 0, () => 0), id), { timeout: 60000 }).toBe(7)
  return id
}
const drawn = async (page) => {
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes.length > 1, null, { timeout: 90000 })
  await page.waitForTimeout(5000) // the board is put back in its place for 3.6 s after it opens
}

for (const [width, height] of [[1440, 900], [390, 844]]) for (const [name, way] of Object.entries(WAYS)) {
  test(`boards open in view with the notice hidden: ${name} (${width})`, async ({ browser }) => {
    const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } }), owner = await desk.newPage()
    await owner.goto(ORIGIN + '/new?empty=1')
    await owner.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
    await owner.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
    for (const itemId of ['mind map', 'builtin-team-board', 'builtin-impact-effort', 'builtin-launch-plan']) {
      const key = itemId === 'mind map' ? await mindMap(owner) : await owner.evaluate((id) => window.Meteor.callAsync('library.fork', { itemId: id }).then((made) => made.shareId), itemId)
      const context = await browser.newContext({ viewport: { width, height }, storageState: await desk.storageState() })
      const plain = await browser.newContext({ viewport: { width, height }, storageState: await desk.storageState() }), without = await plain.newPage()
      await answered(plain)
      await without.goto(`${ORIGIN}/canvas/${key}`)
      await drawn(without)
      const same = (await view(without)).at
      await without.goto('about:blank')
      await plain.close()
      await hideNotice(context, way)
      const page = await context.newPage(), errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(`${ORIGIN}/canvas/${key}`)
      for (const step of ['fresh', 'reloaded']) {
        if (step === 'reloaded') await page.reload()
        await drawn(page)
        const now = await view(page), what = `${itemId}, ${step}: ${JSON.stringify(now)}`
        expect(now.notice, 'nobody can see the notice: ' + what).toBe(false)
        expect(now.kept, 'hidden is no answer: ' + what).toEqual([false, null])
        if (width > 600) expect(now.seen, what).toBe(now.of)
        else expect(now.seen, what).toBeGreaterThan(0)
        if (itemId !== 'mind map') expect(Math.abs(now.aside), what).toBeLessThan(40)
        now.at.forEach((edge, i) => expect(Math.abs(edge - same[i]), `${['left', 'top', 'right', 'bottom'][i]} as with the notice answered, ${same}: ${what}`).toBeLessThan(40))
        expect(now.foot, 'no strip kept for it: ' + what).toBe(0)
      }
      expect(errors).toEqual([])
      // one guest on two pages: this one leaves the app before the desk's closing deletes the guest
      await page.goto('about:blank')
      await context.close()
    }
    await desk.close()
  })
}

test('one thing at the foot of the screen: the notice, and once it is hidden or answered the mark behind it', async ({ browser }) => {
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } }), owner = await desk.newPage()
  await owner.goto(ORIGIN + '/new?empty=1')
  await owner.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await owner.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await mindMap(owner)
  const key = await owner.evaluate(() => window.Meteor.callAsync('slateAccess.configureLink', { slateId: window.slate.v2.options.id, type: 'unlisted', permission: 'READ' }).then((made) => made.accessKey))
  for (const how of ['shown', 'hidden', 'hidden late']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await context.newPage()
    if (how !== 'shown') await hideNotice(context, WAYS[how === 'hidden' ? 'display:none before the page' : 'display:none 1.5 s after the page'])
    await page.goto(`${ORIGIN}/canvas/${key}`)
    await drawn(page)
    const mark = page.locator('[data-made-with-chip]'), notice = page.locator(NOTICE)
    if (how === 'shown') {
      await expect(notice).toBeVisible()
      await expect(mark, 'the notice has the foot of the screen').toHaveCount(0)
      await notice.getByRole('button', { name: 'Got it' }).click()
    }
    await expect(mark, how).toBeVisible({ timeout: 10000 })
    await expect(notice, how).toBeHidden()
    expect(await page.evaluate(() => localStorage.getItem('sb-cookie-notice')), how).toBe(how === 'shown' ? 'answered' : null)
    await context.close()
  }
  await desk.close()
})
