// PowerPoint export and speaker notes (gap W2.4, 2026-11-30). A presentation leaves as a .pptx: a
// 16:9 slide per step (the page the PDF draws), the step's caption as real text when the picture does
// not already show it, and the presenter's speaker notes on each slide's notes page. People download
// it from Export (slate/SlateExport.jsx, slate/slatePdf.js); agents get it from export_presentation
// (format pptx). The notes are the presenter's own: the Slatebox agent drafts them with its plan, the
// presenter edits them in presenter view (presentations/SpeakerNotes.jsx), agents write them with
// presentations.notes.set (set_speaker_notes), and nobody else ever sees them: not followers of a live
// presentation, not readers of the published deck, not copies others make. All free, no gate.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import express from 'express'
import { ddpMethodsFor } from '../web/app/server/actions/ddp.mjs'
import { mountHttp } from '../web/app/server/actions/http.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildContract } from '../web/app/server/actions/contract.mjs'
import { buildClientManifest, renderExecTool, TOOL_ONLY_TOOLSETS } from '../web/app/server/actions/client-render.mjs'
import { boundActions, checkBinding } from '../web/app/server/actions/exec-binding.mjs'
import { resolveRef } from '../web/app/server/actions/schema.mjs'
import { buildOpenApi } from '../web/app/server/actions/openapi.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { principalFromToken, principalFromUser } from '../web/app/server/actions/principal.mjs'
import { createApiTokenService } from '../web/app/server/api-token-core.mjs'
import { createExportFiles, exportParentActive, mountExportFiles } from '../web/app/server/actions/export-files.mjs'
import { viewParentActive } from '../web/app/server/mcp/slate-view.mjs'
import { liveDeckFrom } from '../web/app/server/actions/presentations-live.mjs'
import { createExportLane, exportDeckFile } from '../web/app/server/common/slate-export.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { crc32, readZip } from '../web/app/server/diagram-import/zip.mjs'
import { picturesToPptx, PPTX_MIME, storedZip, xmlText } from '../web/app/imports/api/common/export-pptx.mjs'
import { PptxWorkerError } from '../web/app/server/common/pptx-worker.mjs'
import {
  cleanNote, draftedNotes, keepNotes, MAX_SPEAKER_NOTE_CHARS, notesForSteps, stepKey, withNotes, withoutSpeakerNotes,
} from '../web/app/imports/api/common/speaker-notes.mjs'
import { presenterClock, presenterView } from '../web/app/imports/ui/components/presentations/speakerNotesView.mjs'
import { PLAN_FUNCTIONS, PLAN_OUTPUT_TOKENS } from '../web/app/server/methods/presentationRequest.mjs'
import { DECK_PAGE } from '../web/app/imports/api/common/export-layout.mjs'
import { memoryDriverCollection, memoryMeteorCollection } from './action-test-stores.mjs'

const webApp = createRequire(new URL('../web/app/package.json', import.meta.url))
const sharp = webApp('sharp')
const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

const tinyPng = (color = '#ff0000') => sharp({ create: { width: 32, height: 18, channels: 3, background: color } }).png().toBuffer()
const tinyJpeg = () => sharp({ create: { width: 32, height: 18, channels: 3, background: '#00ff00' } }).jpeg().toBuffer()

