// Import from Canva (enterprise/server/canva-import.mjs) and the app's PowerPoint reader it uses
// (server/diagram-import/readers/pptx.mjs). The reader runs on a small real PowerPoint file
// (scripts/fixtures/diagram-import/launch-plan.pptx, written by python-pptx: a title placeholder placed
// by its layout, filled shapes, a themed shape, two connectors, a text box, a group, a picture; a page
// that is only a picture; a table). The Canva half runs against a stubbed Canva: its tools as Canva
// names them (canva.dev/docs/apps/mcp/tools), its answers in Canva's shapes, and its export files.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/canva-import.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { formatOf, importFile, readDiagram, IMPORT_FORMATS, UNSUPPORTED } from '../web/app/server/diagram-import/index.mjs'
import { parsePptx } from '../web/app/server/diagram-import/readers/pptx.mjs'
import { writeZip } from '../web/app/server/diagram-import/zip.mjs'
import { IMPORT_ACCEPT, IMPORT_TOOLS } from '../web/app/imports/api/common/diagram-formats.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { canvaDesignId, canvaImportActions, canvaMessage, createCanvaImport } from '../enterprise/server/canva-import.mjs'
import { GALLERY, NATIVE_CARDS } from '../enterprise/common/gallery.mjs'
import { canvaRig } from './canva-fake.mjs'
import { entriesFor, entrySends } from '../enterprise/common/places.mjs'
import { checkPlaces } from '../enterprise/server/agent-plans.mjs'
import { importPickState } from '../enterprise/client/places/place-model.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const PPTX = readFileSync(new URL('./fixtures/diagram-import/launch-plan.pptx', import.meta.url))
const ana = { kind: 'person', userId: 'ana', scopes: ['slates:read', 'slates:write'] }
const agent = { kind: 'agent', userId: 'ana', tokenId: 't1', scopes: ['slates:read', 'slates:write'] }
const byText = (model, text) => model.notes.find((n) => n.text === text)

// ---------- the PowerPoint reader ----------

test('a PowerPoint file is found by its name and by what it holds, and the dialog offers it', () => {
  assert.equal(formatOf('deck.pptx'), 'pptx')
  assert.equal(formatOf('', PPTX), 'pptx')
  assert.equal(formatOf('export.zip', PPTX), 'pptx')
  assert.equal(IMPORT_FORMATS.pptx.label, 'PowerPoint')
  assert.ok(IMPORT_ACCEPT.includes('.pptx'))
  assert.ok(IMPORT_TOOLS.includes('PowerPoint'))
  assert.match(UNSUPPORTED, /PowerPoint \(\.pptx\)/)
})

test('every slide is a frame side by side, holding its shapes, words, colors and places', () => {
  const model = parsePptx(PPTX)
  assert.equal(model.type, 'graph')
  assert.equal(model.positioned, true)
  assert.equal(model.title, 'Launch plan')
  const frames = model.notes.filter((n) => n.frame)
  assert.deepEqual(frames.map((f) => f.text), ['1. Launch plan', 'Page 2', 'Page 3'])
  assert.equal(Math.round(frames[0].width), 1280, '13.333 inches at 96 px an inch')
  assert.equal(Math.round(frames[0].height), 720)
  assert.ok(frames[1].x > frames[0].x + frames[0].width, 'the next slide sits right of the last')
  // A filled rounded rectangle with its own words color.
  const brief = byText(model, 'Draft brief')
  assert.deepEqual({ shape: brief.shape, x: brief.x, y: brief.y, width: brief.width, height: brief.height, fill: brief.fill, color: brief.color }, { shape: 'roundedrectangle', x: 96, y: 192, width: 288, height: 144, fill: '#ffe082', color: '#1f2933' })
  assert.equal(byText(model, 'Review').shape, 'ellipse')
  // A shape with no fill of its own takes its style's theme color (accent1 in the deck's theme).
  const ship = byText(model, 'Ship?')
  assert.equal(ship.shape, 'diamond')
  assert.equal(ship.fill, '#4f81bd')
  assert.equal(ship.color, '#ffffff')
  // A text box: words only, its lines kept, "<" and "&" as written.
  const box = byText(model, 'Owners: Ana & Bo\nDue <Friday>')
  assert.equal(box.textOnly, true)
  // A placeholder with no place of its own takes its layout's.
  const title = model.notes.find((n) => n.text === 'Launch plan' && !n.frame)
  assert.ok(title.width > 500 && title.y < 100, 'the Title Only layout\'s title box')
  // A group's shapes where the group put them.
  assert.deepEqual([byText(model, 'Grouped one').x, byText(model, 'Grouped two').x], [672, 912])
  // A table is one note of its rows.
  assert.equal(model.notes.find((n) => /Task \| Owner/.test(n.text)).text, 'Task | Owner\nBrief | Ana')
})

