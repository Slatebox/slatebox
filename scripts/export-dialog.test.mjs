// The Export dialog, cleaned up (owner, 2026-12-04: "quite cluttered ... consolidate to 1 button with a drop
// down"). Two lists: Download (one row per file, one Download each, options behind Options and remembered)
// and Send to (one row per connected tool, its ways in a menu, cost and approval on its card only).
//   exportOptions.mjs   the remembered options, read safely
//   saveToGroups        the server's export.saveTo entries grouped by tool (place-model.mjs)
//   SaveToList.jsx      the Send to list, rendered
//   ExportCards.jsx     Options, rendered open and closed
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/export-dialog.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { EXPORT_OPTIONS_KEY, PDF_PAPERS, readExportOptions, writeExportOptions } from '../web/app/imports/ui/components/slate/exportOptions.mjs'
import { placeEntries, saveToGroups } from '../enterprise/client/places/place-model.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const memory = (start = {}) => {
  const data = { ...start }
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v) } }
}
const clean = (html) => html.replace(/<style[^>]*>[^<]*<\/style>/g, '')
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, '\'').replace(/\s+/g, ' ')

// ─── the remembered options ─────────────────────────────────────────────

test('options: 2x, one page and the locale\'s paper to start; what the person chose last, next time; junk never breaks it', () => {
  assert.deepEqual(readExportOptions(memory(), 'a4'), { pngScale: 2, layout: 'fit', paper: 'a4' })
  assert.deepEqual(readExportOptions(undefined, 'letter'), { pngScale: 2, layout: 'fit', paper: 'letter' })
  const store = memory()
  writeExportOptions(store, { pngScale: 4, layout: 'tiled', paper: 'a4', extra: 'dropped' })
  assert.deepEqual(JSON.parse(store.data[EXPORT_OPTIONS_KEY]), { pngScale: 4, layout: 'tiled', paper: 'a4' })
  assert.deepEqual(readExportOptions(store, 'letter'), { pngScale: 4, layout: 'tiled', paper: 'a4' })
  // unknown values fall back one by one; unreadable storage falls back whole
  assert.deepEqual(readExportOptions(memory({ [EXPORT_OPTIONS_KEY]: '{"pngScale":3,"layout":"tiled","paper":"legal"}' }), 'letter'), { pngScale: 2, layout: 'tiled', paper: 'letter' })
  assert.deepEqual(readExportOptions(memory({ [EXPORT_OPTIONS_KEY]: 'not json' }), 'a4'), { pngScale: 2, layout: 'fit', paper: 'a4' })
  assert.deepEqual(readExportOptions({ getItem: () => { throw new Error('blocked') } }, 'a4'), { pngScale: 2, layout: 'fit', paper: 'a4' })
  assert.doesNotThrow(() => writeExportOptions({ setItem: () => { throw new Error('full') } }, { pngScale: 1 }))
})

test('options: the dialog starts from what was remembered and remembers each change', () => {
  const panel = read('web/app/imports/ui/components/slate/SlateExport.jsx')
  assert.match(panel, /useState\(\(\) => readExportOptions\(globalThis\.localStorage, defaultPaper\(\)\)\)/)
  assert.match(panel, /const next = \{ \.\.\.now, \[key\]: value \}\n\s+writeExportOptions\(globalThis\.localStorage, next\)/)
  // the Send to entries draw their PDF with the same options
  assert.match(panel, /pdf: \{ layout, paper \},/)
})

// ─── Send to: one row per tool ──────────────────────────────────────────