/** The parts of a .pptx: name → text (XML) or bytes; every part's CRC checked. */
function unzip(bytes) {
  const buffer = Buffer.from(bytes)
  const parts = new Map()
  for (const [name, open] of readZip(buffer)) {
    const data = open()
    parts.set(name, /\.(xml|rels)$/.test(name) ? data.toString('utf8') : data)
  }
  // The CRCs the central directory declares match the bytes.
  let at = buffer.length - 22
  while (buffer.readUInt32LE(at) !== 0x06054b50) at -= 1
  let dir = buffer.readUInt32LE(at + 16)
  for (let k = 0; k < buffer.readUInt16LE(at + 10); k += 1) {
    const nameLength = buffer.readUInt16LE(dir + 28)
    const name = buffer.subarray(dir + 46, dir + 46 + nameLength).toString('utf8')
    const data = parts.get(name)
    assert.equal(buffer.readUInt32LE(dir + 16), crc32(Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8')), `${name} CRC`)
    dir += 46 + nameLength + buffer.readUInt16LE(dir + 30) + buffer.readUInt16LE(dir + 32)
  }
  return parts
}

// ─── The file ──────────────────────────────────────────────────────────

test('a .pptx: one 16:9 slide per step with its picture, the caption as real text when asked, the notes on its notes page', async () => {
  const png = await tinyPng()
  const jpeg = await tinyJpeg()
  const bytes = picturesToPptx([
    { size: DECK_PAGE, png, kicker: '01 · Why', caption: 'Plan the <launch> & ship', notes: 'Say hello.\nThen the plan.', captionAsText: true },
    { size: DECK_PAGE, png: jpeg, caption: 'Ship it', notes: '' },
  ], { title: 'Launch "deck"', date: new Date(Date.UTC(2026, 10, 30)) })
  const parts = unzip(bytes)
  assert.equal([...parts.keys()][0], '[Content_Types].xml', 'the content types come first, as Office writes them')
  const types = parts.get('[Content_Types].xml')
  for (const part of ['/ppt/presentation.xml', '/ppt/slides/slide1.xml', '/ppt/slides/slide2.xml', '/ppt/notesSlides/notesSlide1.xml', '/ppt/notesSlides/notesSlide2.xml', '/ppt/notesMasters/notesMaster1.xml', '/ppt/slideMasters/slideMaster1.xml', '/ppt/slideLayouts/slideLayout1.xml', '/ppt/theme/theme1.xml'])
    assert.ok(types.includes(`PartName="${part}"`), part)
  assert.match(types, /Extension="png" ContentType="image\/png"/)
  assert.match(types, /Extension="jpeg" ContentType="image\/jpeg"/)
  // 960 × 540 pt = 13.333 × 7.5 in, in EMU.
  const presentation = parts.get('ppt/presentation.xml')
  assert.match(presentation, /<p:sldSz cx="12192000" cy="6858000"\/>/)
  assert.equal(presentation.match(/<p:sldId /g).length, 2)
  assert.match(presentation, /<p:notesMasterIdLst><p:notesMasterId r:id="rId2"\/>/)
  // Each slide: its picture over the whole slide, the step's words as its alt text.
  const one = parts.get('ppt/slides/slide1.xml')
  assert.match(one, /<a:blip r:embed="rId2"\/>/)
  assert.match(one, /<a:ext cx="12192000" cy="6858000"\/>/)
  assert.match(one, /descr="01 · Why: Plan the &lt;launch&gt; &amp; ship"/)
  // The caption as real, editable text (escaped: people's words are never markup).
  assert.match(one, /<a:t>01 · Why<\/a:t>/)
  assert.match(one, /<a:t>Plan the &lt;launch&gt; &amp; ship<\/a:t>/)
  const two = parts.get('ppt/slides/slide2.xml')
  assert.doesNotMatch(two, /<a:t>/, 'a picture that shows its words gets no second copy of them')
  assert.match(two, /descr="Ship it"/)
  assert.match(parts.get('ppt/slides/_rels/slide1.xml.rels'), /Target="\.\.\/media\/image1\.png"/)
  assert.match(parts.get('ppt/slides/_rels/slide2.xml.rels'), /Target="\.\.\/media\/image2\.jpeg"/)
  assert.match(parts.get('ppt/slides/_rels/slide1.xml.rels'), /Target="\.\.\/notesSlides\/notesSlide1\.xml"/)
  assert.deepEqual(parts.get('ppt/media/image1.png'), png)
  assert.deepEqual(parts.get('ppt/media/image2.jpeg'), jpeg)
  // The speaker notes, a paragraph per line, in the notes page's body placeholder.
  const notes = parts.get('ppt/notesSlides/notesSlide1.xml')
  assert.match(notes, /<p:ph type="body" idx="1"\/>/)
  assert.match(notes, /<a:p><a:r><a:rPr lang="en-US"\/><a:t>Say hello\.<\/a:t><\/a:r><\/a:p><a:p><a:r><a:rPr lang="en-US"\/><a:t>Then the plan\.<\/a:t><\/a:r><\/a:p>/)
  assert.match(parts.get('ppt/notesSlides/_rels/notesSlide1.xml.rels'), /Target="\.\.\/slides\/slide1\.xml"/)
  assert.doesNotMatch(parts.get('ppt/notesSlides/notesSlide2.xml'), /<a:t>/, 'no notes, an empty notes page')
  assert.match(parts.get('docProps/core.xml'), /<dc:title>Launch &quot;deck&quot;<\/dc:title>/)
  assert.match(parts.get('docProps/core.xml'), /2026-11-30T00:00:00Z/)
  // Every XML part is one well-formed document: nothing after its root closes, nothing unescaped.
  for (const [name, text] of parts) if (typeof text === 'string') assert.match(text, /^<\?xml [^>]*\?>\n<[^]*>$/, name)
})

test('the same slides and date give the same bytes; no picture or a picture that is not PNG or JPEG is refused', async () => {
  const png = await tinyPng()
  const slides = [{ size: DECK_PAGE, png, caption: 'A', notes: 'n' }]
  const date = new Date(Date.UTC(2026, 0, 2, 3, 4, 6))
  assert.deepEqual(picturesToPptx(slides, { date }), picturesToPptx(slides, { date }))
  assert.throws(() => picturesToPptx([]), /at least one slide/)
  assert.throws(() => picturesToPptx([{ size: DECK_PAGE, png: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) }]), /PNG or a JPEG/)
})

test('people\'s words are escaped and stripped of characters XML forbids (one would make PowerPoint refuse the file)', () => {
  assert.equal(xmlText('a<b>&"\'c'), 'a&lt;b&gt;&amp;&quot;&apos;c')
  assert.equal(xmlText('bell\u0007 tab\t form\u000c ok'), 'bell tab\t form ok')
  assert.equal(xmlText('lone \ud800 half'), 'lone  half')
  assert.equal(xmlText('pair 😀 kept'), 'pair 😀 kept')
})

test('the zip is a plain stored zip any reader opens', () => {
  const zip = storedZip([{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'dir/b.xml', data: new TextEncoder().encode('<x/>') }])
  const parts = unzip(zip)
  assert.equal(parts.get('dir/b.xml'), '<x/>')
  assert.equal(parts.get('a.txt').toString(), 'hello')
})

// ─── Speaker notes, kept with their steps ──────────────────────────────

const steps = [
  { nodeIds: ['a', 'b', 'c'], narrative: 'Overview' },
  { nodeIds: ['a'], narrative: 'Plan' },
  { nodeIds: ['b', 'c'], narrative: 'Ship' },
  { nodeIds: ['c', 'b', 'a'], narrative: 'Close' },
]

test('a step\'s notes follow it: a restyle keeps them, a step removed or moved keeps each step\'s own', () => {
  const kept = keepNotes(steps, ['Welcome', 'Why we plan', 'How we ship', 'Thanks'])
  assert.deepEqual(notesForSteps(steps, kept), ['Welcome', 'Why we plan', 'How we ship', 'Thanks'])
  // A restyle rebuilds the steps (other fields, the same notes in the same order).
  assert.deepEqual(notesForSteps(steps.map((s) => ({ nodeIds: [...s.nodeIds].reverse(), layout: 'hero' })), kept), ['Welcome', 'Why we plan', 'How we ship', 'Thanks'])
  // The "Plan" step removed: the rest keep their own, the opening and closing (the same notes) theirs.
  assert.deepEqual(notesForSteps([steps[0], steps[2], steps[3]], kept), ['Welcome', 'How we ship', 'Thanks'])
  // Two steps swapped.
  assert.deepEqual(notesForSteps([steps[0], steps[2], steps[1], steps[3]], kept), ['Welcome', 'How we ship', 'Why we plan', 'Thanks'])
  // A step of other notes has none; no notes at all is every step empty.
  assert.deepEqual(notesForSteps([{ nodeIds: ['z'] }], kept), [''])
  assert.deepEqual(notesForSteps(steps, undefined), ['', '', '', ''])
  assert.equal(stepKey({ nodeIds: ['b', 'a'] }), stepKey({ nodeIds: ['a', 'b', 'a'] }))
  assert.equal(stepKey({ nodeIds: [] }), '')
})

test('writing notes: one step changes, the others keep theirs; empty clears; a step the deck lacks is refused', () => {
  let kept = keepNotes(steps, ['Welcome', '', 'How we ship', ''])
  kept = withNotes(steps, kept, [{ step: 1, text: '  Why we plan \r\n first ' }])
  assert.deepEqual(notesForSteps(steps, kept), ['Welcome', 'Why we plan \n first', 'How we ship', ''])
  kept = withNotes(steps, kept, [{ step: 0, text: '' }])
  assert.deepEqual(notesForSteps(steps, kept), ['', 'Why we plan \n first', 'How we ship', ''])
  assert.equal(kept.length, 2, 'an empty step keeps nothing')
  assert.throws(() => withNotes(steps, kept, [{ step: 4, text: 'x' }]), RangeError)
  assert.throws(() => withNotes(steps, kept, [{ step: -1, text: 'x' }]), RangeError)
  assert.equal(cleanNote('x'.repeat(MAX_SPEAKER_NOTE_CHARS + 50)).length, MAX_SPEAKER_NOTE_CHARS)
  assert.equal(cleanNote('a\u0000b\u0007c'), 'abc')
  assert.equal(cleanNote(42), '')
})

test('the agent drafts the notes with its plan: each segment\'s, the opening\'s and the closing\'s, matched to the deck\'s steps', () => {
  const raw = {
    openingNotes: 'Start with the goal.',
    segments: [
      { nodeIds: ['a', 'ghost'], speakerNotes: 'Explain the plan.' },
      { nodeIds: ['b', 'c'], speakerNotes: '' },
    ],
    closingNotes: 'Ask for questions.',
  }
  // The deck's steps as composed: a title step of no notes first, then the overview, the two, the close.
  const deck = [{ nodeIds: [] }, ...steps]
  assert.deepEqual(notesForSteps(deck, draftedNotes(raw, ['a', 'b', 'c'], deck)), ['', 'Start with the goal.', 'Explain the plan.', '', 'Ask for questions.'])
  assert.deepEqual(draftedNotes({ segments: [{ nodeIds: ['a'] }] }, ['a'], steps), [])
  assert.deepEqual(draftedNotes(null, ['a'], steps), [])
})

test('the planner asks for short notes, optional, inside the same output cap', () => {
  const shape = PLAN_FUNCTIONS[0].parameters
  assert.equal(shape.properties.segments.items.properties.speakerNotes.type, 'string')
  assert.match(shape.properties.segments.items.properties.speakerNotes.description, /never shown to the audience, 25 words or less/)
  assert.equal(shape.properties.openingNotes.type, 'string')
  assert.equal(shape.properties.closingNotes.type, 'string')
  assert.ok(!shape.required.includes('openingNotes') && !shape.properties.segments.items.required.includes('speakerNotes'))
  assert.ok(PLAN_OUTPUT_TOKENS <= 4000)
})

test('the notes are the presenter\'s own: never in a live session, the published deck or a copy by someone else', () => {
  const row = { name: 'Deck', viewpoints: steps, speakerNotes: keepNotes(steps, ['secret']) }
  assert.ok(!JSON.stringify(liveDeckFrom(row)).includes('secret'), 'followers of a live presentation never get them')
  assert.deepEqual(withoutSpeakerNotes(row), { name: 'Deck', viewpoints: steps })
  const methods = app('server/methods/presentations.js')
  assert.match(methods, /presentation: presentation && presentation\.userId !== Meteor\.userId\(\) \? withoutSpeakerNotes\(presentation\) : presentation,/)
  const mount = app('server/actions/mount.js')
  assert.match(mount, /const \{ isFeatured: _retired, speakerNotes, (?:(?:\[SOURCE_OWNER\]|\w+): _\w+, )*\.\.\.deck \} = structuredClone\(presentation\.libraryCopy \? asAuthors\(presentation\) : presentation\)/)
  assert.match(mount, /if \(presentation\.userId === user\._id && speakerNotes\) deck\.speakerNotes = speakerNotes/)
  // The library's deck snapshot keeps a fixed list of fields, the notes not among them.
  assert.doesNotMatch(app('server/library/snapshot.mjs'), /speakerNotes/)
})

// ─── Through the one action contract ───────────────────────────────────

const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 100, vectorPath: 'rectangle' }, relationships: { associations: [] } })
const slateRow = () => ({
  _id: 'slate-1', shareId: 'Plan1', userId: 'owner', revision: 3, lastSaved: Date.UTC(2026, 10, 30),
  options: { name: 'Launch plan', isPrivate: true, containerStyle: { backgroundColor: '#fdfcf8' } },
  nodes: [note('a', 'Plan', 0, 0), note('b', 'Ship', 400, 0), note('c', 'Tell', 400, 300)],
})

