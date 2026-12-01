// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Technical shape packs: ready-made outlines for cloud architecture, Kubernetes, UML, entity
// relationship (ERD), BPMN and sequence diagrams. Free for everyone, on every surface: the style
// bar's Shape panel, and shapes.list / shapes.apply / shapes.searchIcons for agents (exec, MCP, REST).
//
// Every outline here is either drawn by Slatebox for this file (MIT, like the rest of the app) or
// is one of the public-domain (CC0) Noun Project icons Living architecture already draws with
// (architecture/role-icons.mjs), kept with its credit. No vendor icon set (AWS, Azure, Google Cloud,
// the Kubernetes project's icons) is included: those wait on a licence sign-off (THIRD_PARTY.md).
// The cloud pack is built from Living architecture's own roles (architecture/roles.mjs), so a
// diagram drawn from the pack and the recipe's service map look the same; its search words cover
// the AWS, Azure and Google Cloud service names, so "lambda" or "cosmos db" finds the right shape.
//
// Plain data and plain functions (no Meteor, no engine): the server checks each outline with
// slateboxjs/shapes prepareShape before it is stored on a note (shape-service.mjs), and so does the
// style bar.
import { OUTLINES, ROLE_LOOKS, SERVICE_ROLES } from './architecture/roles.mjs'
import { ROLE_ICONS } from './architecture/role-icons.mjs'

// ─── Drawing helpers: every part wound the same way (clockwise on screen), so parts drawn inside
// another show as lines (a compartment, a header, an inner ring) and never punch a hole. ───────────

const n = (v) => String(Math.round(v * 10) / 10)
// Signed area on screen (y down): positive is clockwise.
const area = (pts) => pts.reduce((sum, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return sum + x * y2 - x2 * y }, 0)
/** A closed polygon, wound clockwise whatever order the points come in. */
export function poly(pts) {
  const p = area(pts) < 0 ? [...pts].reverse() : pts
  return `M${p.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`
}
const rect = (x, y, w, h) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]])
const ellipse = (cx, cy, rx, ry) => `M${n(cx - rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 1 ${n(cx + rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 1 ${n(cx - rx)} ${n(cy)}Z`
const circle = (cx, cy, r) => ellipse(cx, cy, r, r)
function roundRect(x, y, w, h, r) {
  return `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`
}
const diamond = (cx, cy, rx, ry) => poly([[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]])
/** A regular polygon with a corner at the top. */
const regular = (cx, cy, r, sides) => poly(Array.from({ length: sides }, (_, k) => {
  const a = -Math.PI / 2 + (k * 2 * Math.PI) / sides
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
}))
/** A plus sign, arms t wide. */
const plus = (cx, cy, s, t) => poly([
  [cx - t / 2, cy - s], [cx + t / 2, cy - s], [cx + t / 2, cy - t / 2], [cx + s, cy - t / 2], [cx + s, cy + t / 2], [cx + t / 2, cy + t / 2],
  [cx + t / 2, cy + s], [cx - t / 2, cy + s], [cx - t / 2, cy + t / 2], [cx - s, cy + t / 2], [cx - s, cy - t / 2], [cx - t / 2, cy - t / 2],
])
/** An X: a plus turned 45 degrees. */
function cross(cx, cy, s, t) {
  const c = Math.SQRT1_2
  const pts = [
    [-t / 2, -s], [t / 2, -s], [t / 2, -t / 2], [s, -t / 2], [s, t / 2], [t / 2, t / 2],
    [t / 2, s], [-t / 2, s], [-t / 2, t / 2], [-s, t / 2], [-s, -t / 2], [-t / 2, -t / 2],
  ].map(([x, y]) => [cx + (x - y) * c, cy + (x + y) * c])
  return poly(pts)
}
/** A page with its top-right corner folded. */
const page = (w, h, fold) => poly([[0, 0], [w - fold, 0], [w, fold], [w, h], [0, h]]) + poly([[w - fold, 0], [w, fold], [w - fold, fold]])
// A person: head, and a body with arms and legs, all one silhouette.
const PERSON = circle(30, 12, 12) + poly([[14, 28], [46, 28], [60, 52], [54, 56], [44, 42], [44, 58], [54, 100], [46, 100], [30, 68], [14, 100], [6, 100], [16, 58], [16, 42], [6, 56], [0, 52]])
const join = (...parts) => parts.join('')

