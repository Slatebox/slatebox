// Save to > Canva for every slate (Agent places, export.saveTo): the canva card's entries in the places
// registry (enterprise/common/gallery.mjs), the card they open (what is sent, that it uses the person's
// Canva, where it lands), and slates.saveToCanva on paths every slate has, with infographics off:
// a plain slate's notes as a PowerPoint file Canva imports as a design, its link noted back on the
// slate. Canva is native on its Connect API (enterprise/server/canva/): where the server has no Canva
// integration its rows say "Canva isn't set up on this server yet" and offer no Connect. Never run by an
// agent; nothing sent before Approve.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/canva-save-to.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { GALLERY, INVITE_CARDS, NATIVE_CARDS } from '../enterprise/common/gallery.mjs'
import { entriesFor, PLACE_FORMAT_SENDS, PLACES } from '../enterprise/common/places.mjs'
import { checkPlaces } from '../enterprise/server/agent-plans.mjs'
import { createCanvaHandoff } from '../enterprise/server/canva-handoff.mjs'
import { CANVA_LIMITS, CanvaRefused } from '../enterprise/server/canva/canva.mjs'
import { cardLines, firstStep, nextStep, placeEntries, readEntry, rowHint, rowLabel } from '../enterprise/client/places/place-model.mjs'
import { createConnectorService, memoryStore } from '../enterprise/server/service.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { canvaFileOf, notesBox } from '../web/app/server/actions/slate-canva.mjs'
import { sendFileToCanva, setCanvaHandoff } from '../web/app/server/canva/send.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { connectorSuggestions } from './connector-suggestions-world.mjs'

const CANVA = NATIVE_CARDS.find((c) => c.id === 'canva')
const CANVA_ADDRESS = 'canva://account'
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'

// ---------- the registry entries ----------

test('Canva shows in Export > Save to as two entries running slates.saveToCanva: a design and a graphic, landing as a linked note', () => {
  const actions = new Map([['slates.saveToCanva', { destructive: false }], ['canva.importDesign', { destructive: false }], ['canva.designs', { kind: 'read', destructive: false }]])
  const { places, problems } = checkPlaces(CANVA.places, CANVA, { actions })
  assert.deepEqual(problems, [])
  const by = Object.fromEntries(places.map((e) => [e.key, e]))
  assert.deepEqual(by['canva-design'], { place: 'export.saveTo', key: 'canva-design', kind: 'native', sends: 'slateFile', lands: 'link-note', label: 'Canva design', action: 'slates.saveToCanva', verb: 'deck', formats: ['design'] })
  assert.deepEqual([by['canva-graphic'].action, by['canva-graphic'].formats, by['canva-graphic'].lands], ['slates.saveToCanva', ['graphic'], 'link-note'])
  assert.deepEqual(entriesFor([CANVA], 'export.saveTo').map((e) => e.entryId), ['canva.canva-design', 'canva.canva-graphic'])
  // What lands in Canva lands in the person's own Canva: only its inviter approves Canva's changes.
  assert.equal(CANVA.ownAccount, true)
  // No browser step and no tool named: the entry is data, the action is the registry's.
  for (const entry of CANVA.places) assert.ok(!('client' in entry) && !('tool' in entry) && !('write' in entry))
  assert.ok(PLACES['export.saveTo'].lands.includes('link-note'))
  // Built in on Canva's Connect API: no MCP card points at Canva's hosted server any more.
  assert.equal(CANVA.kind, 'native')
  assert.equal(CANVA.url, CANVA_ADDRESS)
  assert.equal(CANVA.needsApp, 'canva')
  assert.equal(GALLERY.some((c) => c.id === 'canva' || /canva\.com/.test(c.url)), false)
})

// ---------- places.list and places.run through the connector service ----------

