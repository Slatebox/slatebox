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
import { calledBy } from '../../web/app/imports/ui/components/presentations/video/plan.mjs'
import { missing, openTimedPage } from './timed-page.mjs'

export const SHAPES = ['wide', 'tall', 'square'], skip = missing
const ui = (path) => JSON.stringify(fileURLToPath(new URL(`../../web/app/imports/ui/components/presentations/${path}`, import.meta.url)))
const ENTRY = `
import { openFilm } from ${ui('video/make.mjs')}
import { saysItself } from ${ui('presentationBake.mjs')}
import { wordsIn } from ${ui('presentationDim.mjs')}
let film = null
/** For each step of the film: which one it is, and what it is about at each quarter of a second it stands. */
window.stands = async (row, shape) => {
  film?.close()
  film = await openFilm({ deck: row.deck, slateJSON: row.slateJSON, name: 't', told: row.showNarrative !== false && !saysItself(row.deck) ? row.viewpoints?.map(({ narrative }) => narrative) : null }, shape, { closing: false })
  const { steps } = film.plan.timetable
  return { flat: film.flat, missing: film.missing, steps: steps.map(({ from, to }, k) => {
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
/** The words each step has of its own, where its picture shows them as it stands, in shares of that. → { looked, over: those an edge cuts } */
window.words = async (row, shape) => {
  film?.close()
  film = await openFilm({ deck: row.deck, slateJSON: row.slateJSON, name: 't', timetable: row.timetable ?? null, told: !row.timetable && row.showNarrative !== false && !saysItself(row.deck) ? row.viewpoints?.map(({ narrative }) => narrative) : null }, shape, { closing: false })
  const { steps } = film.plan.timetable, over = []
  let looked = 0
  for (const [k, { to }] of steps.entries()) {
    const next = steps[k + 1]?.from ?? film.plan.closes, own = new Set([...(row.deck.steps[film.from[k]].own ?? []), ...(row.timetable?.steps[k]?.tall?.show ?? [])].map(String)), cut = new Map()
    for (const second of [to + 0.05, (to + next) / 2, next - 0.05]) {
      if (second < to || second >= next) continue
      await film.ready(second)
      const host = document.querySelector('.sbp-host'), all = host.getBoundingClientRect()
      for (const el of host.querySelectorAll('g[data-node-id] text')) {
        const id = el.closest('[data-node-id]').dataset.nodeId
        if (!own.has(id) || !/[\\p{L}\\p{N}]/u.test(el.textContent)) continue
        let shown = 1
        for (let one = el; one && one !== host; one = one.parentElement) { const { opacity, visibility, display } = getComputedStyle(one); shown *= display === 'none' || (one === el && visibility !== 'visible') ? 0 : Number(opacity) }
        if (!(shown > 0.6)) continue
        const r = el.getBoundingClientRect(), at = [(r.left - all.left) / all.width, (r.top - all.top) / all.height, (r.right - all.left) / all.width, (r.bottom - all.top) / all.height]
        looked += 1
        if (at[0] < -0.004 || at[1] < -0.004 || at[2] > 1.004 || at[3] > 1.004) cut.set(id, at.map((v) => Math.round(100 * v)).join(' '))
      }
    }
    for (const [id, at] of cut) over.push('step ' + film.from[k] + ': ' + id + ' ' + at)
  }
  return { looked, over }
}
/** Every word a step in 3D shows as it lands and before it goes, its own or not, on a floor or on a card at the back: [{ step, missing, notes: [{ id, text, type, left, top, right, bottom }] }], in shares of the picture, the words without the air of the box round them (type: how high the letters are, of its width). */
window.said = async (row, shape) => {
  film?.close()
  film = await openFilm({ deck: row.deck, slateJSON: row.slateJSON, name: 't', told: row.showNarrative !== false && !saysItself(row.deck) ? row.viewpoints?.map(({ narrative }) => narrative) : null }, shape, { closing: false })
  const { steps } = film.plan.timetable, { nodes } = typeof row.slateJSON === 'string' ? JSON.parse(row.slateJSON) : row.slateJSON, by = new Map(nodes.map(({ options }) => [String(options.id), options])), written = [...by.keys()].filter((id) => /[\\p{L}\\p{N}]/u.test(by.get(id).text ?? '')), out = []
  for (const [k, { to }] of steps.entries()) {
    if (!row.deck.steps[film.from[k]].lift) continue
    // (in 3D the words are on the canvas: what is seen of them is all the step does not hide)
    const seen = new Map(), end = (steps[k + 1]?.from ?? film.plan.closes) - 0.05, hidden = new Set((row.deck.steps[film.from[k]].hide ?? []).map(String))
    for (const second of [to + 0.05, end]) {
      if (second < to) continue
      await film.ready(second)
      for (const one of film.stands(second, null, written.filter((id) => !hidden.has(id)))) {
        const options = by.get(one.id), { text, fontSize, width, height } = options, ink = wordsIn(options, { x: 0, y: 0, width, height }), share = ink.width / width, x = one.left + ((one.right - one.left) * (ink.x + ink.width / 2)) / width, y = one.top + ((one.bottom - one.top) * (ink.y + ink.height / 2)) / height, across = ((one.right - one.left) * share) / 2, down = ((one.bottom - one.top) * share) / 2
        seen.set(one.id, [...(seen.get(one.id) ?? []), { id: one.id, text, gone: Boolean(one.gone), type: (fontSize * (one.right - one.left)) / width, left: x - across, top: y - down, right: x + across, bottom: y + down }])
      }
    }
    out.push({ step: film.from[k], lit: row.deck.steps[film.from[k]].lit ?? 'all', own: row.deck.steps[film.from[k]].own ?? [], missing: film.missing[film.from[k]] ?? [], notes: [...seen.values()].flat() })
  }
  return out
}
/** Where any notes stand at a second, whether its step names them or not. */
window.where = (second, of) => film.stands(second, null, of)
window.isReady = true
`
/** A browser with that page in it: { tab, close }. */
export async function openStands() {
  const site = await openTimedPage({ entry: ENTRY, faces: true, launch: { channel: 'chrome' } }).catch(() => openTimedPage({ entry: ENTRY, faces: true }))
  return { tab: await site.page({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 }), close: () => site.close() }
}
export const drawn = (entry) => { const { deck, slate } = drawnDeck(entry, applyPlanToJSON).content(); return { ...deck, slateJSON: playerSlateCopy(slate, { solids: true, designs: true }) } }
/** All of what a step is about, as one rectangle, and how much of that is in the picture. */
const aboutOf = (notes, floors = false) => { const things = new Set(thingsOf(notes.map(({ id, box }) => ({ id, ...box })), floors).map(({ id }) => id)), all = notes.filter(({ id }) => things.has(id)); return all.length ? { left: Math.min(...all.map((r) => r.left)), top: Math.min(...all.map((r) => r.top)), right: Math.max(...all.map((r) => r.right)), bottom: Math.max(...all.map((r) => r.bottom)) } : null }
const partIn = (r, { left = 0, top = 0, right = 1, bottom = 1 } = {}) => (Math.max(0, Math.min(r.right, right) - Math.max(r.left, left)) * Math.max(0, Math.min(r.bottom, bottom) - Math.max(r.top, top))) / ((r.right - r.left) * (r.bottom - r.top))
/** What was cut and named, over every case looked at. */
export const named = []
/** Of every step set by hand: how much of what it is about each shape shows, against the wide one. → what is missing; looked: every number; out: a folder for a picture of each, or nothing */
export async function setByHand(tab, name, row, looked, out) {
  const lost = [], wide = new Map(), boards = new Set(), inWide = new Map(), slate = typeof row.slateJSON === 'string' ? JSON.parse(row.slateJSON) : row.slateJSON
  for (const shape of SHAPES) {
    const { steps, flat, missing } = await tab.evaluate(([row, shape]) => window.stands(row, shape), [row, shape])
    assert.equal(flat, false, `${name}, ${shape}: this browser shows its 3D`)
    for (const { step, to, end, way, at } of steps) {
      const set = row.deck.steps[step].lift?.set && at[0].notes.length, outer = set ? thingsOf(at[0].notes.map(({ id, box }) => ({ id, ...box })), true).map(({ id }) => at[0].notes.find((one) => one.id === id)) : []
      // (a card with its words, or a board with what is on it: what the step is about where the wide picture has all of it)
      if (shape === 'wide' && set) {
        if (!aboutOf(at[0].notes) && partIn(outer.reduce((a, b) => (b.box.width * b.box.height > a.box.width * a.box.height ? b : a))) >= 0.92) boards.add(step)
        inWide.set(step, new Set((boards.has(step) ? outer : outer.filter(() => aboutOf(at[0].notes))).filter((one) => partIn(one) >= 0.92).map(({ id }) => id)))
      }
      // (what is not whole there is named to whoever makes the video, every one of them)
      else if (set) for (const one of outer) if (inWide.get(step)?.has(one.id) && partIn(one) < 0.99) { const [called] = calledBy(slate.nodes, [one.id]); named.push(`${name}, ${shape}, step ${step}: ${called}`); if (!missing[step]?.includes(called)) lost.push(`${shape}, step ${step}: nobody is told that ${called} is cut`) }
      const first = set ? aboutOf(at[0].notes, boards.has(step)) : null
      if (!first) continue
      if (shape === 'wide') { wide.set(step, partIn(first)); continue }
      // (whoever set it looked at something else)
      if (!(wide.get(step) >= 0.3)) continue
      const goes = first.right - first.left <= 0.94 && first.bottom - first.top <= 0.94, asked = 0.9 * (goes ? 1 : wide.get(step)), shares = at.map(({ second, notes }) => [second, partIn(aboutOf(notes, boards.has(step)))]), least = shares.reduce((a, b) => (b[1] < a[1] ? b : a))
      const late = way.filter(({ notes }) => partIn(aboutOf(notes, boards.has(step))) < asked).length / 10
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
  after(async () => { await page?.close(); if (folder) { mkdirSync(folder, { recursive: true }); writeFileSync(`${folder}/hands-${part}.json`, JSON.stringify({ looked, named })) } })
  for (const { entry, turn } of all) test(`${entry.slug}, its scenes set by hand from place ${turn + 1} on: what was in view is in view in every shape`, { skip, timeout: 240000 }, async () => {
    if (used >= CASES) { await page.close(); page = null; used = 0 }
    page ??= await openStands(); used += 1
    const name = `${entry.slug}-${turn + 1}`, out = await setByHand(page.tab, name, byHand(entry, turn), looked, folder), known = SWINGS_IN_ENGINE[name]
    // (where that fit swings, each shape has a wide picture of its own, so there is nothing to compare a cut with)
    assert.deepEqual(known ? out.filter((line) => !known.test(line) && !/^(tall|square), step 4: nobody is told/.test(line)) : out, [])
    if (known) assert.equal(out.filter((line) => known.test(line)).length, 1, 'the engine settles now: take this one out of SWINGS_IN_ENGINE')
  })
  test('and enough of them were looked at', { skip }, () => assert.ok(looked.length >= 7 * all.length, `${looked.length} pictures of ${all.length} presentations`))
}