// ─── The packs ─────────────────────────────────────────────────────────────────────────────────────

const CLOUD_WORDS = Object.freeze({
  actor: ['user', 'users', 'person', 'people', 'customer', 'client'],
  frontend: ['web app', 'website', 'spa', 'amplify', 'static web apps', 'firebase hosting', 'browser'],
  mobile: ['ios', 'android', 'phone', 'mobile'],
  cdn: ['cloudfront', 'front door', 'azure cdn', 'cloud cdn', 'cloudflare', 'fastly', 'edge'],
  gateway: ['api gateway', 'load balancer', 'alb', 'elb', 'nlb', 'application gateway', 'api management', 'apigee', 'cloud load balancing', 'ingress', 'nginx', 'proxy'],
  auth: ['cognito', 'entra id', 'azure ad', 'identity platform', 'iam', 'sso', 'login', 'keycloak', 'auth0', 'okta'],
  service: ['microservice', 'api', 'app service', 'elastic beanstalk', 'app engine', 'cloud run', 'container apps', 'backend'],
  worker: ['worker', 'consumer', 'background job', 'batch'],
  job: ['job', 'migration', 'init', 'one-off', 'aws batch'],
  scheduler: ['cron', 'eventbridge scheduler', 'cloud scheduler', 'timer', 'schedule'],
  function: ['lambda', 'azure functions', 'cloud functions', 'serverless', 'faas', 'function'],
  container: ['ec2', 'vm', 'virtual machine', 'compute engine', 'ecs', 'eks', 'aks', 'gke', 'fargate', 'server', 'host', 'instance'],
  queue: ['sqs', 'service bus', 'cloud tasks', 'rabbitmq', 'activemq', 'mq', 'queue'],
  stream: ['kinesis', 'sns', 'eventbridge', 'event hubs', 'event grid', 'pub/sub', 'pubsub', 'kafka', 'msk', 'topic', 'stream'],
  database: ['rds', 'aurora', 'dynamodb', 'cosmos db', 'azure sql', 'cloud sql', 'spanner', 'bigtable', 'firestore', 'alloydb', 'postgres', 'mysql', 'mongodb', 'sql', 'db'],
  cache: ['elasticache', 'azure cache for redis', 'memorystore', 'redis', 'memcached', 'valkey'],
  search: ['opensearch', 'elasticsearch', 'azure ai search', 'vertex ai search', 'algolia', 'search'],
  objectstore: ['s3', 'blob storage', 'cloud storage', 'gcs', 'bucket', 'files', 'storage account'],
  external: ['third party', 'saas', 'outside service', 'external api', 'stripe', 'twilio'],
  observability: ['cloudwatch', 'azure monitor', 'cloud monitoring', 'cloud logging', 'datadog', 'grafana', 'prometheus', 'logs', 'metrics', 'monitoring'],
})
// The engine's built-in shapes a role uses, as outlines (a pack shape is always one outline).
const BUILTIN_OUTLINES = Object.freeze({
  roundedrectangle: roundRect(0, 0, 100, 64, 10),
  rectangle: rect(0, 0, 100, 64),
  parallelogram: poly([[16, 0], [100, 0], [84, 56], [0, 56]]),
})
// A Mermaid flowchart shape for an outline, so a note drawn from a pack goes back to Mermaid as the
// shape it is (mermaid/export.mjs).
const ROLE_MERMAID = Object.freeze({ cylinder: 'cylinder', disk: 'cylinder', bucket: 'cylinder', cloud: 'cloud', hexagon: 'hexagon', parallelogram: 'parallelogram', roundedrectangle: 'roundedrectangle', rectangle: 'rectangle', oval: 'ellipse' })

