// Architecture parts drawn by role (web/app/imports/api/common/architecture/roles.mjs): what each part
// is, the shape, colors and Noun Project icon it is drawn with, and how Living architecture puts those
// on a slate (enterprise/server/recipes/reconcile.mjs) without touching what people changed, against
// the real engine's applier.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-roles.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { prepareShape } from 'slateboxjs/shapes'
import { iconBox, markersOf, OUTLINES, pythonMarkersOf, ROLE_LOOKS, roleIcon, roleOf, ROLES, roleShape, SERVICE_ROLES } from '../web/app/imports/api/common/architecture/roles.mjs'
import { ROLE_ICONS } from '../web/app/imports/api/common/architecture/role-icons.mjs'
import { buildModel, scanFiles } from '../web/app/imports/api/common/architecture/model.mjs'
import { iconCredits, roleLook } from '../enterprise/recipes/_github-code/look.mjs'
import { serviceMap } from '../enterprise/recipes/github-architecture/render.mjs'
import { noteId, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'
import { touchedSince } from '../enterprise/server/recipes/ownership.mjs'
import { graphFromMermaidModel, OUTLINES as GRAPH_OUTLINES } from '../enterprise/recipes/_shared/graph.mjs'
import { parseMermaid } from '../web/app/imports/api/common/mermaid/parse.mjs'

const apply = (slate, plans) => plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
const note = (slate, id) => slate.nodes.find((n) => n.options.id === id)?.options
const own = (rows) => new Map(rows.map((r) => [r.noteId, r]))
const run = (desired, current, owned = new Map(), extra = {}) => reconcileSlate({ desired, current, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', ...extra })
const map = (nodes, edges = []) => ({ role: 'service-map', key: 'service-map', name: 'Service map', graph: { nodes, edges, frames: [], layout: 'layered' } })
const part = (key, role, text = key) => ({ key, text, ...roleLook(role) })
const ID = (key) => noteId('ga', key)

test('roles: what a part is, from what a scan already knows', () => {
  const cases = [
    [{ kind: 'store', name: 'postgres', image: 'postgres:16' }, 'database'],
    [{ kind: 'store', name: 'cache', image: 'redis:7-alpine' }, 'cache'],
    [{ kind: 'store', name: 'search', image: 'docker.elastic.co/elasticsearch/elasticsearch:8.15.0' }, 'search'],
    [{ kind: 'store', name: 'files', image: 'minio/minio' }, 'objectstore'],
    [{ kind: 'queue', name: 'broker', image: 'rabbitmq:3' }, 'queue'],
    [{ kind: 'queue', name: 'events', image: 'bitnami/kafka' }, 'stream'],
    [{ kind: 'service', name: 'web', image: 'nginx:1.27' }, 'frontend'],
    [{ kind: 'service', name: 'edge', image: 'traefik:v3' }, 'gateway'],
    [{ kind: 'service', name: 'sso', image: 'quay.io/keycloak/keycloak' }, 'auth'],
    [{ kind: 'service', name: 'metrics', image: 'prom/prometheus' }, 'observability'],
    [{ kind: 'service', name: 'api' }, 'service'],
    [{ kind: 'service', name: 'admin-api' }, 'service'],
    [{ kind: 'service', name: 'billing-worker' }, 'worker'],
    [{ kind: 'service', name: 'nightly', workload: 'CronJob', source: 'k8s' }, 'scheduler'],
    [{ kind: 'service', name: 'ios-app' }, 'mobile'],
    [{ kind: 'ingress', name: 'ingress:main', source: 'k8s' }, 'gateway'],
    [{ kind: 'external', name: 'stripe', source: 'k8s' }, 'external'],
    [{ kind: 'function', name: 'fn:resize', source: 'serverless' }, 'function'],
    [{ kind: 'store', name: 'aws_s3_bucket.assets', source: 'tf' }, 'objectstore'],
    [{ kind: 'store', name: 'aws_elasticache_cluster.sessions', source: 'tf' }, 'cache'],
    [{ kind: 'store', name: 'aws_db_instance.main', source: 'tf' }, 'database'],
    [{ kind: 'queue', name: 'aws_sns_topic.orders', source: 'tf' }, 'stream'],
    [{ kind: 'queue', name: 'aws_sqs_queue.jobs', source: 'tf' }, 'queue'],
    [{ kind: 'ingress', name: 'aws_cloudfront_distribution.site', source: 'tf' }, 'cdn'],
    [{ kind: 'ingress', name: 'aws_lb.public', source: 'tf' }, 'gateway'],
    [{ kind: 'service', name: 'aws_instance.bastion', source: 'tf' }, 'container'],
    [{ kind: 'service', name: 'module.network', source: 'tf' }, 'service'],
    // a guess that matches nothing is the plain service look
    [{ kind: 'service', name: 'ledger' }, 'service'],
    [{}, 'service'],
  ]
  for (const [service, role] of cases) assert.equal(roleOf(service), role, JSON.stringify(service))
  // a package's frameworks say what the service built from it is
  assert.equal(roleOf({ kind: 'service', name: 'app' }, { markers: ['next'] }), 'frontend')
  assert.equal(roleOf({ kind: 'service', name: 'jobs-runner-2' }, { markers: [] }), 'worker')
  assert.equal(roleOf({ kind: 'service', name: 'app' }, { markers: ['bullmq'] }), 'worker')
  assert.equal(roleOf({ kind: 'service', name: 'app' }, { markers: ['expo', 'react-native'] }), 'mobile')
  assert.deepEqual(markersOf({ dependencies: { next: '15', react: '19', pg: '8' }, devDependencies: { vite: '6' } }), ['next', 'vite'])
  assert.deepEqual(markersOf(null), [])
  assert.deepEqual(pythonMarkersOf('[project]\ndependencies = ["celery>=5", "django"]\n'), ['celery'])
})

test('roles: a scan reads frameworks from package.json and keeps each service\'s role on the model', () => {
  const files = new Map([
    ['docker-compose.yml', 'services:\n  app:\n    build: ./app\n    depends_on: [db, jobs]\n  jobs:\n    build: ./jobs\n  db:\n    image: postgres:16\n'],
    ['app/package.json', JSON.stringify({ name: 'app', dependencies: { next: '15.0.0' } })],
    ['jobs/package.json', JSON.stringify({ name: 'jobs', dependencies: { bullmq: '5' } })],
    ['app/pages/index.js', 'export default function Home() { return null }\n'],
    ['jobs/index.js', 'import { Worker } from "bullmq"\n'],
  ])
  const { facts, context } = scanFiles(files)
  assert.deepEqual(context.markers, { app: ['next'], jobs: ['bullmq'] })
  const model = buildModel({ repo: 'acme/shop', facts, context })
  const roles = Object.fromEntries(model.services.map((s) => [s.name, s.role]))
  assert.deepEqual(roles, { app: 'frontend', db: 'database', jobs: 'worker' })
  // the map draws users in front of its way in, and every part with its role's shape and icon
  const slate = serviceMap([model])
  const byKey = new Map(slate.graph.nodes.map((n) => [n.key, n]))
  assert.equal(byKey.get('actor:acme/shop').role, 'actor')
  assert.deepEqual(slate.graph.edges.filter((e) => e.from === 'actor:acme/shop').map((e) => e.to), ['svc:acme/shop:compose:app'])
  assert.equal(byKey.get('svc:acme/shop:compose:db').shape.name, 'cylinder')
  assert.ok(slate.notes.some((n) => n.key === 'icons' && /Noun Project/.test(n.text)))
})

test('looks: every role has a shape the engine takes and a public-domain icon with its credit', () => {
  for (const role of ROLES) {
    const shape = roleShape(role)
    if (typeof shape === 'string') assert.ok(['rectangle', 'roundedrectangle', 'parallelogram'].includes(shape), `${role}: ${shape}`)
    else {
      assert.ok(OUTLINES[shape.name], role)
      assert.equal(prepareShape(shape).ok, true, `${role}'s outline is one the engine stores`)
    }
    const look = ROLE_LOOKS[role]
    assert.match(look.colors.backgroundColor, /^#[0-9a-f]{6}$/)
    assert.match(look.colors.borderColor, /^#[0-9a-f]{6}$/)
    const icon = roleIcon(role)
    assert.ok(icon, `${role} has an icon`)
    assert.equal(icon.license, 'public-domain')
    assert.match(icon.credit.text, / from Noun Project$/)
    assert.match(icon.credit.url, /^https:\/\/thenounproject\.com\/icon\//)
    assert.equal(prepareShape({ name: icon.name, d: icon.d, fillRule: icon.fillRule }).ok, true, `${role}'s icon is one outline`)
    // the icon sits inside its note, above the note's words
    const box = iconBox(role, { x: 100, y: 200, ...look.size }, icon.aspect)
    assert.ok(box.x >= 100 && box.y >= 200 && box.x + box.width <= 100 + look.size.width && box.y + box.height <= 200 + look.size.height * 0.62, `${role}'s icon is in the note's upper part`)
  }
  // different parts look different: no two service roles share both shape and colors
  const seen = new Set()
  for (const role of SERVICE_ROLES) {
    const key = JSON.stringify([roleShape(role), ROLE_LOOKS[role].colors])
    assert.ok(!seen.has(key), role)
    seen.add(key)
  }
  assert.equal(Object.keys(ROLE_ICONS).length, new Set(ROLES.map((r) => ROLE_LOOKS[r].icon)).size)
})

test('no key, no network: icons are kept as outlines, so a run never calls Noun Project', () => {
  for (const file of ['web/app/imports/api/common/architecture/roles.mjs', 'web/app/imports/api/common/architecture/role-icons.mjs', 'enterprise/recipes/_github-code/look.mjs', 'enterprise/server/recipes/reconcile.mjs']) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    assert.ok(!/api\.thenounproject\.com|nounProject|fetch\(|server\/shapes/.test(text), `${file} reaches no icon service`)
  }
  // a part whose role has no icon is drawn shape-only: no icon note, its words in the middle
  const plain = { key: 'x', text: 'x', ...roleLook('service') }
  delete plain.icon
  delete plain.colors.textYAlign
  const first = run(map([plain]), { nodes: [] })
  const slate = apply({ nodes: [] }, first.plans)
  assert.equal(slate.nodes.length, 1)
  assert.equal(note(slate, ID('node:x')).textYAlign, 'middle')
  assert.equal(note(slate, ID('node:x')).groupId, undefined)
  assert.equal(iconCredits([plain]), null)
})

test('reconcile: a part and its icon are added together, grouped, the icon in front and on the note', () => {
  const desired = map([part('db', 'database', 'postgres'), part('api', 'service')], [{ from: 'api', to: 'db' }])
  const first = run(desired, { nodes: [] })
  assert.equal(first.stats.added, 2, 'icons are not counted as notes')
  const adds = first.plans.flatMap((p) => p.operations).filter((op) => op.kind === 'add_nodes').map((op) => op.ids[0])
  assert.deepEqual(adds, [ID('node:db'), ID('node:api'), ID('icon:db'), ID('icon:api')])
  const slate = apply({ nodes: [] }, first.plans)
  const db = note(slate, ID('node:db'))
  const icon = note(slate, ID('icon:db'))
  assert.equal(db.shape, 'custom')
  assert.equal(db.shapeRef.name, 'cylinder')
  // words centred, below the icon: the two centred as one group (owner 2026-12-02)
  assert.equal(db.textYAlign, 'middle')
  assert.ok(db.textOffset?.y > 0, 'the words make room for the icon above them')
  assert.equal(db.groupId, ID('node:db'))
  assert.equal(icon.groupId, ID('node:db'))
  assert.equal(icon.shape, 'custom')
  assert.equal(icon.backgroundColor, ROLE_LOOKS.database.colors.borderColor)
  assert.equal(icon.text, '')
  assert.ok(icon.xPos > db.xPos && icon.yPos > db.yPos && icon.xPos + icon.width < db.xPos + db.width && icon.yPos + icon.height < db.yPos + db.height, 'on its note')
  assert.ok(db.width >= ROLE_LOOKS.database.size.width && db.height >= ROLE_LOOKS.database.size.height, 'at least its role\'s size')
  // an identical run changes nothing
  const second = run(desired, slate, own(first.ownedUpdates))
  assert.equal(second.plans.length, 0)
})

test('reconcile: a run restyles the recipe\'s own notes (shape kept to the note\'s size) and adds their icons', () => {
  // the map as an earlier run drew it: an ellipse store, a rounded service, no icons
  const old = map([{ key: 'db', text: 'postgres', shape: 'ellipse', colors: { backgroundColor: '#dcfce7', borderColor: '#16a34a' } }, { key: 'api', text: 'api', shape: 'roundedrectangle', colors: { backgroundColor: '#dbeafe', borderColor: '#2563eb' } }])
  const first = run(old, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  const before = note(slate, ID('node:db'))
  const next = run(map([part('db', 'database', 'postgres'), part('api', 'service')]), slate, own(first.ownedUpdates))
  const ops = next.plans.flatMap((p) => p.operations)
  const restyle = ops.find((op) => op.kind === 'update_nodes' && op.target.ids[0] === ID('node:db'))
  assert.equal(restyle.changes.shape.name, 'cylinder')
  assert.equal(restyle.changes.width, before.width)
  assert.equal(restyle.changes.height, before.height)
  assert.ok(!('x' in restyle.changes) && !('y' in restyle.changes), 'never moved')
  slate = apply(slate, next.plans)
  const db = note(slate, ID('node:db'))
  assert.deepEqual([db.xPos, db.yPos, db.width, db.height], [before.xPos, before.yPos, before.width, before.height])
  assert.equal(db.shapeRef.name, 'cylinder')
  assert.equal(db.groupId, ID('node:db'))
  assert.ok(note(slate, ID('icon:db')), 'its icon is added on it')
  // and the run after that is quiet: the outline reads back by its name
  const again = run(map([part('db', 'database', 'postgres'), part('api', 'service')]), slate, own([...first.ownedUpdates, ...next.ownedUpdates]))
  assert.equal(again.plans.length, 0)
})

test('reconcile: a person\'s edits are never restyled, and an icon a person deleted stays deleted', () => {
  const old = map([{ key: 'db', text: 'postgres', shape: 'ellipse', colors: { backgroundColor: '#dcfce7', borderColor: '#16a34a' } }, { key: 'api', text: 'api', shape: 'roundedrectangle' }])
  const first = run(old, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  // Ana recolors the database note: it is hers
  slate = apply(slate, [{ message: 'ana', operations: [{ kind: 'update_nodes', target: { ids: [ID('node:db')] }, changes: { backgroundColor: '#ff00aa' } }] }])
  const touched = touchedSince([{ slateId: 's1', revision: 2, actor: { kind: 'person', userId: 'ana' }, properties: [[ID('node:db'), 'backgroundColor']] }], 's1', 1, 'recipe:i1')
  const desired = map([part('db', 'database', 'postgres'), part('api', 'service')])
  const next = run(desired, slate, own(first.ownedUpdates), { touched })
  const ops = next.plans.flatMap((p) => p.operations)
  assert.ok(!ops.some((op) => (op.target?.ids || op.ids || []).includes(ID('node:db'))), 'her note is not changed')
  assert.ok(!ops.some((op) => op.kind === 'add_nodes' && op.ids[0] === ID('icon:db')), 'no icon is put on her note')
  assert.ok(ops.some((op) => op.kind === 'add_nodes' && op.ids[0] === ID('icon:api')), 'the recipe\'s own note gets its icon')
  slate = apply(slate, next.plans)
  assert.equal(note(slate, ID('node:db')).backgroundColor, '#ff00aa')
  assert.equal(note(slate, ID('node:db')).shape, 'ellipse')
  // Dev deletes the api icon: the next runs leave it deleted
  let owned = new Map([...own(first.ownedUpdates), ...own(next.ownedUpdates)])
  slate = apply(slate, [{ message: 'dev', operations: [{ kind: 'delete_nodes', target: { ids: [ID('icon:api')] } }] }])
  const later = run(desired, slate, owned)
  assert.ok(!later.plans.flatMap((p) => p.operations).some((op) => op.kind === 'add_nodes'), 'the deleted icon is not added again')
  owned = new Map([...owned, ...own(later.ownedUpdates)])
  const after = run(desired, apply(slate, later.plans), owned)
  assert.ok(!after.plans.flatMap((p) => p.operations).some((op) => op.kind === 'add_nodes'))
})

test('reconcile: a part the source drops takes its icon with it (a full run and an incremental one)', () => {
  const desired = map([part('db', 'database'), part('q', 'queue')])
  const first = run(desired, { nodes: [] })
  const slate = apply({ nodes: [] }, first.plans)
  const full = run(map([part('db', 'database')]), slate, own(first.ownedUpdates))
  const removed = full.plans.flatMap((p) => p.operations).filter((op) => op.kind === 'delete_nodes').flatMap((op) => op.target.ids).sort()
  assert.deepEqual(removed, [ID('icon:q'), ID('node:q')].sort())
  const incremental = run(map([part('db', 'database')]), slate, own(first.ownedUpdates), { gone: ['q'] })
  const gone = incremental.plans.flatMap((p) => p.operations).filter((op) => op.kind === 'delete_nodes').flatMap((op) => op.target.ids).sort()
  assert.deepEqual(gone, [ID('icon:q'), ID('node:q')].sort())
})

test('Diagrams as code: a Mermaid database is drawn as the database cylinder', () => {
  const graph = graphFromMermaidModel(parseMermaid('flowchart LR\n  api --> db[(orders)]\n'))
  const db = graph.nodes.find((n) => n.key === 'db')
  assert.equal(db.shape.name, 'cylinder')
  // the recipes' copy of the outlines is the role table's
  assert.deepEqual({ ...GRAPH_OUTLINES.cylinder }, roleShape('database'))
  assert.deepEqual({ ...GRAPH_OUTLINES.cloud }, roleShape('cdn'))
  const first = run({ role: 'diagram', key: 'd', name: 'd', graph }, { nodes: [] })
  const slate = apply({ nodes: [] }, first.plans)
  assert.equal(note(slate, ID('node:db')).shapeRef.name, 'cylinder')
})