let world

function makeWorld() {
  const users = memoryMeteorCollection('user')
  users.docs.push({ _id: 'owner' }, { _id: 'reader' }, { _id: 'editor' })
  const tokens = memoryMeteorCollection('token')
  const grants = memoryMeteorCollection('grant')
  const slates = [slateRow()]
  grants.docs.push({ slateId: 'slate-1', type: 'private', userId: 'reader', slateAccessPermissionId: 'READ' })
  grants.docs.push({ slateId: 'slate-1', type: 'private', userId: 'editor', slateAccessPermissionId: 'EDIT' })
  const service = createApiTokenService({
    apiTokens: tokens, users, slates: { findOneAsync: async ({ shareId }) => slates.find((s) => s.shareId === shareId) ?? null }, slateAccess: grants, now: () => 5000,
  })
  const exportFiles = createExportFiles({
    collection: memoryDriverCollection(),
    now: () => 10_000,
    parentActive: exportParentActive({ tokenActive: viewParentActive({ apiTokens: tokens, users }), users }),
    canRead: async (userId, shareId) => (await service.authorizeTokenForSlate({ _id: null, userId, name: null }, shareId, false)).authorized,
  })
  const rows = []
  const latest = (shareId, userId, withSteps) => rows.filter((r) => r.slateShareId === shareId && r.userId === userId && (!withSteps || r.viewpoints.length)).sort((x, y) => y.version - x.version)[0] ?? null
  const deps = {
    apiTokens: service,
    authorizeTokenForSlate: service.authorizeTokenForSlate,
    appOrigin: () => 'https://app.example',
    exportFiles,
    loadUser: (userId) => users.findOneAsync({ _id: userId }),
    latestPresentation: async (shareId, userId, { withSteps = false } = {}) => latest(shareId, userId, withSteps),
    publishedPresentation: async (shareId) => rows.find((r) => r.slateShareId === shareId && r.isPublished) ?? null,
    resolveSlateForUser: async (shareId, userId) => {
      const { slate, authorized } = await service.authorizeTokenForSlate({ _id: null, userId, name: null }, shareId, true)
      return slate ? { slate, canRead: true, canEdit: authorized } : null
    },
    ownPresentation: async (id, shareId, userId) => rows.find((r) => r._id === id && r.slateShareId === shareId && r.userId === userId) ?? null,
    savePresentation: async (id, set) => Object.assign(rows.find((r) => r._id === id), set),
    exportLane: createExportLane(),
  }
  const registry = createAppRegistry({ deps, now: () => 3000, idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => 3000 }) })
  const mint = (scopes = ['slates:read', 'slates:write'], userId = 'owner') => service.createApiToken({ userId, name: 'Agent', scopes })
  return { registry, service, mint, rows, exportFiles, slates }
}

