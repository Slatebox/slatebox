// A presentation with a timetable, in a browser without 3D graphics: a step made for 3D is drawn flat there, and its title has to be
// read all the same. And with 3D no title is cut at an edge of a low phone or a tablet held upright. Tried with the presentation of our homepage (docs/examples/first-light), on a computer and on a phone.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { madeRow, missing, openTimedPage } from './lib/timed-page.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const row = JSON.parse(readFileSync(new URL('../docs/examples/first-light/first-light.json', import.meta.url), 'utf8'))
const skip = browserSkip(missing), READ = 16 /* px: the least a word may be on the screen */
const FILM = `
import { openFilm } from ${JSON.stringify(fileURLToPath(new URL('../web/app/imports/ui/components/presentations/video/make.mjs', import.meta.url)))}
let film = null
window.film = async (row, shape) => { film?.close(); film = await openFilm({ deck: row.deck, slateJSON: row.slateJSON, name: 't', timetable: row.timetable }, shape, { closing: false }); return film.flat }
/** How much ink of this color the picture has at a second, in its pixels; and where: [left, top, right, bottom] in shares of it. */
window.ink = async (second, color) => {
  const canvas = await film.ready(second), { width, height } = canvas, { data } = canvas.getContext('2d').getImageData(0, 0, width, height), at = [1, 1, 0, 0]
  let n = 0
  for (let i = 0; i < data.length; i += 4) if (color.every((v, k) => Math.abs(data[i + k] - v) < 12)) { const x = ((i / 4) % width) / width, y = Math.floor(i / 4 / width) / height; n += 1; at[0] = Math.min(at[0], x); at[1] = Math.min(at[1], y); at[2] = Math.max(at[2], x); at[3] = Math.max(at[3], y) }
  return { n, at }
}
window.isReady = true`
let site = null, films = null
before(async () => { if (!skip) [site, films] = await Promise.all([openTimedPage(), openTimedPage({ entry: FILM })]) }, { timeout: 180000 })
after(async () => { await site?.close(); await films?.close() })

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
/** A picture a third as large: a browser with much to do sets single letters a part of a pixel further over, and that is no other picture. */
const small = async (png) => { const one = sharp(png), { width } = await one.metadata(); return one.removeAlpha().resize(Math.round(width / 3)).raw().toBuffer() }
/** How many of two such pictures' values are so far apart that it can be seen: under 100 for letters set a part of a pixel over, 860 and more for a title 2 pixels over. */
const apart = (a, b) => { let n = a.length === b.length ? 0 : 1; for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > 24) n += 1; return n }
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

for (const [width, height] of [[405, 720], [375, 667], [390, 844], [768, 1024]]) {
  test(`in 3D, held upright, no words of any step are cut at an edge while they stand: ${width} x ${height}`, { skip, timeout: 240000 }, async () => {
    const tab = await open(row, { viewport: { width, height } }), { steps, seconds } = row.timetable, over = []
    let looked = 0
    for (const [k, { step, to, words }] of steps.entries()) {
      const next = steps[k + 1]?.from ?? seconds, from = Math.max(to, words?.[0] ?? 0), until = Math.min(next, words?.[1] ?? next)
      for (const at of [from + 0.3, (from + until) / 2]) {
        if (at > until - 0.05) continue
        await goTo(tab, at)
        const seen = await tab.evaluate((ids) => [...document.querySelectorAll('.sbp-host g[data-node-id] text')].filter((el) => ids.includes(el.closest('[data-node-id]').dataset.nodeId)).flatMap((el) => {
          let shown = 1
          for (let one = el; one && one !== document.documentElement; one = one.parentElement) { const { opacity, visibility, display } = getComputedStyle(one); shown *= display === 'none' || (one === el && visibility !== 'visible') ? 0 : Number(opacity) }
          const { left, top, right, bottom } = el.getBoundingClientRect()
          return shown > 0.6 && el.textContent.trim() ? [{ id: el.closest('[data-node-id]').dataset.nodeId, left, top, right, bottom }] : []
        }), [...new Set([...(row.deck.steps[k].own ?? []), ...(steps[k].tall?.show ?? [])])].filter((id) => /-(words|kicker)/.test(id)))
        looked += seen.length
        for (const { id, left, top, right, bottom } of seen) if (left < 0 || top < 0 || right > width || bottom > height) over.push(`${step} at ${at.toFixed(1)} s: ${id} at ${[left, top, right, bottom].map(Math.round).join(', ')}`)
      }
    }
    await tab.context().close()
    assert.ok(looked >= 20, `${looked} titles were looked at`)
    assert.deepEqual(over, [])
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
      const [a, b] = await Promise.all(tabs.map(async (tab) => small(await tab.locator('.sbp-host').screenshot())))
      const far = apart(a, b); if (far > 200) off.push(`${at} s: ${far} pixels look another way`)
      if (await tabs[1].evaluate(() => [...document.querySelectorAll('.sbp-host g[data-node-id]')].some((el) => el.style.scale))) off.push(`${at} s has a title that was moved`)
    }
    for (const tab of tabs) await tab.context().close()
    assert.deepEqual(off, [])
  })
}

