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
import { canvaArgs, canvaDesignId, canvaImportActions, canvaMessage, createCanvaImport, designsOf, exportProblemOf, exportUrlsOf, formatsOf, CANVA_TOOLS } from '../enterprise/server/canva-import.mjs'
import { createConnectorService, memoryStore } from '../enterprise/server/service.mjs'
import { normalizeTools } from '../enterprise/server/tools.mjs'
import { GALLERY } from '../enterprise/common/gallery.mjs'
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

test('Canva\'s answers are read in their own shapes: designs, formats, export links, a premium refusal', () => {
  const found = designsOf({ data: { results: [
    { id: 'DAF_EXAMPLE1', title: 'Q1 Marketing Presentation', url: 'https://www.canva.com/d/EXAMPLE1', thumbnail: { url: 'https://document-export.canva.com/t1' } },
    { id: 'not-a-design', title: 'x' },
    { id: 'DAF_EXAMPLE2', title: 'Event\u0000 Poster', url: 'https://evil.example/x', thumbnail: { url: 'https://evil.example/pixel.png' } },
  ], continuation: 'NEXT' } })
  assert.deepEqual(found, { designs: [
    { id: 'DAF_EXAMPLE1', title: 'Q1 Marketing Presentation', url: 'https://www.canva.com/d/EXAMPLE1', thumbnail: 'https://document-export.canva.com/t1' },
    { id: 'DAF_EXAMPLE2', title: 'Event Poster' },
  ], continuation: 'NEXT' })
  assert.deepEqual(designsOf({ text: JSON.stringify({ results: [{ id: 'DAF_EXAMPLE3', title: 'T' }] }) }).designs.map((d) => d.id), ['DAF_EXAMPLE3'])
  assert.deepEqual(formatsOf({ data: { formats: { pdf: { page_numbers: [1, 2] }, PPTX: {}, mp4: { page_numbers: [3] } } } }), { pdf: [1, 2], pptx: null, mp4: [3] })
  assert.equal(formatsOf({ text: 'nothing' }), null)
  assert.deepEqual(exportUrlsOf({ data: { job: { id: 'j', status: 'success', urls: ['https://export-download.canva.com/E.pptx', 'https://evil.example/x.pptx'] } } }), ['https://export-download.canva.com/E.pptx'])
  assert.deepEqual(exportUrlsOf({ text: 'Done: https://export-download.canva.com/E1.png, https://export-download.canva.com/E2.png.' }), ['https://export-download.canva.com/E1.png', 'https://export-download.canva.com/E2.png'])
  assert.equal(exportProblemOf({ data: { job: { status: 'failed', error: { code: 'license_required' } } } }).code, 'canva_license')
  assert.equal(exportProblemOf({ data: { job: { status: 'success', urls: ['https://export-download.canva.com/E.pptx'] } } }), null)
})

test('arguments come from each tool\'s own schema: the id, the format as a name or { type }, a plain intent', () => {
  const asName = canvaArgs({ type: 'object', properties: { design_id: { type: 'string' }, format: { type: 'string' }, user_intent: { type: 'string' } }, required: ['design_id', 'format', 'user_intent'] }, { designId: 'DAF1xxxxx', format: 'pptx', intent: 'Bring it in.' })
  assert.deepEqual(asName, { design_id: 'DAF1xxxxx', format: 'pptx', user_intent: 'Bring it in.' })
  const asObject = canvaArgs({ type: 'object', properties: { design_id: { type: 'string' }, format: { type: 'object' } } }, { designId: 'DAF1xxxxx', format: 'png' })
  assert.deepEqual(asObject.format, { type: 'png' })
  assert.deepEqual(canvaArgs({ type: 'object', properties: { query: { type: 'string' }, continuation: { type: 'string' } } }, { query: 'launch', continuation: 'C' }), { query: 'launch', continuation: 'C' })
})

// ---------- the import over a stubbed Canva ----------

