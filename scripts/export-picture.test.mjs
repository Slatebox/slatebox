// Pictures of the live slate, and the tab an export opens (owner report 2026-12-02: Save to Google Drive
// sat on a blank about: page, and the PNG it saved was in a Times-like serif with a collaborator's cursor
// and name tag in it).
//  - web/app/imports/ui/common/slatePicture.mjs: the slate's faces written into the SVG (and so into the
//    PNG drawn from it); collaborators' cursors, the grid and the group-selection outline left out.
//  - web/app/imports/api/client/exportWindow.mjs: the tab shows Slatebox's steps until the result opens
//    in it, or says what went wrong, with a Close button. Never blank.
import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import ts from 'typescript'
import {
  charactersIn, embedFonts, faceRule, facesFor, familiesIn, firstUrl, forExport, linesOutside, liveOverlays, loadInlinePictures, NEVER, notesOnly, pageFontFaces, parseUnicodeRange, withStyle,
} from '../web/app/imports/ui/common/slatePicture.mjs'
import { quietPlaces, readsPlaces, sayPlaces } from '../web/app/imports/ui/common/quietPlaces.mjs'
import { openExportWindow, pendingPage, sameOriginTarget } from '../web/app/imports/api/client/exportWindow.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+2000-206F'
const LATIN_EXT = 'U+0100-02BA,U+1E00-1E9F'
const faces = [
  { family: 'manrope', weight: '200 800', style: 'normal', stretch: '', unicodeRange: LATIN_EXT, url: 'https://app.test/fonts/manrope/manrope-latin-ext.woff2', format: 'woff2' },
  { family: 'manrope', weight: '200 800', style: 'normal', stretch: '', unicodeRange: LATIN, url: 'https://app.test/fonts/manrope/manrope-latin.woff2', format: 'woff2' },
  { family: 'lora', weight: '400', style: 'normal', stretch: '', unicodeRange: LATIN, url: 'https://app.test/fonts/lora/lora-latin-400.woff2', format: 'woff2' },
  { family: 'caveat', weight: '400', style: 'normal', stretch: '', unicodeRange: LATIN, url: 'https://app.test/fonts/caveat/caveat-latin-400.woff2', format: 'woff2' },
]
const svgOf = (body) => `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200">${body}</svg>`

function fakeFetch() {
  const calls = []
  const fetcher = async (url) => {
    calls.push(url)
    if (url.includes('missing')) return { ok: false }
    return { ok: true, blob: async () => new Blob([Buffer.from('wOF2' + url)], { type: 'application/octet-stream' }) }
  }
  return { fetcher, calls }
}

// ─── The faces ─────────────────────────────────────────────────────────────────────────────────────

test('the families and characters an SVG draws: attributes, styles, entities', () => {
  const svg = svgOf('<text font-family="Manrope, Arial, sans-serif">Plan &amp; ship</text><text style="font-family: &quot;Space Grotesk&quot;; font-size: 12px">x</text><g font-family=\'Lora\'><text>caf&#233;</text></g>')
  assert.deepEqual([...familiesIn(svg)].sort(), ['arial', 'lora', 'manrope', 'sans-serif', 'space grotesk'])
  const chars = charactersIn(svg)
  for (const ch of 'Plan&shipcafé') assert.ok(chars.has(ch.codePointAt(0)), ch)
  assert.ok(!chars.has('<'.codePointAt(0)), 'tags are not words')
})

test('unicode-range and src: parsed as a browser reads them', () => {
  assert.deepEqual(parseUnicodeRange('U+0000-00FF, U+0131, U+4??'), [[0, 0xff], [0x131, 0x131], [0x400, 0x4ff]])
  assert.deepEqual(parseUnicodeRange(''), [[0, 0x10ffff]])
  assert.deepEqual(firstUrl(`url("manrope/manrope-latin.woff2") format("woff2"), url(x.woff) format('woff')`), { url: 'manrope/manrope-latin.woff2', format: 'woff2' })
  assert.deepEqual(firstUrl("url(/brand/ArchivoNarrow-Bold.ttf) format('truetype')"), { url: '/brand/ArchivoNarrow-Bold.ttf', format: 'truetype' })
  assert.equal(firstUrl('local(Arial)'), null)
})

test('only the faces the picture uses: its families, in the ranges its words fall in', () => {
  const plain = facesFor(svgOf('<text font-family="Manrope">Outside agents</text>'), faces).map((f) => f.url)
  assert.deepEqual(plain, ['https://app.test/fonts/manrope/manrope-latin.woff2'], 'latin only: no latin-ext, no Lora, no Caveat')
  const accented = facesFor(svgOf('<text font-family="Manrope">Łódź</text><text font-family="Lora">Book</text>'), faces).map((f) => f.url)
  assert.deepEqual(accented.sort(), ['https://app.test/fonts/lora/lora-latin-400.woff2', 'https://app.test/fonts/manrope/manrope-latin-ext.woff2', 'https://app.test/fonts/manrope/manrope-latin.woff2'])
  assert.deepEqual(facesFor(svgOf('<text font-family="Arial">x</text>'), faces), [], 'a system face needs nothing')
})