const canva = (key, label, format) => ({ entryId: `canva.${key}`, place: 'export.saveTo', label, system: 'Canva', cardId: 'canva', icon: 'canva', state: 'ready', runs: 'action', action: 'slates.saveToCanva', costWords: 'Uses your Canva account', lands: 'link-note', formats: [format] })
const gamma = (key, label) => ({ entryId: `gamma.${key}`, place: 'export.saveTo', label, system: 'Gamma', cardId: 'gamma', icon: 'gamma', state: 'ready', costWords: 'About 40 Gamma credits', lands: 'embed-note' })
const drive = { entryId: 'googledrive.drive', place: 'export.saveTo', label: 'Google Drive', system: 'Google Drive', cardId: 'googledrive', icon: 'googledrive', state: 'ready', runs: 'action', action: 'google.saveToDrive', oneClick: true, lands: 'file', formats: ['png', 'pdf', 'slate'], client: 'render' }
const docs = { entryId: 'googledrive.gdocs', place: 'export.saveTo', label: 'Google Docs', system: 'Google Drive', cardId: 'googledrive', icon: 'googledrive', state: 'ready', runs: 'action', action: 'google.exportDoc', lands: 'file', client: 'render' }
const linear = { entryId: 'linear.file', place: 'export.saveTo', label: 'File it in Linear', system: 'Linear', cardId: 'linear', icon: 'linear', state: 'ready', lands: 'link-note' }
const miro = { entryId: 'miro.board', place: 'export.saveTo', label: 'Miro board', system: 'Miro', cardId: 'miro', icon: 'miro', state: 'connect', lands: 'link-note' }
const unset = { entryId: 'canvaunset.x', place: 'export.saveTo', label: 'Some tool', system: 'Some tool', cardId: 'sometool', state: 'unset', hint: 'Not set up on this server yet' }
const all = [canva('canva-design', 'Canva design', 'design'), canva('canva-graphic', 'Canva graphic', 'graphic'), gamma('gamma-doc', 'Gamma doc'), gamma('gamma-web', 'Gamma webpage'), drive, docs, linear, miro, unset]

test('groups: one row per tool, its variants as items without the tool\'s name; a one-click save\'s files each an item; Connect rows apart', () => {
  const { groups, connects } = saveToGroups(placeEntries(all, 'export.saveTo'))
  assert.deepEqual(groups.map((g) => [g.key, g.label]), [['canva', 'Canva'], ['gamma', 'Gamma'], ['googledrive', 'Google Drive'], ['linear', 'Linear']])
  assert.deepEqual(groups[0].items.map((i) => [i.entry.id, i.label, i.format]), [['canva.canva-design', 'Design', undefined], ['canva.canva-graphic', 'Graphic', undefined]])
  assert.deepEqual(groups[1].items.map((i) => i.label), ['Doc', 'Webpage'])
  assert.deepEqual(groups[2].items.map((i) => [i.key, i.label, i.format]), [['googledrive.drive:png', 'PNG', 'png'], ['googledrive.drive:pdf', 'PDF', 'pdf'], ['googledrive.drive:slate', 'Slate file', 'slate'], ['googledrive.gdocs', 'Google Docs', undefined]])
  assert.deepEqual(groups[3].items.map((i) => i.label), ['File it in Linear'], 'a label that does not start with the tool\'s name is kept whole')
  assert.deepEqual(connects.map((e) => e.id), ['miro.board', 'canvaunset.x'])
  // a name merely starting with the tool's letters is not cut ("Canvas" is not "Canva" + "s")
  const { groups: odd } = saveToGroups(placeEntries([{ ...canva('x', 'Canvas poster', 'design') }], 'export.saveTo'))
  assert.equal(odd[0].items[0].label, 'Canvas poster')
  assert.deepEqual(saveToGroups([]), { groups: [], connects: [] })
  assert.deepEqual(saveToGroups(null), { groups: [], connects: [] })
})

const { default: SaveToList, SEND_TO_ABOUT } = await import('../enterprise/client/places/SaveToList.jsx')
const listHtml = (entries, props = {}) => {
  const { groups, connects } = saveToGroups(placeEntries(entries, 'export.saveTo'))
  return clean(renderToStaticMarkup(React.createElement(SaveToList, { place: 'export.saveTo', groups, connects, hidden: 0, onPick: () => {}, onHide: () => {}, onShowHidden: () => {}, ...props })))
}