// Canva's tools as its server lists them (names from canva.dev/docs/apps/mcp/tools).
const SCHEMA = (props) => ({ type: 'object', properties: Object.fromEntries(props.map((p) => [p, { type: 'string' }])), required: props })
const CANVA_LISTED = [
  { name: 'search-designs', description: 'Search designs.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, continuation: { type: 'string' }, user_intent: { type: 'string' } }, required: ['user_intent'] }, annotations: { readOnlyHint: true } },
  { name: 'get-design', description: 'Get a design.', inputSchema: SCHEMA(['design_id', 'user_intent']), annotations: { readOnlyHint: true } },
  { name: 'get-export-formats', description: 'Export formats.', inputSchema: SCHEMA(['design_id', 'user_intent']), annotations: { readOnlyHint: true } },
  { name: 'export-design', description: 'Export a design to a downloadable file.', inputSchema: { type: 'object', properties: { design_id: { type: 'string' }, format: { type: 'string' }, user_intent: { type: 'string' } }, required: ['design_id', 'format', 'user_intent'] } },
  { name: 'import-design-from-url', description: 'Import a design.', inputSchema: SCHEMA(['url', 'name', 'user_intent']) },
  { name: 'merge-designs', description: 'Merge designs.', inputSchema: SCHEMA(['design_ids']) },
  { name: 'cancel-editing-transaction', description: 'Cancel.', inputSchema: SCHEMA(['transaction_id']) },
]
const PNG = (w, h) => {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12)
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}

// The real connector service with Canva connected (its tools as the person allowed them), over a stubbed Canva.
function canvaWorld({ formats = { pptx: {}, png: {}, pdf: {} }, exportAnswer = null, listed = CANVA_LISTED, status = 'active', connected = true } = {}) {
  const integrations = memoryStore()
  const card = GALLERY.find((c) => c.id === 'canva')
  const tools = normalizeTools(listed, card.recipe.tools).map((tool) => ({ name: tool.name, group: tool.group, hash: tool.hash, policy: tool.destructive ? 'off' : 'allow', ...(tool.destructive && { destructive: true }) }))
  if (connected) integrations.rows.push({ _id: 'i1', ownerId: 'ana', kind: 'mcp', address: card.url, host: 'mcp.canva.com', galleryId: 'canva', name: 'Canva', tools, status })
  const calls = []
  const answers = {
    'search-designs': { structuredContent: { results: [{ id: 'DAF_LAUNCH01', title: 'Launch plan', url: 'https://www.canva.com/d/L1' }], continuation: 'NEXT' } },
    'get-design': { structuredContent: { design: { id: 'DAF_LAUNCH01', title: 'Launch plan Q1', urls: { edit_url: 'https://www.canva.com/design/DAF_LAUNCH01/e/edit', view_url: 'https://www.canva.com/design/DAF_LAUNCH01/v/view' } } } },
    'get-export-formats': { structuredContent: { formats } },
  }
  const session = {
    discover: async () => ({ tools: listed }),
    callTool: async (address, fetch, { name, args, check }) => {
      check(listed)
      calls.push({ name, args })
      if (name === 'export-design') {
        if (exportAnswer) return exportAnswer(args)
        return { structuredContent: { job: { id: 'job1', status: 'success', urls: args.format === 'pptx' ? ['https://export-download.canva.com/E.pptx'] : ['https://export-download.canva.com/P1.png', 'https://export-download.canva.com/P2.png'] } } }
      }
      return answers[name] || { content: [{ type: 'text', text: '{}' }] }
    },
  }
  const service = createConnectorService({
    connections: memoryStore(), suggestions: {}, fetch: async () => { throw new Error('no network in this test') }, session,
    model: async () => { throw new Error('never a model') }, applyOperations: async () => { throw new Error('never saves') },
    access: {}, firstName: async () => 'Ana', sanitizeName: (s) => s, presence: {}, integrations, audit: () => {},
  })
  const fetched = []
  const fetchFile = async (url, options) => {
    fetched.push({ url, ...options })
    if (url.endsWith('.pptx')) return { bytes: PPTX, contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }
    return { bytes: PNG(1920, 1080), contentType: 'image/png' }
  }
  const audits = []
  const canva = createCanvaImport(() => service, { fetchFile, audit: (entry) => audits.push(entry) })
  return { service, canva, calls, fetched, audits }
}

