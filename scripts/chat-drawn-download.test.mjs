// The PDF Ask Slatebox's Download card makes from the slate open on the page (chat-cards/drawnDownload.js): a design is its
// own pages, each at its true size, with its photos, as the page's own Download makes them; the whole slate when that was
// asked for, or a paper, or when the design is the smaller thing on the slate. The drawing itself is a stand-in.
// Run: node --import ./scripts/one-engine.mjs --test scripts/chat-drawn-download.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

const asked = []
globalThis.__drawn = {
  pages: async (engine, pages, how) => { asked.push(['pages', pages.length, how.format, how.wait]); how.save(new Uint8Array([1]), 'x.pdf', 'application/pdf'); return { files: 1, missing: 1, says: '' } },
  slate: async (engine, how) => { asked.push(['slate', how.paper, how.nodes]); return { bytes: new Uint8Array([2]), pages: 1, missing: 0, says: 'Its words are not in it.' } },
  save: (bytes, name, type) => asked.push(['saved', bytes[0], name, type]),
}
registerHooks({
  resolve(specifier, context, next) {
    if (/\/design\/pageDownload\.mjs$/.test(specifier)) return { url: 'data:text/javascript,export const downloadPages = (...a) => globalThis.__drawn.pages(...a)', shortCircuit: true }
    if (/\/slate\/slatePdf$/.test(specifier)) return { url: 'data:text/javascript,export const slatePdfBytes = (...a) => globalThis.__drawn.slate(...a); export const saveFile = (...a) => globalThis.__drawn.save(...a); export const contentBounds = null, deckPptxBytes = null, drawableScale = null, presentationSteps = null', shortCircuit: true }
    return next(specifier, context)
  },
})
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
const { default: drawnDownload } = await import('../web/app/imports/ui/components/chat-cards/drawnDownload.js')
const { drawnHere } = await import('../web/app/imports/api/common/chat-intents/export.mjs')

const page = (id, x) => ({ options: { id, text: '', xPos: x, yPos: 0, width: 600, height: 400, page: { v: 1, name: id, size: { w: 600, h: 400, unit: 'px' } } } })
const words = (id, x, more) => ({ options: { id, text: 'Bring a coat', xPos: x, yPos: 40, width: 200, height: 40, ...more } })
const DESIGN = [page('p1', 0), words('t1', 40, { pageId: 'p1' }), page('p2', 700), words('t2', 740, { pageId: 'p2' })]
const engineOf = (nodes) => ({ exportJSON: () => JSON.stringify({ options: { name: 'Fair' }, nodes }), nodes: { allNodes: [] } })
async function made(nodes, kinds = {}, on = true) {
  asked.length = 0
  globalThis.Meteor = { settings: { public: { design: { on } } } }
  return drawnDownload(drawnHere('pdf', kinds), { engine: engineOf(nodes), shareId: 'shareX', name: 'Fair', wait: 'wait' })
}

test('a design\'s PDF is its own pages, made in the page; the card says how many and which photos are missing', async () => {
  const { notes, fileName } = await made([...DESIGN, words('beside', 3000)])
  assert.deepEqual(asked, [['pages', 2, 'pdf', 'wait'], ['saved', 1, fileName, 'application/pdf']])
  assert.match(notes[0], /^This PDF has the design's 2 pages, each at its true size: 600 x 400 px\. 1 other note on the slate is not in it: ask for the whole slate/)
  assert.equal(notes.length, 2, 'and the photo that could not be read')
})

test('the whole slate asked for, or a paper: one PDF of all of it; so is a slate with no design, or with designs turned off', async () => {
  for (const [nodes, kinds, paper, on] of [[DESIGN, { whole: true }, 'letter', true], [DESIGN, { paper: 'a2' }, 'a2', true], [[words('a', 0)], {}, 'letter', true], [DESIGN, {}, 'letter', false]]) {
    const { notes } = await made(nodes, kinds, on)
    assert.deepEqual(asked[0], ['slate', paper, null], JSON.stringify(kinds))
    assert.deepEqual(notes, ['Its words are not in it.'])
  }
  const { notes } = await made([...DESIGN, ...Array.from({ length: 9 }, (_, i) => words(`n${i}`, 3000 + i * 300))])
  assert.equal(asked[0][0], 'slate', 'more notes beside the design than in it')
  assert.match(notes[0], /^This PDF shows the whole slate/)
})

test('the page\'s own Download and the chat\'s make a design\'s PDF by the same code', () => {
  const read = (file) => readFileSync(new URL(`../web/app/imports/ui/components/${file}`, import.meta.url), 'utf8')
  for (const file of ['chat-cards/drawnDownload.js', 'design/PageBar.jsx']) assert.match(read(file), /await import\('\.{1,2}\/(?:design\/)?pageDownload\.mjs'\)/, file)
  assert.match(read('design/pageDownload.mjs'), /slatePictures\(\{ pages: pages\.length > 1, wait \}\)/)
})
