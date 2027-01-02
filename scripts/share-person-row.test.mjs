// The Share window's people on a phone: a long email address gets the row's whole width (its choices stand under it) and
// breaks at its @ or a dot, never in the middle of a word that has room. Real layout, in Chromium, as the window has it.
// Run: node --import ./scripts/one-engine.mjs --test scripts/share-person-row.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const load = async (name) => { const m = await import(pathToFileURL(appRequire.resolve(name)).href); return m.default?.default ?? m.default }
const React = await load('react')
const { renderToStaticMarkup } = await load('react-dom/server')
const [Table, TableBody, TableRow, TableCell, RadioGroup, FormControlLabel, Radio] = await Promise.all(['Table', 'TableBody', 'TableRow', 'TableCell', 'RadioGroup', 'FormControlLabel', 'Radio'].map((n) => load(`@mui/material/${n}`)))
const h = React.createElement
const file = new URL('../web/app/imports/ui/components/slate/SharedWithRow.jsx', import.meta.url)
// the row as the window draws it (before 2026-12-24: name and choices side by side on every screen)
const Row = existsSync(file) ? (await import(file.href)).default
  : ({ name, children }) => h(TableRow, null, h(TableCell, { 'data-share-person': '', sx: { minWidth: 96, overflowWrap: 'anywhere' } }, name), h(TableCell, null, children))
if (existsSync(file)) assert.match(readFileSync(new URL('./SlateSharing.jsx', file), 'utf8'), /<SharedWithRow key=\{member\._id\} name=\{recipientName\(member\)\}/)

const browser = await chromium.launch()
after(() => browser.close())
const NAMES = ['maximiliane.oberholzner@northfield-elementary.example.org', 'longaccountnamewithoutadot.andmore@northfield-elementary.example.org', 'averyveryverylongaccountnamewithnothingtobreakatanywhereinit@example.org', 'Ben Ortiz']
const choices = () => h(RadioGroup, { row: true }, ['Read', 'Read & Edit', 'Read, Clone & Edit', 'None'].map((label) => h(FormControlLabel, { key: label, value: label, control: h(Radio), label })))
const page = async (width) => {
  const one = await browser.newPage({ viewport: { width, height: 900 } })
  // the window full screen on a phone, its part's own 16px at each side
  await one.setContent(`<!doctype html><style>*{box-sizing:border-box}</style><body style="margin:0;padding:0 16px;font-family:Roboto,Helvetica,Arial,sans-serif">${renderToStaticMarkup(h(Table, { size: 'small' }, h(TableBody, null, NAMES.map((name) => h(Row, { key: name, name }, choices())))))}</body>`)
  const seen = await one.evaluate(() => [...document.querySelectorAll('[data-share-person]')].map((cell) => {
    const lines = []
    const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
    for (let text = walk.nextNode(); text; text = walk.nextNode()) {
      for (let i = 0; i < text.length; i += 1) {
        const range = document.createRange()
        range.setStart(text, i); range.setEnd(text, i + 1)
        const { top } = range.getBoundingClientRect()
        if (!lines.length || Math.abs(lines.at(-1).top - top) > 3) lines.push({ top, words: '' })
        lines.at(-1).words += text.data[i]
      }
    }
    const box = cell.getBoundingClientRect()
    const line = (td) => { const css = getComputedStyle(td); return `${css.borderBottomWidth} ${css.borderBottomColor}` }
    const choicesCell = cell.parentElement.querySelectorAll('td')[1]
    const next = choicesCell.getBoundingClientRect()
    return { lines: lines.map((l) => l.words), width: box.width, lineUnder: [line(cell), line(choicesCell)], under: next.top >= box.bottom - 1, sideways: document.documentElement.scrollWidth > innerWidth }
  }))
  if (process.env.SHOT_DIR) await one.screenshot({ path: `${process.env.SHOT_DIR}/share-person-${width}.png` })
  await one.close()
  return seen
}

for (const width of [390, 320]) {
  test(`${width}: a long address breaks after its @ or a dot, with the row's whole width`, async () => {
    const [usual, long, whole, short] = await page(width)
    for (const row of [usual, long]) {
      assert.ok(row.width >= width - 40, `the name has the row: ${row.width}`)
      assert.ok(row.under, 'the choices stand under it')
      for (const line of row.lines.slice(0, -1)) assert.match(line, /[@.-]$/, `broken in a word: ${JSON.stringify(row.lines)}`)
    }
    assert.ok(whole.lines.length > 1 && !whole.sideways, 'one part longer than the row still wraps, and nothing runs out of the window')
    assert.deepEqual(short.lines, ['Ben Ortiz'])
  })
}
test('1440: beside each other as before', async () => {
  const rows = await page(1440)
  assert.ok(rows.every((row) => !row.under && row.lines.length === 1), JSON.stringify(rows))
  for (const { lineUnder: [name, may] } of rows) assert.equal(name, may, 'one line under the whole row')
})
