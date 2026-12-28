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
import { EXPORT_OPTIONS_KEY, readExportOptions, writeExportOptions } from '../web/app/imports/ui/components/slate/exportOptions.mjs'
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

const { default: ExportCards } = await import('../web/app/imports/ui/components/slate/ExportCards.jsx')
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
  const panel = read('web/app/imports/ui/components/slate/SlateExport.jsx')
  assert.match(panel, /onCancel=\{\(\) => canceling\.current\?\.abort\(\)\}/)
  assert.equal(panel.match(/error\?\.canceled \? CANCELED/g).length, 3, 'the PNG, the PDF and the PowerPoint file')
})