test('embedFonts writes each face in as a data address, once per file, right inside <svg>', async () => {
  const { fetcher, calls } = fakeFetch()
  const svg = svgOf('<text font-family="Caveat" font-weight="bold">Handwritten</text>')
  const out = await embedFonts(svg, { faces, fetcher })
  assert.match(out, /^<\?xml[^>]*>\n<svg [^>]*><defs data-export-fonts=""><style type="text\/css"><!\[CDATA\[@font-face\{font-family:"caveat";src:url\("data:font\/woff2;base64,[A-Za-z0-9+/=]+"\) format\("woff2"\);font-weight:400;font-style:normal;unicode-range:U\+0000-00FF/)
  assert.ok(out.endsWith('<text font-family="Caveat" font-weight="bold">Handwritten</text></svg>'))
  assert.deepEqual(calls, ['https://app.test/fonts/caveat/caveat-latin-400.woff2'])
  // Already written in: left as it is. A second picture reads the file from this page view's copy.
  assert.equal(await embedFonts(out, { faces, fetcher }), out)
  await embedFonts(svgOf('<text font-family="Caveat">Again</text>'), { faces, fetcher })
  assert.equal(calls.length, 1)
})

test('a face that cannot be read is left out (those words fall back); no faces wanted, the SVG is unchanged', async () => {
  const { fetcher } = fakeFetch()
  const svg = svgOf('<text font-family="Gone">x</text>')
  const gone = [{ family: 'gone', weight: '400', style: 'normal', unicodeRange: '', url: 'https://app.test/fonts/missing.woff2', format: 'woff2' }]
  assert.equal(await embedFonts(svg, { faces: gone, fetcher }), svg)
  assert.equal(await embedFonts(svgOf('<text font-family="Arial">x</text>'), { faces, fetcher }), svgOf('<text font-family="Arial">x</text>'))
  // Rules cannot break out of the style: quotes and braces in a face's names are dropped.
  assert.doesNotMatch(faceRule({ family: 'x"}</style>', weight: '400;}', style: 'normal', url: '' }, 'data:font/woff2;base64,AA'), /<\/style>|"\}|;\}/)
  assert.equal(withStyle('not svg', '@font-face{}'), 'not svg')
})

test('the page\'s own @font-face rules, their addresses resolved against their stylesheet', () => {
  const { window } = new JSDOM(`<!doctype html><html><head>
    <style>@font-face { font-family: 'Manrope'; font-weight: 200 800; src: url('/fonts/manrope/manrope-latin-wght-normal.woff2') format('woff2'); unicode-range: U+0000-00FF; }
    @media screen { @font-face { font-family: "Archivo Narrow"; font-weight: 700; src: url(/brand/ArchivoNarrow-Bold.ttf) format('truetype'); } }
    .x { color: red }</style></head><body></body></html>`, { url: 'https://test.slatebox.com/canvas/abc' })
  const found = pageFontFaces(window.document)
  assert.deepEqual(found.map((f) => [f.family, f.url, f.format]), [
    ['manrope', 'https://test.slatebox.com/fonts/manrope/manrope-latin-wght-normal.woff2', 'woff2'],
    ['archivo narrow', 'https://test.slatebox.com/brand/ArchivoNarrow-Bold.ttf', 'truetype'],
  ])
})

// ─── What is only drawn for the view ───────────────────────────────────────────────────────────────

function canvasDom() {
  const { window } = new JSDOM(`<svg id="c"><g data-node-id="a"><text>Note</text></g>
    <g id="cursor"><polygon points="0,0"></polygon><g><text>Tim Heckel</text></g></g>
    <g id="grid"></g><g id="group-outline"></g><g id="agents" data-export-never=""></g><g id="host" data-live-overlay=""></g></svg>`)
  const doc = window.document
  const el = (id) => doc.getElementById(id)
  const engine = {
    collab: { cursorElements: new Map([[7, { node: el('cursor') }]]) },
    grid: { gridGroup: { node: el('grid') } },
    groupResizeRotate: { node: el('group-outline') },
  }
  return { doc, el, engine }
}

test('collaborators\' cursors and name tags, the grid and the group outline are left out of the copy, and only for the copy', () => {
  const { doc, el, engine } = canvasDom()
  // The agents' layer is the engine's own [data-export-never]: nothing to add for it.
  assert.deepEqual(liveOverlays({ v2: engine }, doc).map((e) => e.id).sort(), ['cursor', 'grid', 'group-outline', 'host'])
  const seen = forExport(() => ['cursor', 'grid', 'group-outline', 'host', 'agents'].map((id) => el(id).hasAttribute(NEVER)), { slate: { v2: engine }, root: doc })
  assert.deepEqual(seen, [true, true, true, true, true])
  // After: the marks this export added are gone; the engine's own mark on the agents' layer stays.
  assert.deepEqual(['cursor', 'grid', 'group-outline', 'host'].map((id) => el(id).hasAttribute(NEVER)), [false, false, false, false])
  assert.ok(el('agents').hasAttribute(NEVER))
  assert.equal(doc.querySelectorAll('[data-export-never-live]').length, 0)
  // An export that throws still takes its marks off.
  assert.throws(() => forExport(() => { throw new Error('boom') }, { slate: engine, root: doc }), /boom/)
  assert.equal(el('cursor').hasAttribute(NEVER), false)
  // A promise comes back as it is (the copy is already made).
  const p = Promise.resolve(1)
  assert.equal(forExport(() => p, { slate: engine, root: doc }), p)
})

test('the gray line round a page of the first designs is in no picture, print or file, and is back after; a border somebody chose stays', () => {
  const edge = '<svg><path data-node-background-path="1" stroke="#d5d9de" stroke-width="1"></path></svg>'
  const { window } = new JSDOM(`<svg id="c"><g data-node-id="design-page">${edge}</g><g data-node-id="card">${edge}</g></svg>`), canvas = window.document.getElementById('c')
  const engine = { canvas: { node: canvas }, nodes: { allNodes: ['design-page', 'card'].map((id) => ({ options: { id, borderWidth: 1, borderColor: '#d5d9de', ...(id !== 'card' && { page: { v: 1 } }) } })) } }
  const strokes = () => [...canvas.querySelectorAll('path')].map((path) => path.getAttribute('stroke'))
  assert.deepEqual(forExport(strokes, { slate: engine, root: window.document }), ['none', '#d5d9de'])
  assert.deepEqual(strokes(), ['#d5d9de', '#d5d9de'])
  assert.throws(() => forExport(() => { throw new Error('no') }, { slate: engine, root: window.document }))
  assert.deepEqual(strokes(), ['#d5d9de', '#d5d9de'])
})

test('the words of a place that waits for a photo are in no picture, print or file; the place is, and the words come back', () => {
  const { window } = new JSDOM(`<svg id="c"><g data-node-id="place"><path></path><text id="waits">Put your photo here</text></g><g data-node-id="filled"><text id="caption">Biscuit</text></g><g data-node-id="call"><text id="call">Call 555-0142</text></g></svg>`)
  const doc = window.document, node = (id, options) => ({ options: { id, ...options } }), marked = () => ['waits', 'caption', 'call'].map((id) => doc.getElementById(id).hasAttribute(NEVER))
  const engine = { canvas: { node: doc.getElementById('c') }, nodes: { allNodes: [node('place', { slot: 'picture', text: 'Put your photo here' }), node('filled', { slot: 'picture', image: '/files/a.jpg', text: 'Biscuit' }), node('call', { text: 'Call 555-0142' })] } }
  for (const picked of [false, true, ['place']]) {
    assert.deepEqual(forExport(marked, { slate: { v2: engine }, picked, root: doc }), [true, false, false], String(picked))
    assert.deepEqual(marked(), [false, false, false])
  }
  assert.equal(doc.querySelector('[data-node-id=place]').hasAttribute(NEVER), false)
})

test('a picture of some notes leaves out every line to another note, with its label; a page of a slide keeps all lines', () => {
  const { window } = new JSDOM('<svg id="c"><path id="ab"></path><path id="bc"></path><text id="label"></text></svg>')
  const el = (id) => window.document.getElementById(id)
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }))
  a.connector = { getConnections: () => [{ source: a, target: b, connectable: { connector: { node: el('ab') } } }] }
  b.connector = { getConnections: () => [{ source: b, target: c, connectable: { connector: { node: el('bc') }, label: { node: el('label') } } }] }
  const engine = { nodes: { allNodes: [a, b, c] } }
  const out = (nodes) => linesOutside({ v2: engine }, nodes).map((e) => e.id)
  assert.deepEqual(out(['a', 'b']), ['bc', 'label'])
  assert.deepEqual(out([b, c]), ['ab'], 'notes or their ids')
  assert.deepEqual(out(null), [], 'the whole slate')
  const seen = forExport(() => ['ab', 'bc'].map((id) => el(id).hasAttribute(NEVER)), { slate: engine, root: window.document, nodes: ['a', 'b'] })
  assert.deepEqual(seen, [false, true])
  assert.equal(el('bc').hasAttribute(NEVER), false)
  assert.deepEqual(notesOnly({ nodes: ['a'] }), ['a'])
  assert.equal(notesOnly({ nodes: ['a'], frame: { x: 0, y: 0, width: 1, height: 1 } }), null)
})

test('photos kept at an address are written into a PNG: the reader is found where the engine keeps it', async () => {
  const { readFileSync } = await import('node:fs')
  const { window } = new JSDOM('')
  const kept = ['window', 'document', 'DOMParser', 'Element', 'Node', 'SVGElement', 'HTMLElement', 'MutationObserver', 'getComputedStyle'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])
  for (const [k] of kept) Object.defineProperty(globalThis, k, { value: k === 'window' ? window : window[k], configurable: true, writable: true })
  try {
    assert.equal(typeof await loadInlinePictures(), 'function')
  } finally {
    for (const [k, was] of kept) if (was) Object.defineProperty(globalThis, k, was); else delete globalThis[k]
  }
  // every export that writes photos in goes through that one door
  for (const file of ['common/designSvg.mjs', 'components/workshop/gridPrint.js'])
    assert.match(readFileSync(new URL(`../web/app/imports/ui/${file}`, import.meta.url), 'utf8'), /await withPictures\(/, file)
})

test('the engine leaves out every [data-export-never]: the attribute forExport marks with', () => {
  assert.equal(NEVER, 'data-export-never')
})

// ─── The tab an export opens ───────────────────────────────────────────────────────────────────────

function fakeTab() {
  const { window } = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'about:blank' })
  const tab = { document: window.document, closed: false, opener: {}, replaced: null, location: { replace(url) { tab.replaced = url } }, close() { tab.closed = true } }
  return tab
}
const opener = (tab) => ({ location: { origin: 'https://app.slatebox.com' }, open: (url, target) => { opener.asked = [url, target]; return tab } })