// canva: the person's Canva as the Canva service says it (canva.mjs placeState): ready, connect or unset.
function world({ canva = 'ready' } = {}) {
  const slate = { _id: 'slateC', shareId: 'shareC', userId: 'ada', revision: 1, options: { name: 'Launch plan' }, nodes: [
    { options: { id: 'n1', text: 'Launch plan', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } },
  ] }
  const live = connectorSuggestions(slate)
  const calls = []
  const integrations = memoryStore()
  const service = createConnectorService({
    connections: memoryStore(),
    outside: memoryStore(),
    integrations,
    slateSettings: memoryStore(),
    suggestions: { ...live.suggestions, keep: async () => null },
    fetch: async () => { throw new Error('no network in this test') },
    session: {
      discover: async () => { throw new Error('a place entry never reaches Canva by itself') },
      callTool: async (address, _fetch, { name }) => { calls.push({ address, name }); return { content: [] } },
    },
    model: async () => { throw new Error('a place entry never asks the planner') },
    applyOperations: live.applyOperations,
    access: { forUser: async (shareId, userId) => (shareId === 'shareC' && userId === 'ada' ? { slate, canRead: true, canEdit: true } : null), reload: async () => slate },
    firstName: async (userId) => userId[0].toUpperCase() + userId.slice(1),
    sanitizeName: (name) => name,
    presence: { plan: async () => {}, step: async () => {}, saved: async () => {}, end: async () => {} },
    vault: { available: () => true, describe: async () => null, tokenFor: async () => null, remove: async () => ({ removed: true }) },
    gallery: async () => INVITE_CARDS,
    nativeState: async (address, userId) => (address === CANVA_ADDRESS && userId === 'ada' ? canva : null),
    origin: () => 'https://slatebox.com',
    sleep: async () => {},
    later: () => {},
    audit: () => {},
  })
  return { service, calls, ada: { kind: 'person', userId: 'ada', scopes: ['slates:read', 'slates:write'] }, adaToken: { kind: 'agent', userId: 'ada', tokenId: 't-ada', scopes: ['slates:read', 'slates:write'] } }
}

test('places.list: with Canva connected, Save to offers Canva design and Canva graphic, run by the person\'s own click after its card', async () => {
  const w = world()
  const listed = await w.service.placesList(w.ada, { shareId: 'shareC', place: 'export.saveTo' })
  const design = listed.entries.find((e) => e.entryId === 'canva.canva-design')
  const graphic = listed.entries.find((e) => e.entryId === 'canva.canva-graphic')
  assert.deepEqual([design.state, design.runs, design.action, design.oneClick, design.lands], ['ready', 'action', 'slates.saveToCanva', undefined, 'link-note'])
  assert.equal(design.sendsWords, PLACE_FORMAT_SENDS.design)
  assert.equal(graphic.sendsWords, PLACE_FORMAT_SENDS.graphic)
  assert.equal(design.costWords, 'Uses your Canva account')
  assert.equal(w.calls.length, 0, 'listing reaches no one')
})

test('the card says what is sent, what it uses and where it lands; nothing runs before Approve', () => {
  const entry = readEntry({ entryId: 'canva.canva-design', place: 'export.saveTo', label: 'Canva design', system: 'Canva', cardId: 'canva', state: 'ready', runs: 'action', action: 'slates.saveToCanva', sendsWords: PLACE_FORMAT_SENDS.design, costWords: 'Uses your Canva account', lands: 'link-note', formats: ['design'] })
  const lines = Object.fromEntries(cardLines(entry).map((l) => [l.label, l.text]))
  assert.match(lines.Sends, /notes as a PowerPoint file/)
  assert.equal(lines.Cost, 'Uses your Canva account')
  assert.match(lines.Lands, /your own Canva.*its link in a note on this slate/)
  // no one-click: the card shows first, and only Approve moves it on to sending
  const first = firstStep(entry)
  assert.deepEqual(first, { step: 'card', local: true })
  assert.equal(nextStep(first, { type: 'decline' }).step, 'declined')
  assert.equal(nextStep(first, { type: 'approve' }).step, 'sending')
})