test('connectors are lines with their arrows and dashes; pictures are photo notes; a picture-only page says so', () => {
  const model = parsePptx(PPTX)
  const id = (text) => byText(model, text).key
  assert.deepEqual(model.lines, [
    { from: id('Draft brief'), to: id('Review'), startArrow: false, endArrow: true, dashed: false, dotted: false },
    { from: id('Review'), to: id('Ship?'), startArrow: false, endArrow: false, dashed: true, dotted: false },
  ])
  const pictures = model.notes.filter((n) => n.picture)
  assert.equal(pictures.length, 2)
  assert.ok(pictures.every((n) => n.picture.kind === 'png' && Buffer.isBuffer(n.picture.bytes)))
  assert.deepEqual(model.pages.map((p) => p.pictureOnly), [false, true, false])
  assert.deepEqual(model.pages[0], { page: 1, title: 'Launch plan', notes: 7, pictures: 1, lines: 2, pictureOnly: false })
  assert.ok(model.warnings.some((w) => /^Page 2 came in as a picture/.test(w)))
})

test('the file is drawn as native notes, lines and frames by the import\'s own drawing', () => {
  const { format, drawn } = importFile({ fileName: 'launch-plan.pptx', bytes: PPTX })
  assert.equal(format, 'pptx')
  assert.equal(drawn.frames, 3)
  assert.equal(drawn.lines, 2)
  // Unstored pictures (no import action around the reader here) are left out and named.
  assert.ok(drawn.warnings.some((w) => /left out/.test(w)))
  const slate = drawn.plans.reduce((s, plan) => applyPlanToJSON(s, plan).slate, { options: { name: 't' }, nodes: [] })
  const texts = slate.nodes.map((n) => n.options.text)
  for (const words of ['Draft brief', 'Review', 'Ship?', 'Owners: Ana & Bo\nDue <Friday>', 'Grouped one', 'Grouped two', 'Task | Owner\nBrief | Ana']) assert.ok(texts.includes(words), words)
})

test('a damaged, empty or wrong file is refused in plain words; a larger file only where the caller allows it', () => {
  assert.throws(() => readDiagram('pptx', Buffer.from('not a zip at all, not at all')), { code: 'diagram_invalid', message: /not a PowerPoint file/ })
  assert.throws(() => readDiagram('pptx', writeZip([{ name: 'word/document.xml', data: '<w/>' }])), { code: 'diagram_unsupported' })
  const noSlides = writeZip([{ name: 'ppt/presentation.xml', data: '<p:presentation xmlns:p="p"><p:sldIdLst/></p:presentation>' }])
  assert.throws(() => readDiagram('pptx', noSlides), { code: 'diagram_empty' })
  const big = Buffer.concat([PPTX, Buffer.alloc(6 * 1024 * 1024)])
  assert.throws(() => readDiagram('pptx', big), { code: 'diagram_too_large', message: /larger than 5 MB/ })
})

// ---------- Canva's answers ----------

test('a design is named by its id or its canva.com/design link, nothing else', () => {
  assert.equal(canvaDesignId('DAFxyz12345'), 'DAFxyz12345')
  assert.equal(canvaDesignId('https://www.canva.com/design/DAFxyz12345/AbC/edit'), 'DAFxyz12345')
  assert.equal(canvaDesignId('https://canva.com/design/DAFxyz12345/view?utm=1'), 'DAFxyz12345')
  for (const bad of ['https://evil.example/design/DAFxyz12345', 'http://www.canva.com/design/DAFxyz12345', 'x', 'DAF', 'https://www.canva.com/d/EXAMPLE1']) assert.equal(canvaDesignId(bad), null, bad)
})

// ---------- the import over a stubbed Canva (its Connect API: scripts/canva-fake.mjs) ----------

const PNG = (w, h) => {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12)
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}

