// A presentation with a timetable, in a browser without 3D graphics: a step made for 3D is drawn flat there, and its title has to be
// read all the same. Tried with the presentation of our homepage (docs/examples/first-light), on a computer and on a phone.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { missing, openTimedPage } from './lib/timed-page.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const row = JSON.parse(readFileSync(new URL('../docs/examples/first-light/first-light.json', import.meta.url), 'utf8'))
const skip = browserSkip(missing), READ = 16 /* px: the least a word may be on the screen */
let site = null
before(async () => { if (!skip) site = await openTimedPage() }, { timeout: 120000 })
after(async () => { await site?.close() })

/** (the box an agent is asked in is drawn by the page, in the place of its words) */
const asked = new Set(row.timetable.cues.filter(({ kind }) => kind === 'ask').map(({ note }) => note))
/** The steps made for 3D that say something, each with a second at which it stands. */
const said = (phone) => row.timetable.steps.flatMap((one, k) => {
  const step = row.deck.steps[k], next = row.timetable.steps[k + 1]?.from ?? row.timetable.seconds, show = (phone && one.tall?.show) || [], hide = (phone && one.tall?.hide) || []
  const words = [...new Set([...(step.own ?? []), ...show])].filter((id) => /-(words|kicker)/.test(id) && !asked.has(id) && !hide.includes(id) && (phone ? true : !/-tall$/.test(id)))
  const notes = ((phone && one.tall?.hold) || step.nodeIds).filter((id) => !/-(words|kicker)/.test(id) && !(step.hide ?? []).includes(id) && !hide.includes(id))
  return step.lift && words.length && next - one.to > 0.8 ? [{ step: one.step, at: Math.min(one.to + 0.6, next - 0.1), words, notes }] : []
})

const without3D = (one) => one.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function own(kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest) } })
const open = async (given, more) => {
  const tab = await site.page(more)
  await tab.evaluate((one) => window.open3({ row: one }), { _id: 'first-light', isPublic: true, showNarrative: true, ...given, viewpoints: given.deck.steps })
  await tab.waitForSelector('.sbt-start:not(:disabled)', { timeout: 60000 })
  return tab
}
const goTo = async (tab, at) => {
  await tab.evaluate((to) => { const line = document.querySelector('.sbt-time'); line.step = 'any'; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(line, String(to)); line.dispatchEvent(new Event('input', { bubbles: true })); line.dispatchEvent(new Event('change', { bubbles: true })) }, at)
  await tab.waitForTimeout(150)
}
/** How many of two pictures' values are so far apart that it can be seen. (The same page opened twice differs in up to 8 of them now and then, at the edge of a letter: ten pixels are let go.) */
const apart = (a, b) => { let n = a.length === b.length ? 0 : 1; for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > 8) n += 1; return n }
const SCREENS = [['a computer', 1440, 810], ['a phone', 390, 844]]

for (const [name, width, height] of SCREENS) {
  test(`without 3D, the title of every step made for 3D is whole and can be read on ${name}`, { skip, timeout: 240000 }, async () => {
    const tab = await open(row, { viewport: { width, height }, before: without3D })
    const wrong = []
    for (const { step, at, words, notes } of said(width < 500)) {
      await goTo(tab, at)
      const seen = await tab.evaluate((ids) => ids.flatMap((id) => [...document.querySelectorAll(`.sbp-host g[data-node-id="${id}"] text`)].map((el) => {
        const { left, top, right, bottom } = el.getBoundingClientRect(), m = el.getScreenCTM()
        let seen = 1
        for (let one = el; one && one !== document.documentElement; one = one.parentElement) { const { opacity, visibility, display } = getComputedStyle(one); seen *= display === 'none' || (one === el && visibility !== 'visible') ? 0 : Number(opacity) }
        return { id, left, top, right, bottom, seen: Math.round(seen * 100) / 100, px: parseFloat(getComputedStyle(el).fontSize) * Math.hypot(m.a, m.b) }
      })), words)
      const fine = seen.some(({ left, top, right, bottom, px, seen: shown }) => shown > 0.6 && px >= READ && left >= -1 && top >= -1 && right <= width + 1 && bottom <= height + 1)
      // its notes are whole beside it: none off the screen, none under it
      const title = seen.find((one) => one.seen > 0.6), cut = title && await tab.evaluate(([ids, t, w, h]) => ids.filter((id) => {
        const el = document.querySelector(`.sbp-host g[data-node-id="${id}"]`), { left, top, right, bottom } = el.getBoundingClientRect()
        return right > left && Number(getComputedStyle(el).opacity) > 0.5 && (left < -2 || top < -2 || right > w + 2 || bottom > h + 2 || (left < t.right - 2 && right > t.left + 2 && top < t.bottom - 2 && bottom > t.top + 2))
      }), [notes, title, width, height])
      if (cut?.length) wrong.push(`${step} at ${at.toFixed(1)} s: ${cut.join(', ')} cut off or under the title`)
      if (!fine) wrong.push(`${step} at ${at.toFixed(1)} s: ${seen.map(({ id, left, top, right, bottom, px, seen: shown }) => `${id} ${px.toFixed(1)} px, ${Math.round(shown * 100)} % there, at ${[left, top, right, bottom].map(Math.round).join(',')}`).join('; ') || 'not drawn'}`)
    }
    await tab.context().close()
    assert.deepEqual(wrong, [])
  })
}

for (const [name, width, height] of SCREENS) {
  test(`with no step made for 3D, a browser without 3D shows the same pictures, and every title where the slate has it, on ${name}`, { skip, timeout: 240000 }, async () => {
    const plain = structuredClone(row)
    for (const step of plain.deck.steps) delete step.lift
    for (const step of plain.timetable.steps) delete step.tall?.lift
    const tabs = [await open(plain, { viewport: { width, height } }), await open(plain, { viewport: { width, height }, before: without3D })], off = []
    for (const at of [2, 9, 15, 20, 25, 35, 41, 47, 57, 66]) {
      for (const tab of tabs) await goTo(tab, at)
      const [a, b] = await Promise.all(tabs.map(async (tab) => sharp(await tab.locator('.sbp-host').screenshot()).removeAlpha().raw().toBuffer()))
      const far = apart(a, b); if (far > 30) off.push(`${at} s: ${far} pixels look another way`)
      if (await tabs[1].evaluate(() => [...document.querySelectorAll('.sbp-host g[data-node-id]')].some((el) => el.style.scale))) off.push(`${at} s has a title that was moved`)
    }
    for (const tab of tabs) await tab.context().close()
    assert.deepEqual(off, [])
  })
}