function cloudShapes() {
  const shapes = []
  for (const role of SERVICE_ROLES) {
    const look = ROLE_LOOKS[role]
    const outline = typeof look.shape === 'string' ? look.shape : look.shape.outline
    const d = typeof look.shape === 'string' ? BUILTIN_OUTLINES[look.shape] : OUTLINES[outline]
    if (!d) continue
    shapes.push({ key: role, name: look.label, words: CLOUD_WORDS[role] ?? [], d, role, mermaid: ROLE_MERMAID[outline] })
  }
  // Each role's icon, on its own: a note that is the icon (public domain, credited all the same).
  for (const role of SERVICE_ROLES) {
    const look = ROLE_LOOKS[role]
    const icon = look.icon && ROLE_ICONS[look.icon]
    if (!icon) continue
    shapes.push({ key: `${role}-icon`, name: `${look.label} icon`, words: [...(CLOUD_WORDS[role] ?? []), 'icon'], d: icon.d, fillRule: icon.fillRule, kind: 'icon', role, credit: { ...icon.credit } })
  }
  return shapes
}

// A Kubernetes object: a seven-sided badge (drawn here, not the Kubernetes project's icon) with a
// mark inside for its kind.
const HEPTAGON = regular(50, 50, 50, 7)
const kube = (mark) => HEPTAGON + mark

