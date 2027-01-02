// What the scene editor shows of a step in a video's shape is what the video shows of it. The editor's own stage and the film are opened
// side by side in a browser, for Slatebox's presentations and for a room whose scenes were set by hand, and at each step the picture of
// the one is laid over that of the other: how far its middle is off, and how much of it is plain ground.
//   Run by itself: node --import ./scripts/one-engine.mjs --test scripts/scene-film.test.mjs
//   SCENE_FILM=all: every step of every presentation Slatebox has, in three shapes. SCENE_FILM_OUT=dir: the numbers and the pictures there.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { missing, openTimedPage } from './lib/timed-page.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { drawnDeck } from '../web/app/server/library/catalog-decks.mjs'
import { playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'
import { playableDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'

const ALL = process.env.SCENE_FILM === 'all', OUT = process.env.SCENE_FILM_OUT
const ui = (path) => JSON.stringify(fileURLToPath(new URL(`../web/app/imports/ui/components/presentations/${path}`, import.meta.url)))
const ENTRY = `
import React from 'react'
import { createRoot } from 'react-dom/client'
import LiveStage from ${ui('LiveStage.jsx')}
import { shapedAs } from ${ui('ShapedStage.jsx')}
import { SHAPES } from ${ui('video/plan.mjs')}
import { openFilm } from ${ui('video/make.mjs')}
import { saysItself } from ${ui('presentationBake.mjs')}
let root = null, film = null, shaped = null
const stage = React.createRef()
window.both = async (row, shape) => {
  film?.close(); root?.unmount(); film = null
  const { page } = SHAPES[shape], told = row.showNarrative !== false && !saysItself(row.deck) ? row.viewpoints?.map(({ narrative }) => narrative) : null
  shaped = shape === 'wide' ? null : { ...await shapedAs(shape), scale: 1, covered: false }
  const host = document.getElementById('page'); host.style.cssText = 'position:fixed;left:0;top:0;overflow:hidden;width:' + page.w + 'px;height:' + page.h + 'px'
  root = createRoot(host)
  await new Promise((done, failed) => root.render(React.createElement(LiveStage, { ref: stage, deck: row.deck, slateJSON: row.slateJSON, name: 't', bottomInset: 0, shaped, told: shaped ? told : null, onReady: done, onFailed: () => failed(new Error('the stage did not open')) })))
  film = await openFilm({ deck: row.deck, slateJSON: row.slateJSON, name: 't', told }, shape, { closing: false })
  const from = shaped ? shaped.lay(row.deck, row.slateJSON, told).from : row.deck.steps.map((_, k) => k)
  return { page, flat: film.flat, seconds: from.map((k, i) => (i ? film.plan.moves[i - 1].to : 0)), from }
}
window.go = async (k) => { await stage.current.goTo(k) }
window.film = async (second) => { const canvas = await film.ready(second); return canvas.toDataURL('image/jpeg', 0.9) }
/** Both pictures as small gray-free grids; the shift with which the one lies best on the other, in shares of the frame; how much of each is its ground. */
window.compare = async (a, b) => {
  const W = 128, load = async (src) => { const img = new Image(); img.src = src; await img.decode(); const H = Math.round((W * img.height) / img.width), c = document.createElement('canvas'); c.width = W; c.height = H; const pen = c.getContext('2d', { willReadFrequently: true }); pen.imageSmoothingQuality = 'high'; pen.drawImage(img, 0, 0, W, H); return { H, data: pen.getImageData(0, 0, W, H).data } }
  const [one, two] = [await load(a), await load(b)], H = Math.min(one.H, two.H)
  const off = (dx, dy) => { let sum = 0, n = 0; for (let y = Math.max(0, -dy); y < Math.min(H, H - dy); y += 2) for (let x = Math.max(0, -dx); x < Math.min(W, W - dx); x += 2) { const i = 4 * (y * W + x), k = 4 * ((y + dy) * W + x + dx); sum += Math.abs(one.data[i] - two.data[k]) + Math.abs(one.data[i + 1] - two.data[k + 1]) + Math.abs(one.data[i + 2] - two.data[k + 2]); n += 3 } return sum / n }
  let best = { dx: 0, dy: 0, off: off(0, 0) }
  for (let dy = -14; dy <= 14; dy += 1) for (let dx = -14; dx <= 14; dx += 1) { const here = off(dx, dy); if (here < best.off * 0.98 - 0.01) best = { dx, dy, off: here } }
  const { H: high, data } = two, counts = new Map(), flat = [], B = 8
  for (let y = 0; y + B <= high; y += B) for (let x = 0; x + B <= W; x += B) { const lo = [255, 255, 255], hi = [0, 0, 0]; for (let j = 0; j < B; j += 1) for (let i = 0; i < B; i += 1) for (let c = 0; c < 3; c += 1) { const v = data[4 * ((y + j) * W + x + i) + c]; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v) } flat.push(Math.max(...hi.map((v, c) => v - lo[c])) < 9 ? lo.map((v, c) => (v + hi[c]) >> 1) : null) }
  for (const one of flat) if (one) { const key = one.map((v) => v >> 3).join(); counts.set(key, (counts.get(key) || 0) + 1) }
  const ground = window.ground ?? [...counts].sort((p, q) => q[1] - p[1])[0]?.[0].split(',').map((v) => v * 8 + 4)
  const plain = ground ? flat.filter((one) => one && one.every((v, c) => Math.abs(v - ground[c]) < 16)).length / flat.length : 0
  return { across: best.dx / W, down: best.dy / H, off: best.off, plain }
}
/** What a video of it says is cut: { missing, out }. */
window.cutIn = async (row, shape) => { const one = await openFilm({ deck: row.deck, slateJSON: row.slateJSON, name: 't', told: row.viewpoints.map(({ narrative }) => narrative) }, shape, { closing: false }), { missing, out } = one; one.close(); return { missing, out } }
window.isReady = true
`
/** A small room whose scenes somebody set: between the tables, over it, at the counter, on the circle. */
function room() {
  const note = (id, x, y, width, height, color, more = {}) => ({ options: { id, text: '', xPos: x, yPos: y, width, height, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor: color, foregroundColor: '#23302a', borderWidth: 0, borderColor: '#23302a', fontSize: 18, fontFamily: 'Manrope', opacity: 1, textXAlign: 'middle', textYAlign: 'middle', ...more }, relationships: { associations: [], parents: [] } })
  const nodes = [note('floor', 0, 0, 1200, 800, '#e8dcc4', { solidThickness: 4 }), note('back', 0, 0, 1200, 20, '#56756b', { solidThickness: 420 }), note('left', 0, 20, 20, 780, '#6b8a80', { solidThickness: 420 }),
    note('bar', 480, 300, 420, 130, '#a03a1d', { solidThickness: 200, text: 'Order here', foregroundColor: '#ffffff' }), note('low', 330, 300, 150, 130, '#d27343', { solidThickness: 150, text: 'Low counter' }),
    note('turn', 430, 480, 290, 290, '#d4e6f4', { shape: 'ellipse', vectorPath: 'ellipse', solidThickness: 2, text: 'Room to turn', fontSize: 26 }), ...[[960, 80], [960, 480]].flatMap(([x, y], k) => [note(`seat${k}`, x, y, 90, 90, '#1f6a53', { solidThickness: 90 }), note(`rest${k}`, x + 80, y, 12, 90, '#1f6a53', { solidThickness: 190 })])]
  const ids = nodes.map(({ options }) => options.id), box = { x: 0, y: 0, width: 1200, height: 800 }, lift = (more) => ({ exact: 'deck', look: 'day', set: true, chosen: '3d', ...more })
  const steps = [{ sid: 'in', nodeIds: ids, box, lift: lift({ turn: -50, tilt: 80, lens: 0.8, near: 1.5, x: -0.2 }) }, { sid: 'plan', nodeIds: ids, box }, { sid: 'up', nodeIds: ids, box, lift: lift({ turn: -30, tilt: 48 }) }, { sid: 'counter', nodeIds: ids, box, lift: lift({ turn: 24, tilt: 76, lens: 0.8, near: 1.5 }) }, { sid: 'circle', nodeIds: ids, box, lift: lift({ turn: 8, tilt: 62, near: 2, y: 0.2 }) }]
  const words = ['You are standing in a drawing.', 'It began flat.', 'Now it stands up.', 'The counter is 1.05 m high.', 'And there is room to turn.']
  const slateJSON = JSON.stringify({ options: { id: 'room', name: 'The room', containerStyle: { backgroundColor: '#f5efe5' } }, nodes }), viewpoints = steps.map((step, k) => ({ ...step, narrative: words[k] }))
  return { name: 'The room', showNarrative: true, viewpoints, slateJSON, deck: playableDeck({ viewpoints, slateJSON }) }
}
const drawn = (entry) => { const { deck, slate } = drawnDeck(entry, applyPlanToJSON).content(); return { ...deck, slateJSON: playerSlateCopy(slate, { solids: true, designs: true }) } }

const skip = missing
let site = null, tab = null
const told = []
before(async () => {
  if (skip) return
  site = await openTimedPage({ entry: ENTRY, faces: true, launch: { channel: 'chrome' } }).catch(() => openTimedPage({ entry: ENTRY, faces: true }))
  tab = await site.page({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 })
}, { timeout: 180000 })
after(async () => { await site?.close(); if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/numbers.json`, JSON.stringify(told, null, 1)) } })

/** → for each step that is looked at: { step, scene, set, across, down, off, plain } */
async function compared(name, row, shape, which) {
  const { page, seconds, from, flat } = await tab.evaluate(([row, shape]) => window.both(row, shape), [row, shape]), out = []
  for (const [k, step] of row.deck.steps.entries()) {
    const at = from.indexOf(k), { lift } = step, scene = Boolean(lift && !lift.off)
    if (at < 0 || !which(step, k)) continue
    await tab.evaluate((k) => window.go(k), k); await tab.waitForTimeout(scene ? 2600 : 1500)
    const editor = (await tab.screenshot({ clip: { x: 0, y: 0, width: page.w, height: page.h }, type: 'jpeg', quality: 90 })).toString('base64'), film = await tab.evaluate((t) => window.film(t), seconds[at])
    const one = { name, shape, step: k, scene: scene && !flat, set: Boolean(scene && lift.set), ...await tab.evaluate(([a, b]) => window.compare(a, b), [`data:image/jpeg;base64,${editor}`, film]) }
    out.push(one); told.push(one)
    if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${name}-${shape}-${String(k).padStart(2, '0')}-editor.jpg`, Buffer.from(editor, 'base64')); writeFileSync(`${OUT}/${name}-${shape}-${String(k).padStart(2, '0')}-film.jpg`, Buffer.from(film.split(',')[1], 'base64')) }
  }
  return out
}
/** Its middle is where the film has it, and nothing else is different either. */
const same = ({ name, shape, step, across, down, off }) => assert.ok(Math.abs(across) <= 0.03 && Math.abs(down) <= 0.03 && off < 12, `${name}, ${shape}, step ${step}: off by ${(100 * across).toFixed(1)} % across and ${(100 * down).toFixed(1)} % down, ${off.toFixed(1)} apart`)

