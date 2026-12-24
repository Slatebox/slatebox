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