test('Send to: a named region, one row per tool with its logo and one Send; several ways in open a menu, one sends on the click', () => {
  const html = listHtml(all)
  assert.match(html, /<section[^>]*data-export-card="save-to"[^>]*data-place="export\.saveTo"/)
  assert.ok(text(html).includes(SEND_TO_ABOUT))
  assert.deepEqual([...html.matchAll(/<h4[^>]*>([^<]+)<\/h4>/g)].map((m) => m[1]), ['Canva', 'Gamma', 'Google Drive', 'Linear'])
  // Canva, Gamma, Drive: one Send that opens a menu (closed: no items on the page yet)
  for (const key of ['canva', 'gamma', 'googledrive']) {
    const button = new RegExp(`<button[^>]*data-place-send="${key}"[^>]*>`).exec(html)?.[0] || ''
    assert.match(button, /aria-label="Send to [^"]+"/, key)
    assert.match(button, /aria-haspopup="menu"/, key)
    assert.match(button, /aria-expanded="false"/, key)
  }
  assert.doesNotMatch(html, /Canva design|Canva graphic|Gamma doc|Gamma webpage/, 'one button per tool, not one per variant')
  // one way in: Send is the pick itself
  assert.match(html, /<button[^>]*aria-label="Send to Linear"[^>]*title="File it in Linear"[^>]*data-place-pick=""[^>]*data-place-row="linear\.file"/)
  assert.equal((html.match(/>Send</g) || []).length, 4)
})

test('Send to: no cost or approval words on the list (the card says them once picked); not-connected tools sit behind Connect more', () => {
  const html = listHtml(all)
  assert.doesNotMatch(text(html), /Uses your Canva account|Gamma credits|Not connected yet|Connect Miro/)
  assert.match(html, /<button[^>]*data-place-connect-more=""[^>]*aria-haspopup="menu"[^>]*aria-expanded="false"/)
  assert.ok(text(html).includes('Connect more'))
  // the card is where cost and approval are said (unchanged)
  assert.match(read('enterprise/client/places/place-model.mjs'), /if \(entry\.cost\) lines\.push\(\{ key: 'cost', label: 'Cost', text: entry\.cost \}\)/)
  // Connect more's rows: Connect X, the hint for one not set up, and Hide on each
  const list = read('enterprise/client/places/SaveToList.jsx')
  assert.match(list, /<ListItemText primary=\{rowLabel\(entry\)\} secondary=\{unsetRow\(entry\) \? rowHint\(entry\) : undefined\} \/>/)
  assert.match(list, /aria-label=\{`Hide \$\{rowLabel\(entry\)\}`\} title="Hide" data-place-dismiss=""\n\s+onClick=\{\(e\) => \{ e\.stopPropagation\(\); menu\.close\(\); onHide\(entry\) \}\}/)
})

test('Send to: nothing at all draws nothing; only hidden tools leave Show hidden; only Connect rows leave Connect more', () => {
  assert.equal(listHtml([]), '')
  const hiddenOnly = listHtml([], { hidden: 2 })
  assert.match(hiddenOnly, /<button[^>]*data-place-show-hidden=""[^>]*>.*Show 2 hidden<\/button>/)
  assert.doesNotMatch(hiddenOnly, /data-place-connect-more|<ul/)
  const connectOnly = listHtml([miro])
  assert.match(connectOnly, /data-place-connect-more=""/)
  assert.doesNotMatch(connectOnly, /<ul|data-place-send/)
})

test('Send to: a pick goes through the one pick (connect, unset, one-click or the card), with the Send button as the card\'s anchor', () => {
  const list = read('enterprise/client/places/SaveToList.jsx')
  assert.match(list, /onClick=\{\(e\) => onPick\(one\.entry, e\.currentTarget, one\.format\)\}/)
  assert.match(list, /onClick=\{\(\) => \{ menu\.close\(\); onPick\(item\.entry, menu\.anchor\.current, item\.format\) \}\}/)
  const host = read('enterprise/client/places/PlaceEntries.jsx')
  assert.match(host, /const groups = saveToGroups\(entries\)/)
  // the click is placeClick's (place-model.mjs: oneClick only for a ready one-click save), the same one pick
  assert.match(host, /const click = placeClick\(entry\)/)
  assert.match(host, /if \(click === 'oneClick'\) return oneClick\(entry, format \?\? entry\.formats\[0\]\)/)
  // the app's own files still name no vendor (places-client.test.mjs lints them); this list is enterprise code
  assert.doesNotMatch(read('web/app/imports/ui/components/slate/ExportCards.jsx'), /Canva|Gamma|Google/)
})