/** The made-up presentation, its step in 3D framed by where its words go, far from its notes, as First light's are. change(nodes by id, steps by sid, the row) */
function madeUp(change = () => {}) {
  const row = madeRow(), slate = JSON.parse(row.slateJSON), at = new Map(slate.nodes.map(({ options }) => [options.id, options])), steps = new Map(row.viewpoints.map((step) => [step.sid, { ...step }]))
  Object.assign(at.get('says'), { xPos: 40, yPos: 9100, foregroundColor: '#ff00ff' })
  change(at, steps, row)
  row.viewpoints = [...steps.values()]
  row.deck = { version: 5, style: null, decor: [], steps: row.viewpoints.map((step) => {
    const all = step.nodeIds.map((id) => at.get(id)), x = Math.min(...all.map((o) => o.xPos)), y = Math.min(...all.map((o) => o.yPos))
    const box = step.lift ? { x: 0, y: 9000, width: 700, height: 400 } : { x, y, width: Math.max(...all.map((o) => o.xPos + o.width)) - x, height: Math.max(...all.map((o) => o.yPos + o.height)) - y }
    return { layout: 'group', camera: { fill: 1, roll: 0 }, own: [], hide: [], lit: 'all', ...step, box }
  }) }
  row.slateJSON = JSON.stringify(slate)
  return row
}
/** Its title stands on a flat step as well, over the notes there. first: the step in 3D is the first one */
const shared = (first) => madeUp((at, steps, row) => {
  Object.assign(at.get('says'), { xPos: 0, yPos: -160 })
  if (!first) return
  const up = steps.get('up'), all = steps.get('all')
  steps.clear(); steps.set('up', up); steps.set('all', all)
  row.timetable = { v: 1, seconds: 8, steps: [{ step: 'up', from: 0, to: 0 }, { step: 'all', from: 3, to: 4 }], scenes: [{ at: 0, title: 'x' }], music: { score: 'first-light', parts: [['bed', 0, 8, 0]] }, hits: [] }
})
/** A note as it stands: its words on the screen, how large they are, and whether anything moved it. */
const noteAt = (tab, id) => tab.evaluate((one) => {
  const el = document.querySelector(`.sbp-host g[data-node-id="${one}"]`), text = [...el.querySelectorAll('text')], all = (text.length ? text : [el]).map((part) => part.getBoundingClientRect()), m = (text[0] ?? el).getScreenCTM()
  return { at: [Math.min(...all.map((b) => b.left)), Math.min(...all.map((b) => b.top)), Math.max(...all.map((b) => b.right)), Math.max(...all.map((b) => b.bottom))].map(Math.round), px: text[0] ? parseFloat(getComputedStyle(text[0]).fontSize) * Math.hypot(m.a, m.b) : 0, seen: Number(getComputedStyle(el).opacity), moved: el.style.scale || el.style.translate }
}, id)