beforeEach(() => {
  world = makeWorld()
})

async function serve(t) {
  const server = express()
  mountHttp(server, world.registry, { express, authenticate: async (req) => principalFromToken(await world.service.authenticateApiRequest(req)) })
  mountExportFiles(server, world.exportFiles)
  const listening = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listening.once('listening', resolve))
  t.after(() => new Promise((resolve) => listening.close(resolve)))
  const base = `http://127.0.0.1:${listening.address().port}`
  return async (path, token, body) => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    })
    const type = response.headers.get('content-type') || ''
    return { status: response.status, headers: response.headers, body: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) }
  }
}

const deckRow = (extra = {}) => ({
  _id: 'p1', slateShareId: 'Plan1', userId: 'owner', version: 2, name: 'Launch deck',
  viewpoints: [{ nodeIds: ['a'], narrative: 'Plan', kicker: '01' }, { nodeIds: ['b', 'c'], narrative: 'Ship' }], ...extra,
})
const person = (userId) => principalFromUser({ _id: userId }, ['slates:read', 'slates:write'])

test('set_speaker_notes: an agent writes its person\'s notes on their latest deck; get_presentation reads them back', async (t) => {
  world.rows.push(deckRow())
  const call = await serve(t)
  const { token } = await world.mint()
  const res = await call('/api/v1/slates/Plan1/presentation/notes', token, { notes: [{ step: 1, text: 'Say when we ship.' }] })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.deepEqual(res.body.steps, [{ step: 0, caption: 'Plan', speakerNotes: '' }, { step: 1, caption: 'Ship', speakerNotes: 'Say when we ship.' }])
  assert.equal(res.body.presentationId, 'p1')
  // The same call again is the same notes (idempotent).
  const again = await call('/api/v1/slates/Plan1/presentation/notes', token, { notes: [{ step: 1, text: 'Say when we ship.' }] })
  assert.deepEqual(again.body, res.body)
  const read = await call('/api/v1/slates/Plan1/presentation', token)
  assert.equal(read.status, 200, JSON.stringify(read.body))
  assert.deepEqual(read.body.steps.map((s) => s.speakerNotes), ['', 'Say when we ship.'])
  // Refusals: a step the deck lacks, a step named twice, read-only tokens, a reader of the slate.
  const missing = await call('/api/v1/slates/Plan1/presentation/notes', token, { notes: [{ step: 2, text: 'x' }] })
  assert.equal(missing.status, 400)
  assert.equal(missing.body.error.code, 'invalid_step')
  assert.match(missing.body.error.message, /has 2 steps \(0 to 1\)/)
  const twice = await call('/api/v1/slates/Plan1/presentation/notes', token, { notes: [{ step: 0, text: 'x' }, { step: 0, text: 'y' }] })
  assert.equal(twice.status, 400)
  const readOnly = await world.mint(['slates:read'])
  assert.equal((await call('/api/v1/slates/Plan1/presentation/notes', readOnly.token, { notes: [{ step: 0, text: 'x' }] })).status, 403)
  const reader = await world.mint(['slates:read', 'slates:write'], 'reader')
  assert.ok([403, 404].includes((await call('/api/v1/slates/Plan1/presentation/notes', reader.token, { notes: [{ step: 0, text: 'x' }] })).status))
  assert.deepEqual(notesForSteps(world.rows[0].viewpoints, world.rows[0].speakerNotes), ['', 'Say when we ship.'])
})

