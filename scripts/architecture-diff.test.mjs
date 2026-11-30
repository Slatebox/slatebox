// The MIT architecture core (web/app/imports/api/common/architecture/): the extractors and the
// diff the GitHub recipes and the GitHub Action (Slatebox/architecture-action) share. The system
// view (ways in, services, data stores, queues, outside services, connections) and its Mermaid.
// Run: node --test scripts/architecture-diff.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildModel, diffModels, scanFiles } from '../web/app/imports/api/common/architecture/model.mjs'
import { architectureDiff, impactMermaid, systemImpact, systemMermaid } from '../web/app/imports/api/common/architecture/impact.mjs'
import { FILES, PR_REFUNDS, REPO, withChanges } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const model = (files) => {
  const { facts, context } = scanFiles(files instanceof Map ? [...files] : Object.entries(files))
  return buildModel({ repo: REPO, facts, context })
}

const COMPOSE_BEFORE = `services:
  web:
    build: ./web
    environment:
      API_URL: http://api:8080
  api:
    build: ./api
    environment:
      DATABASE_URL: postgres://db:5432/app
  db:
    image: postgres:15
`
const COMPOSE_AFTER = `services:
  web:
    build: ./web
    environment:
      API_URL: http://api:8080
  api:
    build: ./api
    environment:
      DATABASE_URL: postgres://db:5432/app
      QUEUE_URL: amqp://queue:5672
      CACHE: redis://cache:6379
  db:
    image: postgres:16
  queue:
    image: rabbitmq:3
  cache:
    image: redis:7
`
const INGRESS = `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: public
spec:
  rules:
    - host: app.example.com
      http:
        paths:
          - path: /
            backend:
              service:
                name: web
                port:
                  number: 80
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
        - name: web
          image: acme/web:1
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
`

test('the system view: new data stores and queues, a changed store, new connections, and their neighbors', () => {
  const before = model({ 'docker-compose.yml': COMPOSE_BEFORE })
  const after = model({ 'docker-compose.yml': COMPOSE_AFTER })
  const system = systemImpact(before, after)
  const by = Object.fromEntries(system.services.map((s) => [s.key.split(':').pop(), s]))
  assert.equal(by.queue.change, 'added')
  assert.equal(by.queue.group, 'queues')
  assert.equal(by.cache.change, 'added')
  assert.equal(by.cache.group, 'datastores')
  assert.equal(by.db.change, 'changed')
  assert.deepEqual(by.db.was, { image: 'postgres:15' })
  // api's connections changed, so it is shown; web comes along as api's neighbor, for context
  assert.equal(by.api.change, 'kept')
  assert.equal(by.web.change, 'kept')
  assert.ok(system.edges.some((e) => e.from === by.web.key && e.to === by.api.key && e.change === 'kept'))
  assert.deepEqual(system.edges.filter((e) => e.change === 'added').map((e) => `${e.from.split(':').pop()}->${e.to.split(':').pop()} ${e.protocol}`).sort(), ['api->cache redis', 'api->queue amqp'])
  assert.deepEqual(system.counts.byGroup, { datastores: { added: 1, removed: 0, changed: 1 }, queues: { added: 1, removed: 0, changed: 0 } })
  assert.equal(system.empty, false)
  // the reverse: what was added is removed
  const back = systemImpact(after, before)
  assert.deepEqual(back.services.filter((s) => s.change === 'removed').map((s) => s.key.split(':').pop()).sort(), ['cache', 'queue'])
  assert.deepEqual(back.edges.filter((e) => e.change === 'removed').length, 2)
})

test('a new way in (a Kubernetes Ingress) is its own group, joined to the service it routes to', () => {
  const before = model({ 'docker-compose.yml': COMPOSE_BEFORE })
  const after = model({ 'docker-compose.yml': COMPOSE_BEFORE, 'deploy/k8s/web.yaml': INGRESS })
  const system = systemImpact(before, after)
  const ingress = system.services.find((s) => s.group === 'ingress')
  assert.equal(ingress.name, 'app.example.com')
  assert.equal(ingress.change, 'added')
  assert.ok(system.edges.some((e) => e.from === ingress.key && e.change === 'added' && e.protocol === 'http'))
  const { text } = systemMermaid(system)
  assert.match(text, /subgraph ingress\["Ways in"\]/)
  assert.match(text, />"app\.example\.com \(added\)"\]:::added/)
})

test('nothing in the system changed: empty, and the Mermaid is just the header', () => {
  const m = model({ 'docker-compose.yml': COMPOSE_BEFORE })
  const system = systemImpact(m, m)
  assert.equal(system.empty, true)
  assert.deepEqual(system.services, [])
  assert.equal(systemMermaid(system).text, 'flowchart LR')
})

test('the system Mermaid is one GitHub draws and Slatebox reads back: shapes by kind, a class per change', () => {
  const system = systemImpact(model({ 'docker-compose.yml': COMPOSE_BEFORE }), model({ 'docker-compose.yml': COMPOSE_AFTER }))
  const { text, dropped } = systemMermaid(system)
  assert.equal(dropped, 0)
  assert.match(text, /\[\("cache \(added\)"\)\]:::added/, 'a store is a cylinder')
  assert.match(text, /\[\/"queue \(added\)"\/\]:::added/, 'a queue a parallelogram')
  assert.match(text, /\("api"\):::kept/, 'a service a rounded box')
  assert.match(text, /==>\|"amqp, new"\|/)
  assert.match(text, /classDef added /)
  const read = parseMermaid(text)
  assert.equal(read.type, 'flowchart')
  assert.equal(read.nodes.length, 5)
  assert.equal(read.edges.length, 4)
})

test('at most 40 nodes: changes first, the rest counted', () => {
  const many = { services: Object.fromEntries(Array.from({ length: 50 }, (_, k) => [`svc${k}`, { image: 'acme/x' }])) }
  const yaml = (doc) => `services:\n${Object.entries(doc.services).map(([n, s]) => `  ${n}:\n    image: ${s.image}\n`).join('')}`
  const system = systemImpact(model({}), model({ 'docker-compose.yml': yaml(many) }))
  assert.equal(system.counts.added, 50)
  const { text, dropped } = systemMermaid(system)
  assert.equal(dropped, 10)
  assert.equal(parseMermaid(text).nodes.length, 40)
})

test('labels that look like Mermaid syntax stay labels', () => {
  const compose = 'services:\n  "a]b|c":\n    image: "x"\n'
  const system = systemImpact(model({}), model({ 'docker-compose.yml': compose }))
  const read = parseMermaid(systemMermaid(system).text)
  assert.equal(read.nodes[0].text, 'a]b|c (added)')
})

test('architectureDiff on the refunds pull request: modules and the system together', () => {
  const base = model(FILES)
  const head = model(withChanges(PR_REFUNDS))
  const diff = architectureDiff(base, head, diffModels(base, head), Object.keys(PR_REFUNDS))
  assert.equal(diff.modules.counts.added, 1)
  assert.equal(diff.empty, false)
  assert.equal(parseMermaid(impactMermaid(diff.modules).text).type, 'flowchart')
})

test('the core stays MIT and self-contained: an MIT header on every file, imports only itself and the Mermaid core', () => {
  const dir = join(root, 'web/app/imports/api/common/architecture')
  const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]))
  const files = walk(dir)
  assert.ok(files.length >= 26)
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    assert.ok(text.startsWith('// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License'), relative(root, file))
    assert.doesNotMatch(text.slice(0, 600), /Enterprise License/, relative(root, file))
  }
})