for (const gpu of [false, true]) {
  test(`a title that a flat step shows too stands there where the slate has it, before and after the step in 3D, ${gpu ? 'with' : 'without'} 3D`, { skip, timeout: 180000 }, async () => {
    for (const first of [false, true]) {
      const tab = await open(shared(first), gpu ? {} : { before: without3D }), flat = first ? 6 : 0.4
      // (the step in 3D is drawn flat until its 3D is there)
      await goTo(tab, first ? 1 : 5.6)
      if (gpu) await tab.waitForTimeout(3000)
      await goTo(tab, flat)
      const title = await noteAt(tab, 'says'), sun = await noteAt(tab, 'sun')
      assert.equal(title.moved, '', `3D first: ${first}`)
      assert.ok(title.seen > 0.9 && title.at[3] <= sun.at[1] && title.at[1] >= 0 && Math.abs(title.at[0] - sun.at[0]) < 400, `over its note: ${title.at} and ${sun.at}`)
      await tab.context().close()
    }
  })
}

test('a video made without 3D has the titles of the steps made for 3D, whole and in their place', { skip, timeout: 240000 }, async () => {
  const tab = await films.page({ before: without3D }), pink = [255, 0, 255]
  for (const shape of ['wide', 'tall']) {
    assert.equal(await tab.evaluate(([one, as]) => window.film(one, as), [madeUp(), shape]), true)
    const { n, at } = await tab.evaluate(([t, color]) => window.ink(t, color), [6.5, pink])
    assert.ok(n > 1500, `${shape}: its title is there, ${n}`)
    assert.ok(at[0] > 0.005 && at[1] > 0.005 && at[2] < 0.995 && at[3] < 0.995, `${shape}: whole, ${at}`)
  }
  // (and where the title was set aside as the video was opened, the next step has it where the slate does)
  await tab.evaluate((one) => window.film(one, 'wide'), shared(true))
  const before = await tab.evaluate(([t, color]) => window.ink(t, color), [6, pink])
  await tab.evaluate((one) => { for (const step of one.deck.steps) delete step.lift; return window.film(one, 'wide') }, shared(true))
  const plain = await tab.evaluate(([t, color]) => window.ink(t, color), [6, pink])
  assert.ok(plain.n > 300, `${plain.n}`); assert.ok(Math.abs(before.n - plain.n) < 0.05 * plain.n, `${before.n} and ${plain.n}`)
  before.at.forEach((v, k) => assert.ok(Math.abs(v - plain.at[k]) < 0.01, `${before.at} and ${plain.at}`))
  await tab.context().close()
})

test('with less motion a title without 3D stands still from the moment its step is there', { skip, timeout: 120000 }, async () => {
  const row = madeUp((_at, _steps, { timetable }) => { for (const step of timetable.steps) delete step.words }), tab = await open(row, { before: without3D, reducedMotion: 'reduce' }), seen = []
  for (const at of [4.05, 4.3, 4.6, 4.9, 5.5]) { await goTo(tab, at); await tab.waitForTimeout(300); seen.push(await noteAt(tab, 'says')) }
  for (const one of seen) { assert.deepEqual(one.at, seen.at(-1).at); assert.ok(one.px >= READ, `${one.px}`) }
  await tab.context().close()
})

test('a title as large as its frame leaves room for its notes: it gets smaller, and is whole', { skip, timeout: 240000 }, async () => {
  const text = 'A title that goes on and on because somebody wrote a whole sentence about the lighthouse and the team and the light that came back'
  for (const [width, height] of SCREENS.map(([, ...size]) => size)) {
    const tab = await open(madeUp((at) => Object.assign(at.get('says'), { text, xPos: -60, yPos: 8960, width: 820, height: 480, fontSize: 60 })), { before: without3D, viewport: { width, height } })
    await goTo(tab, 6.9)
    const title = await noteAt(tab, 'says'), notes = await Promise.all(['plan', 'monday', 'friday', 'done'].map((id) => noteAt(tab, id))), whole = ([left, top, right, bottom]) => left >= -2 && top >= -2 && right <= width + 2 && bottom <= height + 2
    assert.ok(whole(title.at) && title.px >= READ, `${width}: the title at ${title.at}, ${title.px} px`)
    for (const { at } of notes) assert.ok(whole(at) && at[2] - at[0] > 8 && (at[1] >= title.at[3] - 2 || at[3] <= title.at[1] + 2 || at[0] >= title.at[2] - 2 || at[2] <= title.at[0] + 2), `${width}: a note at ${at}, the title at ${title.at}`)
    await tab.context().close()
  }
  assert.deepEqual(site.errors.filter((one) => /viewBox|negative/i.test(one)), [])
})