export const SHAPE_PACKS = Object.freeze([
  {
    id: 'cloud',
    name: 'Cloud architecture',
    describe: 'Vendor-neutral parts of a cloud system, the same ones Living architecture draws: search by AWS, Azure or Google Cloud service name.',
    words: ['aws', 'azure', 'gcp', 'google cloud', 'architecture', 'infrastructure', 'system design'],
    shapes: cloudShapes(),
  },
  {
    id: 'kubernetes',
    name: 'Kubernetes',
    describe: 'Kubernetes objects: pods, deployments, services, ingress, volumes and more.',
    words: ['k8s', 'kubernetes', 'cluster', 'helm'],
    shapes: [
      { key: 'pod', name: 'Pod', words: ['pod', 'container'], d: kube(poly([[50, 26], [70, 37], [70, 60], [50, 71], [30, 60], [30, 37]])) },
      { key: 'deployment', name: 'Deployment', words: ['deploy', 'rollout', 'replicas'], d: kube(circle(50, 50, 20)) },
      { key: 'replicaset', name: 'ReplicaSet', words: ['replica set', 'replicas'], d: kube(rect(28, 28, 28, 28) + rect(44, 44, 28, 28)) },
      { key: 'statefulset', name: 'StatefulSet', words: ['stateful set', 'stateful'], d: kube(rect(30, 30, 40, 10) + rect(30, 45, 40, 10) + rect(30, 60, 40, 10)) },
      { key: 'daemonset', name: 'DaemonSet', words: ['daemon set', 'daemon', 'agent'], d: kube(circle(36, 38, 8) + circle(64, 38, 8) + circle(36, 64, 8) + circle(64, 64, 8)) },
      { key: 'job', name: 'Job', words: ['batch', 'run once'], d: kube(rect(32, 32, 36, 36)) },
      { key: 'cronjob', name: 'CronJob', words: ['cron job', 'cron', 'schedule'], d: kube(circle(50, 50, 20) + poly([[48, 36], [52, 36], [52, 48], [62, 48], [62, 52], [48, 52]])) },
      { key: 'service', name: 'Service', words: ['svc', 'clusterip', 'nodeport', 'loadbalancer'], d: kube(diamond(50, 50, 22, 22)) },
      { key: 'ingress', name: 'Ingress', words: ['ingress', 'gateway', 'route'], d: OUTLINES.gateway },
      { key: 'configmap', name: 'ConfigMap', words: ['config map', 'config', 'settings'], d: page(80, 100, 20) },
      { key: 'secret', name: 'Secret', words: ['secret', 'credentials', 'password'], d: join(page(80, 100, 20), rect(24, 50, 32, 26), poly([[30, 50], [30, 40], [50, 40], [50, 50], [46, 50], [46, 44], [34, 44], [34, 50]])) },
      { key: 'volume', name: 'Persistent volume', words: ['pv', 'pvc', 'volume', 'claim', 'disk', 'storage'], d: OUTLINES.cylinder, mermaid: 'cylinder' },
      { key: 'node', name: 'Node', words: ['node', 'worker node', 'machine', 'vm'], d: join(rect(0, 0, 100, 60), rect(8, 10, 84, 10), rect(8, 26, 84, 10), rect(8, 42, 84, 10)) },
      { key: 'namespace', name: 'Namespace', words: ['namespace', 'ns', 'boundary'], d: join(rect(0, 0, 100, 70), rect(4, 4, 92, 62)) },
      { key: 'cluster', name: 'Cluster', words: ['cluster', 'control plane'], d: join(roundRect(0, 0, 100, 70, 10), roundRect(5, 5, 90, 60, 7)) },
    ],
  },
  {
    id: 'uml',
    name: 'UML',
    describe: 'Class, use case, component, deployment and state diagram parts.',
    words: ['uml', 'class diagram', 'use case', 'state machine', 'object oriented'],
    shapes: [
      { key: 'class', name: 'Class', words: ['class', 'object', 'interface', 'compartments'], d: join(rect(0, 0, 100, 80), rect(0, 0, 100, 20), rect(0, 20, 100, 30)), rows: true },
      { key: 'actor', name: 'Actor', words: ['actor', 'user', 'person', 'stick figure'], d: PERSON },
      { key: 'usecase', name: 'Use case', words: ['use case', 'goal'], d: ellipse(50, 25, 50, 25), mermaid: 'ellipse' },
      { key: 'component', name: 'Component', words: ['component', 'module'], d: join(rect(16, 0, 84, 70), rect(0, 14, 32, 12), rect(0, 44, 32, 12)) },
      { key: 'package', name: 'Package', words: ['package', 'namespace', 'folder'], d: join(rect(0, 0, 40, 14), rect(0, 14, 100, 66)) },
      { key: 'node', name: 'Deployment node', words: ['node', 'device', 'server', 'deployment'], d: join(rect(0, 20, 80, 80), poly([[0, 20], [20, 0], [100, 0], [80, 20]]), poly([[80, 20], [100, 0], [100, 80], [80, 100]])) },
      { key: 'note', name: 'Comment note', words: ['note', 'comment', 'annotation'], d: page(100, 70, 16) },
      { key: 'state', name: 'State', words: ['state', 'status'], d: roundRect(0, 0, 100, 60, 14), mermaid: 'roundedrectangle' },
      { key: 'initial', name: 'Initial state', words: ['initial', 'start', 'begin'], d: circle(50, 50, 50), mermaid: 'circle' },
      { key: 'final', name: 'Final state', words: ['final', 'end', 'stop'], d: join(circle(50, 50, 50), circle(50, 50, 34)), mermaid: 'circle' },
      { key: 'decision', name: 'Decision', words: ['decision', 'choice', 'branch', 'merge'], d: diamond(50, 50, 50, 50), mermaid: 'diamond' },
      { key: 'bar', name: 'Fork or join bar', words: ['fork', 'join', 'synchronization', 'bar'], d: rect(0, 0, 100, 8) },
    ],
  },
  {
    id: 'erd',
    name: 'Entity relationship',
    describe: 'Entities with field rows, relationships and attributes, in Chen and table styles.',
    words: ['erd', 'er diagram', 'entity relationship', 'database schema', 'data model', 'chen'],
    shapes: [
      { key: 'table', name: 'Table', words: ['table', 'fields', 'columns', 'rows', 'schema'], d: join(rect(0, 0, 100, 100), rect(0, 0, 100, 20), rect(0, 20, 100, 20), rect(0, 40, 100, 20), rect(0, 60, 100, 20)), rows: true },
      { key: 'entity', name: 'Entity', words: ['entity', 'record', 'model'], d: join(rect(0, 0, 100, 70), rect(0, 0, 100, 18)), rows: true },
      { key: 'weak-entity', name: 'Weak entity', words: ['weak entity', 'dependent'], d: join(rect(0, 0, 100, 60), rect(5, 5, 90, 50)) },
      { key: 'relationship', name: 'Relationship', words: ['relationship', 'relation', 'association'], d: diamond(50, 30, 50, 30), mermaid: 'diamond' },
      { key: 'identifying', name: 'Identifying relationship', words: ['identifying relationship', 'weak relationship'], d: join(diamond(50, 30, 50, 30), diamond(50, 30, 38, 22)), mermaid: 'diamond' },
      { key: 'attribute', name: 'Attribute', words: ['attribute', 'field', 'property', 'column'], d: ellipse(50, 25, 50, 25), mermaid: 'ellipse' },
      { key: 'multivalued', name: 'Multivalued attribute', words: ['multivalued attribute', 'list'], d: join(ellipse(50, 25, 50, 25), ellipse(50, 25, 44, 19)), mermaid: 'ellipse' },
      { key: 'associative', name: 'Associative entity', words: ['associative entity', 'join table', 'link table'], d: join(rect(0, 0, 100, 60), diamond(50, 30, 46, 26)) },
    ],
  },
  {
    id: 'bpmn',
    name: 'BPMN',
    describe: 'Business process parts: events, tasks, gateways, data and pools.',
    words: ['bpmn', 'business process', 'process map', 'workflow', 'swimlane'],
    shapes: [
      { key: 'task', name: 'Task', words: ['task', 'activity', 'step'], d: roundRect(0, 0, 100, 70, 10), mermaid: 'roundedrectangle' },
      { key: 'subprocess', name: 'Subprocess', words: ['subprocess', 'sub-process', 'collapsed'], d: join(roundRect(0, 0, 100, 70, 10), rect(42, 50, 16, 16), plus(50, 58, 5, 2)) },
      { key: 'start', name: 'Start event', words: ['start event', 'start', 'trigger'], d: circle(50, 50, 50), mermaid: 'circle' },
      { key: 'intermediate', name: 'Intermediate event', words: ['intermediate event', 'catch', 'throw', 'timer'], d: join(circle(50, 50, 50), circle(50, 50, 42)), mermaid: 'circle' },
      { key: 'end', name: 'End event', words: ['end event', 'end', 'finish'], d: join(circle(50, 50, 50), circle(50, 50, 38)), fillRule: 'evenodd', mermaid: 'circle' },
      { key: 'exclusive', name: 'Exclusive gateway', words: ['exclusive gateway', 'xor', 'decision', 'gateway'], d: join(diamond(50, 50, 50, 50), cross(50, 50, 20, 7)), mermaid: 'diamond' },
      { key: 'parallel', name: 'Parallel gateway', words: ['parallel gateway', 'and', 'fork', 'gateway'], d: join(diamond(50, 50, 50, 50), plus(50, 50, 22, 7)), mermaid: 'diamond' },
      { key: 'inclusive', name: 'Inclusive gateway', words: ['inclusive gateway', 'or', 'gateway'], d: join(diamond(50, 50, 50, 50), circle(50, 50, 18)), mermaid: 'diamond' },
      { key: 'data-object', name: 'Data object', words: ['data object', 'document', 'file'], d: page(76, 100, 22) },
      { key: 'data-store', name: 'Data store', words: ['data store', 'database', 'storage'], d: OUTLINES.cylinder, mermaid: 'cylinder' },
      { key: 'message', name: 'Message', words: ['message', 'email', 'envelope'], d: join(rect(0, 0, 100, 64), poly([[0, 0], [100, 0], [50, 36]])) },
      { key: 'pool', name: 'Pool or lane', words: ['pool', 'lane', 'swimlane', 'participant'], d: join(rect(0, 0, 100, 30), rect(0, 0, 8, 30)) },
    ],
  },
  {
    id: 'sequence',
    name: 'Sequence',
    describe: 'Sequence diagram parts: participants, lifelines, activations and fragments.',
    words: ['sequence diagram', 'sequence', 'interaction', 'messages'],
    shapes: [
      { key: 'participant', name: 'Participant', words: ['participant', 'object', 'system'], d: rect(0, 0, 100, 44), mermaid: 'rectangle' },
      { key: 'actor', name: 'Actor', words: ['actor', 'user', 'person'], d: PERSON },
      { key: 'lifeline', name: 'Lifeline', words: ['lifeline', 'timeline'], d: poly([[0, 0], [40, 0], [40, 18], [21.5, 18], [21.5, 100], [18.5, 100], [18.5, 18], [0, 18]]) },
      { key: 'activation', name: 'Activation', words: ['activation', 'execution', 'focus'], d: rect(0, 0, 12, 100) },
      { key: 'fragment', name: 'Fragment', words: ['fragment', 'loop', 'alt', 'opt', 'par', 'frame'], d: join(rect(0, 0, 100, 70), poly([[0, 0], [30, 0], [30, 10], [26, 14], [0, 14]])) },
      { key: 'note', name: 'Note', words: ['note', 'comment'], d: page(100, 60, 14) },
      { key: 'destroy', name: 'Destroy', words: ['destroy', 'delete', 'end'], d: cross(50, 50, 50, 16) },
    ],
  },
].map((pack) => Object.freeze({
  ...pack,
  words: Object.freeze(pack.words),
  shapes: Object.freeze(pack.shapes.map((s) => Object.freeze({ fillRule: 'nonzero', kind: 'shape', ...s, words: Object.freeze(s.words), id: `pack:${pack.id}/${s.key}`, pack: pack.id }))),
})))