test('designs: the person\'s own search, its words passed on; not connected says how to connect, never an error', async () => {
  const w = canvaWorld()
  const out = await w.canva.designs(ana, { query: 'launch' })
  assert.deepEqual(out, { connected: true, status: 'active', designs: [{ id: 'DAF_LAUNCH01', title: 'Launch plan', url: 'https://www.canva.com/d/L1' }], continuation: 'NEXT' })
  assert.deepEqual(w.calls, [{ name: 'search-designs', args: { query: 'launch', user_intent: 'Find the person\'s Canva designs to pick one to import into Slatebox.' } }])
  const none = await canvaWorld({ connected: false }).canva.designs(ana, {})
  assert.equal(none.connected, false)
  assert.equal(none.status, 'not_connected')
  assert.match(none.message, /Connect Canva on the Integrations page/)
  const lapsed = await canvaWorld({ status: 'needs_sign_in' }).canva.designs(ana, {})
  assert.deepEqual([lapsed.connected, lapsed.status], [false, 'needs_sign_in'])
  // An agent acting for the person lists their designs too (a lookup).
  assert.equal((await canvaWorld().canva.designs(agent, {})).designs.length, 1)
})

test('export: PowerPoint first, through export-design (a change the person allowed, for them and their agents), only from canva.com', async () => {
  const w = canvaWorld()
  const read = await w.canva.readDesign(agent, 'DAF_LAUNCH01')
  assert.deepEqual(w.calls.map((c) => c.name), ['get-design', 'get-export-formats', 'export-design'])
  assert.deepEqual(w.calls[2].args, { design_id: 'DAF_LAUNCH01', format: 'pptx', user_intent: 'Export the person\'s own Canva design so Slatebox can bring it in as editable notes.' })
  assert.equal(read.exported, 'pptx')
  assert.equal(read.title, 'Launch plan Q1')
  assert.equal(read.url, 'https://www.canva.com/design/DAF_LAUNCH01/v/view')
  assert.equal(read.model.title, 'Launch plan Q1', 'the slate is named after the design')
  assert.equal(read.model.notes.filter((n) => n.frame).length, 3)
  assert.deepEqual(w.fetched.map((f) => f.url), ['https://export-download.canva.com/E.pptx'])
  assert.equal(w.fetched[0].maxBytes, 25 * 1024 * 1024)
  // Never a tool Slatebox counts as destructive, nor one the import does not need.
  assert.ok(!w.calls.some((c) => /merge|cancel|import-design/.test(c.name)))
  assert.deepEqual(w.audits.map((a) => a.kind), ['canva_import'])
  assert.deepEqual(CANVA_TOOLS.export, ['export-design', 'export_design'])
})

test('a design Canva cannot write as PowerPoint comes in as one picture a page, and says so', async () => {
  const w = canvaWorld({ formats: { png: {}, pdf: {} } })
  const read = await w.canva.readDesign(ana, 'DAF_LAUNCH01')
  assert.equal(read.exported, 'png')
  assert.deepEqual(w.calls.filter((c) => c.name === 'export-design').map((c) => c.args.format), ['png'])
  assert.equal(w.fetched.length, 2)
  assert.deepEqual(read.model.pages.map((p) => p.pictureOnly), [true, true])
  const pictured = read.model.notes.filter((n) => n.picture)
  assert.equal(pictured.length, 2, 'a picture note a page')
  assert.equal(pictured[0].picture, pictured[1].picture, 'the same picture twice is one picture (stored once)')
  assert.ok(read.model.warnings[0].startsWith('Canva could not export this design as PowerPoint'))
  const frame = read.model.notes.find((n) => n.frame)
  assert.deepEqual([frame.width, frame.height], [1280, 720], 'a page as wide as a slide, its own proportions')
  // A failed PowerPoint export (no formats said) falls back to pictures too.
  const v = canvaWorld({ formats: null, exportAnswer: (args) => (args.format === 'pptx' ? { isError: true, content: [{ type: 'text', text: 'export failed' }] } : { structuredContent: { job: { status: 'success', urls: ['https://export-download.canva.com/P1.png'] } } }) })
  assert.equal((await v.canva.readDesign(ana, 'DAF_LAUNCH01')).exported, 'png')
})

