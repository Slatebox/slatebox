// What Direct's own controls look like, laid out by a real browser with the app's theme and sheets:
// 1. the small pictures of the angles, and the strip's, lean the way the stage leans from there (Left and Right were each
//    other's mirror image);
// 2. "Present in 3D" on the presenter's dark menu is lit while it is on, in the light theme too.
// Run: node --import ./scripts/one-engine.mjs --test scripts/direct-looks.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { browserSkip } from './lib/test-skips.mjs'
import { contrastRatio } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { angleOf, sides } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'
import { STOPS } from '../web/app/imports/ui/components/presentations/sceneStops.mjs'

registerHooks({ load: (url, context, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context)) })
const { React, chromium, laidOut, load } = await import('./lib/render-in-chromium.mjs')
const { Slab, Strip } = await load('imports/ui/components/presentations/SceneEditor.jsx')
const { LiftOptions } = await load('imports/ui/components/presentations/LiftButton.jsx')
window.HTMLElement.prototype.scrollTo ??= () => {}
const h = React.createElement, skip = browserSkip(!chromium && 'playwright is not installed')
const css = readFileSync(new URL('../web/app/imports/ui/components/presentations/scenes.css', import.meta.url), 'utf8')
/** How far a level line of the slate falls to the right on the stage, for each px it goes there (up is less than 0). */
const falls = (angle) => { const { right, up } = sides(angle); return -up[0] / right[0] }

test('the small picture of an angle leans the way the slate does from there', { skip, timeout: 60000 }, async () => {
  const shown = STOPS.filter(({ turn }) => turn && Math.abs(turn) < 90)
  assert.ok(shown.some(({ turn }) => turn < 0) && shown.some(({ turn }) => turn > 0))
  const { 1024: seen } = await laidOut(h('div', { className: 'sb-scene-panel' }, shown.map((stop) => h('div', { key: stop.id, 'data-stop': stop.id }, h(Slab, { stop })))), [1024], () => Object.fromEntries([...document.querySelectorAll('[data-stop]')].map((el) => {
    const m = new DOMMatrix(getComputedStyle(el.querySelector('.sb-scene-slab > span')).transform)
    return [el.dataset.stop, m.b / m.a]
  })), { css })
  for (const stop of shown) assert.equal(Math.sign(seen[stop.id]), Math.sign(falls(stop)), `${stop.id}: the picture's line falls by ${seen[stop.id].toFixed(2)}, the stage's by ${falls(stop).toFixed(2)}`)
})

test('a step in the strip leans the way it plays, one nobody set too', { skip, timeout: 60000 }, async () => {
  const lifts = [null, { move: 'rise' }, { move: 'rise', turn: -32, tilt: 42, set: true }, { move: 'rise', turn: 32, tilt: 42, set: true }]
  const steps = lifts.map((lift, k) => ({ nodeIds: [`n${k}`], narrative: `Words ${k}`, box: { x: k * 300, y: 0, width: 200, height: 80 }, ...(lift && { lift }) }))
  // (while its scene is not drawn yet, a step in 3D shows its flat picture, leaning)
  const { 1440: seen } = await laidOut(h('div', { className: 'sb-scenes' }, h(Strip, { steps, current: 1, boards: new Set(), thumbs: steps.map(() => 'data:,'), leaning: new Set([1, 2, 3]), copying: null, onGo() {}, onFlip() {}, onCheck() {}, onJoint() {}, box: {} })), [1440], () => [...document.querySelectorAll('.sb-scene-thumb')].map((el) => {
    if (!el.dataset.leans) return null
    const m = new DOMMatrix(getComputedStyle(el, '::before').transform)
    return m.b / m.a
  }), { css })
  const at = lifts.map((lift, k) => lift && falls(angleOf(lift, { place: k === 1 ? 0 : k - 1 })))
  assert.deepEqual(seen.map((one) => one !== null), at.map(Boolean), 'each step in 3D has a picture that leans')
  at.forEach((fall, k) => fall !== null && fall && assert.equal(Math.sign(seen[k]), Math.sign(fall), `step ${k}`))
})

test('"Present in 3D" on the dark menu is lit while it is on, and plain while it is off', { skip, timeout: 60000 }, async () => {
  const state = { on: true, calm: false, here: true, step: 1, count: 2 }
  const measure = () => [...document.querySelectorAll('[data-present-lift-options] .MuiSwitch-root')].map((el) => ({ thumb: getComputedStyle(el.querySelector('.MuiSwitch-switchBase')).color, track: getComputedStyle(el.querySelector('.MuiSwitch-track')).backgroundColor }))
  const menu = (on) => h('div', { style: { background: 'rgb(18,18,24)', color: '#fff', width: 330 } }, h(LiftOptions, { state: { ...state, on }, onAsk() {} }))
  const { 390: [on, calm] } = await laidOut(menu(true), [390], measure), { 390: [off] } = await laidOut(menu(false), [390], measure)
  assert.ok(contrastRatio(on.thumb.match(/[\d.]+/g).slice(0, 3).map(Number), '#121218') >= 4.5, `on it is ${on.thumb} on near black`)
  assert.notEqual(on.track, off.track, 'its track says it too')
  assert.notEqual(on.thumb, calm.thumb, 'and it differs from the one beside it that is off')
})