// The real Canva service and vault over a stubbed Canva, with the person connected; the export's files
// fetched by a stub of the app's SSRF-safe fetch.
async function canvaWorld(options = {}) {
  const rig = await canvaRig(options)
  const fetched = []
  const fetchFile = async (url, opts) => {
    fetched.push({ url, ...opts })
    if (url.endsWith('.pptx')) return { bytes: PPTX, contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }
    return { bytes: PNG(1920, 1080), contentType: 'image/png' }
  }
  const audits = []
  const canva = createCanvaImport(() => rig.service, { fetchFile, audit: (entry) => audits.push(entry) })
  const asked = () => rig.requests.map((r) => `${r.method} ${r.path.replace(/^\/rest/, '')}`)
  return { rig, canva, fetched, audits, asked }
}

test('designs: the person\'s own search, its words passed on; not connected or not set up says so, never an error', async () => {
  const w = await canvaWorld()
  const out = await w.canva.designs(ana, { query: 'launch' })
  assert.equal(out.connected, true)
  assert.equal(out.status, 'active')
  assert.deepEqual(out.designs.map((d) => d.id), ['DAF_LAUNCH01', 'DAF_POSTER2'])
  assert.equal(out.continuation, 'NEXT')
  assert.equal(new URL(w.rig.requests[0].url).searchParams.get('query'), 'launch')
  const none = await (await canvaWorld({ connected: false })).canva.designs(ana, {})
  assert.deepEqual([none.connected, none.status], [false, 'not_connected'])
  assert.match(none.message, /Connect Canva on the Integrations page/)
  const unset = await (await canvaWorld({ connected: false, app: null })).canva.designs(ana, {})
  assert.deepEqual([unset.connected, unset.status, unset.message], [false, 'not_configured', 'Canva isn\'t set up on this server yet.'])
  const lapsed = await canvaWorld()
  lapsed.rig.state.tokens.clear()
  lapsed.rig.state.refreshes.clear()
  const again = await lapsed.canva.designs(ana, {})
  assert.deepEqual([again.connected, again.status], [false, 'needs_sign_in'])
  // An agent acting for the person lists their designs too (a lookup).
  assert.equal((await (await canvaWorld()).canva.designs(agent, {})).designs.length, 2)
})

test('export: PowerPoint first, through an export job (nothing in Canva changes), only from canva.com', async () => {
  const w = await canvaWorld()
  const read = await w.canva.readDesign(agent, 'DAF_LAUNCH01')
  assert.deepEqual(w.asked(), ['GET /v1/designs/DAF_LAUNCH01', 'GET /v1/designs/DAF_LAUNCH01/export-formats', 'POST /v1/exports', 'GET /v1/exports/export-1', 'GET /v1/exports/export-1'])
  assert.deepEqual(JSON.parse(w.rig.requests[2].body), { design_id: 'DAF_LAUNCH01', format: { type: 'pptx' } })
  assert.equal(read.exported, 'pptx')
  assert.equal(read.title, 'Launch plan Q1')
  assert.equal(read.url, 'https://www.canva.com/design/DAF_LAUNCH01/v/view')
  assert.equal(read.model.title, 'Launch plan Q1', 'the slate is named after the design')
  assert.equal(read.model.notes.filter((n) => n.frame).length, 3)
  assert.deepEqual(w.fetched.map((f) => f.url), ['https://export-download.canva.com/E.pptx'])
  assert.equal(w.fetched[0].maxBytes, 25 * 1024 * 1024)
  // Only reads and the export: never an import, an upload or anything that changes a design.
  assert.ok(!w.asked().some((line) => /imports|asset-uploads/.test(line)))
  assert.deepEqual(w.audits.map((a) => a.kind), ['canva_import'])
})