export const PACK_IDS = Object.freeze(SHAPE_PACKS.map((p) => p.id))
const BY_ID = new Map(SHAPE_PACKS.flatMap((p) => p.shapes.map((s) => [s.id, s])))

/** The packs, without their outlines: { id, name, describe, count }. */
export function listPacks() {
  return SHAPE_PACKS.map(({ id, name, describe, shapes }) => ({ id, name, describe, count: shapes.length }))
}

/** One pack shape by its id ("pack:uml/actor"), or null. */
export function packShape(id) {
  return typeof id === 'string' ? BY_ID.get(id.trim()) ?? null : null
}

/** Pack shapes whose name is exactly this (any case), in pack order. */
export function packShapesNamed(name) {
  const want = `${name ?? ''}`.trim().toLowerCase()
  return want ? SHAPE_PACKS.flatMap((p) => p.shapes.filter((s) => s.name.toLowerCase() === want)) : []
}

const fold = (text) => `${text ?? ''}`.toLowerCase().replace(/[^\p{L}\p{N}/]+/gu, ' ').trim()

/**
 * Pack shapes for some words, best first: a name that is the words, then a name or a search word
 * that holds them, then every word found in the shape's name, words or pack. pack: one pack's id to
 * look in only. kind: 'shape' or 'icon' only. No words: every shape (of the pack).
 */
