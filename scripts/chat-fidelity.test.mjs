// What is shown while a change waits is what Keep stores, over many plans made by chance (talk-reader's trial, 2026-12-28): places, sizes,
// colors, words, lines, the slate's background, and the presentation played of it. Nothing changes before Keep, and nothing shown is refused.
import { heldPreviews } from './fakes/held-previews.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { register } from 'node:module'
import { test } from 'node:test'
import { previewArtwork } from '../web/app/imports/api/common/conversation-preview.mjs'
import { previewShownLine, previewIsEmpty, previewHeading } from '../web/app/imports/api/common/conversation-preview.mjs'
import { slateWith } from '../web/app/imports/ui/components/presentations/previewPlay.mjs'
import * as conversation from '../web/app/server/exec/conversation.mjs'
import { ChatUnavailable } from '../web/app/server/methods/ai/exec-chat.mjs'
import { createShapeService } from '../web/app/server/shapes/shape-service.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { seeded } from './seeded.mjs'

process.env.SLATEBOX_DESIGN = '1'
const FOX = await readFile(new URL('./fixtures/drawings/fox.svg', import.meta.url), 'utf8')
const appRoot = new URL('../web/app/', import.meta.url)
register(new URL('./ai-request-golden-hooks.mjs', import.meta.url), { data: { appRoot: appRoot.pathname, targets: ['server/methods/canvas-conversation.js', 'server/methods/native-conversation.js'] } })

const nothing = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : nothing), apply: () => nothing, construct: () => nothing })
class MeteorError extends Error { constructor(error, reason, details) { super(reason || error); Object.assign(this, { error, reason, details }) } }
const world = makeExecWorld({ rateLimits: { perToken: 1000000, perAccount: 1000000, windowSeconds: 60 } })
const said = {}
let id = 0
const memory = () => { const docs = []; return { insertOne: async (doc) => { docs.push(doc) }, createIndex: async () => {}, findOne: async (query) => docs.find((doc) => (query.key ? doc.key === query.key : true)) ?? null, updateOne: async () => ({ matchedCount: 1 }) } }
const methods = {}
const Meteor = {
  methods: (defs) => Object.assign(methods, defs), startup: () => {}, isServer: true, Error: MeteorError, settings: { public: {} }, userId: () => 'owner', userAsync: async () => said.user,
  users: { updateAsync: async () => 1, findOneAsync: async () => ({ _id: 'owner' }) }, callAsync: async () => ({ canGenerate: said.canGenerate }),
}
const deps = { shapes: null }
const stubs = {
  'meteor/meteor': { Meteor },
  'meteor/random': { Random: { id: () => `p${String(++id).padStart(16, '0')}` } },
  'meteor/mongo': { Mongo: { Collection: class { rawCollection() { return memory() } } } },
  'meteor/check': { check: () => {}, Match: nothing },
  'server/methods/ai/req': { default: async (options) => { said.reqs.push(options); const next = said.agent.shift(); await said.hold; if (next === undefined) return { abort: true }
    return next.text ? { message: { content: next.text } } : { toolCall: { name: 'exec', arguments: { intent: 'Draw it', code: next } } } } },
  'server/metering/context.mjs': { runAIAction: async (_options, fn) => { said.metered++; return fn() }, paidWhenWhole: (fn) => fn(), secondTry() {}, markNothingMade: () => { said.nothingMade++ }, requestSpent: () => 0, requestSpentUp: () => false, stoppedAtCeiling: () => false },
  'server/metering/meteor': { aiRefusal: async () => null, canStartAI: async () => true },
  'server/metering/refusal-pay.mjs': { refusalErrorArgs: (refusal) => [refusal.error, refusal.reason] },
  'server/methods/ai/ai-settings': { surfaceOffFor: async () => null, resolveRequestConnection: async () => ({ connection: {} }) },
  'server/methods/creative-slates': { resolvePresentationSlate: async (shareId) => said.slates.get(shareId) ?? null },
  'server/methods/workshops': { chatOnPreview: async (asked) => { said.boardTurns.push(asked); return said.boardAnswer } },
  'server/actions/mount': { deps, exec: { pool: null } },
  'server/actions/index.mjs': { createAppRegistry: () => world.registry },
  'server/actions/client-render.mjs': { renderExecTool: () => ({ exec: { name: 'exec', description: '', inputSchema: {} } }) },
  'server/exec/meteor': { createMeteorExec: () => ({ gate: world.exec.gate, service: { ...world.exec.service, run: (asked) => { said.asked = asked.principal.asked; return world.exec.service.run(asked) } }, manifest: world.exec.manifest, store: { writeRun: async () => {} } }) },
  'server/exec/conversation.mjs': conversation, 'server/exec/held-meteor': heldPreviews(),
  'server/design/meteor': { startDesign: async () => null, servedHere: () => null, writesPages: async () => false, designPages: { layout: async () => null, save: async () => {} }, designRuns: { kept: async () => null, saved: async () => {} } },
  'server/methods/ai/exec-chat.mjs': { ChatUnavailable },
  'imports/api/common/models': { Slates: { rawCollection: () => ({ updateOne: async () => ({ matchedCount: 1 }), findOne: async () => ({}) }) }, SlateAccess: nothing, AIAudit: nothing, LibraryItems: nothing, SlatePresentations: { findOneAsync: async () => said.presents?.() ?? null } },
}
globalThis.__aiGoldenStub = (key) => stubs[key] || stubs[`${key}.mjs`] || nothing
await import(new URL('server/methods/canvas-conversation.js', appRoot).href)
await import(new URL('server/methods/native-conversation.js', appRoot).href)
test.after(() => world.close())

