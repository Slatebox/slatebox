// "Saved the PDF (5 pages)." while the Export dialog is open: it lay over the dialog's title on a phone and over a card's
// heading on a computer. It stands at the foot while that dialog is up, and under the header again once it is closed.
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { browserSkip } from './lib/test-skips.mjs'

const { React, chromium, laidOut, load } = await import('./lib/render-in-chromium.mjs')
const { default: ExportCards } = await load('imports/ui/components/slate/ExportCards.jsx')
const [Dialog, DialogTitle, DialogContent, Snackbar, Alert] = (await Promise.all(['Dialog', 'DialogTitle', 'DialogContent', 'Snackbar', 'Alert'].map((name) => import(`app:@mui/material/${name}`)))).map((one) => one.default)
const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const css = read('imports/ui/common/main.css') + read('imports/ui/common/canvas-foot.css')
const h = React.createElement
const none = () => {}

// As SlateOutputDialog.jsx and client/main.jsx have them (the test below holds the two to that).
const Screen = ({ open, text }) => h(React.Fragment, null,
  h(Snackbar, { id: 'sbGlobalMessage', open: true, anchorOrigin: { vertical: 'top', horizontal: 'center' }, sx: { position: 'fixed', zIndex: 10000, top: { xs: 68, sm: 76 } } }, h(Alert, { severity: 'info' }, text)),
  open && h(Dialog, { open: true, disablePortal: true, fullWidth: true, maxWidth: 'md', 'aria-labelledby': 'sb-slate-output-title' },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, padding: '16px 16px 4px 24px' } }, h(DialogTitle, { id: 'sb-slate-output-title', sx: { p: 0, flex: 1 } }, 'Export'), h('button', { 'aria-label': 'Close', style: { width: 40, height: 40 } })),
    h(DialogContent, null, h(ExportCards, { slides: 5, onPng: none, onPdf: none, saveTo: h('section', null, h('h3', null, 'Send to')) }))))

const measure = `(() => {
  const at = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
  const said = at(document.querySelector('#sbGlobalMessage'))
  const over = (r) => r.left < said.right && r.right > said.left && r.top < said.bottom && r.bottom > said.top
  // (what is on the screen: a heading further down the scrolling list is seen by nobody)
  const list = document.querySelector('.MuiDialogContent-root')
  const seen = (el) => !list?.contains(el) || (at(el).bottom <= at(list).bottom && at(el).top >= at(list).top)
  const kept = [...document.querySelectorAll('#sb-slate-output-title, [aria-label="Close"], [data-export-cards] h2, [data-export-cards] h3')].filter(seen)
  return { said, high: innerHeight, wide: innerWidth, kept: kept.length, covered: kept.filter((el) => over(at(el))).map((el) => el.textContent || el.getAttribute('aria-label')) }
})()`

const WORDS = ['Saved the PDF (5 pages).', 'The tiles are smaller than true size, so that the pages stay few. Saved the PDF (24 pages). 2 pictures could not be read and are left out of it.']
for (const text of WORDS) test(`${text.length > 40 ? 'a long message' : 'a message'} leaves the Export dialog's title, Close and headings free, on a phone and a computer`, { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  for (const [width, seen] of Object.entries(await laidOut(h(Screen, { open: true, text }), [320, 390, 844, 1440], measure, { css }))) {
    assert.ok(seen.kept >= 3, `${width}: title, Close and headings are there`)
    assert.deepEqual(seen.covered, [], `at ${width}`)
    assert.ok(seen.said.top >= 0 && seen.said.bottom <= seen.high && seen.said.left >= 0 && seen.said.right <= seen.wide, `${width}: whole on the screen ${JSON.stringify(seen.said)}`)
  }
})

test('with no such dialog the message stands under the header as ever', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const seen = await laidOut(h(Screen, { open: false, text: WORDS[0] }), [390, 1440], measure, { css })
  assert.deepEqual([seen[390].said.top, seen[1440].said.top], [68, 76])
})

test('the dialog and the message are the ones the rule names', () => {
  assert.match(read('imports/ui/components/slate/SlateOutputDialog.jsx'), /<DialogTitle id="sb-slate-output-title"/)
  assert.match(read('client/main.jsx'), /id="sbGlobalMessage"[\s\S]{0,900}top: \{ xs: 68, sm: 76 \}/)
})