export function searchPackShapes(q, { pack, kind, limit = 100 } = {}) {
  const packs = pack ? SHAPE_PACKS.filter((p) => p.id === pack) : SHAPE_PACKS
  const all = packs.flatMap((p) => p.shapes.map((s) => ({ s, p }))).filter(({ s }) => !kind || s.kind === kind)
  const words = fold(q)
  if (!words) return all.slice(0, limit).map(({ s }) => s)
  const terms = words.split(' ')
  const scored = []
  for (const [order, { s, p }] of all.entries()) {
    const name = fold(s.name)
    const own = s.words.map(fold)
    // Words are matched from their start ("entity" is not found in "identity").
    const hay = ` ${[name, ...own, fold(p.name), ...p.words.map(fold)].join(' | ')}`
    const starts = (text, t) => ` ${text}`.includes(` ${t}`)
    let score = 0
    if (name === words || own.includes(words)) score = 4
    else if (starts(name, words) || own.some((w) => starts(w, words))) score = 3
    else if (terms.every((t) => starts(hay, t))) score = 1
    if (score) scored.push({ s, score: score + (s.kind === 'icon' ? 0 : 0.5), order })
  }
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).slice(0, limit).map(({ s }) => s)
}

// A note stores a pack shape by its name (shapeRef.name), so only a name every pack draws the same
// way says which Mermaid shape it is ("Service" is a box in one pack and a badge in another: neither).
// Living architecture's icon notes keep their icon's name ("database"): those names say nothing.
const MERMAID_BY_NAME = (() => {
  const seen = new Map(Object.values(ROLE_ICONS).map((icon) => [icon.name.toLowerCase(), null]))
  for (const s of SHAPE_PACKS.flatMap((p) => p.shapes)) {
    const name = s.name.toLowerCase()
    const value = s.mermaid ?? null
    seen.set(name, seen.has(name) && seen.get(name) !== value ? null : value)
  }
  return new Map([...seen].filter(([, value]) => value))
})()
/** The Mermaid flowchart shape a pack outline's name stands for (mermaid/export.mjs), or null. */
export function packMermaidShape(name) {
  return MERMAID_BY_NAME.get(`${name ?? ''}`.trim().toLowerCase()) ?? null
}