// ─── Download: Options ──────────────────────────────────────────────────

const { default: ExportCards, COPY_DESIGN_ITEM, PAPER_OPTIONS, PPTX_ITEMS, SVG_ITEMS, rowAbout } = await import('../web/app/imports/ui/components/slate/ExportCards.jsx')
const cards = (props = {}) => clean(renderToStaticMarkup(React.createElement(ExportCards, { slides: 3, pngScale: 4, layout: 'tiled', paper: 'a4', ...props })))

test('Options: one small toggle, closed by default; open, the PNG size, PDF pages and paper, each labelled; the rows say the options in use', () => {
  const closed = cards()
  assert.match(closed, /<button[^>]*aria-expanded="false"[^>]*aria-controls="[^"]+"[^>]*data-export-options-toggle=""/)
  assert.doesNotMatch(closed, /data-export-options=""/)
  assert.ok(text(closed).includes('A picture of the whole slate, at 4x.'))
  assert.ok(text(closed).includes('Tiled at true size, on A4 pages.'))
  const open = cards({ optionsOpen: true })
  const controls = /aria-expanded="true"[^>]*aria-controls="([^"]+)"[^>]*data-export-options-toggle=""/.exec(open)
  assert.ok(controls, 'the toggle says it is open')
  assert.match(open, new RegExp(`id="${controls[1]}"[^>]*role="group"[^>]*aria-label="Export options"`))
  const labels = [...open.matchAll(/<div[^>]*id="([^"]+)"[^>]*>(PNG size|PDF pages|Paper)<\/div>/g)]
  assert.deepEqual(labels.map((m) => m[2]), ['PNG size', 'PDF pages', 'Paper'])
  for (const [, id] of labels) assert.match(open, new RegExp(`role="group"[^>]*aria-labelledby="${id}"|aria-labelledby="${id}"[^>]*role="group"`))
  assert.match(open, /aria-pressed="true"[^>]*value="4"|value="4"[^>]*aria-pressed="true"/)
})

// ─── photos that take long ──────────────────────────────────────────────

test('photos that take long: the dialog says how many are in and offers Cancel; the file is then not made, and it says so', async () => {
  const { default: Cards } = await import('../web/app/imports/ui/components/slate/ExportCards.jsx')
  const html = (props) => clean(renderToStaticMarkup(React.createElement(Cards, { busy: true, progress: 'Making the PNG…', ...props })))
  assert.match(text(html()), /Making the PNG…/)
  assert.doesNotMatch(html(), /data-export-cancel/)
  const long = html({ photos: { got: 3, of: 12 } })
  assert.match(text(long), /Making the PNG… Still fetching photos: 3 of 12\. Cancel/)
  assert.match(/<button[^>]*data-export-cancel[^>]*>/.exec(long)[0], /^(?!.*disabled)/)
  assert.match(text(html({ photos: { fonts: ['Lora'] } })), /Making the PNG… Still waiting for the font Lora\. Cancel/)
  const panel = read('web/app/imports/ui/components/slate/SlateExport.jsx')
  assert.match(panel, /onCancel=\{\(\) => canceling\.current\?\.abort\(\)\}/)
  assert.equal(panel.match(/error\?\.canceled \? CANCELED/g).length, 4, 'the PNG, the SVG, the PDF and the PowerPoint file')
  // the design SVG and its copy wait the same way
  assert.match(panel, /const done = await work\(waiting\(\)\)/)
  assert.equal(panel.match(/designSvg\(engine\(\), \{ wait \}\)/g).length, 2)
})

