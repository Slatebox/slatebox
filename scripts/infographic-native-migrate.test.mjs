// infographic-native (M3, docs/infographics-contract.md §12): a slate made as an infographic before native slates (v1:
// a locked page, locked glows, a live write-back) becomes an ordinary slate: the page unlocked as the backdrop, the
// glows on the slate background, every fact-bearing note citing its fact, the credit linked to the slate, the record
// v2 provenance, the slate stamped. Idempotent; never moves or restyles a person's note; adds no connector.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { MIGRATED_KEY, RECORD_VERSION } from '../web/app/imports/api/common/infographics/contract.mjs'
import { readLegacyRecord, readRecord } from '../web/app/imports/api/common/infographics/model.mjs'
import { migrateInfographicSlates, nativeSlate } from '../web/app/server/migrations/infographic-native.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { memoryMongo } from './memory-mongo.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { BILL } from './infographic-compile-fixtures.mjs'

const ORIGIN = 'https://app.slatebox.test'

/** A slate as infographics.create stored one before native slates (v1). */
function legacySlate() {
  const compiled = compile(BILL, { styleId: 'editorial', layout: 'stack', frame: 'portrait', seed: 1 })
  let slate = { options: { name: 'How a bill becomes law' }, nodes: [] }
  // the v1 slate had no connectors: drop them, as an old copy holds none
  for (const plan of compiled.plans) slate = applyPlanToJSON(slate, { ...plan, operations: plan.operations.filter((op) => op.kind !== 'connect_nodes' && op.kind !== 'update_slate') }, { requireMatches: false }).slate
  const frameId = compiled.placed.frame.noteId
  slate.nodes = slate.nodes.map((n) => (n.options.id === frameId ? { ...n, options: { ...n.options, isLocked: true, sbRole: 'frame', sbPart: { section: 'frame', slot: 'frame', index: 0 } } } : n))
  // a glow note, locked, as v1 drew them
  slate.nodes.push({ options: { id: `${frameId}--glow-0`, xPos: 0, yPos: 0, width: 1080, height: 1350, isLocked: true, sbRole: 'background', text: '' }, relationships: { associations: [] } })
  // the person's own note, and one of the infographic's they moved and restyled by hand
  slate.nodes.push({ options: { id: 'mine', text: 'my own note', xPos: 2000, yPos: 40, width: 200, height: 100, backgroundColor: '#ff0066' }, relationships: { associations: [] } })
  const moved = slate.nodes.find((n) => /--label-0$/.test(n.options.id))
  moved.options = { ...moved.options, xPos: 1500, yPos: 1600, backgroundColor: '#00ff99' }
  slate.options.infographic = {
    v: 1, content: BILL, styleId: 'editorial', layout: 'stack', seed: 1,
    frame: { preset: 'portrait', box: { x: 0, y: 0, w: 1080, h: 1350 }, noteId: frameId },
    sections: compiled.placed.sections,
  }
  return { _id: 'slate-1', shareId: 'oldcopy', ...slate }
}

test('a v1 infographic slate becomes native: unlocked backdrop, glows off the notes, facts cited, credit linked, v2 provenance, stamped', () => {
  const before = legacySlate()
  assert.ok(readLegacyRecord(before))
  const { slate, hash } = nativeSlate(before, { origin: ORIGIN })
  // the page is an ordinary unlocked backdrop; the glow notes are gone
  const frameId = before.options.infographic.frame.noteId
  const page = slate.nodes.find((n) => n.options.id === frameId).options
  assert.equal(page.isLocked, undefined)
  assert.deepEqual(page.sbPart, { section: 'page', slot: 'backdrop', index: 0 })
  assert.equal(slate.nodes.some((n) => /--glow-\d+$/.test(n.options.id)), false)
  assert.equal(slate.nodes.some((n) => n.options.isLocked === true), false, 'no locked note is left')
  // every note that shows a fact cites it, with its source
  const days = slate.nodes.find((n) => String(n.options.text || '').includes('10 days'))
  assert.ok(days?.options.cite, 'the note that shows 10 days cites it')
  assert.equal(days.options.cite.facts[0].id, 'f-days')
  assert.equal(days.options.cite.facts[0].source.kind, 'url')
  // the credit links to the slate's own canvas
  const credit = slate.nodes.find((n) => /--credit-0$/.test(n.options.id))
  assert.deepEqual(credit.options.link, { show: true, type: 'url', data: `${ORIGIN}/canvas/oldcopy` })
  // the record is v2 provenance, stamped
  const record = readRecord(slate)
  assert.equal(record.v, RECORD_VERSION)
  assert.deepEqual(record.provenance.content, BILL)
  assert.equal(slate.options[MIGRATED_KEY], hash)
  assert.equal(hash, record.provenance.contentHash)
})

