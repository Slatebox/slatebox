// Launch walk 2026-12-05: a teammate who opened a board's edit link and had not joined yet grabbed a card, and
// their canvas slid away (the slate is view-only for them until they join, and a press on a note pans a view-only
// canvas). A press on a note there joins them instead and never reaches the canvas; empty canvas still pans.
// In a browser: scripts/board-join-on-press.spec.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { joinOnNotePress, pressAsksToEdit } from '../web/app/imports/ui/components/workshop/joinOnPress.mjs'

const onNote = { closest: (sel) => (sel === '[data-node-id]' ? {} : null) }
const onCanvas = { closest: () => null }

test('a press asks to edit only with the main button or one finger, on a note', () => {
  assert.equal(pressAsksToEdit({ type: 'mousedown', button: 0, target: onNote }), true)
  assert.equal(pressAsksToEdit({ type: 'touchstart', touches: [{}], target: onNote }), true)
  assert.equal(pressAsksToEdit({ type: 'mousedown', button: 0, target: onCanvas }), false)
  assert.equal(pressAsksToEdit({ type: 'mousedown', button: 1, target: onNote }), false)
  assert.equal(pressAsksToEdit({ type: 'touchstart', touches: [{}, {}], target: onNote }), false)
  assert.equal(pressAsksToEdit({ type: 'pointerdown', button: 0, target: onNote }), false)
  assert.equal(pressAsksToEdit(null), false)
})

test('a press on a note joins and stops before the canvas; other presses pass; cleanup removes both listeners', () => {
  const listeners = new Map()
  const container = {
    addEventListener: (type, fn, opts) => { assert.equal(opts.capture, true); assert.equal(opts.passive, type !== 'mousedown'); listeners.set(type, fn) },
    removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type) },
  }
  let joins = 0
  const stop = joinOnNotePress(container, () => { joins++ })
  assert.deepEqual([...listeners.keys()].sort(), ['mousedown', 'touchstart'])
  const kept = []
  const press = (event) => {
    let stopped = false
    listeners.get(event.type)({ ...event, stopPropagation: () => { stopped = true }, preventDefault: () => kept.push(event.type) })
    return stopped
  }
  assert.equal(press({ type: 'mousedown', button: 0, target: onNote }), true)
  assert.equal(press({ type: 'touchstart', touches: [{}], target: onNote }), true)
  // The mouse's press selects no words as it moves on; a finger's tap still clicks.
  assert.deepEqual(kept, ['mousedown'])
  assert.equal(joins, 2)
  assert.equal(press({ type: 'mousedown', button: 0, target: onCanvas }), false)
  assert.equal(press({ type: 'mousedown', button: 1, target: onNote }), false)
  assert.equal(joins, 2)
  stop()
  assert.equal(listeners.size, 0)
  assert.equal(typeof joinOnNotePress(null, () => {}), 'function')
})

test('the canvas holds note presses for a visitor who may join a board, never on a phone or an embed', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(page, /import \{ joinOnNotePress \} from '\.\.\/components\/workshop\/joinOnPress\.mjs'/)
  assert.match(page, /const joinsOnPress = Boolean\(workshopSlate && \(workshop\.canJoin \|\| awaitingWrite\) && !phoneView && !asEmbed\)/)
  assert.match(page, /joinOnNotePress\(canvasRef\.current, \(\) => workshopJoin\.current\?\.\(\)\)/)
})

test('once the board says they may edit, a screen still holding a read relay token asks for a write one', () => {
  // Joining used to leave the relay's read token in place: the canvas stayed view-only and a card still panned it.
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(page, /const boardEditable = Boolean\(workshopSlate && workshop\.editable\)/)
  assert.match(page, /if \(!collab\?\.isReadOnlyRole\?\.\(\) \|\| !collab\.accessChanged\) return undefined/)
  // Until the write token is in hand the slate is still view-only: note presses stay held, so none pans it.
  assert.match(page, /setAwaitingWrite\(true\)\s*\n\s*Promise\.resolve\(collab\.accessChanged\(\)\)/)
  assert.match(page, /\.finally\(\(\) => \{ if \(live\) setAwaitingWrite\(false\) \}\)/)
  assert.match(page, /\}, \[boardEditable\]\)/)
})
