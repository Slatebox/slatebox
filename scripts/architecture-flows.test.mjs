// The lines of each architecture view (owner 2026-12-01: "a spiderweb far too detailed", Living
// architecture redesign S3): one line per pair of a view's boxes, rolled up from the spec's finest
// flows, labelled with what it is for and how it travels (never a count), weak import lines left off,
// at most 16 lines a slate with the rest named in the legend, and calm across runs (hysteresis).
// The App server's components view of this repository drew 407 lines before; here it draws 16 or fewer.
// Run: node --test scripts/architecture-flows.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { FLOW_LIMITS, labelOf, rollUp, steadyFlows, viewNodes } from '../web/app/imports/api/common/architecture/flows.mjs'

const el = (key, kind, parent = null, name = key) => ({ key, kind, name, purpose: '', tech: '', role: 'service', parent, owns: [], files: 0, tags: [] })
const imp = (from, to, weight, ref = `${from}.js -> ${to}.js`) => ({ from, to, intent: 'uses', protocol: 'import', evidence: [{ kind: 'import', ref }], weight })

function tiny() {
  return {
    version: 1,
    repo: 'acme/app',
    elements: [
      el('person:users', 'person'), el('sys:acme/app', 'system'),
      el('ctr:a', 'container', 'sys:acme/app', 'Web app'), el('ctr:b', 'container', 'sys:acme/app', 'API'), el('store:db', 'store', 'sys:acme/app', 'Database'),
      el('cmp:a1', 'component', 'ctr:a'), el('cmp:a2', 'component', 'ctr:a'), el('cmp:b1', 'component', 'ctr:b'), el('cmp:b2', 'component', 'ctr:b'),
      el('ext:stripe', 'external', null, 'Stripe'),
    ],
    flows: [
      imp('cmp:a1', 'cmp:b1', 5), imp('cmp:a2', 'cmp:b1', 3), imp('cmp:a2', 'cmp:b2', 1), imp('cmp:b1', 'cmp:a1', 2),
      { from: 'cmp:a1', to: 'cmp:b2', intent: 'calls methods', protocol: 'DDP', evidence: [{ kind: 'route', ref: '12 method areas' }], weight: 1 },
      { from: 'ctr:b', to: 'store:db', intent: 'reads and writes', protocol: 'SQL', evidence: [{ kind: 'compose', ref: 'api -> db' }], weight: 1 },
      { from: 'cmp:b2', to: 'ext:stripe', intent: 'charges and meters', protocol: 'HTTPS', evidence: [{ kind: 'sdk', ref: 'stripe' }], weight: 1 },
      { from: 'person:users', to: 'ctr:a', intent: 'works in the browser', protocol: 'HTTPS', evidence: [{ kind: 'entry', ref: 'client' }], weight: 1 },
      imp('cmp:a1', 'cmp:a2', 1), imp('cmp:a2', 'cmp:a1', 4),
    ],
    views: { context: ['person:users', 'sys:acme/app', 'ext:stripe'], containers: ['ctr:a', 'ctr:b', 'store:db'], components: { 'ctr:a': ['cmp:a1', 'cmp:a2'], 'ctr:b': ['cmp:b1', 'cmp:b2'] } },
  }
}
const pairs = (r) => r.flows.map((f) => `${f.from}->${f.to}`)

test('child flows roll up to exactly one line per pair of a view\'s boxes, named by what it is for', () => {
  const spec = tiny()
  const l2 = rollUp(spec, 'containers')
  // a1->b1, a2->b1, a2->b2 (imports) and a1->b2 (a method call) are ONE line Web app -> API
  assert.equal(l2.flows.filter((f) => f.from === 'ctr:a' && f.to === 'ctr:b').length, 1)
  const ab = l2.flows.find((f) => f.from === 'ctr:a' && f.to === 'ctr:b')
  assert.equal(ab.weight, 5 + 3 + 1 + 1)
  // the method call names it, though imports outweigh it
  assert.equal(ab.label, 'calls methods [DDP]')
  assert.deepEqual(ab.evidence[0], { kind: 'route', ref: '12 method areas' })
  // the other way is its own line; flows inside one container are not lines at this level
  assert.deepEqual(pairs(l2).sort(), ['ctr:a->ctr:b', 'ctr:b->ctr:a', 'ctr:b->ext:stripe', 'ctr:b->store:db', 'person:users->ctr:a'])
  // System context: everything inside the system is the system; one line to Stripe, one from Users
  const l1 = rollUp(spec, 'context')
  assert.deepEqual(pairs(l1).sort(), ['person:users->sys:acme/app', 'sys:acme/app->ext:stripe'])
  // no line is labelled with a number
  for (const r of [l1, l2, rollUp(spec, 'components', { parent: 'ctr:a' }), rollUp(spec, 'components', { parent: 'ctr:b' })])
    for (const f of r.flows) assert.doesNotMatch(f.label, /^\s*\d+\s*$|\b\d+ imports?\b/, f.label)
  assert.equal(labelOf('uses', 'import'), 'uses')
})

