// The bar under the canvas on a phone: "+ Add", "Ask Slatebox" and Edit or Done stand side by side. At 320px Add covered
// the start of "Ask Slatebox" and Done covered its arrow. The real bar, laid out in Chromium with the app's font.
// Run: node --import ./scripts/one-engine.mjs --test scripts/phone-bottom-bar.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { browserSkip } from './lib/test-skips.mjs'

const { React, chromium, laidOut, load } = await import('./lib/render-in-chromium.mjs')
const { default: CanvasBottomBar } = await load('imports/ui/components/CanvasBottomBar.jsx')
const { default: PhoneModeButton } = await load('imports/ui/components/PhoneModeButton.jsx')
const { default: AddIcon } = await import('app:@mui/icons-material/Add')
const css = readFileSync(new URL('../web/app/imports/ui/components/stylebar/bar.css', import.meta.url), 'utf8')
const { default: UndoRedoControls } = await load('imports/ui/components/UndoRedoControls.jsx')
const { cornerPlace } = await load('imports/api/common/corner-model.mjs')
const { raisedOverBar } = await load('imports/api/common/note-style.mjs')
const h = React.createElement

for (const [editing, comment] of [[true, null], [false, null], [false, () => {}]]) test(`${editing ? 'editing' : comment ? 'viewing, with comments' : 'viewing'}: nothing in the bar covers anything else, from 430 down to 320`, { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  // the Add button as AddTools.jsx draws it
  const add = h('button', { type: 'button', className: 'sb-add' }, h(AddIcon, { 'aria-hidden': true }), 'Add')
  const got = await laidOut(h(CanvasBottomBar, { conversation: true, add: editing ? add : null, comment, mode: h(PhoneModeButton, { editing, onChange() {} }) }), [430, 390, 375, 360, 320], () => {
    const bar = document.querySelector('.sb-canvas-bar').getBoundingClientRect()
    const rows = [...document.querySelectorAll('.sb-canvas-bar button')].map((button) => {
      const range = document.createRange()
      range.selectNodeContents(button)
      const words = range.getBoundingClientRect(), box = button.getBoundingClientRect()
      return { name: button.textContent, left: Math.min(box.left, words.left), right: Math.max(box.right, words.right), out: words.left < box.left - 0.5 || words.right > box.right + 0.5, height: box.height, lines: words.height > 30 }
    })
    return { rows, bar: { left: bar.left, right: bar.right } }
  }, { css: `:root{--sb-add:#254b3b;--sb-add-ink:#fff}${css}` })
  for (const [width, { rows, bar }] of Object.entries(got)) {
    assert.deepEqual(rows.map((row) => row.name), [...(editing ? ['Add'] : comment ? ['Comment'] : []), 'Ask Slatebox', editing ? 'Done' : 'Edit'])
    for (const [i, row] of rows.entries()) {
      assert.ok(row.left >= (rows[i - 1]?.right ?? bar.left) + 3.5, `${width}: ${row.name} is clear of what stands before it (${JSON.stringify(rows)})`)
      assert.ok(!row.out && !row.lines && row.height >= 44, `${width}: ${row.name} holds its words on one line, a finger tall`)
    }
    assert.ok(rows.at(-1).right <= bar.right - 3.5, `${width}: the last one ends inside the bar`)
  }
})

/** A phone's canvas with Undo and Redo (the app's own), who's here in its place, and the bar of a note at the foot. */
function Corner() {
  const [canvas, setCanvas] = React.useState(null)
  return h('div', { id: 'slateCanvas', ref: setCanvas, style: { position: 'fixed', inset: '0 0 74px' } },
    canvas && h(UndoRedoControls, { narrow: true, slate: { v2: { element: canvas }, onUndoRedo: () => () => {}, undo() {}, redo() {} } }),
    h('div', { 'data-corner-presence': '', style: { position: 'fixed', width: 46, height: 38 } }),
    h('div', { className: 'sb-style-anchor', style: { position: 'absolute', left: 8, right: 8, bottom: 8 } },
      h('div', { className: 'sb-style-bar', 'data-mode': 'phone', style: { position: 'relative' } }, ['Text', 'Color', 'Style', 'Ask', 'Connect', 'Delete'].map((name) => h('button', { key: name, className: 'sb-btn', style: { height: 52, flex: 1 } }, name)))))
}
test('a note\'s tools at the foot of a phone: Undo and who\'s here stand over them, at 390, 360 and 320, and on its side', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const measure = `(() => {
    const raisedOverBar = ${raisedOverBar}
    const at = (name) => { const { left, top, right, bottom } = document.querySelector(name).getBoundingClientRect(); return { left, top, right, bottom } }
    const rest = (name) => { const up = parseFloat(getComputedStyle(document.querySelector(name)).marginBottom), box = at(name); return { ...box, top: box.top + up, bottom: box.bottom + up } }
    const look = () => ({ bar: at('.sb-style-bar'), undo: at('.sb-undo-redo'), here: at('[data-corner-presence]') })
    const before = look(), by = raisedOverBar({ bar: before.bar, tools: [before.undo, before.here] })
    document.documentElement.style.setProperty('--sb-raised', by + 'px')
    const after = look()
    return { before, after, again: raisedOverBar({ bar: after.bar, tools: [rest('.sb-undo-redo'), rest('[data-corner-presence]')] }), by }
  })()`
  // (jsdom keeps no calc() of a variable in an element's own style: where the two stand is said here, in the app's own words)
  const place = cornerPlace(true), undoFoot = readFileSync(new URL('../web/app/imports/ui/components/UndoRedoControls.jsx', import.meta.url), 'utf8').match(/bottom: narrow \? '([^']+)'/)[1]
  const stand = `:root{--sb-canvas-bottom:74px;--sb-undo-redo-end:54px}.sb-undo-redo{bottom:${undoFoot}}[data-corner-presence]{left:${place.left};bottom:${place.bottom}}`
  const got = await laidOut(h(Corner), [390, 360, 320, 667, 844], measure, { css: stand + css })
  const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  for (const [width, { before, after, again, by }] of Object.entries(got)) {
    assert.ok(meets(before.bar, before.undo) && meets(before.bar, before.here), `${width}: they have the same corner (${JSON.stringify(before)})`)
    for (const one of [after.undo, after.here]) assert.ok(one.bottom <= after.bar.top - 7.5 && one.top > 0, `${width}: over the tools (${JSON.stringify(after)})`)
    assert.ok(!meets(after.undo, after.here), `${width}: and beside each other`)
    assert.equal(again, by, `${width}: they rest there`)
  }
})