test('presenter view saves through the same action (a person, over DDP): only their own deck, by its id', async () => {
  world.rows.push(deckRow(), deckRow({ _id: 'p-editor', userId: 'editor', version: 1 }))
  const out = await world.registry.run(person('owner'), 'presentations.notes.set', { shareId: 'Plan1', presentationId: 'p1', notes: [{ step: 0, text: 'Open with the goal.' }] })
  assert.equal((out.body ?? out).steps[0].speakerNotes, 'Open with the goal.')
  // Another editor's deck is theirs: not found for the owner, even by id.
  await assert.rejects(world.registry.run(person('owner'), 'presentations.notes.set', { shareId: 'Plan1', presentationId: 'p-editor', notes: [{ step: 0, text: 'x' }] }), (e) => e.status === 404)
  assert.equal(world.rows[1].speakerNotes, undefined)
  const action = world.registry.get('presentations.notes.set')
  assert.equal(action.mounts.ddp, true)
  assert.deepEqual(action.principals, ['person', 'agent'])
})

// `was` (the notes as our own box read them, so two tabs are told) is the page's alone: the action's served input has no
// such field, and whoever is not the page is answered as for any field it does not declare.
test('was, the notes as the box read them, is taken from the app\'s own page only: over /api/v1 and by an agent it is an unknown field', async (t) => {
  world.rows.push(deckRow({ speakerNotes: keepNotes(deckRow().viewpoints, ['Theirs', '']) }))
  const said = () => notesForSteps(world.rows[0].viewpoints, world.rows[0].speakerNotes)
  const call = await serve(t)
  const { token } = await world.mint()
  const send = (more) => call('/api/v1/slates/Plan1/presentation/notes', token, { notes: [{ step: 0, text: 'Mine', ...more }] })
  const [was, other] = [await send({ was: 'Theirs' }), await send({ foo: 'Theirs' })]
  assert.equal(was.status, 400, JSON.stringify(was.body))
  assert.equal(was.body.error.message, 'notes[0].was is not a field this request accepts.')
  assert.deepEqual(JSON.parse(JSON.stringify(was.body).replaceAll('.was', '.foo').replaceAll(was.body.error.requestId ?? '-', '-')), JSON.parse(JSON.stringify(other.body).replaceAll(other.body.error.requestId ?? '-', '-')))
  // (whoever calls the registry without being the page: exec, an agent, background work for a person)
  for (const caller of [person('owner'), { ...person('owner'), kind: 'agent', tokenId: 't' }])
    await assert.rejects(world.registry.run(caller, 'presentations.notes.set', { shareId: 'Plan1', notes: [{ step: 0, text: 'Mine', was: 'Theirs' }] }), (e) => e.status === 400 && e.code === 'invalid_request' && e.details.field === 'notes[0].was')
  assert.deepEqual(said(), ['Theirs', ''], 'nothing was saved')
  assert.equal((await send({})).status, 200)
  assert.deepEqual(said(), ['Mine', ''], 'without it, saved as before')

  const methods = ddpMethodsFor(world.registry, [world.registry.get('presentations.notes.set')], { makeError: (code, reason) => Object.assign(new Error(reason), { error: code }), loadUser: async (id) => ({ _id: id }), scopes: ['slates:read', 'slates:write'] })
  const page = (one) => methods['presentations.notes.set'].call({ userId: 'owner' }, { shareId: 'Plan1', presentationId: 'p1', notes: [one] })
  await assert.rejects(page({ step: 0, text: 'From the second tab', was: 'Theirs' }), (e) => e.error === 'presentation_changed' && /changed in the meantime/.test(e.message))
  assert.deepEqual(said(), ['Mine', ''], 'the second tab is refused')
  await page({ step: 0, text: 'From the first tab', was: 'Mine' })
  await page({ step: 1, text: 'Without what was read' })
  assert.deepEqual(said(), ['From the first tab', 'Without what was read'])
  await assert.rejects(page({ step: 0, text: 'x', foo: 'y' }), (e) => e.error === 'invalid_request' && /notes\[0\]\.foo is not a field/.test(e.message))
})