test('the migration never moves or restyles a person\'s note, and never adds a connector', () => {
  const before = legacySlate()
  const { slate } = nativeSlate(before, { origin: ORIGIN })
  const mine = (s) => s.nodes.find((n) => n.options.id === 'mine')
  assert.deepEqual(mine(slate), mine(before))
  const moved = (s) => s.nodes.find((n) => /--label-0$/.test(n.options.id)).options
  for (const key of ['xPos', 'yPos', 'width', 'height', 'backgroundColor', 'text']) assert.equal(moved(slate)[key], moved(before)[key], key)
  const lines = (s) => s.nodes.reduce((n, node) => n + (node.relationships?.associations?.length || 0), 0)
  assert.equal(lines(slate), lines(before))
  // every note that was there and is not a glow is still there, where it was
  for (const node of before.nodes) {
    if (/--glow-\d+$/.test(node.options.id)) continue
    const after = slate.nodes.find((n) => n.options.id === node.options.id)
    assert.ok(after, node.options.id)
    assert.deepEqual([after.options.xPos, after.options.yPos, after.options.width, after.options.height], [node.options.xPos, node.options.yPos, node.options.width, node.options.height], node.options.id)
  }
})

test('the migration is idempotent: a stamped or native slate is skipped; library infographics become slates in the infographic format', async () => {
  const once = nativeSlate(legacySlate(), { origin: ORIGIN }).slate
  assert.equal(nativeSlate(once, { origin: ORIGIN }), null, 'a native slate holds no v1 record')
  assert.equal(nativeSlate({ options: {}, nodes: [] }), null)
  const slates = libraryCollection([legacySlate(), { _id: 'plain', shareId: 'plain', options: { name: 'x' }, nodes: [] }])
  const items = libraryCollection([{ _id: 'builtin-infographic-x', kind: 'infographic', synonyms: ['poster'] }, { _id: 's', kind: 'slate' }])
  const first = await migrateInfographicSlates({ slates, items, origin: ORIGIN, log: {} })
  assert.deepEqual([first.slates, first.items], [['slate-1'], ['builtin-infographic-x']])
  const item = await items.findOne({ _id: 'builtin-infographic-x' })
  assert.deepEqual([item.kind, item.format, item.synonyms], ['slate', 'infographic', ['poster', 'infographic']])
  const stored = await slates.findOne({ _id: 'slate-1' })
  assert.equal(stored.options.infographic.v, 2)
  const second = await migrateInfographicSlates({ slates, items, origin: ORIGIN, log: {} })
  assert.deepEqual([second.slates, second.items], [[], []], 'nothing again')
  assert.deepEqual(await slates.findOne({ _id: 'slate-1' }), stored)
})

// TEST v2.15.0 (c21-t21): the one v1 infographic slate there failed the boot migration on every pod, "Updating the path
// 'options.searchText' would create a conflict at 'options'": the migration set options whole while the save core
// writes options.searchText beside the notes. Through the real save core (as the boot runs it), over a collection that
// refuses conflicting paths as MongoDB does, a self-hosted install's old slate migrates: once, its own options kept.
test('a v1 slate as a self-hosted install stored it migrates through the save core (no options/options.searchText conflict)', async () => {
  const slates = memoryMongo()
  const events = memoryMongo()
  const saveCore = createSlateSaveCore({ slates, events, now: () => 1000 })
  const v1 = legacySlate()
  await slates.insertOne({ ...v1, userId: 'owner', revision: 7, options: { ...v1.options, id: 'slate-1', isPrivate: true, searchName: 'How how a', searchText: 'old words' } })
  const errors = []
  const report = await migrateInfographicSlates({ slates, saveCore, origin: ORIGIN, log: { error: (m) => errors.push(m) } })
  assert.deepEqual(errors, [])
  assert.deepEqual([report.slates, report.skipped], [['slate-1'], []])
  const stored = await slates.findOne({ _id: 'slate-1' })
  assert.equal(stored.revision, 8, 'one save')
  assert.equal(stored.options.infographic.v, RECORD_VERSION)
  assert.ok(stored.options[MIGRATED_KEY])
  assert.equal(readLegacyRecord(stored), null)
  // the slate's own options kept, its search words written from its notes
  assert.deepEqual([stored.options.name, stored.options.id, stored.options.isPrivate, stored.options.searchName], ['How a bill becomes law', 'slate-1', true, 'How how a'])
  assert.notEqual(stored.options.searchText, 'old words')
  // the glows went on the slate background
  assert.ok(stored.options.containerStyle, 'the theme background')
  const again = await migrateInfographicSlates({ slates, saveCore, origin: ORIGIN, log: { error: (m) => errors.push(m) } })
  assert.deepEqual([again.slates, errors], [[], []], 'nothing again')
  assert.equal((await slates.findOne({ _id: 'slate-1' })).revision, 8)
})