test('without Canva connected, Save to shows one Connect Canva row (beside Gamma\'s), never crowded out by another agent\'s entries', async () => {
  const w = world({ canva: 'connect' })
  const listed = await w.service.placesList(w.ada, { shareId: 'shareC', place: 'export.saveTo', discover: true })
  const connect = listed.entries.filter((e) => e.state === 'connect')
  assert.ok(connect.length <= PLACES['export.saveTo'].discover)
  assert.equal(connect.filter((e) => e.cardId === 'canva').length, 1, 'Connect Canva once')
  assert.equal(new Set(connect.map((e) => e.cardId)).size, connect.length, 'one row per agent')
  assert.ok(!(await w.service.placesList(w.ada, { shareId: 'shareC', place: 'export.saveTo' })).entries.some((e) => e.cardId === 'canva'), 'no dead control without discover')
})

test('an agent never sends to the person\'s Canva: places.run only queues a pending card for Ada, and nothing reaches Canva', async () => {
  const w = world()
  const ran = await w.service.placesRun(w.adaToken, { shareId: 'shareC', entryId: 'canva.canva-design' })
  assert.deepEqual([ran.pending, ran.cards], [true, []])
  assert.equal(ran.url, `https://slatebox.com/canvas/shareC?place-pending=${ran.cardId}`)
  // only Ada answers it, in the app; her click then runs slates.saveToCanva (scripts/places-handoff.test.mjs)
  await assert.rejects(w.service.placesSettlePending(w.adaToken, { cardId: ran.cardId, outcome: 'approved' }), (e) => e.code === 'not_allowed')
  assert.equal(w.calls.length, 0)
})

test('Canva not set up on this server: Save to shows one row saying so, with no Connect, and it leads nowhere', async () => {
  const w = world({ canva: 'unset' })
  const listed = await w.service.placesList(w.ada, { shareId: 'shareC', place: 'export.saveTo', discover: true })
  const rows = listed.entries.filter((e) => e.cardId === 'canva')
  assert.equal(rows.length, 1, 'once, however many Canva entries the place has')
  assert.equal(rows[0].state, 'unset')
  assert.equal(rows[0].hint, 'Canva isn\'t set up on this server yet')
  assert.ok(!listed.entries.some((e) => e.cardId === 'canva' && e.state === 'connect'), 'no Connect Canva row')
  // the app draws it as "Canva", with the words, and no Connect
  const [entry] = placeEntries(rows, 'export.saveTo')
  assert.equal(entry.state, 'unset')
  assert.equal(rowLabel(entry), 'Canva')
  assert.equal(rowHint(entry), 'Canva isn\'t set up on this server yet')
  // without discover, nothing at all (no dead row in a menu that did not ask)
  assert.ok(!(await w.service.placesList(w.ada, { shareId: 'shareC', place: 'export.saveTo' })).entries.some((e) => e.cardId === 'canva'))
  assert.equal(w.calls.length, 0)
})

// ---------- the hand-off: the person's own Canva, on its Connect API ----------