test('get_presentation: another person\'s published deck comes without their notes', async (t) => {
  world.rows.push(deckRow({ isPublished: true, speakerNotes: keepNotes(deckRow().viewpoints, ['owner only', 'also secret']) }))
  const call = await serve(t)
  const reader = await world.mint(['slates:read'], 'reader')
  const read = await call('/api/v1/slates/Plan1/presentation', reader.token)
  assert.equal(read.status, 200, JSON.stringify(read.body))
  assert.ok(read.body.steps.every((s) => !('speakerNotes' in s)))
  assert.ok(!JSON.stringify(read.body).includes('secret'))
  const owner = await world.mint(['slates:read'])
  assert.deepEqual((await call('/api/v1/slates/Plan1/presentation', owner.token)).body.steps.map((s) => s.speakerNotes), ['owner only', 'also secret'])
})

test('export_presentation format pptx: a PowerPoint file with a slide per step and the author\'s notes; a reader\'s copy has none', async (t) => {
  world.rows.push(deckRow({ isPublished: true, speakerNotes: keepNotes(deckRow().viewpoints, ['Open with the goal.', 'Say when we ship.']) }))
  const call = await serve(t)
  const { token } = await world.mint(['slates:read'])
  const res = await call('/api/v1/slates/Plan1/presentation/export?format=pptx', token)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.format, 'pptx')
  assert.equal(res.body.mimeType, PPTX_MIME)
  assert.equal(res.body.fileName, 'launch_deck_presentation_Plan1.pptx')
  assert.equal(res.body.pages, 2)
  assert.deepEqual([res.body.width, res.body.height], DECK_PAGE)
  const file = await call(new URL(res.body.url).pathname)
  assert.equal(file.status, 200)
  assert.equal(file.headers.get('content-type'), PPTX_MIME)
  assert.equal(file.headers.get('content-disposition'), 'attachment; filename="launch_deck_presentation_Plan1.pptx"')
  const parts = unzip(file.body)
  assert.match(parts.get('ppt/notesSlides/notesSlide1.xml'), /<a:t>Open with the goal\.<\/a:t>/)
  assert.match(parts.get('ppt/notesSlides/notesSlide2.xml'), /<a:t>Say when we ship\.<\/a:t>/)
  // A deck that wears no style: its captions are real text on the slides.
  assert.match(parts.get('ppt/slides/slide2.xml'), /<a:t>Ship<\/a:t>/)
  assert.ok(parts.has('ppt/media/image1.jpeg'), 'the server\'s pages are JPEGs, taken as they are')
  // The slate's reader exports the published deck without the author's notes.
  const reader = await world.mint(['slates:read'], 'reader')
  const theirs = await call('/api/v1/slates/Plan1/presentation/export?format=pptx', reader.token)
  assert.equal(theirs.status, 200, JSON.stringify(theirs.body))
  const copy = unzip((await call(new URL(theirs.body.url).pathname)).body)
  assert.doesNotMatch(copy.get('ppt/notesSlides/notesSlide1.xml') + copy.get('ppt/notesSlides/notesSlide2.xml'), /goal|ship\./)
  // pdf stays the default; any other format is refused.
  assert.equal((await call('/api/v1/slates/Plan1/presentation/export', token)).body.format, 'pdf')
  assert.equal((await call('/api/v1/slates/Plan1/presentation/export?format=docx', token)).status, 400)
})

