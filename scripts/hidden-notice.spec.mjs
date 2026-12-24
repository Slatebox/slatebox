// The cookie notice hidden by a style sheet, as an ad blocker or a "hide cookie notices" extension does it, before the
// page's own scripts run or a moment after the page is drawn: a board opens whole and in the middle, on a fresh page and
// after a reload, and the page keeps no room for a notice nobody can see.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test hidden-notice.spec.mjs
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const HIDE = '[data-cookie-notice]{display:none!important}'

const hideNotice = (context, late) => context.addInitScript(([css, wait]) => {
  const put = () => { const sheet = document.createElement('style'); sheet.textContent = css; (document.head || document.documentElement).append(sheet) }
  if (wait) addEventListener('load', () => setTimeout(put, 1500))
  else if (document.documentElement) put()
  else new MutationObserver((_, watch) => { if (document.documentElement) { watch.disconnect(); put() } }).observe(document, { childList: true })
}, [HIDE, late])

/** Where the notes are on the canvas, from the view the engine holds (a note out of view is not drawn). */
const view = (page) => page.evaluate(() => {
  const { canvas, nodes } = window.slate.v2, box = canvas.viewbox(), svg = canvas.node.getBoundingClientRect(), zoom = svg.width / box.width
  const at = nodes.allNodes.map(({ options: o }) => ({ l: (o.x - box.x) * zoom, t: (o.y - box.y) * zoom, r: (o.x + o.width - box.x) * zoom, b: (o.y + o.height - box.y) * zoom }))
  const l = Math.min(...at.map((n) => n.l)), r = Math.max(...at.map((n) => n.r)), page = document.querySelector('.sb-canvas-page')
  return { of: at.length, seen: at.filter((n) => n.r > 0 && n.b > 0 && n.l < svg.width && n.t < svg.height).length, aside: Math.round((l + r) / 2 - svg.width / 2),
    notice: document.querySelector('[data-cookie-notice]')?.getBoundingClientRect().width ?? null, foot: parseFloat(getComputedStyle(page).paddingBottom) }
})
const drawn = async (page) => {
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes.length > 1, null, { timeout: 90000 })
  await page.waitForTimeout(5000) // the board is put back in its place for 3.6 s after it opens
}

for (const [width, height] of [[1440, 900], [390, 844]]) for (const late of [false, true]) {
  test(`boards open in view with the notice hidden ${late ? 'a moment after the page' : 'before the page'} (${width})`, async ({ browser }) => {
    const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } }), owner = await desk.newPage()
    await owner.goto(ORIGIN + '/new?empty=1')
    await owner.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
    await owner.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
    for (const itemId of ['builtin-team-board', 'builtin-impact-effort', 'builtin-launch-plan']) {
      const key = await owner.evaluate((id) => window.Meteor.callAsync('library.fork', { itemId: id }).then((made) => made.shareId), itemId)
      const context = await browser.newContext({ viewport: { width, height }, storageState: await desk.storageState() })
      await hideNotice(context, late)
      const page = await context.newPage()
      await page.goto(`${ORIGIN}/canvas/${key}`)
      for (const step of ['fresh', 'reloaded']) {
        if (step === 'reloaded') await page.reload()
        await drawn(page)
        const now = await view(page), what = `${itemId}, ${step}: ${JSON.stringify(now)}`
        expect(now.notice, 'the notice is in the page, and hidden: ' + what).toBe(0)
        if (width > 600) expect(now.seen, what).toBe(now.of)
        else expect(now.seen, what).toBeGreaterThan(0)
        expect(Math.abs(now.aside), what).toBeLessThan(40)
        expect(now.foot, 'no strip kept for it: ' + what).toBe(0)
      }
      // one guest on two pages: this one leaves the app before the desk's closing deletes the guest
      await page.goto('about:blank')
      await context.close()
    }
    await desk.close()
  })
}