test('Canva\'s refusals are told plainly; a download address off canva.com is never fetched', async () => {
  await assert.rejects(canvaWorld({ exportAnswer: () => ({ structuredContent: { job: { status: 'failed', error: { code: 'license_required' } } } }) }).canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 502, code: 'canva_license', message: /premium elements/ })
  await assert.rejects(canvaWorld({ formats: { mp4: {} } }).canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 422, code: 'canva_no_format', message: /offers mp4/ })
  const off = canvaWorld({ exportAnswer: () => ({ structuredContent: { job: { status: 'success', urls: ['https://evil.example/E.pptx'] } } }) })
  await assert.rejects(off.canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 502 })
  assert.equal(off.fetched.length, 0)
  await assert.rejects(canvaWorld({ connected: false }).canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 409, code: 'not_connected' })
  // The person turned export off: never called, and they are told which tools to turn on.
  const noExport = CANVA_LISTED.filter((t) => t.name !== 'export-design')
  await assert.rejects(canvaWorld({ listed: noExport }).canva.readDesign(ana, 'DAF_LAUNCH01'), { status: 409, code: 'tool_off' })
})

test('readOwnTools: a change the caller names is callable when allowed (writes for people, exports for their agents too); a destructive one never', async () => {
  const w = canvaWorld()
  const seen = await w.service.readOwnTools(agent, { ref: 'canva', exports: ['export-design', 'merge-designs'], run: async ({ tools }) => tools.map((t) => t.name) })
  assert.deepEqual(seen.result.sort(), ['export-design', 'get-design', 'get-export-formats', 'search-designs'])
  const plain = await w.service.readOwnTools(agent, { ref: 'canva', run: async ({ tools }) => tools.map((t) => t.name) })
  assert.ok(!plain.result.includes('export-design'), 'a change is never offered unless named')
  // Send to Canva's write (import-design-from-url) reaches the person, never their agent.
  const sent = await w.service.readOwnTools(ana, { ref: 'canva', writes: ['import-design-from-url'], run: async ({ tools }) => tools.map((t) => t.name) })
  assert.ok(sent.result.includes('import-design-from-url'))
  await assert.rejects(w.service.readOwnTools(agent, { ref: 'canva', writes: ['import-design-from-url'], run: async () => null }), { code: 'people_only' })
})

test('canva.importDesign draws the design as a new private slate that links back to Canva', async () => {
  const w = canvaWorld()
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
  const [found] = entriesFor(GALLERY, 'import.from').filter((e) => e.card.id === 'canva')
  assert.equal(found.entryId, 'canva.canva-import')
  assert.deepEqual(found.entry, { place: 'import.from', key: 'canva-import', action: 'canva.importDesign', pick: 'canva.designs', verb: 'import', label: 'From Canva', lands: 'notes' })
  assert.equal(entrySends(found.entry), 'none')
  const card = GALLERY.find((c) => c.id === 'canva')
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

test('the picker\'s states: loading, connect (again after a lapse), ready with what to pick', () => {
  assert.equal(importPickState(null, { loading: true }).kind, 'loading')
  assert.deepEqual(importPickState({ connected: false, status: 'not_connected', message: 'Connect Canva on the Integrations page first.', designs: [] }), { kind: 'connect', message: 'Connect Canva on the Integrations page first.', again: false, items: [] })
  assert.equal(importPickState({ connected: false, status: 'needs_sign_in', designs: [] }).again, true)
  assert.equal(importPickState({ connected: true, status: 'tool_off', message: 'Turn on', designs: [] }).kind, 'connect')
  assert.deepEqual(importPickState({ connected: true, status: 'active', designs: [{ id: 'DAF1', title: 'A', thumbnail: 'javascript:alert(1)' }, { title: 'no id' }] }).items, [{ id: 'DAF1', title: 'A' }])
})
