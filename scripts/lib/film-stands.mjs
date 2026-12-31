// Films of Slatebox's own presentations, opened in a browser and asked where everything stands in them: for the checks of what a video
// has in its picture (film-whole.test.mjs), and of scenes set by hand in every place a person can set one (film-hand-1 to 4).
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import test, { after } from 'node:test'
import { fileURLToPath } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { drawnDeck } from '../../web/app/server/library/catalog-decks.mjs'
import { playerSlateCopy } from '../../web/app/server/methods/presentationDeck.mjs'
import { LIBRARY_TALKS } from '../../web/app/imports/api/common/library-talks/index.mjs'
import { thingsOf } from '../../web/app/imports/ui/components/presentations/sceneFrame.mjs'
import { missing, openTimedPage } from './timed-page.mjs'

export const SHAPES = ['wide', 'tall', 'square'], skip = missing
const ui = (path) => JSON.stringify(fileURLToPath(new URL(`../../web/app/imports/ui/components/presentations/${path}`, import.meta.url)))
const ENTRY = `
import { openFilm } from ${ui('video/make.mjs')}
import { saysItself } from ${ui('presentationBake.mjs')}
let film = null
/** For each step of the film: which one it is, and what it is about at each quarter of a second it stands. */
window.stands = async (row, shape) => {
  film?.close()
  film = await openFilm({ deck: row.deck, slateJSON: row.slateJSON, name: 't', told: row.showNarrative !== false && !saysItself(row.deck) ? row.viewpoints?.map(({ narrative }) => narrative) : null }, shape, { closing: false })
  const { steps } = film.plan.timetable
  return { flat: film.flat, steps: steps.map(({ from, to }, k) => {
    const end = (steps[k + 1]?.from ?? film.plan.closes) - 0.05, at = [to + 0.001]
    while (at.at(-1) + 0.25 < end) at.push(at.at(-1) + 0.25)
    if (end > to) at.push(end)
    const way = []
    if (row.deck.steps[film.from[k]].lift?.set) for (let second = from + 0.05; second < to; second += 0.1) { film.show(second); way.push({ second, notes: film.stands(second, k) }) }
    return { step: film.from[k], end, to, way, at: at.map((second) => ({ second, notes: film.stands(second) })) }
  }) }
}
/** The picture of a second; and whether one plain color is all there is where these stand (shares of it: left, top, right, bottom). */
window.last = async (second, at) => {
  const canvas = await film.ready(second), jpeg = canvas.toDataURL('image/jpeg', 0.8)
  if (!at) return { jpeg, plain: false }
  const small = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), ink = small.getContext('2d')
  ink.drawImage(canvas, at[0] * canvas.width, at[1] * canvas.height, (at[2] - at[0]) * canvas.width, (at[3] - at[1]) * canvas.height, 0, 0, 64, 64)
  const { data } = ink.getImageData(0, 0, 64, 64), spans = [0, 1, 2].map((c) => { let low = 255, high = 0; for (let i = c; i < data.length; i += 4) { low = Math.min(low, data[i]); high = Math.max(high, data[i]) } return high - low })
  return { jpeg, plain: Math.max(...spans) < 24 }
}
window.isReady = true
`
/** A browser with that page in it: { tab, close }. */
export async function openStands() {
  const site = await openTimedPage({ entry: ENTRY, faces: true, launch: { channel: 'chrome' } }).catch(() => openTimedPage({ entry: ENTRY, faces: true }))
  return { tab: await site.page({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 }), close: () => site.close() }
}
export const drawn = (entry) => { const { deck, slate } = drawnDeck(entry, applyPlanToJSON).content(); return { ...deck, slateJSON: playerSlateCopy(slate, { solids: true, designs: true }) } }
/** All of what a step is about, as one rectangle, and how much of that is in the picture. */
const aboutOf = (notes) => { const things = new Set(thingsOf(notes.map(({ id, box }) => ({ id, ...box }))).map(({ id }) => id)), all = notes.filter(({ id }) => things.has(id)); return all.length ? { left: Math.min(...all.map((r) => r.left)), top: Math.min(...all.map((r) => r.top)), right: Math.max(...all.map((r) => r.right)), bottom: Math.max(...all.map((r) => r.bottom)) } : null }
const partIn = (r, { left = 0, top = 0, right = 1, bottom = 1 } = {}) => (Math.max(0, Math.min(r.right, right) - Math.max(r.left, left)) * Math.max(0, Math.min(r.bottom, bottom) - Math.max(r.top, top))) / ((r.right - r.left) * (r.bottom - r.top))
/** Of every step set by hand: how much of what it is about each shape shows, against the wide one. → what is missing; looked: every number; out: a folder for a picture of each, or nothing */
export async function setByHand(tab, name, row, looked, out) {
  const lost = [], wide = new Map()
  for (const shape of SHAPES) {
    const { steps, flat } = await tab.evaluate(([row, shape]) => window.stands(row, shape), [row, shape])
    assert.equal(flat, false, `${name}, ${shape}: this browser shows its 3D`)
    for (const { step, to, end, way, at } of steps) {
      const first = row.deck.steps[step].lift?.set && at[0].notes.length ? aboutOf(at[0].notes) : null
      if (!first) continue
      if (shape === 'wide') { wide.set(step, partIn(first)); continue }
      // (whoever set it looked at something else)
      if (!(wide.get(step) >= 0.3)) continue
      const goes = first.right - first.left <= 0.94 && first.bottom - first.top <= 0.94, asked = 0.9 * (goes ? 1 : wide.get(step)), shares = at.map(({ second, notes }) => [second, partIn(aboutOf(notes))]), least = shares.reduce((a, b) => (b[1] < a[1] ? b : a))
      const late = way.filter(({ notes }) => partIn(aboutOf(notes)) < asked).length / 10
      looked.push({ name, shape, step, wide: wide.get(step), least: least[1], asked, late, lift: row.deck.steps[step].lift, first })
      if (least[1] < asked) lost.push(`${shape}, step ${step} at ${least[0].toFixed(2)} s: ${Math.round(100 * least[1])} % in the picture, ${Math.round(100 * wide.get(step))} % in the wide one`)
      if (late > 1.25) lost.push(`${shape}, step ${step}: it is not there until ${late.toFixed(1)} s into the camera's way`)
      if (out && shape !== 'wide') { const { jpeg } = await tab.evaluate((t) => window.last(t), (to + end) / 2); mkdirSync(out, { recursive: true }); writeFileSync(`${out}/hand-${name}-${shape}-${String(step).padStart(2, '0')}.jpg`, Buffer.from(jpeg.split(',')[1], 'base64')) }
    }
  }
  return lost
}
/** Slatebox's own presentation with each of its scenes set by hand: near or far, in the middle or aside, one after the other. */
export const HANDS = [{ near: 1 }, { near: 2.2, x: 0.56, y: 0.06 }, { near: 0.95, x: 0.45, y: -0.32 }, { near: 1.6, x: -0.35 }, { near: 0.7, x: -0.5, y: 0.3 }, { near: 1.3, y: -0.25 }, { near: 1.9, x: -0.44, y: -0.27 }]
export const byHand = (entry, turn) => { const row = drawn(entry); let k = turn; return { ...row, deck: { ...row.deck, steps: row.deck.steps.map((step) => (step.lift ? { ...step, lift: { ...step.lift, set: true, ...HANDS[(k += 1) % HANDS.length] } } : step)) } } }
/** Not the video's: the engine's own fit of this one step never settles, in the wide picture too. The day it does, this line fails and goes. (It shows 19 %; less than 15 % is another fault.) */
const SWINGS_IN_ENGINE = { 'what-we-grow-in-2027-6': /^tall, step 4 at [^:]*: (1[5-9]|[2-9]\d) % in the picture/ }
/** So many cases in one browser at the most: each is three films, and after some sixty of those a browser has no 3D left to give. */
const CASES = 18
/** Every presentation of the library that is in 3D, with its scenes in every one of those places, one after the other: this part of them. folder: for the pictures and the numbers, or nothing */
export function handTests(part, of, folder) {
  const looked = [], all = LIBRARY_TALKS.flatMap((entry) => HANDS.map((_, turn) => ({ entry, turn }))).filter((_, k) => k % of === part - 1)
  let page = null, used = 0
  after(async () => { await page?.close(); if (folder) { mkdirSync(folder, { recursive: true }); writeFileSync(`${folder}/hands-${part}.json`, JSON.stringify(looked)) } })
  for (const { entry, turn } of all) test(`${entry.slug}, its scenes set by hand from place ${turn + 1} on: what was in view is in view in every shape`, { skip, timeout: 240000 }, async () => {
    if (used >= CASES) { await page.close(); page = null; used = 0 }
    page ??= await openStands(); used += 1
    const name = `${entry.slug}-${turn + 1}`, out = await setByHand(page.tab, name, byHand(entry, turn), looked, folder), known = SWINGS_IN_ENGINE[name]
    assert.deepEqual(known ? out.filter((line) => !known.test(line)) : out, [])
    if (known) assert.equal(out.length, 1, 'the engine settles now: take this one out of SWINGS_IN_ENGINE')
  })
  test('and enough of them were looked at', { skip }, () => assert.ok(looked.length >= 7 * all.length, `${looked.length} pictures of ${all.length} presentations`))
}