test('a components view: its parts, the boxes around them, and its container\'s own lines from the frame', () => {
  const spec = tiny()
  assert.deepEqual(viewNodes(spec, 'components', { parent: 'ctr:b' }), { nodes: ['cmp:b1', 'cmp:b2'], boundary: ['ctr:a', 'store:db', 'person:users', 'ext:stripe'] })
  const l3 = rollUp(spec, 'components', { parent: 'ctr:b' })
  assert.equal(l3.frame, 'ctr:b')
  assert.ok(pairs(l3).includes('ctr:b->store:db'), 'the API\'s database line starts at its frame')
  assert.ok(pairs(l3).includes('cmp:b2->ext:stripe'))
  // lines from the other container land on it as one box: a1->b1 and a2->b1 are one line Web app -> b1
  assert.equal(l3.flows.filter((f) => f.from === 'ctr:a' && f.to === 'cmp:b1').length, 1)
  assert.equal(l3.flows.find((f) => f.from === 'ctr:a' && f.to === 'cmp:b1').weight, 8)
  // a single import between components is weak: left off, and the legend says so
  const l3a = rollUp(spec, 'components', { parent: 'ctr:a' })
  assert.ok(!pairs(l3a).includes('cmp:a1->cmp:a2'))
  assert.ok(pairs(l3a).includes('cmp:a2->cmp:a1'))
  // (restated 2026-12-01, redesign S8: no count in the words, so one import more or less changes no note)
  assert.match(l3a.legend, /Weak code links \(a single import\) are not drawn\./)
})

test('at most 16 lines a slate: the rest are named in the legend, the view\'s own structure first', () => {
  const spec = tiny()
  const many = Array.from({ length: 14 }, (_, k) => `cmp:x${k}`)
  spec.elements.push(...many.map((k) => el(k, 'component', 'ctr:a')))
  spec.views.components['ctr:a'].push(...many)
  for (const [k, a] of many.entries()) spec.flows.push(imp(a, many[(k + 1) % many.length], 10 + k), imp(a, 'cmp:a1', 3))
  const r = rollUp(spec, 'components', { parent: 'ctr:a' })
  assert.equal(r.flows.length, FLOW_LIMITS.lines)
  assert.ok(r.hidden.length > 0)
  // (restated 2026-12-01, redesign S8: named by name, no count, so the words stay put across pushes)
  assert.match(r.legend, /^More links not drawn: .+ → .+\./)
  // the heaviest of the view's own lines are kept
  assert.ok(pairs(r).includes('cmp:x13->cmp:x0'))
})

const snapshot = () => {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  return rulesSpec(model, { context: snap.context })
}

test('this repository (frozen facts): every view draws 16 lines or fewer, one per pair, App server\'s components included (407 before)', () => {
  const spec = snapshot()
  const name = new Map(spec.elements.map((e) => [e.key, e.name]))
  const views = [['context'], ['containers'], ...Object.keys(spec.views.components).map((k) => ['components', k])]
  for (const [level, parent] of views) {
    const r = rollUp(spec, level, { parent })
    assert.ok(r.flows.length <= FLOW_LIMITS.lines, `${level} ${parent ?? ''}: ${r.flows.length} lines`)
    assert.equal(new Set(pairs(r)).size, r.flows.length, 'one line per pair')
    const boxes = new Set([...r.nodes, ...r.boundary, ...(r.frame ? [r.frame] : [])])
    for (const f of r.flows) {
      assert.ok(boxes.has(f.from) && boxes.has(f.to), `${f.from} -> ${f.to} joins boxes of the view`)
      assert.doesNotMatch(f.label, /^\s*\d+\s*$/)
      assert.ok(f.evidence.length >= 1 && f.evidence.length <= 3)
    }
    if (r.hidden.length) assert.ok(r.legend, 'what is not drawn is named')
  }
  const app = spec.elements.find((e) => e.kind === 'container' && e.name === 'App server')
  const l3 = rollUp(spec, 'components', { parent: app.key })
  assert.ok(l3.flows.length <= 16 && l3.flows.length >= 8, `${l3.flows.length} lines`)
  // its database line starts at the frame
  assert.ok(l3.flows.some((f) => f.from === app.key && name.get(f.to) === 'MongoDB'))
  // the containers view keeps the ways in and the method calls, named by what they do
  const l2 = rollUp(spec, 'containers')
  const line = (a, b) => l2.flows.find((f) => name.get(f.from) === a && name.get(f.to) === b)
  assert.equal(line('Browser app', 'App server')?.label, 'calls methods and subscribes [DDP]')
  assert.ok(line('Users', 'Proxy'))
  assert.ok(line('Proxy', 'App server'))
  assert.ok(line('App server', 'MongoDB'))
})

test('calm across runs: a new import line waits until it is strong, a gone line stays two runs, a compose line shows at once', () => {
  const line = (from, to, weight, kind = 'import') => ({ from, to, label: 'uses', intent: 'uses', protocol: kind === 'import' ? 'import' : 'HTTPS', weight, evidence: [{ kind, ref: `${from}->${to}` }] })
  // run 1 (a first run draws what it is given)
  const r1 = steadyFlows([line('a', 'b', 5), line('a', 'c', 1)], null)
  assert.deepEqual(r1.flows.map((f) => `${f.from}->${f.to}`), ['a->b', 'a->c'])
  // run 2: a->c is gone (kept for now); b->c is new and weak (not yet); c->d is a compose line (at once)
  const r2 = steadyFlows([line('a', 'b', 5), line('b', 'c', 2), line('c', 'd', 1, 'compose')], r1.state)
  assert.deepEqual(r2.flows.map((f) => `${f.from}->${f.to}`), ['a->b', 'a->c', 'c->d'])
  // run 3: a->c gone a second run (goes); b->c now strong enough (T_on 3) shows; a->b weakens but stays
  const r3 = steadyFlows([line('a', 'b', 1), line('b', 'c', 3), line('c', 'd', 1, 'compose')], r2.state)
  assert.deepEqual(r3.flows.map((f) => `${f.from}->${f.to}`), ['a->b', 'b->c', 'c->d'])
  // the same lines again change nothing
  const r4 = steadyFlows([line('a', 'b', 1), line('b', 'c', 3), line('c', 'd', 1, 'compose')], r3.state)
  assert.deepEqual(r4.flows, r3.flows)
  assert.deepEqual(r4.state, r3.state)
})