test('a design Canva cannot write as PowerPoint comes in as one picture a page, and says so', async () => {
  const w = await canvaWorld({ formats: { png: {}, pdf: {} } })
  const read = await w.canva.readDesign(ana, 'DAF_LAUNCH01')
  assert.equal(read.exported, 'png')
  assert.deepEqual(w.rig.requests.filter((r) => r.method === 'POST').map((r) => JSON.parse(r.body).format.type), ['png'])
  assert.equal(w.fetched.length, 2)
  assert.deepEqual(read.model.pages.map((p) => p.pictureOnly), [true, true])
  const pictured = read.model.notes.filter((n) => n.picture)
  assert.equal(pictured.length, 2, 'a picture note a page')
  assert.equal(pictured[0].picture, pictured[1].picture, 'the same picture twice is one picture (stored once)')
  assert.ok(read.model.warnings[0].startsWith('Canva could not export this design as PowerPoint'))
  const frame = read.model.notes.find((n) => n.frame)
  assert.deepEqual([frame.width, frame.height], [1280, 720], 'a page as wide as a slide, its own proportions')
  // Pages past what one import keeps as pictures (16 MB together) are not downloaded at all.
  const pages = Array.from({ length: 30 }, (_, i) => `https://export-download.canva.com/P${i + 1}.png`)
  const big = await canvaWorld({ formats: { png: {} }, exportJob: () => ({ status: 'success', urls: pages }) })
  const bigFetch = []
  const bigImport = createCanvaImport(() => big.rig.service, { fetchFile: async (url) => { bigFetch.push(url); return { bytes: Buffer.concat([PNG(1920, 1080), Buffer.alloc(6 * 1024 * 1024)]), contentType: 'image/png' } } })
  const bigRead = await bigImport.readDesign(ana, 'DAF_LAUNCH01')
  assert.equal(bigFetch.length, 3, 'three 6 MB pages pass 16 MB: the rest stay at Canva')
  assert.match(bigRead.model.warnings.join(' '), /Only the first 3 pages came in; 27 more were left out/)
  // A failed PowerPoint export (no formats said) falls back to pictures too.
  const v = await canvaWorld({ formats: null, exportJob: (type) => (type === 'pptx' ? { status: 'failed', error: { code: 'internal_failure' } } : { status: 'success', urls: ['https://export-download.canva.com/P1.png'] }) })
  assert.equal((await v.canva.readDesign(ana, 'DAF_LAUNCH01')).exported, 'png')
})

test('Canva\'s refusals are told plainly; a download address off canva.com is never fetched', async () => {
  await assert.rejects((await canvaWorld({ exportJob: () => ({ status: 'failed', error: { code: 'license_required' } }) })).canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 403, code: 'canva_license', message: /premium elements/ })
  await assert.rejects((await canvaWorld({ formats: { mp4: {} } })).canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 422, code: 'canva_no_format', message: /offers mp4/ })
  const off = await canvaWorld({ exportJob: () => ({ status: 'success', urls: ['https://evil.example/E.pptx'] }) })
  await assert.rejects(off.canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 502 })
  assert.equal(off.fetched.length, 0)
  await assert.rejects((await canvaWorld({ connected: false })).canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 409, code: 'not_connected' })
  await assert.rejects((await canvaWorld({ connected: false, app: null })).canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 409, code: 'not_configured' })
  await assert.rejects((await canvaWorld()).canva.readDesign(ana, 'DAF_MISSING9'), { status: 404, code: 'canva_not_found' })
})

test('canva.importDesign draws the design as a new private slate that links back to Canva', async () => {
  const w = await canvaWorld()
  const made = []
  const stored = []
  const registry = createAppRegistry({
    extraActions: canvaImportActions(() => w.canva),
    deps: {
      loadUser: async (id) => ({ _id: id, orgId: 'org' }),
      applySlateOperationPlanToJSON: applyPlanToJSON,
      generateShareId: async () => 'fromCanva',
      newId: () => 'slateid',
      appOrigin: () => 'https://app.example',
      saveCore: { create: async ({ row }) => { made.push(row); return { revision: 1 } } },
      photos: {
        cleanPicture: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 16, height: 16 }),
        store: async ({ userId }) => { stored.push(userId); return { key: `u_${userId}_${stored.length}`, url: `https://files.example/u_${userId}_${stored.length}.png` } },
        remove: async () => {},
      },
    },
  })
  const out = await registry.run(agent, 'canva.importDesign', { design: 'https://www.canva.com/design/DAF_LAUNCH01/e/edit' })
  assert.equal(out.status, 201)
  assert.equal(out.body.format, 'canva')
  assert.equal(out.body.exported, 'pptx')
  assert.equal(out.body.frames, 3)
  assert.equal(out.body.lines, 2)
  assert.equal(out.body.photos, 2)
  assert.deepEqual(out.body.pages.map((p) => p.pictureOnly), [false, true, false])
  assert.equal(out.body.message, 'Imported the Canva design "Launch plan Q1": 3 pages as frames, 8 notes, 2 lines, 2 pictures. Page 2 came in as a picture.')
  assert.equal(made[0].options.name, 'Launch plan Q1')
  assert.equal(made[0].importedFrom.format, 'Canva')
  assert.equal(made[0].importedFrom.sourceUrl, 'https://www.canva.com/design/DAF_LAUNCH01/v/view')
  assert.ok(made[0].nodes.some((n) => n.options.text === 'Draft brief'))
  await assert.rejects(registry.run(ana, 'canva.importDesign', { design: 'https://evil.example/design/DAF_LAUNCH01' }), { status: 400 })
  await assert.rejects(registry.run({ ...ana, oauth: { clientId: 'x' } }, 'canva.importDesign', { design: 'DAF_LAUNCH01' }), { status: 403 })
  const list = await registry.run(ana, 'canva.designs', { query: 'launch' })
  assert.equal(list.body.designs[0].id, 'DAF_LAUNCH01')
  // Agents find both as tools.
  assert.equal(registry.get('canva.importDesign').tool.name, 'import_canva_design')
  assert.equal(registry.get('canva.designs').tool.name, 'list_canva_designs')
})