test('the tab shows Slatebox at once: the logo, the title, the steps (the first under way), never a blank page', () => {
  const tab = fakeTab()
  const handle = openExportWindow({ title: 'Saving to Google Drive…', steps: ['Drawing the picture', 'Uploading', 'Opening in Drive'], win: opener(tab) })
  assert.deepEqual(opener.asked, ['', '_blank'], 'opened inside the click, as before')
  assert.equal(tab.opener, null, 'the result page cannot reach back into the slate')
  const doc = tab.document
  assert.equal(doc.title, 'Saving to Google Drive… · Slatebox')
  assert.equal(doc.querySelector('.brand img').getAttribute('src'), 'https://app.slatebox.com/brand/slatebox.svg')
  assert.equal(doc.querySelector('h1').textContent, 'Saving to Google Drive…')
  const states = () => [...doc.querySelectorAll('li[data-step]')].map((li) => [li.textContent, li.getAttribute('data-state')])
  assert.deepEqual(states(), [['Drawing the picture', 'doing'], ['Uploading', 'todo'], ['Opening in Drive', 'todo']])
  handle.step(1)
  assert.deepEqual(states().map((s) => s[1]), ['done', 'doing', 'todo'])
  handle.step(2)
  assert.deepEqual(states().map((s) => s[1]), ['done', 'done', 'doing'])
  assert.equal(handle.go('https://drive.google.com/file/d/abc/view'), true)
  assert.equal(tab.replaced, 'https://drive.google.com/file/d/abc/view')
  assert.deepEqual(states().map((s) => s[1]), ['done', 'done', 'done'])
})