for (const shape of ['tall', 'square', 'wide']) test(`a room set by hand: the editor and the film show the same picture, ${shape}${shape === 'wide' ? '' : ', and little of it is plain ground'}`, { skip, timeout: 180000 }, async () => {
  for (const one of await compared('room', room(), shape, (step) => shape !== 'wide' || step.lift)) { same(one); if (one.scene && shape !== 'wide') assert.ok(one.plain <= 0.4, `step ${one.step} is ${Math.round(100 * one.plain)} % plain ground`) }
})
test('a room that a tall picture ends inside of is named to whoever makes the video', { skip, timeout: 120000 }, async () => {
  const { missing, out } = await tab.evaluate((row) => window.cutIn(row, 'tall'), room())
  assert.ok(missing[2]?.includes('what is under “Room to turn”'), JSON.stringify(missing))
  assert.deepEqual(out, Object.keys(missing).map(Number))
})
// (wide: what somebody set. A camera Slatebox chose has the whole of a video, where the editor's Wide is the presentation as it is shown, with its bar.)
const decks = ALL ? [...LIBRARY_TALKS, ...CATALOG_DECKS] : LIBRARY_TALKS.slice(0, 3)
for (const entry of decks) for (const shape of ALL ? ['tall', 'square', 'wide'] : ['tall']) test(`${entry.slug}: the editor and the film show the same picture, ${shape}`, { skip, timeout: 300000 }, async () => {
  let lifted = 0
  for (const one of await compared(entry.slug, drawn(entry), shape, (step, k) => (shape === 'wide' ? Boolean(step.lift?.set) : ALL || (step.lift ? (lifted += 1) <= 2 : k === 0)))) same(one)
})