test('the hand-off: not set up, not connected or signed out is needsConnect with its reason; Canva\'s refusals pass on in plain words', async () => {
  const who = { kind: 'person', userId: 'ada' }
  const file = { bytes: Buffer.from('PK'), mimeType: PPTX }
  assert.deepEqual(await createCanvaHandoff(() => null)({ principal: who, target: 'design', title: 'T', file }), { needsConnect: true, reason: 'not_configured' })
  assert.deepEqual(await createCanvaHandoff(() => ({ configured: async () => false }))({ principal: who, target: 'design', title: 'T', file }), { needsConnect: true, reason: 'not_configured' })
  for (const code of ['not_connected', 'needs_sign_in']) {
    const handoff = createCanvaHandoff(() => ({ configured: async () => true, importFile: async () => { throw new CanvaRefused(409, code, 'x') } }))
    assert.deepEqual(await handoff({ principal: who, target: 'design', title: 'T', file }), { needsConnect: true, reason: code })
  }
  const busy = createCanvaHandoff(() => ({ configured: async () => true, importFile: async () => { throw new CanvaRefused(429, 'canva_rate_limited', 'Canva asked Slatebox to slow down.') } }))
  await assert.rejects(busy({ principal: who, target: 'design', title: 'T', file }), (e) => e.status === 429 && e.code === 'canva_rate_limited')
  // a design: the file itself goes to Canva's import, and the design's links come back
  const sent = []
  const service = {
    configured: async () => true,
    importFile: async (p, args) => { sent.push(['import', p.userId, args]); return { id: 'DAF7abcd', title: 'Launch plan', url: 'https://www.canva.com/design/DAF7abcd/view', editUrl: 'https://www.canva.com/design/DAF7abcd/edit' } },
    uploadAsset: async (p, args) => { sent.push(['upload', p.userId, args]); return { id: 'Ma1', name: 'Launch plan' } },
  }
  const handoff = createCanvaHandoff(() => service)
  assert.deepEqual(await handoff({ principal: who, target: 'design', title: 'Launch plan', what: 'slate', file }), { url: 'https://www.canva.com/design/DAF7abcd/view', editUrl: 'https://www.canva.com/design/DAF7abcd/edit', name: 'Launch plan' })
  assert.deepEqual(await handoff({ principal: who, target: 'graphic', title: 'Launch plan', file: { bytes: Buffer.from('<svg/>'), mimeType: 'image/svg+xml' } }), { url: null, editUrl: null, name: 'Launch plan' })
  assert.deepEqual(sent.map(([kind, userId, args]) => [kind, userId, args.mimeType, Buffer.from(args.bytes).toString()]), [['import', 'ada', PPTX, 'PK'], ['upload', 'ada', 'image/svg+xml', '<svg/>']])
})

// ---------- slates.saveToCanva on a plain slate, infographics off ----------

function appWorld() {
  const w = makeExecWorld()
  const kept = []
  w.deps.appOrigin = () => 'https://slatebox.test'
  w.deps.exportFiles = {
    room: async () => {},
    put: async (row) => { kept.push(row); return { ticket: 'T'.repeat(43), expiresAt: 99 } },
  }
  return Object.assign(w, { kept })
}
const person = principalFromUser({ _id: 'owner' }, ['slates:read', 'slates:write'])
const body = (out) => out?.body ?? out

test('a plain slate\'s notes go to Canva as a PowerPoint design (infographics off), and the design\'s link is noted back on the slate', async (t) => {
  const w = appWorld()
  t.after(() => { setCanvaHandoff(null); w.close() })
  const asked = []
  setCanvaHandoff(async (call) => { asked.push(call); return { url: 'https://www.canva.com/design/DAF7/view', editUrl: 'https://www.canva.com/design/DAF7/edit', name: 'Demo' } })
  // infographics are off on this server: their actions refuse, Save to Canva does not
  await assert.rejects(w.registry.run(person, 'infographics.sendToCanva', { shareId: 'demo' }), (e) => e.status === 501)
  const before = w.slate('demo').nodes.length
  const out = body(await w.registry.run(person, 'slates.saveToCanva', { shareId: 'demo' }))
  assert.equal(out.format, 'design')
  assert.equal(out.what, 'slate')
  assert.equal(out.link, 'https://www.canva.com/design/DAF7/edit')
  assert.equal(w.kept.length, 1)
  assert.equal(w.kept[0].mimeType, PPTX)
  assert.match(w.kept[0].fileName, /\.pptx$/)
  assert.equal(Buffer.from(w.kept[0].bytes.slice(0, 2)).toString(), 'PK', 'a PowerPoint file (a zip)')
  assert.deepEqual({ ...asked[0], principal: undefined, file: undefined }, { principal: undefined, file: undefined, shareId: 'demo', target: 'design', url: `https://slatebox.test/exports/${'T'.repeat(43)}/${w.kept[0].fileName}`, title: 'Demo', what: 'slate' })
  // the file itself goes to Canva (its Connect API takes the bytes), the same file the download address holds
  assert.equal(asked[0].file.mimeType, PPTX)
  assert.deepEqual(Buffer.from(asked[0].file.bytes), Buffer.from(w.kept[0].bytes))
  // the way back: one linked note on the slate
  const after = w.slate('demo').nodes
  assert.equal(after.length, before + 1)
  const note = after.find((n) => n.options.id === out.nodeId)
  assert.ok(note, 'the note the answer names')
  assert.match(note.options.text, /^Canva design: Demo/)
  assert.deepEqual([note.options.link?.type, note.options.link?.data], ['url', 'https://www.canva.com/design/DAF7/edit'])
})