test('a failure is said in the tab, with a hint and a Close button that closes it', () => {
  const tab = fakeTab()
  const handle = openExportWindow({ title: 'Exporting to Google Docs…', steps: ['Drawing the picture', 'Making the Doc', 'Opening in Docs'], win: opener(tab) })
  handle.fail('Google said no.')
  const doc = tab.document
  assert.equal(doc.body.getAttribute('data-state'), 'failed')
  assert.equal(doc.querySelector('h1').textContent, 'That did not work')
  assert.equal(doc.querySelector('[data-error]').textContent, 'Google said no.')
  assert.match(doc.querySelector('[data-hint]').textContent, /try again from Export/)
  assert.equal(doc.querySelector('[data-close]').getAttribute('onclick'), null, 'no inline handler')
  doc.querySelector('[data-close]').dispatchEvent(new doc.defaultView.MouseEvent('click'))
  assert.equal(tab.closed, true)
  assert.equal(tab.replaced, null)
})

test('a page of this app opens on its own origin, http or https; never another site (Connect: places)', () => {
  // http: a local or self-hosted server without https; https: the cloud
  for (const origin of ['http://localhost:3000', 'http://slatebox.example.lan', 'https://app.slatebox.com']) {
    const tab = fakeTab()
    const page = { location: { origin }, open: () => tab }
    const handle = openExportWindow({ title: 'Connect', steps: ['a', 'b'], win: page })
    assert.equal(handle.goHere('/integrations?open=gamma&resume=x'), true, origin)
    assert.equal(tab.replaced, `${origin}/integrations?open=gamma&resume=x`)
  }
  for (const bad of ['https://evil.example/integrations', '//evil.example/x', 'javascript:alert(1)', 'http://app.slatebox.com/integrations']) {
    const tab = fakeTab()
    const handle = openExportWindow({ title: 'Connect', steps: ['a'], win: { location: { origin: 'https://app.slatebox.com' }, open: () => tab } })
    assert.equal(handle.goHere(bad, { failed: 'Integrations could not be opened in this tab.' }), false, bad)
    assert.equal(tab.replaced, null, bad)
    assert.equal(tab.document.querySelector('[data-error]').textContent, 'Integrations could not be opened in this tab.', 'its own words, never "export"')
  }
  assert.equal(sameOriginTarget('/canvas/abc', 'http://localhost:3000'), 'http://localhost:3000/canvas/abc')
  assert.equal(sameOriginTarget('/x', 'file:///tmp'), null)
  assert.equal(sameOriginTarget('/x', 'not a url'), null)
})

