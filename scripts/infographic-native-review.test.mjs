// The review of native infographic slates (2026-12-07, before they ship): each defect it found, held fixed.
//   1. changing one fact changes only that fact's number, printed whole, in the notes that show it (never "800-61" for
//      a "6", "2004" for a "4", a step badge, a source line or the credit), and a fact whose number was edited as words
//      keeps its source in the list;
//   2. connectors between process steps and timeline events paint over their section card (the engine's lines sit
//      over the run of holder notes at the back);
//   3. a linked citation or credit leaves the engine's link badge its room;
//   4. an infographic's page is held still until it is selected (a drag on empty paper pans);
//   5. Open a copy takes the version the item page shows (its pin);
//   6. the one hide switch hides infographic slates by their format, so converting an item never un-hides it;
//   7. on a phone the item page scrolls past the live slate;
//   + a library version keeps no link to its author's canvas; versions, drafts and old packages of kind infographic
//     become native slates; the theme's glows come along when an infographic is placed on a slate already in use.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { seededLibraryInfographics } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { infographicShowcaseContent } from '../web/app/server/library/infographic-showcase.mjs'
import { citesOf, displayPattern, provenanceRecord, replaceDisplay, showsDisplay } from '../web/app/imports/api/common/infographics/model.mjs'
import { factEdit } from '../web/app/server/actions/infographics/facts.mjs'
import { BASE_SUPPORT, FULL_SUPPORT, compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { linkRoom } from '../web/app/imports/api/common/infographics/components/chrome.mjs'
import { isPageNote, pageNoteHold } from '../web/app/imports/ui/components/infographics/factsModel.mjs'
import { liveSlateTakesTouches } from '../web/app/imports/ui/components/library/librarySlateModel.mjs'
import { infographicsPath, listInput, readGalleryQuery } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { snapshotSlate } from '../web/app/server/library/snapshot.mjs'
import { migrateInfographicSlates, nativeLibraryContent } from '../web/app/server/migrations/infographic-native.mjs'
import { PACKAGE_FORMAT, PACKAGE_VERSION, canonicalDigest, verifyPackage } from '../web/app/server/library/package.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { BILL, REMOTE_WORK } from './infographic-compile-fixtures.mjs'

const ORIGIN = 'https://app.slatebox.test'
const builtIns = () => seededLibraryInfographics('production').map((entry) => ({ entry, made: infographicShowcaseContent(entry, applyPlanToJSON, { origin: ORIGIN }) }))
const NOT_FACT_ROLES = new Set(['source', 'footer', 'badge', 'chart-mark', 'title'])

test('1: a fact\'s number is found only whole: never inside a longer number, a version or a year', () => {
  assert.ok(showsDisplay('6 functions', '6'))
  assert.ok(showsDisplay('Up 62% this year', '62%'))
  assert.ok(!showsDisplay('NIST SP 800-61 Rev. 2', '6'))
  assert.ok(!showsDisplay('Since 2004', '4'))
  assert.ok(!showsDisplay('Version 4.5', '4'))
  assert.ok(!showsDisplay('v2 of the guide', '2'))
  assert.ok(!showsDisplay('1,200 people', '200'))
  assert.equal(replaceDisplay('6 functions, SP 800-61 (6 of them)', '6', '7'), '7 functions, SP 800-61 (7 of them)')
  assert.equal(displayPattern(''), null)
})

test('1: on every built-in, changing a fact rewrites only that number in the notes that show it, nowhere else', () => {
  for (const { entry, made } of builtIns()) {
    const slate = made.slate
    const byId = new Map(slate.nodes.map((n) => [n.options.id, n.options]))
    for (const fact of citesOf(slate)) {
      for (const id of fact.noteIds) {
        const o = byId.get(id)
        assert.ok(!NOT_FACT_ROLES.has(o.sbRole), `${entry.slug} ${fact.id}: ${id} (${o.sbRole}) is not a note that prints a value`)
        assert.ok(!['cite', 'sources', 'credit', 'number', 'badge', 'mark'].includes(o.sbPart?.slot), `${entry.slug} ${fact.id}: ${id} slot ${o.sbPart?.slot}`)
      }
      const edit = factEdit(slate, fact.id, { display: 'Z9' })
      for (const op of edit.operations.filter((op) => op.kind === 'update_nodes' && op.changes.text !== undefined)) {
        const [id] = op.target.ids
        const before = byId.get(id).text
        assert.ok(fact.noteIds.includes(id), `${entry.slug} ${fact.id}: changed ${id}, which does not show it`)
        assert.equal(op.changes.text.replace(/Z9/g, fact.display), before, `${entry.slug} ${fact.id}: ${id} changed more than the number`)
        assert.ok(showsDisplay(before, fact.display), `${entry.slug} ${fact.id}: ${id} shows ${fact.display} only inside other words`)
      }
    }
  }
})

test('1: the NIST incident response built-in: a new count of functions or phases touches no SP number, year or step badge', () => {
  const nist = builtIns().find(({ entry }) => entry.slug === 'incident-response-life-cycle-nist')
  assert.ok(nist, 'the NIST built-in is seeded')
  const { slate } = nist.made
  for (const fact of citesOf(slate)) {
    const edit = factEdit(slate, fact.id, { display: String(fact.display) === '7' ? '8' : '7' })
    const texts = edit.operations.filter((op) => op.changes?.text !== undefined).map((op) => op.changes.text)
    for (const text of texts) {
      assert.doesNotMatch(text, /800-7\d|800-8\d|SP 8\d\d-|20\d\d(?<!2004)\b.*Rev/, `${fact.id}: ${text}`)
      assert.ok(!/\b2005\b/.test(text) || /\b2005\b/.test(slate.nodes.map((n) => n.options.text).join(' ')), `${fact.id}: a year changed`)
    }
  }
})

test('1: a fact whose number was edited as words keeps its source in the list (with no notes)', () => {
  const { slate } = builtIns()[0].made
  const [fact] = citesOf(slate).filter((f) => f.noteIds.length)
  // an ordinary text edit (edit_slate) changes the words, never the note's cite (where the engine keeps one)
  const edited = { ...slate, nodes: slate.nodes.map((n) => (fact.noteIds.includes(n.options.id) ? { ...n, options: { ...n.options, text: String(n.options.text).split(fact.display).join('a lot') } } : n)) }
  const hasCite = edited.nodes.some((n) => n.options.cite)
  const again = citesOf(edited).find((f) => f.id === fact.id)
  assert.ok(again, 'still listed')
  // with cite on the notes the note still names it; without, it is listed with no notes rather than dropped
  assert.deepEqual(again.noteIds, hasCite ? fact.noteIds : [])
  assert.deepEqual(again.source, fact.source)
})

/** Whether a note's box wholly holds another's, larger (the engine's frameLayer.ts holdsBox). */
const holds = (a, b) => a !== b && a.width * a.height > b.width * b.height && a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height

for (const support of [BASE_SUPPORT, FULL_SUPPORT]) {
  test(`2: the cards holding joined steps are in the run of holder notes the engine paints its lines over (${support === FULL_SUPPORT ? 'full' : 'base'} engine)`, () => {
    for (const layout of ['stack', 'bands', 'grid']) {
      const c = compile(BILL, { styleId: 'editorial', layout, frame: 'portrait', engine: support, background: true })
      const adds = c.operations.filter((op) => op.kind === 'add_nodes').map((op) => ({ id: op.ids[0], x: op.x, y: op.y, width: op.width, height: op.height }))
      const joinedIds = new Set(c.operations.filter((op) => op.kind === 'connect_nodes').flatMap((op) => [op.from.ids[0], op.to.ids[0]]))
      assert.ok(joinedIds.size > 0, `${layout}: steps are joined`)
      // the frames run: the notes from the back up to the first that holds nothing after it (lineLayer.ts)
      let run = 0
      while (run < adds.length && adds.slice(run + 1).some((later) => holds(adds[run], later))) run += 1
      for (const id of joinedIds) {
        const step = adds.find((n) => n.id === id)
        const holders = adds.filter((n) => holds(n, step) && !/-frame$|--glow-/.test(n.id))
        for (const holder of holders) assert.ok(adds.indexOf(holder) < run, `${layout}: ${holder.id} holds ${id} but paints over the lines`)
      }
    }
  })
}

test('3: a linked citation and the credit leave the link badge its room; no two footer notes overlap', () => {
  assert.equal(linkRoom(60), 32)
  assert.equal(linkRoom(120), 60, 'past the engine\'s 140: room on both sides')
  assert.equal(linkRoom(60, { always: true }), 80, 'the credit is widened to where the engine gives room')
  for (const { entry, made } of builtIns()) {
    const footer = made.slate.nodes.map((n) => n.options).filter((o) => o.sbPart?.section === 'footer' && o.text)
    for (let i = 0; i < footer.length; i += 1) {
      for (let j = i + 1; j < footer.length; j += 1) {
        // their words: each text note is padded 7 on every side (compile.mjs inner), and a linked one's badge room is blank
        const words = (o) => ({ x: o.xPos + 7, y: o.yPos + 7, w: o.width - 14, h: o.height - 14 })
        const [a, b] = [words(footer[i]), words(footer[j])]
        const apart = a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1
        assert.ok(apart, `${entry.slug}: ${footer[i].id} and ${footer[j].id} overlap`)
      }
    }
    for (const o of footer.filter((o) => o.link)) assert.ok(o.width >= 140 || o.width >= 32 + 14, `${entry.slug}: ${o.id} has no room for its badge`)
  }
})

test('4: an infographic\'s page (backdrop and glows) is held still until it is selected; nothing else is', () => {
  const selected = []
  const slate = { getSelectedNodes: () => selected }
  const page = { options: { id: 'ig-1-frame', sbRole: 'background', sbPart: { section: 'page', slot: 'backdrop', index: 0 } }, slate }
  const glow = { options: { id: 'ig-1-frame--glow-0', sbRole: 'background', sbPart: { section: 'page', slot: 'glow', index: 0 } }, slate }
  const backdrop = { options: { id: 'x', sbRole: 'backdrop' }, slate }
  const stat = { options: { id: 'ig-1-model--value-0', sbRole: 'stat', sbPart: { section: 'model', slot: 'value' } }, slate }
  assert.ok([page, glow, backdrop].every((n) => isPageNote(n.options)))
  assert.ok(!isPageNote(stat.options))
  assert.deepEqual(pageNoteHold(page), { canMove: false })
  assert.equal(pageNoteHold(stat), null)
  selected.push(page)
  assert.equal(pageNoteHold(page), null, 'selected, it moves like any note (nothing is locked)')
  // the compile stores no lock on it either
  const c = compile(REMOTE_WORK, { styleId: 'editorial', layout: 'grid', frame: 'portrait', engine: FULL_SUPPORT })
  assert.ok(c.operations.filter((op) => op.kind === 'add_nodes').every((op) => !op.style.locked))
})

test('7: on a touch screen the item page scrolls past the live slate; its full view and a mouse pan it', () => {
  assert.equal(liveSlateTakesTouches({ fill: false, coarse: true }), false)
  assert.equal(liveSlateTakesTouches({ fill: true, coarse: true }), true)
  assert.equal(liveSlateTakesTouches({ fill: false, coarse: false }), true)
})

test('/infographics?q=okr stays inside infographic slates (the format filter goes to library.list)', () => {
  assert.deepEqual(listInput(readGalleryQuery(infographicsPath('q=okr').split('?')[1])), { format: 'infographic', q: 'okr', sort: 'new', limit: 24 })
})

test('glows: placed on a slate already in use, the theme\'s glows come as unlocked page notes; on a new slate, on its background', () => {
  const theme = 'editorial'
  const onNew = compile(REMOTE_WORK, { styleId: theme, layout: 'grid', frame: 'portrait', engine: FULL_SUPPORT, background: true })
  const beside = compile(REMOTE_WORK, { styleId: theme, layout: 'grid', frame: 'portrait', engine: FULL_SUPPORT, background: false })
  const glowsOf = (c) => c.operations.filter((op) => op.kind === 'add_nodes' && /--glow-\d+$/.test(op.ids[0]))
  const hasGlows = (onNew.operations.find((op) => op.kind === 'update_slate')?.changes?.background?.glows || []).length > 0
  assert.equal(glowsOf(onNew).length, 0)
  if (hasGlows) {
    assert.ok(glowsOf(beside).length > 0, 'the glows are notes beside a slate in use')
    for (const op of glowsOf(beside)) {
      assert.ok(!op.style.locked)
      assert.equal(op.style.part.slot, 'glow')
    }
  }
})

test('a library version keeps no link to its author\'s canvas; a built-in\'s link to its library page stays', () => {
  const row = { _id: 's1', shareId: 'secret123', userId: 'u', options: { name: 'x' }, nodes: [
    { options: { id: 'ig-1-footer--credit-0', text: 'Made as a slate in Slatebox', sbPart: { section: 'footer', slot: 'credit', index: 0 }, link: { show: true, type: 'url', data: 'https://app.slatebox.com/canvas/secret123' } } },
    { options: { id: 'mine', text: 'see my board', link: { show: true, type: 'url', data: 'https://app.slatebox.com/canvas/secret123?x=1' } } },
    { options: { id: 'lib', text: 'Made as a slate in Slatebox', sbPart: { section: 'footer', slot: 'credit', index: 0 }, link: { show: true, type: 'url', data: 'https://app.slatebox.com/library/how-mcp-works' } } },
    { options: { id: 'other', text: 'a public site', link: { show: true, type: 'url', data: 'https://example.org/canvas/abc' } } },
  ] }
  const snap = snapshotSlate(row)
  const linkOf = (id) => snap.nodes.find((n) => n.options.id === id).options.link
  assert.equal(linkOf('ig-1-footer--credit-0'), undefined)
  assert.equal(linkOf('mine'), undefined)
  assert.equal(linkOf('lib').data, 'https://app.slatebox.com/library/how-mcp-works')
  assert.equal(linkOf('other').data, 'https://example.org/canvas/abc')
  assert.ok(!JSON.stringify(snap).includes('secret123'))
})

/** A v1 infographic slate, as stored before native slates. */
function legacySlate() {
  const compiled = compile(BILL, { styleId: 'editorial', layout: 'stack', frame: 'portrait', seed: 1, engine: BASE_SUPPORT })
  let slate = { options: { name: 'How a bill becomes law' }, nodes: [] }
  for (const plan of compiled.plans) slate = applyPlanToJSON(slate, { ...plan, operations: plan.operations.filter((op) => op.kind !== 'connect_nodes' && op.kind !== 'update_slate') }, { requireMatches: false }).slate
  const frameId = compiled.placed.frame.noteId
  slate.nodes = slate.nodes.map((n) => (n.options.id === frameId ? { ...n, options: { ...n.options, isLocked: true } } : n))
  slate.options.infographic = { v: 1, content: BILL, styleId: 'editorial', layout: 'stack', seed: 1, frame: { preset: 'portrait', box: { x: 0, y: 0, w: 1080, h: 1350 }, noteId: frameId }, sections: compiled.placed.sections }
  return slate
}

test('library versions, drafts and old packages of kind infographic become native slates', async () => {
  const content = { kind: 'infographic', slate: legacySlate(), sources: [] }
  const made = nativeLibraryContent(content)
  assert.equal(made.kind, 'slate')
  assert.equal(made.slate.options.infographic.v, 2)
  assert.ok(made.slate.nodes.every((n) => !n.options.isLocked))
  assert.equal(nativeLibraryContent(made), null, 'once is enough')
  // the boot migration rewrites the stored versions and drafts (with their content hash)
  const items = libraryCollection([{ _id: 'i1', kind: 'infographic', synonyms: [] }, { _id: 'i2', kind: 'slate', draft: structuredClone(content) }])
  const versions = libraryCollection([{ _id: 'i1:1', itemId: 'i1', n: 1, content: structuredClone(content), contentHash: 'old' }, { _id: 'x:1', itemId: 'x', n: 1, content: { kind: 'slate', slate: { options: {}, nodes: [] } }, contentHash: 'keep' }])
  const slates = libraryCollection([])
  const report = await migrateInfographicSlates({ slates, items, versions, contentHashOf: () => 'new', log: { info() {}, error() {} } })
  assert.deepEqual(report.versions, ['i1:1'])
  const v = await versions.findOne({ _id: 'i1:1' })
  assert.deepEqual([v.content.kind, v.content.slate.options.infographic.v, v.contentHash], ['slate', 2, 'new'])
  assert.equal((await versions.findOne({ _id: 'x:1' })).contentHash, 'keep')
  assert.equal((await items.findOne({ _id: 'i2' })).draft.kind, 'slate')
  assert.deepEqual([(await items.findOne({ _id: 'i1' })).kind, (await items.findOne({ _id: 'i1' })).format], ['slate', 'infographic'])
  assert.equal((await migrateInfographicSlates({ slates, items, versions, log: { info() {}, error() {} } })).versions.length, 0, 'idempotent')
  // a package downloaded before (kind infographic) still comes in, as a slate in the infographic format
  const pkg = {
    format: PACKAGE_FORMAT, version: PACKAGE_VERSION,
    item: { kind: 'infographic', title: 'How a bill becomes law', summary: 'Civics', synonyms: ['civics'], version: 1 },
    source: { origin: 'https://old.example', itemId: 'i9', version: 1, url: 'https://old.example/library/bill' },
    license: { id: 'CC-BY-4.0', name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    attribution: { author: 'Ada', chain: [], credits: [] },
    content: structuredClone(content), assets: {},
  }
  pkg.digest = canonicalDigest(pkg)
  const { pkg: taken } = await verifyPackage(JSON.parse(JSON.stringify(pkg)))
  assert.deepEqual([taken.item.kind, taken.item.format, taken.content.kind, taken.content.slate.options.infographic.v], ['slate', 'infographic', 'slate', 2])
  assert.ok(taken.item.synonyms.includes('infographic'))
  const tampered = { ...JSON.parse(JSON.stringify(pkg)), item: { ...pkg.item, title: 'Changed' } }
  await assert.rejects(verifyPackage(tampered), { status: 422 })
})

test('provenance from a v1 record still reads (the fixtures above make one)', () => {
  assert.equal(provenanceRecord({ content: REMOTE_WORK, look: { styleId: 'editorial' } }).v, 2)
})