const fresh = structuredClone(world.slates.find((slate) => slate.shareId === 'demo'))
function sitting(agent = []) {
  const demo = world.slates.find((slate) => slate.shareId === 'demo')
  for (const key of Object.keys(demo)) delete demo[key]
  Object.assign(demo, structuredClone(fresh))
  Object.assign(said, { canGenerate: true, user: { _id: 'owner', orgId: null }, reqs: [], agent: [...agent], metered: 0, nothingMade: 0, hold: null, boardTurns: [], boardAnswer: null, slates: new Map([['demo', { canEdit: true, slateBase: demo }]]) })
  let n = 0
  deps.shapes = createShapeService({ shapes: memory(), generations: memory(), newId: () => `d${++id}-${++n}`, model: 'm', run: (fn) => fn(), request: async (options) => { said.reqs.push(options); return { message: { content: FOX }, model: 'm' } } })
  const self = { userId: 'owner', connection: { id: 'c1' }, unblock() {} }
  return { self, demo, call: (name, ...args) => methods[name].apply(self, args) }
}


const ASKED = 'change the layout and the background of these notes please'
let rnd = null // the test's own numbers
const pick = (a) => a[Math.floor(rnd() * a.length)], int = (a, b) => a + Math.floor(rnd() * (b - a + 1))
const COLORS = ['#ffffff', '#111111', '#f6cf86', '#2f6b3a', '#dbeee6', '#d4af37', '#7f1d1d']
const SHAPES = ['rectangle', 'roundedrectangle', 'ellipse', 'diamond', 'cloud', 'stickynote']
const base = () => { const n = int(3, 9), ids = Array.from({ length: n }, (_, i) => `n${i}`)
  return ids.map((id, i) => ({ options: { id, text: `Point ${i}`, xPos: (i % 4) * 300, yPos: Math.floor(i / 4) * 200, width: 220, height: 90, fontSize: 20, foregroundColor: '#111111', backgroundColor: pick(COLORS), borderWidth: 1, borderColor: '#333333', vectorPath: 'roundedrectangle', ...(rnd() < 0.2 && { gradient: { type: 'linear', angle: 90, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#d4af37' }] } }) },
    relationships: { associations: ids[i + 1] && rnd() < 0.8 ? [{ id: `l${i}`, parentId: id, childId: ids[i + 1], lineColor: '#333333', lineWidth: 2, showChildArrow: true }] : [] } })) }
const ops = (nodes) => { const ids = nodes.map((n) => n.options.id), some = () => { const k = int(1, Math.min(4, ids.length)), s = new Set(); while (s.size < k) s.add(pick(ids)); return [...s] }, out = [], gone = new Set()
  const alive = () => ids.filter((i) => !gone.has(i))
  for (let k = int(1, 4); k > 0; k--) { const live = alive(); if (live.length < 2) break
    const one = pick(live), two = pick(live.filter((i) => i !== one)), few = some().filter((i) => !gone.has(i)); if (!few.length) continue
    const kind = pick(['move', 'move', 'color', 'text', 'size', 'delete', 'add', 'addc', 'connect', 'disconnect', 'lines', 'arrange', 'dup', 'shape', 'bg', 'rot', 'font'])
    if (kind === 'move') out.push({ kind: 'update_nodes', target: { ids: few.slice(0, 1) }, changes: { x: int(-800, 2000), y: int(-800, 2000) } })
    if (kind === 'color') out.push({ kind: 'update_nodes', target: { ids: few }, changes: { backgroundColor: pick(COLORS) } })
    if (kind === 'text') out.push({ kind: 'update_nodes', target: { ids: few.slice(0, 1) }, changes: { text: pick(['Yes', 'A much longer sentence that has to go on two or three lines of this small note to be read', '']) } })
    if (kind === 'size') out.push({ kind: 'update_nodes', target: { ids: few }, changes: { width: int(60, 500), height: int(40, 300) } })
    if (kind === 'font') out.push({ kind: 'update_nodes', target: { ids: few }, changes: { fontSize: int(10, 70) } })
    if (kind === 'rot') out.push({ kind: 'update_nodes', target: { ids: few }, changes: { rotationAngle: int(0, 180) } })
    if (kind === 'shape') out.push({ kind: 'update_nodes', target: { ids: few }, changes: { shape: pick(SHAPES) } })
    if (kind === 'delete') { out.push({ kind: 'delete_nodes', target: { ids: [one] } }); gone.add(one) }
    if (kind === 'add') out.push({ kind: 'add_nodes', count: int(1, 3), shape: pick(SHAPES), x: int(0, 2000), y: int(900, 2000), text: pick(['Ask the school', 'Order lunch', 'Book a bus']) })
    if (kind === 'addc') { const id = 'k' + k + int(0, 9999); out.push({ kind: 'add_nodes', count: 1, ids: [id], shape: pick(SHAPES), x: int(0, 2000), y: int(900, 2000), text: pick(['Call Rosa', 'Print it', 'Sweep the hall']) }, { kind: 'connect_nodes', from: { ids: [one] }, to: { ids: [id] } }) }
    if (kind === 'connect') out.push({ kind: 'connect_nodes', from: { ids: [one] }, to: { ids: [two] } })
    if (kind === 'disconnect') out.push({ kind: 'disconnect_nodes', from: { ids: [one] }, to: { ids: [two] } })
    if (kind === 'lines') out.push({ kind: 'update_connections', from: { all: true }, changes: { lineColor: pick(COLORS), lineWidth: int(1, 8) } })
    if (kind === 'arrange') out.push({ kind: 'arrange_nodes', target: { ids: few }, layout: pick(['row', 'column', 'grid']) })
    if (kind === 'dup') out.push({ kind: 'duplicate_nodes', target: { ids: [one] } })
    if (kind === 'bg') out.push({ kind: 'update_slate', changes: { background: { color: pick(COLORS) } } })
  }
  return out }
const code = (operations) => `const slate = await slatebox.slates.get({ shareId: 'demo' })
return await slatebox.slates.applyOperations({ shareId: 'demo', expectedRevision: slate.revision, userMessage: ${JSON.stringify(ASKED)}, plan: { message: 'Notes', operations: ${JSON.stringify(operations)} } })`
const LOOK = ['id', 'text', 'xPos', 'yPos', 'width', 'height', 'fontSize', 'foregroundColor', 'backgroundColor', 'borderColor', 'borderWidth', 'gradient', 'vectorPath', 'shapeHint', 'rotate', 'opacity', 'fontFamily', 'textXAlign']
const look = (o, id = o.id) => Object.fromEntries(LOOK.map((k) => [k, k === 'id' ? id : o[k] ?? null]))
test('what is shown is what Keep stores: nothing shown is refused, nothing kept was unseen', seeded(1, async (random) => {
  rnd = random
  const tally = {}, bad = {}, count = (k, ex) => { tally[k] = (tally[k] ?? 0) + 1; (bad[k] ??= []).length < 2 && ex && bad[k].push(ex) }
  for (let i = 0; i < Number(process.env.N || 160); i++) {
    const at = sitting()
    at.demo.nodes = base(); at.demo.options = { ...at.demo.options, containerStyle: { backgroundColor: '#fafafa' } }
    const plan = ops(at.demo.nodes); if (!plan.length) continue
    // (refused by the runner as written: three tries)
    said.agent = [code(plan), code(plan), code(plan)]
    const was = structuredClone(at.demo)
    let shown
    try { shown = await at.call('canvasConversation.preview', 'demo', ASKED) } catch (e) { count('refused: ' + String(e.reason ?? e.message).slice(0, 60), plan); continue }
    count('previewed')
    const existing = was.nodes.map(({ options: o }) => ({ id: o.id, x: o.xPos, y: o.yPos, width: o.width, height: o.height }))
    const empty = previewIsEmpty(shown)
    const art = shown.canvas && !empty ? previewArtwork(shown.canvas, existing) : null
    if (at.demo.nodes.length !== was.nodes.length || JSON.stringify(at.demo.nodes) !== JSON.stringify(was.nodes)) count('CHANGED BEFORE KEEP', plan)
    try { await at.call('canvasConversation.keep', 'demo', shown.id) } catch (e) { let why = ''; try { await world.registry.run(conversation.sessionPrincipal('owner', 'c1'), 'slates.applyOperations', { ...at.self.connection.slateboxCanvasPreview.writes.at(-1).input, mode: 'save' }, { idempotencyKey: 'r' + i + 'xxxxxxxxxxxxxxxxxxxxxxxx' }) } catch (x) { why = x.code + ' ' + x.message } count('KEEP refused: ' + why.slice(0, 90), [plan, JSON.stringify(shown).slice(0, 300)]); continue }
    const now = at.demo
    if (JSON.stringify(now.options.containerStyle) !== JSON.stringify(was.options.containerStyle)) { const words = [shown.what?.join(' '), previewShownLine(shown), previewHeading(shown), shown.labels?.join()].join(' | '); if (!/background|slate/i.test(shown.what?.join(' ') ?? '')) count(empty ? 'slate color: said to be nothing' : 'slate color: changes unsaid', words) }
    if (empty) { if (JSON.stringify(now.nodes) !== JSON.stringify(was.nodes)) count('EMPTY said, notes changed', plan); continue }
    if (!art) { count('NOT DRAWN, offered to keep', [previewShownLine(shown), JSON.stringify(shown).slice(0, 400), plan]); continue }
    // notes seen: the old ones not covered or gone, those drawn over, the new
    const over = new Map(art.notes.filter((n) => n.over).map((n) => [n.over, n.options])), gone = new Set(art.gone ?? [])
    const seen = new Map(was.nodes.filter((n) => !gone.has(n.options.id)).map((n) => [n.options.id, look(over.get(n.options.id) ?? n.options, n.options.id)]))
    const alias = new Map()
    const mine = new Set(was.nodes.map((n) => n.options.id))
    for (const n of shown.canvas.nodes) seen.set(n.options.id, look(n.options))
    const known = new Set([...mine, ...(JSON.stringify(plan).match(/k\d{2,}/g) ?? [])]), key = (o) => [o.text, o.xPos, o.yPos].join('|')
    { const free = shown.canvas.nodes.filter((n) => !known.has(n.options.id)); for (const n of now.nodes) if (!known.has(n.options.id)) { const at_ = free.findIndex((f) => key(f.options) === key(n.options)); if (at_ >= 0) { const old = free.splice(at_, 1)[0]; const v = seen.get(old.options.id); seen.delete(old.options.id); seen.set(n.options.id, { ...v, id: n.options.id }); alias.set(old.options.id, n.options.id) } } }
    for (const n of now.nodes) { const s = seen.get(n.options.id), real = look(n.options); if (!s) { count('kept, never shown', [n.options.id, plan]); continue }
      const diff = LOOK.filter((k) => k !== 'vectorPath' && JSON.stringify(s[k]) !== JSON.stringify(real[k]) && !(k === 'opacity' && (s[k] ?? 1) === (real[k] ?? 1)))
      if (diff.length) count(`${mine.has(n.options.id) ? 'old' : 'new'} note differs: ${diff.join()}`, [diff.map((k) => [s[k], real[k]]), plan]); seen.delete(n.options.id) }
    for (const id of seen.keys()) count('shown, not kept', [id, plan])
    // lines
    const strip = (id) => { const bare = String(id).replace(/^preview-(over-)?/, ''); return alias.get(bare) ?? bare }, unlined = new Set((art.unlined ?? []).map((l) => `${l.parentId}|${l.id ?? l.childId}`))
    const lineKey = (p, a) => `${p}>${a.childId}:${a.lineColor ?? ''}:${a.lineWidth ?? ''}`
    const seenLines = was.nodes.flatMap((n) => (n.relationships?.associations ?? []).filter((a) => !unlined.has(`${n.options.id}|${a.id ?? a.childId}`)).map((a) => lineKey(n.options.id, a)))
      .concat(art.links.map((l) => `${strip(l.holderId)}>${strip(l.targetId)}` + (l.asIs ? `:${l.association.lineColor ?? ''}:${l.association.lineWidth ?? ''}` : ':new'))).sort()
    const realLines = now.nodes.flatMap((n) => (n.relationships?.associations ?? []).map((a) => lineKey(n.options.id, a))).sort()
    const loose = (list) => list.map((l) => l.split(':')[0]).sort()
    if (JSON.stringify(loose(seenLines)) !== JSON.stringify(loose(realLines))) count('LINES differ', [loose(seenLines).join(' '), loose(realLines).join(' '), plan])
    else { const rest = realLines.slice(); for (const l of seenLines.filter((x) => !x.endsWith(':new'))) { const k = rest.indexOf(l); if (k < 0) { count('line look differs', [l, realLines.join(' '), plan]); break } rest.splice(k, 1) } }
    // Play: the slate as it would be
    const played = slateWith(JSON.stringify(was), shown.canvas), realBy = new Map(now.nodes.map((n) => [n.options.id, n]))
    for (const n of played.nodes) { const r = realBy.get(alias.get(n.options.id) ?? n.options.id); if (!r) { count('played, not kept', plan); continue } const a = look(n.options), b = look(r.options), diff = LOOK.filter((k) => !['vectorPath', 'id'].includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k])); if (diff.length) count('play differs: ' + diff.join(), [diff.map((k) => [a[k], b[k]]), plan]) }
    if (JSON.stringify(played.options?.containerStyle) !== JSON.stringify(now.options.containerStyle)) count('play: slate color is the old one')
  }
  assert.ok(tally.previewed > 100, JSON.stringify(tally))
  // (a draft that is not one, or of placeholder notes, is never shown, and that is said)
  for (const [kind, some] of Object.entries(bad)) assert.match(kind, /^(?:previewed$|refused: I )/, JSON.stringify(some).slice(0, 1500))
}))
