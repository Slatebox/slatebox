// Living architecture's role looks after review (2026-11-30): tools beside a store are drawn as what
// they are, framework markers read in the table's order from the right folder, a person's look edits
// stick, icons never sit on a note's words, a part's icon goes with it, a service map copies as
// Mermaid without its icons, and a restyle too big for one run is spread over runs.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-roles-review.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { isTool, markersOf, roleOf, ROLE_LOOKS } from '../web/app/imports/api/common/architecture/roles.mjs'
import { buildModel, scanFiles } from '../web/app/imports/api/common/architecture/model.mjs'
import { roleLook } from '../enterprise/recipes/_github-code/look.mjs'
import { serviceMap } from '../enterprise/recipes/github-architecture/render.mjs'
import { noteId, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'
import { touchedSince } from '../enterprise/server/recipes/ownership.mjs'
import { slateGraph, slateToMermaid } from '../web/app/imports/api/common/mermaid/export.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'

const apply = (slate, plans) => plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
const note = (slate, id) => slate.nodes.find((n) => n.options.id === id)?.options
const own = (...lists) => new Map(lists.flat().map((r) => [r.noteId, r]))
const run = (desired, current, owned = new Map(), extra = {}) => reconcileSlate({ desired, current, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', ...extra })
const map = (nodes, edges = []) => ({ role: 'service-map', key: 'service-map', name: 'Service map', graph: { nodes, edges, frames: [], layout: 'layered' } })
const part = (key, role, text = key) => ({ key, text, ...roleLook(role) })
const opsOf = (result) => result.plans.flatMap((p) => p.operations)
const ID = (key) => noteId('ga', key)
// the map as an earlier run drew it: plain notes, no icons, the engine's default size
const oldPart = (key, text = key) => ({ key, text, shape: 'roundedrectangle', colors: { backgroundColor: '#dbeafe', borderColor: '#2563eb' } })

test('roles: a tool beside a store or broker is drawn as the tool, not a second database', () => {
  const cases = [
    [{ kind: 'store', name: 'mongo-init', image: 'mongo:8.0.17' }, 'job'],
    [{ kind: 'service', name: 'postgres-exporter', image: 'prometheuscommunity/postgres-exporter' }, 'observability'],
    [{ kind: 'store', name: 'mongo-express', image: 'mongo-express' }, 'frontend'],
    [{ kind: 'queue', name: 'kafka-ui', image: 'provectuslabs/kafka-ui' }, 'frontend'],
    [{ kind: 'store', name: 'redis-commander', image: 'rediscommander/redis-commander' }, 'frontend'],
    [{ kind: 'store', name: 'createbuckets', image: 'minio/mc' }, 'job'],
    [{ kind: 'store', name: 'db-backup', image: 'prodrigestivill/postgres-backup-local' }, 'job'],
    [{ kind: 'service', name: 'redis-cache-warmer', image: 'node:20' }, 'job'],
    [{ kind: 'store', name: 'filebeat', image: 'docker.elastic.co/beats/filebeat:8.15.0' }, 'observability'],
    [{ kind: 'service', name: 'pgadmin', image: 'dpage/pgadmin4' }, 'frontend'],
    [{ kind: 'service', name: 'db-backup', image: 'postgres:16', workload: 'CronJob', source: 'k8s' }, 'scheduler'],
    // the stores and brokers themselves are unchanged
    [{ kind: 'store', name: 'mongo', image: 'mongo:8.0.17' }, 'database'],
    [{ kind: 'store', name: 'jobs-db' }, 'database'],
    [{ kind: 'store', name: 'cache', image: 'redis:7' }, 'cache'],
    [{ kind: 'queue', name: 'kafka', image: 'bitnami/kafka' }, 'stream'],
    [{ kind: 'service', name: 'web', image: 'nginx:1.27' }, 'frontend'],
    [{ kind: 'service', name: 'admin-api' }, 'service'],
    // a container that runs once and exits
    [{ kind: 'service', name: 'prepare', oneOff: true }, 'job'],
  ]
  for (const [service, role] of cases) assert.equal(roleOf(service), role, JSON.stringify(service))
  assert.ok(ROLE_LOOKS.job.dashed)
  assert.equal(isTool({ name: 'kafka-ui', image: 'provectuslabs/kafka-ui' }), true)
  assert.equal(isTool({ name: 'web', image: 'nginx:1.27' }), false)
})

test('roles: Slatebox\'s own self-host compose draws one database, and mongo-init as its setup job', () => {
  const files = new Map([['self-host/compose.yaml', readFileSync(new URL('../self-host/compose.yaml', import.meta.url), 'utf8')]])
  const { facts, context } = scanFiles(files)
  const model = buildModel({ repo: 'slatebox/slatebox', facts, context })
  const roles = Object.fromEntries(model.services.map((s) => [s.name, s.role]))
  assert.equal(roles['mongo-init'], 'job')
  assert.equal(roles.mongo, 'database')
  assert.equal(Object.values(roles).filter((r) => r === 'database').length, 1, JSON.stringify(roles))
  // waited on to finish (condition: service_completed_successfully) and restart "no": a one-off
  assert.equal(model.services.find((s) => s.name === 'mongo-init').oneOff, true)
  // a compose file's one-off, by either sign
  const compose = 'services:\n  migrate:\n    image: node:22\n    restart: "no"\n  seedless:\n    image: node:22\n  api:\n    image: node:22\n    depends_on:\n      seedless:\n        condition: service_completed_successfully\n'
  const scanned = scanFiles(new Map([['docker-compose.yml', compose]]))
  const one = buildModel({ repo: 'a/b', facts: scanned.facts, context: scanned.context })
  assert.deepEqual(Object.fromEntries(one.services.map((s) => [s.name, s.role])), { api: 'service', migrate: 'job', seedless: 'job' })
  // the map's users point at the ways in, never at a tool's admin page
  const slate = serviceMap([buildModel({ repo: 'a/c', facts: scanFiles(new Map([['docker-compose.yml', 'services:\n  web:\n    image: nginx\n  kafka:\n    image: bitnami/kafka\n  kafka-ui:\n    image: provectuslabs/kafka-ui\n    depends_on: [kafka]\n']])).facts, context: { markers: {} } })])
  assert.deepEqual(slate.graph.edges.filter((e) => e.from.startsWith('actor:')).map((e) => e.to), ['svc:a/c:compose:web'])
})

test('markers: read in the table\'s order, a server\'s development tools do not count, from the build\'s own folder', () => {
  // the table's order, not the names' order
  assert.equal(roleOf({ kind: 'service', name: 'ledger' }, { markers: ['bullmq', 'next'] }), 'frontend')
  assert.equal(roleOf({ kind: 'service', name: 'ledger' }, { markers: ['cron', 'react-dom'] }), 'frontend')
  // a server that renders emails with react-dom, or tests with vite, is a server
  assert.equal(roleOf({ kind: 'service', name: 'ledger' }, { markers: markersOf({ dependencies: { express: '4', 'react-dom': '19' } }) }), 'service')
  assert.deepEqual(markersOf({ dependencies: { fastify: '5' }, devDependencies: { vite: '6' } }), ['fastify'])
  assert.equal(roleOf({ kind: 'service', name: 'ledger' }, { markers: markersOf({ dependencies: { fastify: '5' }, devDependencies: { vite: '6' } }) }), 'service')
  // an API that only adds jobs to a queue is the API
  assert.equal(roleOf({ kind: 'service', name: 'ledger' }, { markers: markersOf({ dependencies: { express: '4', bullmq: '5' } }) }), 'service')
  // a front end's build tool still counts; a host's peer dependency does not
  assert.equal(roleOf({ kind: 'service', name: 'ledger' }, { markers: markersOf({ dependencies: { react: '19' }, devDependencies: { vite: '6' } }) }), 'frontend')
  assert.deepEqual(markersOf({ peerDependencies: { 'react-dom': '19' } }), [])
  // a compose build context is from the compose file's folder
  const files = new Map([
    ['package.json', JSON.stringify({ name: 'root', dependencies: { express: '4' } })],
    ['web/docker-compose.yml', 'services:\n  shop:\n    build: .\n'],
    ['web/package.json', JSON.stringify({ name: 'web', dependencies: { next: '15' } })],
    ['web/pages/index.js', 'export default function Home() { return null }\n'],
    ['deploy/compose.yml', 'services:\n  ledger:\n    build:\n      context: ../svc\n'],
    ['svc/package.json', JSON.stringify({ name: 'svc', dependencies: { bullmq: '5' } })],
    ['svc/index.js', 'import { Worker } from "bullmq"\n'],
  ])
  const { facts, context } = scanFiles(files)
  const model = buildModel({ repo: 'acme/shop', facts, context })
  assert.deepEqual(Object.fromEntries(model.services.map((s) => [s.name, s.role])), { ledger: 'worker', shop: 'frontend' })
  // and Terraform: the type is read from the type, the words from the name
  assert.equal(roleOf({ kind: 'service', name: 'aws_ecs_service.frontend', source: 'tf' }), 'frontend')
  assert.equal(roleOf({ kind: 'service', name: 'aws_ecs_service.billing', source: 'tf' }), 'service')
})

test('ownership: a person who moves a note\'s words or (un)groups it keeps that (as the save core logs it)', () => {
  const desired = map([part('db', 'database', 'postgres'), part('api', 'service')])
  const first = run(desired, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  // Ana puts the database's words back in the middle and ungroups the api note from its icon
  slate = apply(slate, [{ message: 'ana', operations: [
    { kind: 'update_nodes', target: { ids: [ID('node:db')] }, changes: { textYAlign: 'middle' } },
    { kind: 'update_nodes', target: { ids: [ID('node:api'), ID('icon:api')] }, changes: { groupId: null } },
  ] }])
  // the save core's event log names a note's options "options.<name>"
  const events = [{ slateId: 's1', revision: 2, actor: { kind: 'person', userId: 'ana' }, properties: [[ID('node:db'), 'options.textYAlign'], [ID('node:api'), 'options.groupId'], [ID('icon:api'), 'options.groupId']] }]
  const touched = touchedSince(events, 's1', 1, 'recipe:i1')
  assert.deepEqual([...touched.get(ID('node:db'))], ['textYAlign'])
  const next = run(desired, slate, own(first.ownedUpdates), { touched })
  const ids = opsOf(next).flatMap((op) => op.target?.ids || op.ids || [])
  for (const id of [ID('node:db'), ID('node:api'), ID('icon:api')]) assert.ok(!ids.includes(id), `${id} is left as Ana made it`)
  assert.ok(next.ownedUpdates.some((r) => r.noteId === ID('node:db') && r.owner === 'person'))
  slate = apply(slate, next.plans)
  assert.equal(note(slate, ID('node:db')).textYAlign, 'middle')
  assert.ok(!note(slate, ID('node:api')).groupId)
  // and a person's text change, logged the same way, makes the note theirs too
  assert.deepEqual([...touchedSince([{ slateId: 's1', revision: 3, actor: { kind: 'person' }, properties: [['n1', 'options.text'], ['n1', 'options.xPos']] }], 's1', 2, 'recipe:i1').get('n1')].sort(), ['text', 'xPos'])
})

test('icons: an earlier run\'s short note keeps its words clear (no icon on two lines; a smaller icon over one)', () => {
  const old = map([oldPart('mod', 'payments\npackages/payments'), oldPart('api')])
  const first = run(old, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  const was = note(slate, ID('node:mod'))
  assert.ok(was.height < 100, 'an earlier run\'s note is short')
  const desired = map([part('mod', 'module', 'payments\npackages/payments'), part('api', 'service')])
  const next = run(desired, slate, own(first.ownedUpdates))
  slate = apply(slate, next.plans)
  const mod = note(slate, ID('node:mod'))
  assert.equal(note(slate, ID('icon:mod')), undefined, 'no icon over two lines on a short note')
  assert.equal(mod.textYAlign, was.textYAlign, 'its words stay where they were')
  assert.ok(!mod.groupId)
  assert.equal(mod.borderColor, ROLE_LOOKS.module.colors.borderColor, 'it still takes its role\'s look')
  assert.deepEqual([mod.xPos, mod.yPos, mod.width, mod.height], [was.xPos, was.yPos, was.width, was.height])
  const api = note(slate, ID('node:api'))
  const icon = note(slate, ID('icon:api'))
  assert.ok(icon, 'one line leaves room for an icon')
  const words = 20 * 1.2 + 6
  assert.ok(icon.yPos >= api.yPos && icon.yPos + icon.height <= api.yPos + api.height - words, 'above the words')
  assert.ok(icon.width >= 20 || icon.height >= 20)
  // quiet after
  assert.equal(run(desired, slate, own(first.ownedUpdates, next.ownedUpdates)).plans.length, 0)
  // a new note with two lines is its role's size: room for its icon
  const fresh = run(map([part('m2', 'module', 'billing\npackages/billing')]), { nodes: [] })
  const drawn = apply({ nodes: [] }, fresh.plans)
  const m2 = note(drawn, ID('node:m2'))
  const i2 = note(drawn, ID('icon:m2'))
  assert.ok(i2 && i2.yPos + i2.height <= m2.yPos + m2.height - (2 * 20 * 1.2 + 6))
})

test('icons: every role\'s icon shows against its own note: a filled box (System) draws its icon in its words\' color', () => {
  // review 2026-12-06: the Overview's Slatebox box (the System look, filled and bordered dark blue) showed no
  // icon: its globe was drawn in the border color, the same as the fill
  const roles = Object.keys(ROLE_LOOKS)
  const drawn = apply({ nodes: [] }, run(map(roles.map((r, i) => part(`p${i}`, r, `Part ${i}`))), { nodes: [] }).plans)
  const lower = (c) => String(c || '').toLowerCase()
  let checked = 0
  roles.forEach((role, i) => {
    const box = note(drawn, ID(`node:p${i}`))
    const icon = note(drawn, ID(`icon:p${i}`))
    if (!box || !icon || icon.image) return
    checked += 1
    assert.notEqual(lower(icon.backgroundColor), lower(box.backgroundColor), `${role}: its icon is not the color of its fill`)
  })
  assert.ok(checked >= 5, `icons checked: ${checked}`)
  const sys = roles.indexOf('system')
  assert.equal(lower(note(drawn, ID(`icon:p${sys}`)).backgroundColor), lower(ROLE_LOOKS.system.colors.foregroundColor), 'the System box\'s globe in its words\' color')
})

test('icons: an icon an earlier run put over two lines of a short note goes, and the words go back to the middle', () => {
  // as the first release of the role looks left a short two-line note: its icon on it, words at the bottom
  const desired = { ...map([part('mod', 'module', 'payments\npackages/payments')]), notes: [{ key: 'icons', text: 'Icons from Noun Project (public domain): code by BlockSurvey.' }] }
  const first = run(desired, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  assert.ok(note(slate, ID('icon:mod')))
  assert.ok(note(slate, ID('note:icons')), 'credited while it shows the icon')
  slate = apply(slate, [{ message: 'as before', operations: [{ kind: 'update_nodes', target: { ids: [ID('node:mod')] }, changes: { width: 160, height: 70 } }] }])
  let owned = own(first.ownedUpdates)
  const next = run(desired, slate, owned)
  assert.deepEqual(opsOf(next).filter((op) => op.kind === 'delete_nodes').flatMap((op) => op.target.ids).sort(), [ID('icon:mod'), ID('note:icons')].sort(), 'the icon goes, and the credit for icons the slate no longer shows')
  slate = apply(slate, next.plans)
  const mod = note(slate, ID('node:mod'))
  assert.equal(mod.textYAlign, 'middle')
  assert.ok(!mod.groupId)
  assert.deepEqual([mod.width, mod.height], [160, 70], 'never resized')
  owned = new Map([...owned, ...own(next.ownedUpdates)])
  for (const id of next.ownedRemovals) owned.delete(id)
  assert.equal(run(desired, slate, owned).plans.length, 0, 'and quiet after')
})

test('icons: a note a person deletes takes its icon; a role that changes places its new icon afresh', () => {
  const desired = map([part('db', 'database', 'postgres'), part('api', 'service')])
  const first = run(desired, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  let owned = own(first.ownedUpdates)
  // Dev deletes the database note only (an API delete_nodes by id)
  slate = apply(slate, [{ message: 'dev', operations: [{ kind: 'delete_nodes', target: { ids: [ID('node:db')] } }] }])
  const next = run(desired, slate, owned)
  const deleted = opsOf(next).filter((op) => op.kind === 'delete_nodes').flatMap((op) => op.target.ids)
  assert.deepEqual(deleted, [ID('icon:db')], 'its icon goes, not left on the empty canvas')
  assert.ok(!opsOf(next).some((op) => op.kind === 'add_nodes'), 'and the note stays deleted')
  slate = apply(slate, next.plans)
  owned = new Map([...owned, ...own(next.ownedUpdates)])
  for (const id of next.ownedRemovals) owned.delete(id)
  const after = run(desired, slate, owned)
  assert.equal(after.plans.length, 0, 'nothing comes back')
  // api turns out to be a queue: its icon changes and is placed for the new picture
  const api = note(slate, ID('node:api'))
  const queue = run(map([part('db', 'database', 'postgres'), { ...part('api', 'queue'), key: 'api' }]), slate, owned)
  const iconChange = opsOf(queue).find((op) => op.kind === 'update_nodes' && op.target.ids[0] === ID('icon:api'))
  assert.ok(iconChange && iconChange.changes.shape, 'the icon changes')
  const look = roleLook('queue')
  const want = Math.round(Math.min(40, api.height * 0.4, api.width * 0.3))
  const box = iconChange.changes
  assert.ok(Math.abs(box.width / box.height - look.icon.aspect) < 0.1, 'in its own proportions')
  assert.ok(Math.max(box.width, box.height) <= want + 1)
  assert.ok(box.x >= api.xPos && box.x + box.width <= api.xPos + api.width)
})

test('Mermaid: a service map with icons copies as one node per part, a database as [( )]', () => {
  const desired = map([part('db', 'database', 'orders'), part('api', 'service'), part('web', 'frontend')], [{ from: 'web', to: 'api' }, { from: 'api', to: 'db' }])
  const slate = apply({ nodes: [] }, run(desired, { nodes: [] }).plans)
  assert.equal(slate.nodes.length, 6, 'three parts and their icons')
  const graph = slateGraph(slate)
  assert.equal(graph.notes.length, 3, 'icons are not steps')
  assert.equal(graph.frames.members.size, 0, 'no part reads as a frame of its icon')
  assert.equal(graph.lines.length, 2)
  const text = slateToMermaid(slate, { format: 'flowchart' }).mermaid
  assert.ok(!/subgraph/.test(text), text)
  assert.match(text, /\[\("orders"\)\]/)
  assert.equal((text.match(/-->/g) || []).length, 2)
})

test('restyle budget: a slate\'s new looks that do not all fit wait for later runs, a note and its icon together', () => {
  const keys = Array.from({ length: 10 }, (_, k) => `s${k}`)
  const first = run(map(keys.map((k) => oldPart(k))), { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  let owned = own(first.ownedUpdates)
  const desired = map(keys.map((k) => part(k, 'database')))
  const full = run(desired, slate, owned)
  assert.equal(full.stats.restyled, 10)
  assert.equal(full.ops, 20, 'ten restyles and ten icons')
  const some = run(desired, slate, owned, { restyle: 7 })
  assert.equal(some.stats.restyled, 3, 'three notes and their icons fit in seven')
  assert.ok(some.ops <= 7)
  assert.equal(opsOf(some).filter((op) => op.kind === 'add_nodes').length, 3, 'no icon without its note\'s new look')
  slate = apply(slate, some.plans)
  owned = new Map([...owned, ...own(some.ownedUpdates)])
  const rest = run(desired, slate, owned)
  assert.equal(rest.stats.restyled, 7, 'the waiting looks come next run')
  slate = apply(slate, rest.plans)
  owned = new Map([...owned, ...own(rest.ownedUpdates)])
  assert.equal(run(desired, slate, owned).plans.length, 0)
  for (const k of keys) assert.equal(note(slate, ID(`node:${k}`)).shapeRef?.name, 'cylinder')
  // with no room at all, only what the source changed is done
  const none = run(map(keys.map((k) => part(k, 'database', k === 's0' ? 'renamed' : k))), apply({ nodes: [] }, first.plans), own(first.ownedUpdates), { restyle: 0 })
  assert.deepEqual(opsOf(none).map((op) => op.changes), [{ text: 'renamed' }])
})

test('restyle budget: a run whose restyle is over its budget finishes, and the next runs finish the looks', async () => {
  const count = 320 // 640 restyle operations; the test recipe's budget is 600
  let nodes = Array.from({ length: count }, (_, k) => oldPart(`n${k}`))
  const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run: testGraph.run }], vendors: { github: { tree: async () => ({ nodes, edges: [], sha: 'abc1234' }) } } })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  const ana = w.person('ana')
  const { recipe: made } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ana, made.instanceId)
  await w.drain()
  const mapId = (await w.store.instances.findOne({ _id: made.instanceId })).slateMap.map
  w.slates.keepAll(mapId)
  await w.service.runNow(ana, made.instanceId)
  await w.drain()
  await w.service.update(ana, made.instanceId, { applyMode: 'auto' })
  nodes = nodes.map((n) => part(n.key, 'database', n.text))
  const runOnce = async () => {
    w.advance(60_000)
    await w.service.runNow(ana, made.instanceId)
    const [done] = await w.drain()
    return done
  }
  const second = await runOnce()
  assert.equal(second.state, 'done', 'not stopped by its budget')
  const onMap = () => w.projects.slates.get(mapId).nodes.map((n) => n.options)
  const cylinders = () => onMap().filter((o) => o.shapeRef?.name === 'cylinder').length
  const firstBatch = cylinders()
  assert.ok(firstBatch > 0 && firstBatch < count, `${firstBatch} restyled first`)
  const third = await runOnce()
  assert.equal(third.state, 'done')
  assert.equal(cylinders(), count, 'the rest next run')
  const icons = onMap().filter((o) => o.text === '' && o.shapeRef && o.shapeRef.name !== 'cylinder').length
  assert.equal(icons, count)
  for (const done of [second, third]) assert.ok(done.run.stats.ops <= 600, `${done.run.stats.ops} operations`)
  const quiet = await runOnce()
  assert.equal(quiet.run.stats.ops, 0, 'then quiet')
})
