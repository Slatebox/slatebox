// A presentation with a timetable, in a browser without 3D graphics: a step made for 3D is drawn flat there, and its title has to be
// read all the same. Tried with the presentation of our homepage (docs/examples/first-light), on a computer and on a phone.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { missing, openTimedPage } from './lib/timed-page.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const row = JSON.parse(readFileSync(new URL('../docs/examples/first-light/first-light.json', import.meta.url), 'utf8'))
const skip = browserSkip(missing), READ = 16 /* px: the least a word may be on the screen */
let site = null
before(async () => { if (!skip) site = await openTimedPage() }, { timeout: 120000 })
after(async () => { await site?.close() })

/** The steps made for 3D that say something, each with a second at which it stands. */
const said = (phone) => row.timetable.steps.flatMap((one, k) => {
  const step = row.deck.steps[k], next = row.timetable.steps[k + 1]?.from ?? row.timetable.seconds, show = (phone && one.tall?.show) || [], hide = (phone && one.tall?.hide) || []
  const words = [...new Set([...(step.own ?? []), ...show])].filter((id) => /-words/.test(id) && !hide.includes(id) && (phone ? true : !/-tall$/.test(id)))
  return step.lift && words.length && next - one.to > 0.8 ? [{ step: one.step, at: Math.min(one.to + 0.6, next - 0.1), words }] : []
})

for (const [name, width, height] of [['a computer', 1440, 810], ['a phone', 390, 844]]) {
  test(`without 3D, the title of every step made for 3D is whole and can be read on ${name}`, { skip, timeout: 240000 }, async () => {
    const tab = await site.page({ viewport: { width, height }, before: (one) => one.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function own(kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest) } }) })
    await tab.evaluate((given) => window.open3({ row: given }), { _id: 'first-light', isPublic: true, showNarrative: true, ...row, viewpoints: row.deck.steps })
    await tab.waitForSelector('.sbt-start:not(:disabled)', { timeout: 60000 })
    const wrong = []
    for (const { step, at, words } of said(width < 500)) {
      await tab.evaluate((to) => { const line = document.querySelector('.sbt-time'); line.step = 'any'; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(line, String(to)); line.dispatchEvent(new Event('input', { bubbles: true })); line.dispatchEvent(new Event('change', { bubbles: true })) }, at)
      await tab.waitForTimeout(150)
      const seen = await tab.evaluate((ids) => ids.flatMap((id) => [...document.querySelectorAll(`.sbp-host g[data-node-id="${id}"] text`)].map((el) => {
        const { left, top, right, bottom } = el.getBoundingClientRect(), m = el.getScreenCTM()
        let seen = 1
        for (let one = el; one && one !== document.documentElement; one = one.parentElement) { const { opacity, visibility, display } = getComputedStyle(one); seen *= display === 'none' || (one === el && visibility !== 'visible') ? 0 : Number(opacity) }
        return { id, left, top, right, bottom, seen: Math.round(seen * 100) / 100, px: parseFloat(getComputedStyle(el).fontSize) * Math.hypot(m.a, m.b) }
      })), words)
      const fine = seen.some(({ left, top, right, bottom, px, seen: shown }) => shown > 0.6 && px >= READ && left >= -1 && top >= -1 && right <= width + 1 && bottom <= height + 1)
      if (!fine) wrong.push(`${step} at ${at.toFixed(1)} s: ${seen.map(({ id, left, top, right, bottom, px, seen: shown }) => `${id} ${px.toFixed(1)} px, ${Math.round(shown * 100)} % there, at ${[left, top, right, bottom].map(Math.round).join(',')}`).join('; ') || 'not drawn'}`)
    }
    await tab.context().close()
    assert.deepEqual(wrong, [])
  })
}
