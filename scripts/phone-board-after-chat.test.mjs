// On a phone, a card added by chat and Ask Slatebox closed again: the board stands where it is fitted, from its top, not
// half of the room the conversation gave back further down (2026-12-24: its last cards were off the screen). The engine
// keeps the middle of the view when its canvas changes height (slateboxjs Slate._syncViewBoxToElement); the board is
// fitted from its top (Slate.fitToWidth), and was fitted again only when the canvas changed width.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as view from '../web/app/imports/api/common/workshop-phone-view.mjs'

const { PHONE_VIEW, boardViewBox, fitWidthView, phoneBoardFrame } = view
const hook = readFileSync(new URL('../web/app/imports/ui/components/workshop/useWorkshopOnCanvas.js', import.meta.url), 'utf8')

// a phone's board: one lane a row, taller than the screen
const OPEN = { w: 374, h: 240 }
const CLOSED = { w: 374, h: 530 }
const board = boardViewBox({ origin: { x: 0, y: 0 }, size: { width: 340, height: 700 }, chrome: { x: -8, y: -60, width: 356, height: 768 }, clear: PHONE_VIEW.clear })
const fit = (canvas) => ({ ...fitWidthView(phoneBoardFrame(() => board, canvas.w).box, canvas, PHONE_VIEW.pad), h: canvas.h })
// the canvas takes another height: the same scale, the same world point in its middle
const resized = (at, h) => ({ ...at, y: at.y + at.h / at.scale / 2 - h / at.scale / 2, h })
const titleAt = (at) => (-60 - at.y) * at.scale
const same = (a, b) => Math.abs(a.y - b.y) < 1 && Math.abs(a.scale - b.scale) < 0.001

test('fitted over an open conversation, the board is fitted again once the conversation closes', () => {
  const open = fit(OPEN)
  const left = resized(open, CLOSED.h)
  assert.ok(titleAt(left) - titleAt(fit(CLOSED)) > 140, 'left alone, the board hangs half of the room given back too low')
  const again = view.fitsTaller?.({ width: CLOSED.w, from: OPEN.h, to: CLOSED.h, kept: same(left, open) })
  assert.equal(again, true)
  assert.ok(titleAt(fit(CLOSED)) < 120, 'its title is under the toolbar again')
})

test('a view that was only covered, a person\'s own view, a proposal on show and a wide canvas are left alone', () => {
  const whole = fit(CLOSED)
  const back = resized(resized(whole, OPEN.h), CLOSED.h)
  assert.ok(same(back, whole), 'opened and closed with no fit between, the engine puts the view back itself')
  const taller = { width: 374, from: 240, to: 530 }
  assert.equal(view.fitsTaller({ ...taller, kept: true }), false)
  assert.equal(view.fitsTaller({ ...taller, held: true }), false)
  assert.equal(view.fitsTaller({ ...taller, from: 530, to: 240 }), false, 'the conversation (or the keyboard) opening moves nothing')
  assert.equal(view.fitsTaller({ ...taller, width: 1200 }), false)
})

test('the canvas asks it when its height changes and its width does not', () => {
  const observer = hook.slice(hook.indexOf('let tall = '), hook.indexOf('observer?.observe(element)'))
  assert.match(observer, /const held = viewIsTheirs \|\| stays \|\| Boolean\(shown\.current \|\| element\.querySelector\('\[data-workshop-draft\]'\)\)/)
  assert.match(observer, /if \(fitsTaller\(\{ width: next, from: was, to: tall, kept: framed\(\) === fitted, held \}\)\) fitSoon\(\)/)
})