// ─── Files people can keep editing (2026-12-21) ─────────────────────────

test('PDF paper: Letter, A4, A3, A2, A1, 18 x 24 and 24 x 36 in, the same ones the options remember and the page sums know', async () => {
  const { LARGE_PAPERS, pageSize } = await import('../web/app/imports/api/common/export-layout.mjs')
  assert.deepEqual(PAPER_OPTIONS.map(([id]) => id), [...PDF_PAPERS])
  assert.deepEqual(PAPER_OPTIONS.map(([, name]) => name), ['Letter', 'A4', 'A3', 'A2', 'A1', '18 x 24 in', '24 x 36 in'])
  const open = cards({ optionsOpen: true, paper: '24x36' })
  for (const [id] of PAPER_OPTIONS) assert.match(open, new RegExp(`<button[^>]*value="${id}"`), id)
  assert.ok(text(cards({ layout: 'fit', paper: '24x36' })).includes('The whole slate on one 24 x 36 in page.'))
  assert.deepEqual(pageSize('24x36'), [24 * 72, 36 * 72])
  assert.deepEqual(pageSize('a1', 'landscape'), [LARGE_PAPERS.a1[1], LARGE_PAPERS.a1[0]])
  assert.deepEqual(readExportOptions(memory({ [EXPORT_OPTIONS_KEY]: '{"paper":"a2"}' }), 'letter').paper, 'a2')
})

test('a poster PDF is drawn as sharp as a browser can, inside its pixel limit, as a JPEG page of the poster\'s size', async () => {
  const { pageScale, MAX_PNG_PIXELS, MAX_PNG_SIDE } = await import('../web/app/imports/ui/components/slate/slatePdf.js')
  const { fitPage, LARGE_PAPERS } = await import('../web/app/imports/api/common/export-layout.mjs')
  for (const paper of Object.keys(LARGE_PAPERS)) for (const content of [{ x: 0, y: 0, width: 900, height: 600 }, { x: 0, y: 0, width: 30000, height: 20000 }]) {
    const page = fitPage(content, { paper })
    const s = pageScale(page)
    assert.ok(content.width * s <= MAX_PNG_SIDE + 1e-6 && content.width * s * content.height * s <= MAX_PNG_PIXELS * 1.0001, paper)
    assert.equal(s, page.pixelScale, `${paper} keeps 200 dots per inch`)
  }
  assert.ok(pageScale({ pixelScale: 10, frame: { x: 0, y: 0, width: 1000, height: 1000 } }) <= 8, 'the area holds, not only the side')
  const source = read('web/app/imports/ui/components/slate/slatePdf.js')
  assert.match(source, /const jpeg = Object\.hasOwn\(LARGE_PAPERS, paper\)/)
  assert.match(read('web/app/imports/ui/common/slatePicture.mjs'), /jpeg \? canvas\.toBlob\(resolve, 'image\/jpeg', 0\.95\)/)
})

test('PNG: a clear background, and the selected notes only when notes are selected; the row says both', () => {
  const none = cards({ optionsOpen: true, pngScale: 2 })
  assert.match(none, /<input[^>]*type="checkbox"[^>]*data-export-clear=""/)
  assert.doesNotMatch(none, /data-export-selected/, 'no box that would do nothing')
  const some = cards({ optionsOpen: true, selection: 3, onlySelected: true, clear: true, pngScale: 2 })
  assert.match(some, /<input[^>]*data-export-selected=""/)
  assert.ok(text(some).includes('Selected notes only (3)'))
  assert.ok(text(some).includes('A picture of the 3 selected notes, at 2x, on a clear background.'))
  assert.equal(rowAbout({ selected: 1 }).png, 'A picture of the selected note, at 2x.')
  const panel = read('web/app/imports/ui/components/slate/SlateExport.jsx')
  assert.match(panel, /\{ \.\.\.\(nodes && \{ nodes \}\), \.\.\.\(clear && \{ noBackground: true, alpha: true \}\) \}/)
})