test('the message says what came in and what came in as a picture', () => {
  assert.equal(canvaMessage('Deck', 'png', { notes: 0, lines: 0, photos: 2, frames: 2 }, [{ page: 1, pictureOnly: true }, { page: 2, pictureOnly: true }]), 'Imported the Canva design "Deck": 2 pages as frames, 0 notes, 0 lines, 2 pictures. Canva could not export it as PowerPoint, so each page is one picture.')
})

// ---------- the Import menu entry: data, one picker ----------

test('Canva shows in Import as data: an import entry that sends nothing and picks from canva.designs', () => {
  assert.ok(!GALLERY.some((c) => c.id === 'canva'), 'built in (NATIVE_CARDS), not an MCP card')
  const [found] = entriesFor(NATIVE_CARDS, 'import.from').filter((e) => e.card.id === 'canva')
  assert.equal(found.entryId, 'canva.canva-import')
  assert.deepEqual(found.entry, { place: 'import.from', key: 'canva-import', action: 'canva.importDesign', pick: 'canva.designs', verb: 'import', label: 'From Canva', lands: 'notes' })
  assert.equal(entrySends(found.entry), 'none')
  const card = NATIVE_CARDS.find((c) => c.id === 'canva')
  const checked = checkPlaces(card.places, card)
  assert.deepEqual(checked.problems, [])
  assert.equal(checked.places.find((e) => e.key === 'canva-import').pick, 'canva.designs')
  // Against the registry: the action and the read it picks from exist.
  const registry = createAppRegistry({ extraActions: canvaImportActions(() => null) })
  assert.deepEqual(checkPlaces(card.places, card, { actions: registry }).problems, [])
  // pick is only for imports, and only a read action.
  assert.match(checkPlaces([{ ...card.places[0], pick: 'canva.importDesign' }], card, { actions: registry }).problems[0], /read action/)
  assert.match(checkPlaces([{ place: 'export.saveTo', key: 'x', action: 'canva.importDesign', pick: 'canva.designs', label: 'X' }], card).problems[0], /./)
})

test('the picker\'s states: loading, unset (not set up here), connect (again after a lapse), ready with what to pick', () => {
  assert.equal(importPickState({ connected: false, status: 'not_configured', message: 'Canva isn\'t set up on this server yet.', designs: [] }).kind, 'unset')
  assert.equal(importPickState(null, { loading: true }).kind, 'loading')
  assert.deepEqual(importPickState({ connected: false, status: 'not_connected', message: 'Connect Canva on the Integrations page first.', designs: [] }), { kind: 'connect', message: 'Connect Canva on the Integrations page first.', again: false, items: [] })
  assert.equal(importPickState({ connected: false, status: 'needs_sign_in', designs: [] }).again, true)
  assert.equal(importPickState({ connected: true, status: 'tool_off', message: 'Turn on', designs: [] }).kind, 'connect')
  assert.deepEqual(importPickState({ connected: true, status: 'active', designs: [{ id: 'DAF1', title: 'A', thumbnail: 'javascript:alert(1)' }, { title: 'no id' }] }).items, [{ id: 'DAF1', title: 'A' }])
})
