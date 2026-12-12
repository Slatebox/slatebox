// Exports a repository can publish (2026-12-06 dogfood, Slatebox/slatebox#86 and slateboxjs#17, Living
// architecture's Containers view kept as docs/architecture/c4/containers/slatebox.mmd):
//   a note's vendor icon (a picture note with no words, e.g. the Azure art on the Main app service) is
//   part of its note: never a node named by its raw id, never turning its note into a subgraph
//   a note with no words, no line and nothing in it is left out; "10 components ›" keeps its count, not the ›
//   the legend card's words are comment lines after the header (navigation left out) and the page's words
//   a service running the image the repository publishes (an app store manifest) is not another container
//   a hand export (Export panel, slates.exportMermaid, export_mermaid, draw.io, Excalidraw) knows no recipe rows:
//   the legend card carries the engine's legend role, so no export writes it as a node (B21, 2026-12-12)
// Built from the real Containers slate: this repository's frozen facts, through reconcile and the engine.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/mermaid-export-clean.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { imageRepo, rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { specViews, VIEW_ROLES } from '../enterprise/recipes/github-architecture/views.mjs'
import { specFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
import { noteId, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'
import { parseMermaid, slateToMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'
import { slateToDiagram } from '../web/app/imports/api/common/diagram-export/index.mjs'
import { captionLines } from '../enterprise/recipes/github-mermaid-sync/run.mjs'
import { captionOf, pageMermaid, renderPage } from '../enterprise/recipes/github-mermaid-sync/pages.mjs'

const AZURE = { name: 'App Service', vendor: 'azure', aspect: 1, photo: { url: '/sbimages/icons/azure/app-service.svg', width: 64, height: 64, alt: 'App Service' } }

function facts(extra = {}) {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  return { ...snap, facts: { ...snap.facts, ...extra } }
}

/** The Containers slate as Living architecture draws it (reconcile, then the engine's applier), the main app wearing the Azure art. */
function containersSlate({ current = { options: { name: 'Containers' }, nodes: [] }, owned = new Map() } = {}) {
  const snap = facts()
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  const spec = rulesSpec(model, { context: snap.context })
  const v = specViews(spec, { ref: 'main', folders: specFolders(spec), collections: model.evidence.meteor.collections }).find((x) => x.role === VIEW_ROLES.containers)
  const app = v.graph.nodes.find((n) => /^App server\n/.test(n.text))
  assert.ok(app, 'the main app is on the Containers view')
  const asRun = (items) => items.map((n) => ({ ...n, ...(n.key === app.key && { icon: AZURE }), link: n.link?.url || (n.link?.slate ? `https://app.test/canvas/${n.link.slate.role}` : undefined) }))
  let slate = current
  let plans = 0
  for (let k = 0; k < 20; k++) {
    const out = reconcileSlate({ desired: { ...v, graph: { ...v.graph, nodes: asRun(v.graph.nodes) }, notes: asRun(v.notes) }, current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-01T12:00:00Z') })
    if (!out.plans.length) break
    plans += out.plans.length
    slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
    for (const r of out.ownedUpdates) owned.set(r.noteId, r)
  }
  return { slate, owned, plans, app, card: noteId('ga', 'card:box'), appId: noteId('ga', `node:${app.key}`), iconId: noteId('ga', `icon:${app.key}`) }
}

const nodeLines = (text) => text.split('\n').filter((line) => /^\s+\w+[[({>]/.test(line) && !/^\s+subgraph /.test(line))

test('the real Containers slate: a vendor icon is its note\'s, no node is its raw id, no › drill marker', () => {
  const { slate, appId, iconId, card } = containersSlate()
  const icon = slate.nodes.find((n) => n.options.id === iconId)
  assert.ok(icon?.options.image, 'the Azure art is a picture note on the slate')
  // (the legend card is left out by the sync, from the recipe's rows: the test after this one)
  const bare = { ...slate, nodes: slate.nodes.filter((n) => n.options.id !== card) }
  for (const out of [slateToMermaid(slate, { canonical: true, exclude: [card] }), slateToMermaid(bare, { format: 'flowchart' })]) {
    const text = out.mermaid
    assert.ok(!text.includes(iconId), `the icon is not a node:\n${text}`)
    assert.doesNotMatch(text, new RegExp(`subgraph ${appId}`), 'the main app is a box, not a group of its icon')
    assert.match(text, new RegExp(`${appId}\\["App server<br>\\[Meteor on Node\\]<br>12 components"\\]`))
    assert.doesNotMatch(text, /›/)
    for (const line of nodeLines(text)) assert.ok(!/^\s+(\w+)\["\1"\]/.test(line), line)
    assert.match(text, /\[\("MongoDB<br>\[mongo\]<br>Collections"\)\]|\["MongoDB<br>\[mongo\]<br>Collections"\]/)
    assert.match(text, /\["Outside services<br>5 on System context"\]/)
    parseMermaid(text)
  }
})

test('a note with no words, no line and nothing in it is left out, and a frame of only such notes is a plain note', () => {
  const note = (id, text, extra = {}) => ({ options: { id, text, xPos: 0, yPos: 0, width: 120, height: 60, ...extra }, relationships: { associations: [] } })
  const frame = note('frame', 'Main app service', { xPos: 0, yPos: 0, width: 400, height: 300 })
  const slate = { options: { name: 'x' }, nodes: [
    frame, note('ga_rqmix2cuznig', '', { xPos: 20, yPos: 20, image: '/sbimages/icons/azure/x.svg', name: 'ga_rqmix2cuznig' }),
    note('a', 'API', { xPos: 600 }), note('b', '', { xPos: 900 }), note('lonely', '  ', { xPos: 1200 }),
  ] }
  slate.nodes[2].relationships.associations.push({ parentId: 'a', childId: 'b', id: 'a->b' })
  for (const out of [slateToMermaid(slate, { canonical: true }), slateToMermaid(slate)]) {
    assert.doesNotMatch(out.mermaid, /ga_rqmix2cuznig|lonely|subgraph/, out.mermaid)
    assert.match(out.mermaid, /Main app service/)
    assert.match(out.mermaid, /API/)
  }
  // a line still reaches a note with no words
  assert.match(slateToMermaid(slate, { canonical: true }).mermaid, /a --> b/)
})

test('the legend card: its words are comments after the header, without Up; the page says them in words', () => {
  const { slate, card } = containersSlate()
  const words = String(slate.nodes.find((n) => n.options.id === card).options.text)
  assert.match(words, /\nUp: System context: Slatebox ›$/, 'the card on the slate ends with its Up line')
  const comments = captionLines(slate, [card])
  assert.equal(comments[0], 'Containers: Slatebox')
  assert.ok(comments.some((c) => /^As of Slatebox\/slatebox @ [0-9a-f]{7}$/.test(c)), comments.join('\n'))
  assert.ok(comments.some((c) => /^Icons from Noun Project \(public domain\): /.test(c)))
  assert.ok(!comments.some((c) => /^Up: |›/.test(c)), 'no navigation')
  const out = slateToMermaid(slate, { canonical: true, exclude: [card], comments, shareId: 'abc', revision: 3 })
  const lines = out.mermaid.split('\n')
  assert.match(lines[0], /^%% slatebox:abc rev:3 hash:[0-9a-f]{16}$/)
  assert.deepEqual(lines.slice(1, 1 + comments.length), comments.map((c) => `%% ${c}`))
  assert.match(lines[1 + comments.length], /^flowchart LR$/)
  assert.doesNotMatch(out.mermaid, /^\s+\w+\[".*(As of|Icons from|Up: )/m, 'no caption node')
  // the comments are part of what the hash covers, and Mermaid reads past them
  assert.notEqual(out.hash, slateToMermaid(slate, { canonical: true, exclude: [card], shareId: 'abc', revision: 3 }).hash)
  assert.equal(parseMermaid(out.mermaid).type, 'flowchart')
  // the page: no comment in its diagram, the card's words (not its title) under it
  assert.doesNotMatch(pageMermaid(out.mermaid), /%%/)
  assert.deepEqual(captionOf(out.mermaid), comments.slice(1))
  const page = renderPage({ text: '# Slatebox: containers\n\n<!-- slatebox:diagram -->\n' }, out.mermaid)
  assert.match(page, /```\n\nAs of Slatebox\/slatebox @ [0-9a-f]{7}\.\n\n/)
  assert.match(page, /Icons from Noun Project \(public domain\): /)
  assert.doesNotMatch(page, /Up: System context|›/)
})

test('comment lines never become a directive or break a line', () => {
  const slate = { nodes: [{ options: { id: 'a', text: 'A', xPos: 0, yPos: 0, width: 100, height: 50 }, relationships: { associations: [] } }] }
  const out = slateToMermaid(slate, { canonical: true, comments: ['%%{init: {"theme":"dark"}}%%', 'two\nlines', '', 'ok'] })
  const lines = out.mermaid.split('\n')
  assert.deepEqual(lines.slice(1, 4), ['%% %{init: {"theme":"dark"}}%', '%% two lines', '%% ok'])
  assert.doesNotMatch(out.mermaid, /%%\{/)
})

test('a service running the image the repository publishes (an app store manifest) is its own program, not another container', () => {
  assert.equal(imageRepo('ghcr.io/slatebox/slatebox:2.9.1@sha256:f5fe'), 'slatebox/slatebox')
  assert.equal(imageRepo('Slatebox/Slatebox'), 'slatebox/slatebox')
  assert.equal(imageRepo('mongo:8.0.17'), 'mongo')
  assert.equal(imageRepo('localhost:5000/acme/api:1'), 'acme/api')
  assert.equal(imageRepo('${APP_IMAGE:?x}'), '')
  // the CasaOS and Umbrel manifests in self-host/one-click (as the extractor reads them)
  const casa = { services: [{ name: 'slatebox', kind: 'service', image: 'ghcr.io/slatebox/slatebox:2.9.1@sha256:f5feab3e', build: null, refs: [], ports: [7070], source: 'compose' }] }
  const umbrel = { services: [{ name: 'web', kind: 'service', image: 'ghcr.io/slatebox/slatebox:2.9.1@sha256:f5feab3e', build: null, refs: [], source: 'compose' }] }
  const snap = facts({ 'self-host/one-click/apps/casaos/docker-compose.yml': casa, 'self-host/one-click/apps/umbrel/slatebox/docker-compose.yml': umbrel })
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  assert.ok(model.evidence.services.some((s) => s.name === 'web' && /slatebox\/slatebox/.test(s.image)), 'the manifests are read')
  const spec = rulesSpec(model, { context: snap.context })
  const containers = spec.elements.filter((e) => e.kind === 'container')
  const names = containers.map((e) => e.name)
  assert.ok(!names.includes('Slatebox') && !names.includes('Web'), `no second app box: ${names.join(', ')}`)
  assert.equal(containers.filter((e) => e.tech === 'slatebox').length, 0)
  assert.ok(names.includes('App server'))
  // the same Containers view as without the manifests
  const plain = facts()
  const before = rulesSpec(buildModel({ repo: plain.repo, sha: plain.sha, facts: plain.facts, context: plain.context }), { context: plain.context })
  assert.deepEqual(names.sort(), before.elements.filter((e) => e.kind === 'container').map((e) => e.name).sort())
})

test('a hand export of the real Containers slate leaves the legend card out, with no recipe rows to say which note it is (B21)', () => {
  const { slate, card } = containersSlate()
  const cardNote = slate.nodes.find((n) => n.options.id === card)
  assert.equal(cardNote.options.sbRole, 'legend', 'the card is marked as the legend on the slate')
  const words = String(cardNote.options.text).split('\n').map((w) => w.trim()).filter((w) => w.length > 6)
  assert.ok(words.length >= 2, 'the card has words to leak')
  // the Export panel, slates.exportMermaid and MCP export_mermaid all write slateToMermaid with no exclude list
  const written = [
    slateToMermaid(slate).mermaid, slateToMermaid(slate, { format: 'flowchart' }).mermaid, slateToMermaid(slate, { canonical: true }).mermaid,
    slateToDiagram(slate, 'drawio').content, slateToDiagram(slate, 'excalidraw').content, slateToDiagram(slate, 'mermaid').content,
  ]
  for (const text of written) {
    assert.ok(!text.includes(card), `the card is not a node:\n${text.slice(0, 400)}`)
    assert.doesNotMatch(text, /As of Slatebox\/slatebox @|Icons from Noun Project/, 'no legend words')
    assert.match(text, /App server/, 'the diagram itself is written')
  }
  // the same file as the sync's, which leaves the card out by its row
  assert.equal(slateToMermaid(slate, { canonical: true }).hash, slateToMermaid(slate, { canonical: true, exclude: [card] }).hash)
})

test('a legend card drawn before the legend role gains it on the next run, with nothing else about it changed (B21)', () => {
  const first = containersSlate()
  const unmarked = { ...first.slate, nodes: first.slate.nodes.map((n) => {
    if (n.options.id !== first.card) return n
    const { sbRole, ...options } = n.options
    return { ...n, options }
  }) }
  assert.match(slateToMermaid(unmarked).mermaid, /As of Slatebox\/slatebox @/, 'before: the hand export wrote the card')
  // the rows as a run before the role kept them (the card's hash was of its look without the role)
  const owned = new Map([...first.owned].map(([id, r]) => [id, id === first.card ? { ...r, hash: 'before-role' } : r]))
  const again = containersSlate({ current: unmarked, owned })
  const card = again.slate.nodes.find((n) => n.options.id === first.card)
  assert.equal(card.options.sbRole, 'legend')
  const before = first.slate.nodes.find((n) => n.options.id === first.card).options
  for (const key of ['text', 'xPos', 'yPos', 'width', 'height', 'backgroundColor']) assert.deepEqual(card.options[key], before[key], key)
  assert.doesNotMatch(slateToMermaid(again.slate).mermaid, /As of Slatebox\/slatebox @/)
  // and a run on a slate already marked changes nothing
  assert.ok(again.plans > 0, 'the unmarked card was updated')
  assert.equal(containersSlate({ current: again.slate, owned: new Map(again.owned) }).plans, 0, 'a marked slate needs no plan')
})