test('a graphic is a picture of the slate in the person\'s Canva uploads', async (t) => {
  const w = appWorld()
  t.after(() => { setCanvaHandoff(null); w.close() })
  const asked = []
  setCanvaHandoff(async (call) => { asked.push(call); return { url: null, name: 'Demo' } })
  const out = body(await w.registry.run(person, 'slates.saveToCanva', { shareId: 'demo', format: 'graphic' }))
  assert.equal(out.format, 'graphic')
  assert.equal(w.kept[0].mimeType, 'image/svg+xml')
  assert.equal(asked[0].target, 'graphic')
  assert.equal(asked[0].file.mimeType, 'image/svg+xml')
  assert.match(out.say, /uploads as a graphic/)
})

test('Canva not connected, or not set up on this server: refused in plain words with the file to download; an agent is refused before anything is made', async (t) => {
  const w = appWorld()
  t.after(() => { setCanvaHandoff(null); w.close() })
  setCanvaHandoff(async () => ({ needsConnect: true, reason: 'not_connected' }))
  const nodes = w.slate('demo').nodes.length
  await assert.rejects(w.registry.run(person, 'slates.saveToCanva', { shareId: 'demo' }), (e) => e.status === 409 && e.code === 'needs_connect' && /Connect Canva/.test(e.message) && /\/exports\//.test(e.details?.download?.url || ''))
  setCanvaHandoff(null)
  await assert.rejects(w.registry.run(person, 'slates.saveToCanva', { shareId: 'demo' }), (e) => e.status === 409 && e.code === 'not_configured' && /Canva isn't set up on this server yet/.test(e.message) && /\/exports\//.test(e.details?.download?.url || ''))
  setCanvaHandoff(async () => { throw new CanvaRefused(504, 'canva_timeout', 'Canva is still working on it. Try again in a minute; nothing was lost.') })
  await assert.rejects(w.registry.run(person, 'slates.saveToCanva', { shareId: 'demo' }), (e) => e.status === 504 && e.code === 'canva_timeout')
  assert.equal(w.slate('demo').nodes.length, nodes, 'no note without a design')
  const made = w.kept.length
  let reached = 0
  setCanvaHandoff(async () => { reached += 1; return { url: 'https://www.canva.com/design/X/view' } })
  await assert.rejects(w.registry.run(w.agent ? w.agent() : { kind: 'agent', userId: 'owner', tokenId: 't1', tokenName: 'Agent', scopes: ['slates:read', 'slates:write'] }, 'slates.saveToCanva', { shareId: 'demo' }), (e) => [401, 403].includes(e.status))
  assert.equal(reached, 0)
  assert.equal(w.kept.length, made, 'no file made for an agent')
  assert.ok(!w.registry.get('slates.saveToCanva').tool, 'no MCP tool')
  assert.ok(!w.registry.get('slates.saveToCanva').mounts.http, 'no HTTP route')
})

test('the file for a slate: its notes framed with a margin; an empty slate is said', async () => {
  assert.deepEqual(notesBox({ nodes: [{ options: { xPos: 10, yPos: 20, width: 100, height: 50 } }, { options: { xPos: 200, yPos: 0, width: 50, height: 50, hidden: true } }] }), { x: -30, y: -20, width: 180, height: 130 })
  assert.equal(notesBox({ nodes: [] }), null)
  await assert.rejects(canvaFileOf({ userId: 'owner' }, { latestPresentation: async () => null }, { shareId: 's', options: { name: 'Empty' }, nodes: [] }, 'design', Date.now() + 5000), (e) => e.status === 422)
  // the shared send: a file kept under a 15-minute address, nothing sent without the hand-off
  const kept = []
  const out = await sendFileToCanva({ principal: { userId: 'u' }, slate: { shareId: 's' }, made: { bytes: new Uint8Array([1]), mimeType: PPTX, fileName: 'a.pptx' }, deps: { exportFiles: { put: async (r) => { kept.push(r); return { ticket: 'k', expiresAt: 1 } } }, appOrigin: () => 'https://app.test' } })
  assert.equal(out.needsConnect, true)
  assert.equal(out.reason, 'not_configured')
  assert.equal(out.download.url, 'https://app.test/exports/k/a.pptx')
})

test("large pictures are made to fit a PowerPoint file; one whose words go past 12 MB is refused (413), and malformed notes are skipped, not a crash", async () => {
  const { randomBytes } = await import("node:crypto")
  const sharp = createRequire(new URL("../web/app/package.json", import.meta.url))("sharp")
  // two different pictures of ~7 MB each (noise, which no PNG or zip shrinks): past 12 MB together as they are, so each is
  // written at the size its note needs. Real ones: a file
  // that only starts like a PNG is left out and said, since PowerPoint could not open it
  const png = async () => `data:image/png;base64,${(await sharp(randomBytes(1600 * 1530 * 3), { raw: { width: 1600, height: 1530, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer()).toString("base64")}`
  const slate = { shareId: "big", options: { name: "Big" }, nodes: [
    { options: { id: "p1", xPos: 0, yPos: 0, width: 200, height: 200, image: await png() }, relationships: { associations: [] } },
    { options: { id: "p2", xPos: 300, yPos: 0, width: 200, height: 200, image: await png() }, relationships: { associations: [] } },
    { options: null },
    { options: { id: "bad", xPos: "x", yPos: 0, width: -1, height: 0 } },
  ] }
  const design = (of) => canvaFileOf({ userId: "owner" }, { latestPresentation: async () => null }, of, "design", Date.now() + 30000)
  const { made } = await design(slate)
  assert.ok(made.bytes.length > 100_000 && made.bytes.length < 12 * 1048576, `${made.bytes.length} bytes`)
  assert.deepEqual(made.warnings, [], "both pictures are in it")
  // many notes of words: random ones, which zip cannot shrink much
  for (let i = 0; i < 1000; i += 1) slate.nodes.push({ options: { id: `w${i}`, xPos: 600, yPos: i * 40, width: 200, height: 30, text: randomBytes(15000).toString("base64") }, relationships: { associations: [] } })
  await assert.rejects(design(slate), (e) => e.status === 413 && e.code === "too_large" && /12 MB/.test(e.message))
  assert.deepEqual(notesBox({ nodes: [null, { options: null }, { options: { xPos: "x", yPos: 0, width: 10, height: 10 } }] }), null)
})

test('a large slate goes to Canva as a graphic with the notes that keep it under what Canva takes', async () => {
  const nodes = Array.from({ length: 2000 }, (_, i) => ({ options: { id: `n${i}`, text: 'Call the printer about Monday', xPos: (i % 50) * 260, yPos: Math.floor(i / 50) * 130, width: 240, height: 110 } }))
  const { made } = await canvaFileOf({ userId: 'owner' }, {}, { shareId: 's', options: { name: 'Large' }, nodes }, 'graphic', Date.now() + 60_000)
  assert.ok(made.bytes.length < CANVA_LIMITS.svgBytes, `${made.bytes.length} bytes`)
  assert.deepEqual(made.warnings, ['Only the first 1500 notes are drawn.'])
})