test('a styled deck\'s pictures show its captions, so its slides carry no second copy; the PowerPoint file is free and adds no mark', async () => {
  const render = async (svg) => {
    const { width, height } = /width="(?<width>[\d.]+)" height="(?<height>[\d.]+)"/.exec(svg).groups
    return { png: await sharp({ create: { width: Math.round(+width), height: Math.round(+height), channels: 3, background: '#fff' } }).jpeg().toBuffer(), width: +width, height: +height }
  }
  const made = await exportDeckFile(slateViewModel(slateRow()), [{ box: null, fill: 0.86, hide: [], caption: 'Big idea', speakerNotes: 'Pause here.' }], { format: 'pptx', captionAsText: false, name: 'X', render })
  const parts = unzip(made.bytes)
  assert.doesNotMatch(parts.get('ppt/slides/slide1.xml'), /<a:t>/)
  assert.match(parts.get('ppt/notesSlides/notesSlide1.xml'), /Pause here\./)
  await assert.rejects(exportDeckFile(slateViewModel(slateRow()), [{ box: null }], { format: 'key', render }), (e) => e.status === 400)
  // The server's file is built in a worker thread (pptx-worker.mjs), given what is left of the budget.
  const asked = []
  const buildPptx = async (pictures, opts) => {
    asked.push(opts.timeoutMs)
    return picturesToPptx(pictures, opts)
  }
  let clock = 1000
  const viaBuilder = await exportDeckFile(slateViewModel(slateRow()), [{ box: null, fill: 0.86, hide: [], speakerNotes: 'Pause here.' }], { format: 'pptx', name: 'X', render, buildPptx, now: () => clock, deadline: 1000 + 30000 })
  assert.deepEqual(asked, [20000])
  assert.match(unzip(viaBuilder.bytes).get('ppt/notesSlides/notesSlide1.xml'), /Pause here\./)
  clock = 1000 + 29000
  await exportDeckFile(slateViewModel(slateRow()), [{ box: null, fill: 0.86, hide: [] }], { format: 'pptx', name: 'X', render, buildPptx, now: () => clock, deadline: 1000 + 30000 })
  assert.deepEqual(asked, [20000, 1000])
  await assert.rejects(exportDeckFile(slateViewModel(slateRow()), [{ box: null, fill: 0.86, hide: [] }], { format: 'pptx', name: 'X', render, buildPptx: () => Promise.reject(new PptxWorkerError('timeout', 'slow')) }),
    (e) => e.status === 503 && e.code === 'too_slow')
  for (const path of ['imports/api/common/export-pptx.mjs', 'imports/api/common/speaker-notes.mjs', 'imports/ui/components/presentations/SpeakerNotes.jsx']) {
    const source = app(path).replace(/\/\/.*$/gm, '')
    assert.doesNotMatch(source, /isPro|proPlan|entitle|meter|credits?\b|upgrade|MadeWith|made with/i, path)
  }
})