test('the rows line up: a row with no More menu keeps that button\'s own room, whatever its size; the two cards are one height', () => {
  const html = cards()
  const rows = html.split('data-export-row="').slice(1)
  assert.deepEqual(rows.map((row) => row.split('"')[0]), ['png', 'svg', 'pdf', 'pptx', 'video', 'diagram'])
  for (const row of rows) {
    const more = (row.match(/data-export-more="/g) || []).length
    const kept = (row.match(/<span class="[^"]*MuiIconButton-sizeSmall[^"]*"[^>]*aria-hidden="true"/g) || []).length
    assert.equal(more + kept, 1, row.slice(0, 10))
  }
  // a grid stretches its cards to the tallest unless told not to
  assert.doesNotMatch(read('web/app/imports/ui/components/slate/ExportCards.jsx').match(/data-export-cards="" sx=\{\{[^\n]*/)[0], /alignItems/)
})

test('SVG and PowerPoint each come in two kinds; what a file changed stays on the card', () => {
  assert.deepEqual([SVG_ITEMS.web.primary, SVG_ITEMS.design.primary, COPY_DESIGN_ITEM.primary], ['For the web', 'For design tools', 'Copy for design tools'])
  assert.deepEqual([PPTX_ITEMS.notes.primary, PPTX_ITEMS.slides.primary], ['Editable notes', 'Presentation slides'])
  assert.doesNotMatch(cards(), /data-export-made/)
  const html = cards({ made: { title: 'Saved the SVG for design tools.', notes: ['Paper grain is left out.', 'Lines are drawn as paths.'] } })
  assert.match(html, /data-export-made=""/)
  assert.ok(text(html).includes('Saved the SVG for design tools.'))
  assert.equal((html.match(/<li[^>]*>(Paper grain is left out|Lines are drawn as paths)\./g) || []).length, 2)
  const panel = read('web/app/imports/ui/components/slate/SlateExport.jsx')
  // the design SVG's maker loads when asked for; the PowerPoint is the server's; both say what they change
  assert.match(panel, /const designMaker = \(\) => import\('\.\.\/\.\.\/common\/designSvg\.mjs'\)/)
  assert.doesNotMatch(panel, /^import .*designSvg/m)
  assert.match(panel, /Meteor\.callAsync\('slates\.editablePowerPoint', \{ shareId: slate\?\.shareId \}\)/)
  assert.match(panel, /notes: \[\.\.\.EDITABLE_PPTX_NOTES, \.\.\.\(file\.warnings \|\| \[\]\)\]/)
  // the copy starts inside the click
  assert.match(panel, /await copyTextLater\(drawn\.then\(\(\{ svg \}\) => svg\)\)/)
})

test('Copy for design tools: the clipboard is asked at once, inside the click, and handed the drawing when it is ready', async () => {
  const { copyTextLater } = await import('../web/app/imports/ui/common/copyTextLater.mjs')
  const order = []
  let drawn
  const making = new Promise((resolve) => { drawn = resolve })
  class Item { constructor(parts) { this.parts = parts } }
  const clipboard = { write: async ([item]) => { order.push('write'); order.push(await (await item.parts['text/plain']).text()) }, writeText: async (t) => order.push(`text:${t}`) }
  const copying = copyTextLater(making, { clipboard, Item })
  assert.deepEqual(order, ['write'], 'before the drawing is done')
  drawn('<svg/>')
  await copying
  assert.deepEqual(order, ['write', '<svg/>'])
  // a browser that takes no promise gets the text when it is ready; a drawing that fails says so
  await copyTextLater(Promise.resolve('<svg/>'), { clipboard: { ...clipboard, write: async () => { throw new TypeError('no') } }, Item })
  assert.equal(order.at(-1), 'text:<svg/>')
  await assert.rejects(copyTextLater(Promise.reject(new Error('nothing to export')), { clipboard: { ...clipboard, write: async ([item]) => { await item.parts['text/plain'] } }, Item }), /nothing to export/)
})