test('only an https result is opened; a blocked pop-up gives no tab; words are written as text', () => {
  const tab = fakeTab()
  const handle = openExportWindow({ title: 't', steps: ['a'], win: opener(tab) })
  assert.equal(handle.go('javascript:alert(1)'), false)
  assert.equal(tab.replaced, null)
  assert.equal(tab.document.body.getAttribute('data-state'), 'failed')
  assert.equal(openExportWindow({ title: 't', win: { open: () => null } }), null)
  assert.equal(openExportWindow({ title: 't', win: { open: () => { throw new Error('blocked') } } }), null)
  const page = pendingPage({ title: '<img src=x onerror=alert(1)>', steps: ['<b>'] })
  assert.doesNotMatch(page, /<img src=x|<b>/)
  assert.match(page, /&lt;img src=x onerror=alert\(1\)&gt;/)
})

// Agent places (2026-12-03): Save to Google Drive, Docs and Slides are place entries now, drawn by the one
// renderer (enterprise/client/places): the person's own one-click save and an own-account action's card
// both open the result tab inside the click, move it on step by step, and fail into it.
test('the one-click save and an own-account card open the tab with their steps, move it on, and fail into it', () => {
  for (const file of ['enterprise/client/places/PlaceEntries.jsx', 'enterprise/client/places/PlaceCard.jsx']) {
    const source = read(file)
    assert.match(source, /import \{ openExportWindow \} from '\/imports\/api\/client\/exportWindow\.mjs'/, file)
    assert.doesNotMatch(source, /window\.open\(\s*['"`]{2}|window\.open\(\)/, `${file}: no bare blank tab`)
  }
  const entries = read('enterprise/client/places/PlaceEntries.jsx')
  const once = entries.slice(entries.indexOf('function useOneClick'), entries.indexOf('export default function PlaceEntries'))
  // the tab is opened first, inside the click, before anything is awaited
  assert.ok(once.indexOf('openExportWindow(') < once.indexOf('await '), 'the tab opens inside the click')
  assert.match(once, /steps: \[picture \? 'Drawing the picture' : 'Getting the slate', 'Sending', 'Opening it'\]/)
  assert.ok(once.indexOf('tab?.step(1)') > once.indexOf('await clientArgs(') && once.indexOf('tab?.step(2)') > once.indexOf('placesApi.runAction('), 'each step moves on when the one before is done')
  assert.match(once, /if \(result\?\.link\) tab\?\.go\(result\.link\)/)
  assert.match(once, /catch \(e\) \{\n\s+tab\?\.fail\(errorText\(e\)\)/)
  const card = read('enterprise/client/places/PlaceCard.jsx')
  const local = card.slice(card.indexOf('const runLocal = '), card.indexOf('const decline = '))
  assert.ok(local.indexOf('openExportWindow(') < local.indexOf('await '), 'the tab opens inside the Approve click')
  assert.ok(local.indexOf('tab?.step(1)') > local.indexOf('await clientArgs(') && local.indexOf('tab?.step(2)') > local.indexOf('placesApi.runAction('))
  assert.match(local, /const opened = Boolean\(result\?\.link && tab\?\.go\(result\.link\)\)\n\s+if \(!result\?\.link\) tab\?\.close\(\)/)
  assert.match(local, /catch \(e\) \{\n\s+tab\?\.fail\(errorText\(e\)\)/)
})

test('a slow export says it is still working; a closed slate page or a tab that cannot move says so, never spins on', async () => {
  // Slow: the note shows after slowMs, and not once the export is done.
  const tab = fakeTab()
  const handle = openExportWindow({ title: 'Saving to Google Drive…', steps: ['Drawing the picture', 'Uploading', 'Opening in Drive'], win: opener(tab), slowMs: 5 })
  assert.match(tab.document.querySelector('[data-slow-note]').textContent, /Still working/)
  assert.equal(tab.document.body.hasAttribute('data-slow'), false)
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(tab.document.body.hasAttribute('data-slow'), true)
  handle.go('https://drive.google.com/file/d/abc/view')
  const quick = fakeTab()
  const done = openExportWindow({ title: 't', steps: ['a'], win: opener(quick), slowMs: 5 })
  done.go('https://docs.google.com/document/d/x/edit')
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(quick.document.body.hasAttribute('data-slow'), false, 'no slow note once the result opened')

  // The slate's page closes mid-export: the tab says so.
  const listeners = {}
  const page = { location: { origin: 'https://app.slatebox.com' }, open: () => left, addEventListener: (t, f) => { listeners[t] = f }, removeEventListener: (t) => { delete listeners[t] } }
  const left = fakeTab()
  openExportWindow({ title: 't', steps: ['a'], win: page, slowMs: 1e6 })
  assert.equal(typeof listeners.pagehide, 'function')
  listeners.pagehide()
  assert.equal(left.document.body.getAttribute('data-state'), 'failed')
  assert.match(left.document.querySelector('[data-error]').textContent, /page closed before the export finished/)
  assert.equal(listeners.pagehide, undefined, 'the listener is taken off once settled')

  // The tab cannot be moved on: it links to the result instead of staying on the steps.
  const stuck = fakeTab()
  stuck.location.replace = () => { throw new Error('denied') }
  const h = openExportWindow({ title: 't', steps: ['a'], win: opener(stuck), slowMs: 1e6 })
  assert.equal(h.go('https://drive.google.com/file/d/abc/view'), false)
  assert.equal(stuck.document.body.getAttribute('data-state'), 'failed')
  const link = stuck.document.querySelector('[data-link]')
  assert.equal(link.getAttribute('href'), 'https://drive.google.com/file/d/abc/view')
  assert.equal(stuck.document.querySelector('[data-link-row]').hasAttribute('hidden'), false)
  // A failure without a result shows no link.
  const plain = fakeTab()
  openExportWindow({ title: 't', steps: ['a'], win: opener(plain), slowMs: 1e6 }).fail('no')
  assert.equal(plain.document.querySelector('[data-link-row]').hasAttribute('hidden'), true)
})

test('the PDF of the selected notes has the lines between two of them and no other; a slide with a frame keeps every line', async () => {
  const { slatePdfBytes } = await import('../web/app/imports/ui/components/slate/slatePdf.js')
  const { slatePng } = await import('../web/app/imports/ui/common/slatePicture.mjs')
  const { window } = new JSDOM('<svg><path id="ab"></path><path id="bc"></path><text id="label"></text></svg>')
  const el = (id) => window.document.getElementById(id)
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }))
  a.connector = { getConnections: () => [{ source: a, target: b, connectable: { connector: { node: el('ab') } } }] }
  b.connector = { getConnections: () => [{ source: b, target: c, connectable: { connector: { node: el('bc') }, label: { node: el('label') } } }] }
  const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  const drawn = []
  const engine = {
    nodes: { allNodes: [a, b, c] },
    svg: () => '<svg viewBox="0 0 900 200"></svg>',
    png: (opts) => { drawn.push({ frame: Boolean(opts.frame), left: ['ab', 'bc', 'label'].filter((id) => !el(id).hasAttribute(NEVER)) }); return new Blob([PIXEL]) },
  }
  for (const layout of ['fit', 'tiled']) {
    drawn.length = 0
    await slatePdfBytes(engine, { layout, nodes: ['a', 'b'] })
    assert.ok(drawn.length >= 1 && drawn.every((page) => page.frame), layout)
    for (const page of drawn) assert.deepEqual(page.left, ['ab'], layout)
  }
  drawn.length = 0
  await slatePdfBytes(engine, {})
  await slatePng(engine, { nodes: ['a', 'b'], frame: { x: 0, y: 0, width: 9, height: 9 } })
  for (const page of drawn) assert.deepEqual(page.left, ['ab', 'bc', 'label'], 'the whole slate, and a slide')
})

test('a PNG and a printed grid have the slate\'s photos in them: the engine\'s own way to write them in is found', async () => {
  assert.equal(typeof await loadInlinePictures(), 'function')
})

// ─── What the app asks the engine for ──────────────────────────────────────────────────────────────

/**
 * The names a file reads from the engine's modules that they do not have. Follows `import { a } from`, `await import()`,
 * `.then((m) => …)`, `Promise.all([import(), …])`, `m.ExportModule?.name` and `m.ExportModule ?? m`; a value that goes
 * further (into a function, a ref) is not followed.
 */
async function wrongEngineNames(code, file = 'a.jsx', load = (name) => import(name)) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX)
  const wrong = []
  const modules = new Map()
  const engine = /^slateboxjs(?:\/|$)/
  const each = (node, fn) => { fn(node); ts.forEachChild(node, (child) => each(child, fn)) }
  const specifiers = new Set()
  each(source, (node) => { if (ts.isStringLiteral(node) && engine.test(node.text)) specifiers.add(node.text) })
  for (const name of specifiers) modules.set(name, await load(name).catch(() => null))
  const holds = (value) => value !== null && ['object', 'function'].includes(typeof value)

  // what `name` is in any of the values it may be read from
  const take = (values, name, node) => {
    const from = values.filter(holds)
    if (!from.length) return []
    const found = from.filter((value) => name in value).map((value) => value[name])
    if (!found.length) wrong.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${name}`)
    return found
  }
  // a name (or a pattern of names) holds these values; `list`: it holds an array of them
  const bind = (pattern, values, scope, list) => {
    if (!pattern) return
    if (ts.isArrayBindingPattern(pattern)) {
      if (list) pattern.elements.forEach((one, i) => ts.isBindingElement(one) && bind(one.name, list[i] ?? [], scope))
    } else if (ts.isObjectBindingPattern(pattern)) {
      if (!list) for (const one of pattern.elements) if (!one.dotDotDotToken) bind(one.name, take(values, (one.propertyName ?? one.name).text, one), scope)
    } else if (!list) each(scope, (node) => {
      const parent = node.parent
      const naming = (ts.isPropertyAccessExpression(parent ?? node) && parent.name === node) || (parent && 'name' in parent && parent.name === node) || (parent && ts.isPropertyAssignment(parent) && parent.name === node)
      if (ts.isIdentifier(node) && node.text === pattern.text && node !== pattern && !naming) follow(node, values)
    })
  }
  const scopeOf = (node) => { let at = node.parent; while (at.parent && !ts.isBlock(at) && !ts.isFunctionLike(at)) at = at.parent; return at }
  // where an expression that is one of these values goes next
  function follow(node, values, list) {
    const parent = node.parent
    if (ts.isAwaitExpression(parent) || ts.isParenthesizedExpression(parent)) return follow(parent, values, list)
    if (ts.isConditionalExpression(parent) && parent.condition !== node) return follow(parent, values, list)
    if (ts.isBinaryExpression(parent) && ['??', '||'].includes(parent.operatorToken.getText())) {
      // `m.A ?? m` is either of the two: followed once, from its left side
      if (parent.right === node && ts.isIdentifier(node) && known.has(node.text)) return undefined
      return follow(parent, [...values, ...(ts.isIdentifier(parent.right) ? known.get(parent.right.text) ?? [] : [])], list)
    }
    if (ts.isVariableDeclaration(parent) && parent.initializer === node) return bind(parent.name, values, scopeOf(parent), list)
    if (ts.isArrayLiteralExpression(parent) && ts.isCallExpression(parent.parent) && /^Promise\.all(?:Settled)?$/.test(parent.parent.expression.getText())) {
      return parent.parent.expression.getText() === 'Promise.all' ? follow(parent.parent, [], parent.elements.map((one) => (one === node ? values : []))) : undefined
    }
    if (ts.isPropertyAccessExpression(parent) && parent.expression === node) {
      const call = ts.isCallExpression(parent.parent) && parent.parent.expression === parent ? parent.parent : null
      if (call && ['catch', 'finally'].includes(parent.name.text)) return follow(call, values, list)
      if (call && parent.name.text === 'then') {
        const fn = call.arguments[0]
        if (!fn || !ts.isArrowFunction(fn)) return undefined
        const param = fn.parameters[0]?.name
        if (param && ts.isIdentifier(param)) known.set(param.text, values)
        return bind(param, values, fn.body, list)
      }
      if (!list) return follow(parent, take(values, parent.name.text, parent.name))
    }
    // the value a .then() gives on
    if (ts.isArrowFunction(parent) && parent.body === node && ts.isCallExpression(parent.parent) && /\.then$/.test(parent.parent.expression.getText())) return follow(parent.parent, values)
    return undefined
  }
  const known = new Map()
  each(source, (node) => {
    if (ts.isImportDeclaration(node) && modules.has(node.moduleSpecifier.text)) {
      const names = node.importClause?.namedBindings
      const values = [modules.get(node.moduleSpecifier.text)]
      if (names && ts.isNamedImports(names)) names.elements.forEach((one) => take(values, (one.propertyName ?? one.name).text, one))
      else if (names) bind(names.name, values, source)
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && modules.has(node.arguments[0]?.text)) follow(node, [modules.get(node.arguments[0].text)])
  })
  return [...new Set(wrong)]
}

test('a name the engine does not have is found however it is asked for', async () => {
  const load = async (name) => (name === 'slateboxjs' ? { Slate: {}, ExportModule: { inlinePictures() {} } } : { gridPrintPages() {} })
  const wrong = (code) => wrongEngineNames(code, 'a.jsx', load).then((found) => found.map((one) => one.split(' ')[1]))
  for (const [code, names] of [
    ["import { Slate, nope as x } from 'slateboxjs'", ['nope']],
    ["import * as E from 'slateboxjs'; E.Slate; E.nope", ['nope']],
    ["async () => { const { Slate, nope } = await import('slateboxjs') }", ['nope']],
    ["async () => { const m = await import('slateboxjs/boards/grid'); m.gridPrintPages(); m.nope() }", ['nope']],
    ["async () => { const [{ Slate, nope }, b] = await Promise.all([import('slateboxjs'), import('./b')]) }", ['nope']],
    ["Promise.all([x ? import('slateboxjs/boards/grid') : null, import('slateboxjs')]).then(([grid, { nope }]) => grid.gone())", ['nope', 'gone']],
    ["import('slateboxjs').then((m) => m.inlinePictures ?? null)", ['inlinePictures']],
    ["import('slateboxjs').then((m) => m.ExportModule?.inlinePictures ?? null)", []],
    ["import('slateboxjs').then((m) => m.ExportModule?.nope)", ['nope']],
    ["import('slateboxjs').then(({ ExportModule }) => ExportModule.nope)", ['nope']],
    ["async () => { const { inlinePictures } = await import('slateboxjs').then((m) => m.ExportModule ?? m).catch(() => ({})) }", []],
    ["async () => { const { nope } = await import('slateboxjs').then((m) => m.ExportModule ?? m).catch(() => ({})) }", ['nope']],
    ["import('slateboxjs').then((m) => { m.nope = 1; other.nope2 })", ['nope']],
  ]) assert.deepEqual((await wrong(code)).sort(), names.sort(), code)
})

test('nothing asks the engine for a name it does not have, at its front door or at a side one', async () => {
  const files = execFileSync('git', ['ls-files', 'web/app/imports', 'web/app/client', 'enterprise/client'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).split('\n').filter((f) => /\.(?:m?js|jsx)$/.test(f))
  const missing = []
  let asking = 0
  for (const file of files) {
    const code = read(file)
    if (!/['"]slateboxjs/.test(code)) continue
    asking += 1
    missing.push(...await wrongEngineNames(code, file))
  }
  assert.ok(asking > 40, `${asking} files ask the engine for something`)
  assert.deepEqual(missing, [])
})

test('who only reads a slate sees an empty photo place without its words, from before it is drawn; who can edit reads them', async () => {
  const { window } = new JSDOM(`<!doctype html><html><head></head><body><svg id="c"><g data-node-id="place"><path></path><text>Put your photo here</text></g><g data-node-id="filled"><text>Biscuit</text></g><g data-node-id="call"><text>Call 555-0142</text></g></svg></body></html>`)
  const doc = window.document, hidden = () => [...doc.querySelectorAll('text')].filter((one) => window.getComputedStyle(one).visibility === 'hidden').map((one) => one.textContent)
  const nodes = [{ options: { id: 'place', slot: 'picture', text: 'Put your photo here' } }, { options: { id: 'filled', slot: 'picture', text: 'Biscuit', image: 'x.png' } }, { options: { id: 'call', text: 'Call 555-0142' } }]
  const was = globalThis.MutationObserver, css = globalThis.CSS
  globalThis.MutationObserver = window.MutationObserver
  // (as a browser has it: https://drafts.csswg.org/cssom/#serialize-an-identifier)
  globalThis.CSS = { escape: (id) => String(id).replace(/[\0-\x1f\x7f]|(?<=^-?)\d/g, (one) => `\\${one.charCodeAt(0).toString(16)} `).replace(/[^\w\u0080-\uffff\\ -]| (?<!\\[0-9a-f]+ )/g, '\\$&') }
  try {
    quietPlaces(nodes, doc) // the stored notes, before the first frame
    assert.deepEqual(hidden(), ['Put your photo here'])
    const engine = { canvas: { node: doc.querySelector('#c') }, nodes: { allNodes: nodes } }, stop = readsPlaces(engine, doc)
    assert.equal(doc.querySelectorAll('style').length, 1)
    // a photo comes, and an editor takes it out of the other one
    nodes[0].options.image = 'y.png'; nodes[1].options.image = null
    doc.querySelector('[data-node-id="place"] path').remove()
    await new Promise((resolve) => { setTimeout(resolve, 120) })
    assert.deepEqual(hidden(), ['Biscuit'])
    stop() // the owner lets this person edit
    assert.deepEqual(hidden(), [])
    for (const id of ['x\n]{}text{visibility:hidden}[y', 'a"] text, [x="', 'a\n"], text, [x="', 'a]>text{} text{visibility:hidden} [x', '7 b']) {
      quietPlaces([{ options: { id, slot: 'picture' } }], doc)
      assert.deepEqual(hidden(), [], id)
      // (jsdom reads a sheet more loosely than a browser: a line break ends a string there, and what follows is a rule of its own)
      assert.doesNotMatch([...doc.querySelectorAll('style')].map((one) => one.textContent).join(''), /[\0-\x1f\x7f]/, id)
    }
  } finally { sayPlaces(); globalThis.MutationObserver = was; globalThis.CSS = css }
  // the page says who reads, before the slate is drawn and while it is open
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /reads: Boolean\(asEmbed \|\| accessLevel\.current\.isReadOnly \|\| accessLevel\.current\.isCommentOnly\)/)
  assert.match(canvas, /useLayoutEffect\(\(\) => \(cullEngine && readsOnly \? readsPlaces\(cullEngine\) : undefined\), \[cullEngine, readsOnly\]\)/)
  assert.match(read('web/app/imports/api/client/createSlate.js'), /if \(reads\) quietPlaces\(loaded\.nodes\); else sayPlaces\(\)\n(?:.*\n){1,8}?  await loadSlateInSlices/)
})