test('contract: set_speaker_notes is a write with idempotency, a POST route, a typed tool, tool-only; export_presentation takes pptx', () => {
  const registry = world.registry
  const contract = JSON.stringify(buildContract(registry))
  const manifest = buildClientManifest(registry)
  const tools = renderExecTool(manifest)
  const action = registry.get('presentations.notes.set')
  assert.equal(action.kind, 'write')
  assert.equal(action.idempotency, 'optional')
  assert.equal(action.toolset, 'presenting')
  assert.ok(TOOL_ONLY_TOOLSETS.includes('presenting'))
  assert.deepEqual(action.mounts.http, { method: 'POST', path: '/slates/{shareId}/presentation/notes', operationId: 'setSpeakerNotes' })
  assert.ok(contract.includes('/slates/{shareId}/presentation/notes'))
  // only what the page alone sends is left out, and nothing served has it
  assert.deepEqual([action.input, action.pageInput].map((one) => Object.keys(one.properties.notes.items.properties)), [['step', 'text'], ['step', 'text', 'was', 'sid']])
  const method = manifest.methods.find((one) => one.name === 'presentations.notes.set')
  for (const [where, served] of Object.entries({
    contract: buildContract(registry).actions.find((one) => one.id === 'presentations.notes.set'),
    openapi: buildOpenApi(registry).paths['/slates/{shareId}/presentation/notes'] ?? buildOpenApi(registry).paths['/api/v1/slates/{shareId}/presentation/notes'],
    client: method, tool: tools.typed.find((tool) => tool.name === 'set_speaker_notes'),
  })) {
    assert.match(JSON.stringify(served), /What the presenter says on that step/, where)
    assert.doesNotMatch(JSON.stringify(served), /"was"|\bwas\??:|"sid"|\bsid\??:|pageInput/, where)
  }
  assert.ok(tools.typed.some((tool) => tool.name === 'set_speaker_notes' && tool.method === 'presentations.notes.set'))
  assert.doesNotMatch(tools.exec.description, /presentations\.notes\.set\(/)
  assert.deepEqual(registry.get('exports.presentation').input.properties.format.enum, ['pdf', 'pptx'])
  const bound = checkBinding(createAppRegistry(), (schema) => resolveRef(schema, createAppRegistry().components ?? {})).map((a) => a.id)
  assert.ok(bound.includes('presentations.notes.set'))
  for (const one of boundActions(createAppRegistry()).filter((a) => a.kind === 'write'))
    assert.ok(['optional', 'required'].includes(one.idempotency), `${one.id} declares idempotency`)
})

// ─── People ────────────────────────────────────────────────────────────

test('presenter view: the step\'s notes once the saved deck plays, what comes next, and the clock', () => {
  const row = { _id: 'p1', viewpoints: steps }
  const base = { row, viewpoints: steps, presentationId: 'p1', loaded: true }
  assert.deepEqual(presenterView({ ...base, currentView: 1 }), { editable: true, heading: 'Step 1 of 3: Plan', next: 'Ship', message: '' })
  // counted as the player's counter counts (presentationSteps.mjs stepOf: "1 / 3"), with the opening named as everywhere
  assert.equal(presenterView({ ...base, currentView: 0 }).heading, 'The opening: Overview')
  assert.equal(presenterView({ ...base, currentView: 3 }).heading, 'Step 3 of 3: Close')
  // (a deck without its opening overview, counted as the bar counts it: from the whole slate; on the live stage from its first step)
  const cut = { ...base, row: { ...row, viewpoints: steps.slice(1) }, viewpoints: steps.slice(1), currentView: 1 }
  assert.equal(presenterView(cut).heading, 'Step 2 of 3: Ship')
  assert.equal(presenterView({ ...cut, live: true }).heading, 'Step 1 of 2: Ship')
  assert.equal(presenterView({ ...base, currentView: 3 }).next, 'The end of the presentation.')
  assert.equal(presenterView({ ...base, currentView: -1 }).editable, false)
  assert.match(presenterView({ ...base, currentView: -1 }).message, /Press Next to start/)
  assert.match(presenterView({ ...base, presentationId: null, currentView: 0 }).message, /kept with a saved presentation/)
  assert.match(presenterView({ ...base, viewpoints: steps.slice(1), currentView: 0 }).message, /still being planned/)
  assert.match(presenterView({ ...base, loaded: false, currentView: 0 }).message, /Loading/)
  assert.equal(presenterClock(0), '0:00')
  assert.equal(presenterClock(65_400), '1:05')
  assert.equal(presenterClock(3_725_000), '1:02:05')
})

test('people: Export downloads the presentation as PowerPoint; Present has Speaker notes for the deck\'s author only', () => {
  const panel = app('imports/ui/components/slate/SlateExport.jsx')
  // Restated (2026-12-01): the PowerPoint card (ExportCards.jsx) downloads when the slate has a presentation.
  assert.match(panel, /onPptx=\{downloadPptx\}/)
  // Restated (2026-12-21): the PowerPoint row's Download has the presentation's slides in its menu only with a
  // presentation (beside Editable notes); without one it makes the editable notes, the one file there is.
  const cards = app('imports/ui/components/slate/ExportCards.jsx')
  assert.match(cards, /\{hasDeck\n\s+\? <MenuButton[^\n]*'data-export-pptx': ''/)
  assert.match(cards, /\{ key: 'slides', \.\.\.PPTX_ITEMS\.slides, run: onPptx, attrs: \{ 'data-export-deck-pptx': '' \} \}/)
  assert.match(cards, /: download\('PowerPoint', \{ 'data-export-pptx': '' \}, onEditablePptx\)\}/)
  assert.match(panel, /saveFile\(made\.bytes, fileName\('pptx', 'presentation'\), PPTX_MIME\)/)
  assert.match(panel, /noteDownload\(slate\?\.shareId, 'pptx'\)/)
  const pdf = app('imports/ui/components/slate/slatePdf.js')
  assert.match(pdf, /export async function deckPptxBytes/)
  assert.match(pdf, /speakerNotes: said\[i\] \|\| ''/)
  const present = app('imports/ui/components/PresentSlate.jsx')
  assert.match(present, /\{authoring && notesOpen && \(\n\s+<SpeakerNotes/)
  assert.equal(present.match(/\{notesButton\}/g).length, 1) // (one bar, with a style and without)
  const view = app('imports/ui/components/presentations/SpeakerNotes.jsx')
  // (with the words the box read: the same step changed meanwhile in another tab is refused, scripts/two-tabs.test.mjs and
  // scripts/speaker-notes-box.test.mjs; to the presentation the words were typed for, id)
  assert.match(view, /Meteor\.callAsync\('presentations\.notes\.set', \{ shareId, presentationId: id, notes: \[\{ step, \.\.\.idField\(viewpoints\[shown\]\), text, was \}\] \}\)/)
  assert.match(view, /onBlur=\{save\}/)
  assert.match(app('server/actions/audit.mjs'), /enum: \['png', 'svg', 'pdf', 'pptx', 'drawio', 'excalidraw', 'mermaid', 'mp4'\]/)
})
