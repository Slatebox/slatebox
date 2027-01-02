// The five fullest explanations of our own courses, in a browser at 1440, 390 and 375, after a wrong and after a right answer:
// every word stands in its frame and above the course's buttons, or one press of Next, in plain sight, shows it so; on a
// phone in letters of 14 px or more; and the question is clear of the strip over it (2026-12-31: a frame of one height ran
// over, and a first cure that every unit test passed did nothing here).
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test learn-course-explanations.spec.mjs
// SLATEBOX_SHOTS names a folder for its pictures; SLATEBOX_CHROMIUM a Chromium (else the installed Chrome).
import { expect, test } from '@playwright/test'
import { boardScope } from '../web/app/imports/api/common/learn/course-layout.mjs'
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Guest probes: a local app or test only.')
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })
test.setTimeout(170000)
const FIVE = [['incident-response', 'q-predict-login', 'c2'], ['ai-literacy-at-work', 'q-predict-article-4', 'c1'], ['git-for-teams', 'q-predict-undo', 'c1'], ['secure-your-startup', 'q-predict-coverage', 'c1'], ['backprop-from-scratch', 'q-predict-sign', 'c1']]
const rect = (page, id, sel = '') => page.evaluate(([id, sel]) => {
  const r = document.querySelector(`g[data-node-id="${id}"]${sel}`)?.getBoundingClientRect()
  return r && { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.top, bottom: r.bottom, h: r.height }
}, [id, sel])
for (const [w, h] of [[1440, 900], [390, 844], [375, 667]]) for (const [slug, q, right] of FIVE) {
  test(`${w} ${slug}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 600 ? 2 : 1 })
    const page = await ctx.newPage(), S = boardScope(q)
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
    await page.goto(`${ORIGIN}/library/${slug}/play?step=${q}&probe=1`)
    await page.waitForSelector('[data-learn-controls]', { timeout: 90000 })
    await page.waitForFunction((id) => document.querySelector(`g[data-node-id="${id}"]`), `${S}:card-guess`, { timeout: 60000 })
    for (let k = 0; k < 6 && await page.evaluate(() => { const b = document.querySelector('[data-learn-skip]'); return Boolean(b && !b.hidden) }); k += 1) { await page.click('[data-learn-next]', { force: true }); await page.waitForTimeout(1600) }
    await page.waitForSelector('[data-check-bar]'); await page.waitForTimeout(1200)
    const drag = async (lane) => {
      const a = await rect(page, `${S}:card-guess`), t = await rect(page, `${S}:column-${lane}`)
      await page.mouse.move(a.x, a.y); await page.mouse.down()
      for (let i = 1; i <= 24; i += 1) await page.mouse.move(a.x + (t.x - a.x) * i / 24, a.y + (t.top + t.h * 0.62 - a.y) * i / 24)
      await page.waitForTimeout(140); await page.mouse.up(); await page.waitForTimeout(1400)
    }
    const look = async (name) => {
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${q}-${w}-${name}.png`, animations: 'disabled' })
      const m = await page.evaluate(([q]) => {
        const box = (s) => document.querySelector(s)?.getBoundingClientRect(), t = document.querySelector(`g[data-node-id="${q}__reveal"] text`)
        const r = t?.getBoundingClientRect(), p = box(`g[data-node-id="${q}__prompt"] text`)
        const foot = innerWidth < 600 ? box('[data-learn-controls]').top : innerHeight
        return { words: r && [Math.round(r.top), Math.round(r.bottom)], frame: Math.round(box(`g[data-node-id="${q}__plate"]`)?.bottom), foot: Math.round(foot), strip: Math.round(box('[data-check-docked]')?.bottom ?? 0), seen: Math.round(box('[data-learn-matte]')?.bottom ?? 0), question: p && [Math.round(p.top), Math.round(p.bottom)], letters: t && +(parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a).toFixed(1), said: document.querySelector('[data-check-said]')?.textContent?.slice(0, 60) }
      }, [q])
      console.log(`MEASURE ${w} ${q} ${name} ${JSON.stringify(m)}`)
      return m
    }
    for (const [name, lane] of [['wrong', right === 'c1' ? 'c2' : 'c1'], ['right', right]]) {
      await drag(lane)
      let m = await look(name)
      expect(m.question[0], `${w} ${q} ${name}: the question stands under the strip`).toBeGreaterThanOrEqual(m.strip - 1)
      if (m.words[1] > m.foot) {
        expect(w, `${w} ${q} ${name}: a computer shows all of it at once ${JSON.stringify(m)}`).toBeLessThan(600)
        expect(m.words[0], `${w} ${q} ${name}: no line of it is cut through at the question's foot`).toBeGreaterThanOrEqual(m.seen - 1)
        await expect(page.locator('[data-learn-next]')).toBeVisible()
        await page.click('[data-learn-next]'); await page.waitForTimeout(1400)
        m = await look(`${name}-next`)
        expect(m.words[0], `${w} ${q} ${name}: one press shows its first line`).toBeGreaterThanOrEqual(m.strip - 1)
        await page.click('[data-learn-back]'); await page.waitForTimeout(1400)
      }
      expect(m.words[1], `${w} ${q} ${name}: its last line is above the buttons`).toBeLessThanOrEqual(m.foot)
      expect(m.words[1], `${w} ${q} ${name}: and inside its frame`).toBeLessThanOrEqual(m.frame)
      if (w < 600) expect(m.letters, `${w} ${q} ${name}: its letters`).toBeGreaterThanOrEqual(14)
    }
    expect(errors).toEqual([])
    await ctx.close()
  })
}
