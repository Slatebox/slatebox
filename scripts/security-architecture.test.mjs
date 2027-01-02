// The product-security architecture pack: typed notes and lines on regular slates (data class,
// protocol, encryption, sign-in, trust boundaries), their checks and STRIDE prompts, the
// component view from a repository's architecture model, the three templates (threat model, CRA
// Annex VII, FDA views) and the actions people and agents use: security.get, security.set and
// security.draw. The registry runs on in-memory stores; drawings use the engine's own applier.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createApiTokenService, API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { actions, createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildContract } from '../web/app/server/actions/contract.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { principalFromToken, principalFromUser } from '../web/app/server/actions/principal.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'
import { copyDocument } from '../web/app/server/actions/slate-copy.mjs'
import { snapshotSlate } from '../web/app/server/library/snapshot.mjs'
import { canonicalSlate, slateFromCanonical } from '../web/app/server/attestations/canonical.mjs'
import { memoryDriverCollection, memoryMeteorCollection, serve } from './action-test-stores.mjs'
import {
  applySecurityPatch, canonicalSecurity, cleanProps, LINE_FIELDS, lineSummary, readSecurity, securityFindings, securityReport,
  securityTables, SecurityError, stridePrompts, strideQuestions, zonesOf,
} from '../web/app/imports/api/common/security/model.mjs'
import { FILES as ACME_FILES, REPO as ACME_REPO, BASE_SHA as ACME_SHA } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { problem } from '../web/app/server/actions/errors.mjs'
import { modelOfFiles } from '../web/app/imports/api/common/security/files-model.mjs'
import { componentView, componentViewFromFiles, drawSpec, freePrefix, stickyHeight, stridePlans } from '../web/app/imports/api/common/security/views.mjs'
import { CRA_SECTIONS, FDA_VIEWS, SECURITY_TEMPLATES, craSpec, fdaSpec, threatModelSpec } from '../web/app/imports/api/common/security/templates.mjs'
import { CRA, FDA } from '../web/app/imports/api/common/security/sources.mjs'
import { changeFor, panelFor, toggled } from '../web/app/imports/api/common/security/panel.mjs'
import { moreRows } from '../web/app/imports/api/common/note-style.mjs'
import { seedSecurityTemplates, SECURITY_PREFIX } from '../web/app/server/library/security-pack.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const apply = (s, plan) => applyPlanToJSON(s, plan, { userMessage: 'test', requireMatches: true })

const note = (id, text, x, y, w = 160, h = 80, links = []) => ({
  options: { id, text, xPos: x, yPos: y, width: w, height: h, vectorPath: 'rectangle' },
  relationships: { associations: links.map(([to, lineId = `${id}->${to}`]) => ({ id: lineId, parentId: id, childId: to })) },
})

// A browser on the left, outside; a zone holding the API and the database.
const sample = () => ({
  options: { name: 'Sample' },
  nodes: [
    note('zone', 'Our cloud', 300, 0, 700, 400),
    note('browser', 'Browser', 0, 100, 160, 80, [['api']]),
    note('api', 'API', 400, 100, 160, 80, [['db']]),
    note('db', 'Database', 700, 100),
    note('sticky', 'A sticky note', 0, 600),
  ],
})

// ─── The model ─────────────────────────────────────────────────────────

test('properties are checked field by field: unknown fields and values are refused by name', () => {
  assert.deepEqual(cleanProps({ protocol: 'http', inTransit: 'tls', data: ['personal', 'personal'], ports: ' 443 ' }, LINE_FIELDS, { strict: true }),
    { protocol: 'http', inTransit: 'tls', data: ['personal'], ports: '443' })
  assert.throws(() => cleanProps({ protocol: 'https' }, LINE_FIELDS, { strict: true }), (e) => e instanceof SecurityError && /protocol takes/.test(e.message))
  assert.throws(() => cleanProps({ colour: 'red' }, LINE_FIELDS, { strict: true }), /colour is not a security property/)
  // A stored value from a later version is dropped, not an error.
  assert.deepEqual(cleanProps({ protocol: 'quic', auth: 'oauth' }, LINE_FIELDS), { auth: 'oauth' })
  assert.equal(cleanProps({ notes: '   ' }, LINE_FIELDS), null)
  // Markup and control characters never reach a stored note.
  assert.equal(cleanProps({ notes: 'a <b>bold</b>\u0007 claim' }, LINE_FIELDS).notes, 'a bbold/b claim')
})

test('a patch merges into what an item has, clears a field with null, removes an item with null, and names ids not on the slate', () => {
  const slate = sample()
  let model = applySecurityPatch(slate, { notes: { api: { element: 'process', auth: 'token' } }, lines: { 'api->db': { protocol: 'sql' } } })
  slate.security = model
  model = applySecurityPatch(slate, { notes: { api: { auth: null, data: ['personal'] } }, lines: { 'api->db': { inTransit: 'tls' } } })
  assert.deepEqual(model.notes.api, { element: 'process', data: ['personal'] })
  assert.deepEqual(model.lines['api->db'], { protocol: 'sql', inTransit: 'tls' })
  slate.security = model
  model = applySecurityPatch(slate, { lines: { 'api->db': null } })
  assert.deepEqual(model.lines, {})
  assert.throws(() => applySecurityPatch(slate, { notes: { ghost: { element: 'process' } } }), /There is no note ghost/)
  assert.throws(() => applySecurityPatch(slate, { lines: { 'browser->db': { protocol: 'http' } } }), /There is no line browser->db/)
  assert.throws(() => applySecurityPatch(slate, { notes: { api: { element: 'castle' } } }), /element takes/)
  assert.throws(() => applySecurityPatch(slate, {}), /Name notes or lines/)
})

test('a deleted note or line drops out of the model when it is read', () => {
  const slate = sample()
  slate.security = { v: 1, notes: { api: { element: 'process' }, gone: { element: 'datastore' } }, lines: { 'api->db': { protocol: 'sql' }, 'x->y': { protocol: 'http' } } }
  assert.deepEqual(readSecurity(slate), { v: 1, notes: { api: { element: 'process' } }, lines: { 'api->db': { protocol: 'sql' } } })
  // Stored canonically: the same model is the same document.
  assert.deepEqual(JSON.stringify(canonicalSecurity({ notes: { b: { data: ['personal', 'health'], element: 'datastore' } } })), JSON.stringify({ v: 1, notes: { b: { data: ['health', 'personal'], element: 'datastore' } }, lines: {} }))
})

test('a trust boundary holds the notes whose middle is inside it; the smallest one wins', () => {
  const slate = sample()
  slate.nodes.push(note('inner', 'Data tier', 650, 50, 300, 200))
  slate.security = { notes: { zone: { element: 'boundary' }, inner: { element: 'boundary' } }, lines: {} }
  const zones = zonesOf(slate)
  assert.equal(zones.get('browser'), null)
  assert.equal(zones.get('api'), 'zone')
  assert.equal(zones.get('db'), 'inner')
  assert.equal(zones.has('zone'), false, 'a boundary is not in a zone')
})

test('the checks find a boundary crossed unencrypted, sensitive data stored unencrypted, and what is not filled in', () => {
  const slate = sample()
  slate.security = {
    notes: { zone: { element: 'boundary' }, browser: { element: 'actor' }, api: { element: 'process' }, db: { element: 'datastore', data: ['health'], atRest: 'none' } },
    lines: { 'browser->api': { protocol: 'http', inTransit: 'none', auth: 'none', data: ['personal'] }, 'api->db': { protocol: 'sql', inTransit: 'none', data: ['health'] } },
  }
  const found = securityFindings(slate)
  const keys = found.map((f) => `${f.severity} ${f.key}`)
  assert.ok(keys.includes('high boundary-plain:browser->api'), keys.join('\n'))
  assert.ok(keys.includes('medium boundary-noauth:browser->api'))
  assert.ok(keys.includes('high sensitive-plain:api->db'), 'inside the boundary, sensitive data unencrypted is still found')
  assert.ok(keys.includes('high rest-plain:db'))
  assert.deepEqual(found.map((f) => f.severity), [...found.map((f) => f.severity)].sort((a, b) => ['high', 'medium', 'low'].indexOf(a) - ['high', 'medium', 'low'].indexOf(b)), 'most serious first')
  assert.match(found.find((f) => f.key === 'boundary-plain:browser->api').text, /Browser → API crosses a trust boundary \(outside every boundary to Our cloud\)/)
  // Fixed: the same slate has no high findings.
  slate.security.lines['browser->api'] = { protocol: 'http', inTransit: 'tls', auth: 'oauth', data: ['personal'] }
  slate.security.lines['api->db'] = { protocol: 'sql', inTransit: 'tls', data: ['health'] }
  slate.security.notes.db.atRest = 'provider'
  assert.deepEqual(securityFindings(slate).filter((f) => f.severity !== 'low'), [])
  // An untyped sticky note and its lines are not part of the model.
  assert.ok(!securityFindings(slate).some((f) => f.target.id === 'sticky'))
})

test('no boundary yet is a finding once two parts are typed', () => {
  const slate = sample()
  slate.security = { notes: { api: { element: 'process' }, db: { element: 'datastore', data: ['public'] } }, lines: {} }
  assert.ok(securityFindings(slate).some((f) => f.key === 'no-boundary'))
})

test('a line reads as its properties: HTTPS with TLS, the encryption otherwise, sign-in and data', () => {
  assert.equal(lineSummary({ protocol: 'http', inTransit: 'tls', auth: 'oauth', data: ['personal'] }), 'HTTPS · OAuth token · Personal data')
  assert.equal(lineSummary({ protocol: 'http', inTransit: 'none' }), 'HTTP · Not encrypted')
  assert.equal(lineSummary({ protocol: 'http', inTransit: 'mtls' }), 'HTTPS · Mutual TLS')
  assert.equal(lineSummary({ protocol: 'sql', inTransit: 'tls' }), 'SQL · TLS')
  assert.equal(lineSummary({}), '')
})

test('STRIDE per element: people two, stores four, flows three, processes all six', () => {
  assert.deepEqual(strideQuestions('actor', 'Customer').map((q) => q.letter), ['S', 'R'])
  assert.deepEqual(strideQuestions('datastore', 'DB').map((q) => q.letter), ['T', 'R', 'I', 'D'])
  assert.deepEqual(strideQuestions('flow', 'x').map((q) => q.letter), ['T', 'I', 'D'])
  assert.deepEqual(strideQuestions('process', 'API').map((q) => q.category), ['Spoofing', 'Tampering', 'Repudiation', 'Information disclosure', 'Denial of service', 'Elevation of privilege'])
  assert.match(strideQuestions('process', 'API')[0].question, /pretend to be API/)
  const slate = sample()
  slate.security = { notes: { zone: { element: 'boundary' }, browser: { element: 'actor' }, api: { element: 'process' } }, lines: {} }
  const prompts = stridePrompts(slate)
  assert.deepEqual(prompts.map((p) => p.target.id), ['browser', 'api', 'browser->api'], 'parts and flows between typed parts; never a boundary')
})

test('the tables list every part and connection, with the zone and whether a line crosses a boundary', () => {
  const slate = sample()
  slate.security = { notes: { zone: { element: 'boundary' }, browser: { element: 'actor' }, api: { element: 'process', auth: 'token' } }, lines: { 'browser->api': { protocol: 'http', inTransit: 'tls', ports: '443', carries: ['data', 'commands'] } } }
  const md = securityTables(slate)
  assert.match(md, /\| API \| Service or process \| Our cloud \| — \| — \| Signed token \(JWT\) \| — \|/)
  assert.match(md, /\| Browser \| API \| HTTP \| 443 \| Data, Commands \| — \| TLS \| — \| Yes \| — \|/)
  assert.match(md, /Trust boundaries: Our cloud\./)
})

// ─── Drawings ──────────────────────────────────────────────────────────

test('every template draws real notes and lines, every part and line typed, boundaries red and dashed', () => {
  for (const template of SECURITY_TEMPLATES) {
    const spec = template.spec()
    const { slate, security } = drawSpec(spec, null, apply)
    const ids = new Set(slate.nodes.map((n) => n.options.id))
    for (const p of spec.parts) assert.ok(security.notes[`sec_${p.key}`]?.element === p.element, `${template.slug}: ${p.key}`)
    for (const f of spec.flows) assert.ok(slate.nodes.some((n) => n.relationships.associations.some((a) => a.id === `sec_${f.from}->sec_${f.to}`)), `${template.slug}: ${f.from}->${f.to}`)
    for (const b of spec.boundaries) {
      assert.equal(security.notes[`sec_${b.key}`].element, 'boundary')
      const frame = slate.nodes.find((n) => n.options.id === `sec_${b.key}`).options
      assert.equal(frame.borderColor, '#c53030')
      assert.equal(frame.borderStyle, 'dashed')
    }
    // Every member of a boundary is drawn inside it, so the checks read the zones the template means.
    const zones = zonesOf(slate)
    for (const b of spec.boundaries) for (const m of b.members) if (spec.parts.some((p) => p.key === m)) assert.equal(zones.get(`sec_${m}`), `sec_${b.key}`, `${template.slug}: ${m} in ${b.key}`)
    assert.equal(ids.size, slate.nodes.length, 'ids are unique')
    assert.ok(slate.nodes.length >= spec.parts.length + spec.stickies.length)
  }
})

test('the threat model has a STRIDE sticky note for every part, and its one deliberate gap is the only high finding', () => {
  const spec = threatModelSpec()
  const stride = spec.stickies.filter((s) => s.kind === 'stride')
  assert.equal(stride.length, spec.parts.length + 1)
  assert.match(stride.find((s) => s.text.startsWith('STRIDE · Database')).text, /T · Tampering/)
  const { slate } = drawSpec(spec, null, apply)
  const high = securityFindings(slate).filter((f) => f.severity === 'high')
  assert.deepEqual(high.map((f) => f.key), ['sensitive-plain:sec_edge->sec_web'])
  assert.match(spec.stickies[0].text, /the load balancer sends personal data to the web app without encryption/)
})

test('the CRA template has a note for each point of Annex VII and quotes 2(a) and the dates as published', () => {
  const spec = craSpec()
  const sections = spec.stickies.filter((s) => s.kind === 'section')
  assert.deepEqual(sections.map((s) => s.text.split('\n')[0]), CRA_SECTIONS.map(([point]) => `Annex VII ${point}`))
  assert.deepEqual(CRA_SECTIONS.map(([p]) => p), ['1', '2(a)', '2(b)', '2(c)', '3', '4', '5', '6', '7', '8'])
  assert.match(CRA.architectureQuote, /drawings and schemes and a description of the system architecture explaining how software components build on or feed into each other and integrate into the overall processing/)
  assert.match(CRA.dates, /11 December 2027/)
  assert.match(CRA.dates, /11 September 2026/)
  assert.match(CRA.dates, /11 June 2026/)
  const source = spec.stickies.find((s) => s.kind === 'source')
  assert.match(source.text, /eur-lex\.europa\.eu\/eli\/reg\/2024\/2847\/oj/)
  assert.match(source.text, /Not checked: .*delegated acts/)
  assert.match(source.text, /not legal advice/)
})

test('the FDA template draws the four views FDA names, quotes them, and carries data, code or commands on its paths', () => {
  const spec = fdaSpec()
  assert.deepEqual(spec.frames.map((f) => f.title.split(':')[0]), ['Global System View', 'Multi-Patient Harm View', 'Updateability/Patchability View', 'Security Use Case View'])
  assert.deepEqual(FDA_VIEWS.map(([, t]) => t), ['Global System View', 'Multi-Patient Harm View', 'Updateability/Patchability View', 'Security Use Case View(s)'])
  assert.match(FDA.viewsQuote, /Global System View; Multi-Patient Harm View; Updateability\/Patchability View; and Security Use Case View\(s\)\./)
  assert.match(FDA.issued, /February 3, 2026/)
  assert.ok(spec.flows.filter((f) => f.from.startsWith('u_')).every((f) => f.carries.includes('code')), 'the update path carries code')
  const source = spec.stickies.find((s) => s.kind === 'source')
  assert.match(source.text, /fda\.gov/)
  assert.match(source.text, /Updatability and Patchability/, 'the spelling FDA uses in both forms is marked')
})

test('drawn beside existing notes, a drawing takes ids nobody has and keeps the slate\'s own properties', () => {
  const start = sample()
  start.nodes.push(note('sec_api', 'Someone else\'s note', 0, 900))
  start.security = { notes: { api: { element: 'process' } }, lines: {} }
  assert.equal(freePrefix(start.nodes.map((n) => n.options.id)), 'sec2')
  const { slate, security } = drawSpec(threatModelSpec(), start, apply)
  assert.equal(slate.nodes.find((n) => n.options.id === 'sec_api').options.text, 'Someone else\'s note')
  assert.equal(security.notes.sec2_api.element, 'process')
  assert.equal(security.notes.api.element, 'process', 'the slate\'s own properties stay')
  const minX = Math.min(...slate.nodes.filter((n) => n.options.id.startsWith('sec2_')).map((n) => n.options.xPos))
  assert.ok(minX > 160, 'drawn beside what the slate holds, not over it')
})

test('the component view comes from the architecture model: one boundary, tiers, protocols from the code, and nothing invented', () => {
  const model = {
    repo: 'acme/shop', sha: 'abcdef1234567',
    services: [
      { key: 'svc:acme/shop:compose:web', label: 'web', kind: 'ingress', source: 'compose', file: 'docker-compose.yml' },
      { key: 'svc:acme/shop:compose:api', label: 'api', kind: 'service', source: 'compose', image: 'acme/api:1' },
      { key: 'svc:acme/shop:compose:db', label: 'db', kind: 'store', source: 'compose', image: 'postgres:16' },
      { key: 'svc:acme/shop:compose:mq', label: 'mq', kind: 'queue', source: 'compose', image: 'rabbitmq:3' },
    ],
    serviceEdges: [
      { from: 'svc:acme/shop:compose:web', to: 'svc:acme/shop:compose:api', protocol: 'http' },
      { from: 'svc:acme/shop:compose:api', to: 'svc:acme/shop:compose:db', protocol: 'sql' },
      { from: 'svc:acme/shop:compose:api', to: 'svc:acme/shop:compose:mq', protocol: 'amqp' },
      { from: 'svc:acme/shop:compose:api', to: 'svc:acme/shop:compose:api' },
      { from: 'svc:acme/shop:compose:api', to: 'svc:acme/shop:compose:nowhere' },
    ],
  }
  const spec = componentView(model)
  assert.equal(spec.name, 'Component architecture: acme/shop')
  assert.deepEqual(spec.frames.map((f) => f.title), ['Ways in', 'Services', 'Queues and streams', 'Data stores'])
  assert.equal(spec.boundaries.length, 1)
  assert.deepEqual(spec.flows.map((f) => f.protocol ?? null), ['http', 'sql', 'amqp', null], 'a loop and an unknown end are left out; outside callers have no protocol yet')
  assert.ok(spec.flows.every((f) => f.inTransit === undefined && f.data === undefined), 'code says nothing about encryption or data')
  const { slate } = drawSpec(spec, null, apply)
  const report = securityReport(slate)
  const web = Object.entries(report.security.notes).find(([, p]) => p.element === 'gateway')
  assert.ok(web)
  const webNote = slate.nodes.find((n) => n.options.id === web[0]).options
  assert.equal(webNote.link?.data, 'https://github.com/acme/shop/blob/abcdef1234567/docker-compose.yml')
  // The callers reach the way in across the boundary: the check asks how it is protected.
  assert.ok(report.findings.some((f) => f.key.startsWith('boundary-transit:') && /People and outside callers → web/.test(f.text)))
  assert.match(spec.stickies.map((s) => s.text).join('\n'), /does not show what data moves or how it is protected/)
})

test('the component view straight from a repository\'s files, read by the MIT extractors (the acme monorepo)', () => {
  const spec = componentViewFromFiles(Object.entries(ACME_FILES).map(([path, text]) => ({ path, text })), { repo: ACME_REPO, sha: ACME_SHA })
  const texts = spec.parts.map((p) => p.text)
  for (const name of ['api', 'worker', 'postgres', 'redis']) assert.ok(texts.includes(name), `${name} in ${texts.join(', ')}`)
  const byText = Object.fromEntries(spec.parts.map((p) => [p.text, p]))
  assert.equal(byText.postgres.element, 'datastore')
  assert.equal(byText.redis.element, 'datastore')
  assert.match(byText.postgres.notes, /From code: compose, postgres/)
  const flows = spec.flows.map((f) => [spec.parts.find((p) => p.key === f.from)?.text, spec.parts.find((p) => p.key === f.to)?.text, f.protocol])
  assert.ok(flows.some(([a, b, protocol]) => a === 'api' && b === 'postgres' && protocol === 'sql'), JSON.stringify(flows))
  assert.ok(flows.some(([a, b, protocol]) => a === 'api' && b === 'redis' && protocol === 'redis'))
  const { slate } = drawSpec(spec, null, apply)
  assert.ok(securityReport(slate).findings.some((f) => /postgres: say what data it holds/.test(f.text)), 'what the code does not say is asked for')
  assert.throws(() => componentViewFromFiles(Array.from({ length: 2001 }, (_, k) => ({ path: `f${k}.js`, text: '' }))), (e) => e.status === 413)
})

test('a sticky note is tall enough for its text: about 36 characters a line at 13px in a 300 wide note', () => {
  const help = threatModelSpec().stickies[1].text
  const lines = Math.ceil(help.length / 36)
  assert.ok(stickyHeight(help) >= lines * 19 + 24, `${stickyHeight(help)} for ${help.length} characters`)
  assert.equal(stickyHeight(''), 60)
  assert.ok(stickyHeight('x'.repeat(100000)) <= 5000)
})

test('STRIDE prompts go beside a slate\'s typed parts, one sticky note each, to the right of everything', () => {
  const slate = sample()
  slate.security = { notes: { zone: { element: 'boundary' }, browser: { element: 'actor' }, api: { element: 'process' } }, lines: {} }
  const { plans, count } = stridePlans(slate)
  assert.equal(count, 3)
  let s = slate
  for (const plan of plans) s = apply(s, plan).slate
  const added = s.nodes.filter((n) => n.options.id.startsWith('stride_'))
  assert.equal(added.length, 3)
  assert.ok(added.every((n) => n.options.xPos >= 1000), 'right of the slate')
  assert.match(added[0].options.text, /^STRIDE · Browser\nS · Spoofing/)
})

test('STRIDE notes asked for twice are there once; one a person rewrote, moved or whose part has a new name stays theirs', () => {
  const add = (s) => { const { plans, count } = stridePlans(s); return { count, slate: { ...plans.reduce((now, plan) => apply(now, plan).slate, s), security: s.security } } }
  const slate = sample()
  slate.security = { notes: { browser: { element: 'actor' }, api: { element: 'process' } }, lines: {} }
  const first = add(slate)
  assert.equal(first.count, 3)
  const notes = () => first.slate.nodes.filter((n) => n.options.id.startsWith('stride_'))
  Object.assign(notes()[0].options, { text: 'Done: every visitor signs in', xPos: 5 })
  first.slate.nodes.find((n) => n.options.id === 'api').options.text = 'Orders API'
  const second = add(first.slate)
  assert.equal(second.count, 0)
  assert.deepEqual(second.slate.nodes, first.slate.nodes)
  // a part typed since gets its own, and the flow to it; one deleted comes back when asked for
  second.slate.security.notes.db = { element: 'datastore' }
  second.slate.nodes = second.slate.nodes.filter((n) => n.options.id !== notes()[1].options.id)
  const third = add(second.slate)
  assert.equal(third.count, 3)
  assert.deepEqual(third.slate.nodes.slice(-3).map((n) => n.options.text.split('\n')[0]), ['STRIDE · Orders API', 'STRIDE · Database', 'STRIDE · the flow Orders API → Database'])
  assert.equal(new Set(third.slate.nodes.map((n) => n.options.id)).size, third.slate.nodes.length)
})

test('STRIDE notes drawn before they were marked, and the threat model\'s own, count by their first line; two parts of one name need two', () => {
  const drawn = drawSpec(threatModelSpec(), null, apply).slate
  const missing = stridePlans(drawn)
  const names = missing.plans.flatMap((p) => p.operations).map((op) => op.text.split('\n')[0])
  assert.ok(names.length > 0 && names.every((n) => n.startsWith('STRIDE · the flow ')), names.join('; '))
  const slate = sample()
  slate.nodes.find((n) => n.options.id === 'db').options.text = 'API'
  slate.nodes.push(note('stride_note1', 'STRIDE · API\nS · seen', 1200, 0))
  slate.security = { notes: { api: { element: 'process' }, db: { element: 'process' } }, lines: {} }
  assert.equal(stridePlans(slate).plans.flatMap((p) => p.operations).filter((op) => op.text.startsWith('STRIDE · API\n')).length, 1)
})

test('more parts than one ask draws: the next ask draws the rest', () => {
  const slate = { options: {}, nodes: Array.from({ length: 50 }, (_, k) => note(`p${k}`, `Part ${k}`, 0, k * 100)), security: { lines: {}, notes: Object.fromEntries(Array.from({ length: 50 }, (_, k) => [`p${k}`, { element: 'actor' }])) } }
  const counts = []
  for (let k = 0; k < 3; k += 1) {
    const { plans, count } = stridePlans(slate)
    counts.push(count)
    for (const plan of plans) slate.nodes = apply(slate, plan).slate.nodes
  }
  assert.deepEqual(counts, [40, 10, 0])
})

// ─── The panel and the bar ─────────────────────────────────────────────

test('the panel shows a line\'s fields, a boundary only what a boundary takes, and the checks about the item', () => {
  const slate = sample()
  slate.security = { notes: { zone: { element: 'boundary', notes: 'staff only' }, api: { element: 'process' } }, lines: { 'browser->api': { protocol: 'http', inTransit: 'none' } } }
  const report = securityReport(slate)
  const line = panelFor(report, 'line', 'browser->api')
  assert.deepEqual(line.fields.map((f) => f.field), ['protocol', 'ports', 'carries', 'data', 'inTransit', 'auth', 'notes'])
  assert.equal(line.fields.find((f) => f.field === 'inTransit').value, 'none')
  assert.ok(line.findings.some((f) => f.severity === 'high'))
  assert.deepEqual(panelFor(report, 'note', 'zone').fields.map((f) => f.field), ['element', 'notes'])
  assert.equal(panelFor(report, 'note', 'api').zoneName, 'Our cloud')
  assert.deepEqual(changeFor('line', 'browser->api', 'inTransit', ''), { lines: { 'browser->api': { inTransit: null } } })
  assert.deepEqual(changeFor('note', 'api', 'data', ['health']), { notes: { api: { data: ['health'] } } })
  assert.deepEqual(toggled(['a'], 'b'), ['a', 'b'])
  assert.deepEqual(toggled(['a', 'b'], 'a'), ['b'])
})

test('More lists Security for one note of a signed-in person, never for several notes or a template', () => {
  const one = [{ id: 'a', text: 'x' }]
  assert.ok(moreRows(one, { security: true }).some((r) => r.key === 'security'))
  assert.ok(!moreRows(one, { security: false }).some((r) => r.key === 'security'))
  assert.ok(!moreRows([...one, { id: 'b' }], { security: true }).some((r) => r.key === 'security'))
  assert.ok(!moreRows(one, { security: true, template: true }).some((r) => r.key === 'security'))
})

// ─── The actions ───────────────────────────────────────────────────────

let world

function makeWorld() {
  const users = memoryMeteorCollection('user')
  users.docs.push({ _id: 'owner' }, { _id: 'reader' }, { _id: 'guest', isAnonymous: true })
  const tokens = memoryMeteorCollection('token')
  const grants = memoryMeteorCollection('grant')
  const slates = []
  slates.push({ _id: 'slate-1', shareId: 'demo', userId: 'owner', revision: 0, lastSaved: 1000, options: { name: 'Demo', isPrivate: true }, ...sample() })
  slates[0].options = { name: 'Demo', isPrivate: true }
  slates.push({ _id: 'slate-2', shareId: 'gallery', userId: 'owner', revision: 0, options: { name: 'Gallery' }, nodes: [], creative: { revision: 0, model: { kind: 'moon-gallery' } } })
  grants.docs.push({ slateId: 'slate-1', type: 'private', userId: 'reader', slateAccessPermissionId: 'READ' })
  const byShareId = (shareId) => slates.find((s) => s.shareId === shareId) ?? null
  const service = createApiTokenService({ apiTokens: tokens, users, slates: { findOneAsync: async ({ shareId }) => byShareId(shareId) }, slateAccess: grants, now: () => 5000 })
  const runs = []
  const saveCore = createSlateSaveCore({
    slates: {
      async findOne(selector) {
        const slate = slates.find((s) => s._id === selector._id)
        if (!slate) return null
        const holds = Object.entries(selector).every(([key, want]) =>
          key === 'revision' ? (slate.revision ?? null) === want : want === null ? slate[key] == null : key.includes('.') ? true : slate[key] === want)
        return holds ? structuredClone(slate) : null
      },
      async updateOne(selector, modifier) {
        const slate = slates.find((s) => s._id === selector._id)
        if (!slate || (slate.revision ?? null) !== selector.revision) return { matchedCount: 0 }
        for (const [path, value] of Object.entries(modifier.$set)) {
          const keys = path.split('.')
          keys.slice(0, -1).reduce((record, key) => (record[key] ||= {}), slate)[keys.at(-1)] = value
        }
        slate.revision = (slate.revision ?? 0) + 1
        return { matchedCount: 1 }
      },
      async insertOne(row) {
        slates.push(structuredClone(row))
        return { insertedId: row._id }
      },
    },
    events: { insertOne: async () => {} },
    now: () => 2000,
  })
  let ids = 0
  const deps = {
    apiTokens: service,
    authorizeTokenForSlate: service.authorizeTokenForSlate,
    applySlateOperationPlanToJSON: applyPlanToJSON,
    saveCore,
    operationRuns: { findOneAsync: async () => null, insertAsync: async (run) => runs.push(run) },
    async resolveSlateForUser(shareId, userId) {
      const slate = byShareId(shareId)
      if (!slate) return null
      const owner = slate.userId === userId
      const grant = grants.docs.find((g) => g.slateId === slate._id && g.userId === userId)
      return { slate: structuredClone(slate), canRead: owner || Boolean(grant), canEdit: owner || grant?.slateAccessPermissionId === 'EDIT' }
    },
    loadUser: (userId) => users.findOneAsync({ _id: userId }),
    generateShareId: async () => `new${(ids += 1)}`,
    publishedPresentation: async () => null,
    newId: () => `id-${(ids += 1)}`,
    appOrigin: () => 'https://app.example',
  }
  const idempotencyRows = memoryDriverCollection()
  const build = () => createAppRegistry({ deps, now: () => 3000, idempotency: createIdempotencyStore({ collection: idempotencyRows, now: () => 3000 }) })
  const authenticate = async (req) => principalFromToken(await service.authenticateApiRequest(req))
  const mint = (scopes = ['slates:read', 'slates:write'], userId = 'owner') => service.createApiToken({ userId, name: 'Agent', scopes })
  return { slates, runs, build, authenticate, mint, byShareId, users, deps }
}

beforeEach(() => {
  world = makeWorld()
})

const person = (userId) => principalFromUser(world.users.docs.find((u) => u._id === userId), API_TOKEN_SCOPES)

test('security.get, .set and .draw are actions with a route, a tool, a Meteor method and an audit entry', () => {
  const contract = buildContract(world.build())
  const byId = (id) => contract.actions.find((a) => a.id === id)
  assert.deepEqual([byId('security.get').http.method, byId('security.get').http.path], ['GET', '/api/v1/slates/{shareId}/security'])
  assert.deepEqual([byId('security.set').http.method, byId('security.set').http.path], ['POST', '/api/v1/slates/{shareId}/security'])
  assert.deepEqual([byId('security.draw').http.method, byId('security.draw').http.path], ['POST', '/api/v1/slates/security/draw'])
  assert.deepEqual(['security.get', 'security.set', 'security.draw'].map((id) => byId(id).tool.name), ['get_slate_security', 'set_slate_security', 'draw_security_slate'])
  assert.equal(byId('security.get').tool.annotations.readOnlyHint, true)
  // set_slate_security overwrites the properties it names, so a host asks first (f4fb2ce5, MCP directory hints G3)
  assert.equal(byId('security.set').tool.annotations.destructiveHint, true)
  assert.equal(actions.find((a) => a.id === 'security.set').destructive, false, 'the hint asks a host first; the exec gate still holds nothing')
  for (const id of ['security.get', 'security.set', 'security.draw']) assert.ok(actions.find((a) => a.id === id).mounts.ddp, id)
  assert.ok(ACTION_AUDIT['security.set'] && ACTION_AUDIT['security.draw'])
})

test('an agent sets properties with a token and reads them back with their checks; a reader may read, not write', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const set = await call('/api/v1/slates/demo/security', {
    token, method: 'POST',
    body: { notes: { zone: { element: 'boundary' }, browser: { element: 'actor' }, api: { element: 'process' } }, lines: { 'browser->api': { protocol: 'http', inTransit: 'none' } } },
  })
  assert.equal(set.status, 200, JSON.stringify(set.body))
  assert.equal(set.body.revision, 1)
  assert.ok(set.body.findings.some((f) => f.key === 'boundary-plain:browser->api'))
  assert.deepEqual(world.byShareId('demo').security.lines, { 'browser->api': { inTransit: 'none', protocol: 'http' } })
  assert.deepEqual(world.byShareId('demo').nodes.map((n) => n.options.text), ['Our cloud', 'Browser', 'API', 'Database', 'A sticky note'], 'notes untouched')
  const got = await call('/api/v1/slates/demo/security', { token })
  assert.equal(got.status, 200)
  assert.equal(got.body.security.notes.zone.element, 'boundary')
  assert.equal(got.body.zones.api, 'zone')
  assert.match(got.body.markdown, /\| Browser \| API \| HTTP/)
  const reader = await world.mint(['slates:read', 'slates:write'], 'reader')
  assert.equal((await call('/api/v1/slates/demo/security', { token: reader.token })).status, 200)
  const refused = await call('/api/v1/slates/demo/security', { token: reader.token, method: 'POST', body: { notes: { api: { element: 'datastore' } } } })
  assert.equal(refused.status, 403)
  const bad = await call('/api/v1/slates/demo/security', { token, method: 'POST', body: { notes: { ghost: { element: 'process' } } } })
  assert.equal(bad.status, 400)
  assert.equal(bad.body.error.code, 'invalid_security')
  const unknown = await call('/api/v1/slates/demo/security', { token, method: 'POST', body: { lines: { 'browser->api': { protocol: 'https' } } } })
  assert.equal(unknown.status, 400)
})

test('labelLines writes each changed line\'s properties as its label, saved and replayed on open canvases', async () => {
  const registry = world.build()
  const out = await registry.run(person('owner'), 'security.set', { shareId: 'demo', lines: { 'api->db': { protocol: 'sql', inTransit: 'tls', data: ['health'] } }, labelLines: true })
  assert.equal(out.body.labeled, 1)
  const line = world.byShareId('demo').nodes.find((n) => n.options.id === 'api').relationships.associations.find((a) => a.id === 'api->db')
  assert.equal(line.label, 'SQL · TLS · Health data')
  assert.equal(world.runs.length, 1)
  assert.equal(world.runs[0].plan.operations[0].kind, 'update_connections')
  // Preview saves nothing.
  const preview = await registry.run(person('owner'), 'security.set', { shareId: 'demo', notes: { db: { element: 'datastore' } }, mode: 'preview' })
  assert.equal(preview.body.mode, 'preview')
  assert.equal(world.byShareId('demo').security.notes?.db, undefined)
})

test('labelLines never empties a label somebody wrote: properties that make no label leave it, and only a label made from them goes with them', async () => {
  const registry = world.build()
  const label = () => world.byShareId('demo').nodes.find((n) => n.options.id === 'api').relationships.associations.find((a) => a.id === 'api->db').label ?? ''
  const set = (lines) => registry.run(person('owner'), 'security.set', { shareId: 'demo', lines: { 'api->db': lines }, labelLines: true })
  world.byShareId('demo').nodes.find((n) => n.options.id === 'api').relationships.associations.find((a) => a.id === 'api->db').label = 'Nightly export'
  const out = await set({ ports: '5432', carries: ['data'], notes: 'Runs at 2' })
  assert.equal(out.body.labeled, 0)
  assert.equal(label(), 'Nightly export')
  await set({ protocol: 'sql' })
  assert.equal(label(), 'SQL')
  await set({ protocol: null })
  assert.equal(label(), '', 'the label it made itself says SQL no longer')
})

test('a caller naming the revision it read is refused when the properties changed since', async () => {
  const registry = world.build()
  await registry.run(person('owner'), 'security.set', { shareId: 'demo', notes: { api: { element: 'process' } } })
  await assert.rejects(registry.run(person('owner'), 'security.set', { shareId: 'demo', notes: { api: { auth: 'token' } }, expectedRevision: 0 }), (e) => e.status === 409 && e.code === 'security_changed')
  const ok = await registry.run(person('owner'), 'security.set', { shareId: 'demo', notes: { api: { auth: 'token' } }, expectedRevision: 1 })
  assert.deepEqual(ok.body.security.notes.api, { auth: 'token', element: 'process' })
})

test('security.draw makes a new private slate from a template, typed, or draws beside an existing one', async () => {
  const registry = world.build()
  const made = await registry.run(person('owner'), 'security.draw', { what: 'threat-model' })
  assert.equal(made.status, 201)
  assert.equal(made.body.url, `https://app.example/canvas/${made.body.shareId}`)
  const row = world.byShareId(made.body.shareId)
  assert.equal(row.options.name, 'Threat model: data-flow diagram')
  assert.equal(row.options.isPrivate, true)
  assert.ok(Object.keys(row.security.notes).length >= 13)
  assert.equal(made.body.typed, Object.keys(row.security.notes).length + Object.keys(row.security.lines).length)
  const beside = await registry.run(person('owner'), 'security.draw', { what: 'cra-annex-vii', shareId: 'demo' })
  assert.equal(beside.body.revision, 1)
  const demo = world.byShareId('demo')
  assert.ok(demo.nodes.some((n) => n.options.id === 'sec_device'))
  assert.ok(demo.nodes.some((n) => n.options.id === 'api'), 'its own notes stay')
  assert.ok(world.runs.length >= 1, 'open canvases replay the drawing')
  const preview = await registry.run(person('owner'), 'security.draw', { what: 'fda-views', mode: 'preview' })
  assert.equal(preview.body.shareId, null)
  assert.ok(preview.body.notes > 20)
  await assert.rejects(registry.run(person('owner'), 'security.draw', { what: 'threat-model', shareId: 'gallery' }), (e) => e.status === 400)
  await assert.rejects(registry.run(person('guest'), 'security.draw', { what: 'threat-model' }), (e) => e.status >= 400)
  await assert.rejects(registry.run(person('owner'), 'security.draw', { what: 'stride' }), (e) => e.status === 400)
  await assert.rejects(registry.run(person('owner'), 'security.draw', { what: 'architecture' }), (e) => e.status === 400)
})

test('security.draw draws a repository\'s component view and STRIDE prompts beside typed parts', async () => {
  const registry = world.build()
  const model = { repo: 'acme/shop', services: [{ key: 'a', label: 'api', kind: 'service' }, { key: 'b', label: 'db', kind: 'store' }], serviceEdges: [{ from: 'a', to: 'b', protocol: 'sql' }] }
  const made = await registry.run(person('owner'), 'security.draw', { what: 'architecture', architecture: model, name: 'Shop' })
  const row = world.byShareId(made.body.shareId)
  assert.equal(row.options.name, 'Shop')
  assert.deepEqual(Object.values(row.security.lines), [{ protocol: 'sql' }])
  await assert.rejects(registry.run(person('owner'), 'security.draw', { what: 'stride', shareId: 'demo' }), (e) => e.status === 422)
  await registry.run(person('owner'), 'security.set', { shareId: 'demo', notes: { api: { element: 'process' } } })
  const stride = await registry.run(person('owner'), 'security.draw', { what: 'stride', shareId: 'demo' })
  assert.equal(stride.body.notes, 1)
  assert.match(stride.body.message, /STRIDE prompts for 1 part/)
  const again = await registry.run(person('owner'), 'security.draw', { what: 'stride', shareId: 'demo' })
  assert.deepEqual([again.body.notes, again.body.revision], [0, stride.body.revision], 'nothing drawn, nothing saved')
  assert.match(again.body.message, /has its STRIDE prompts already/)
  await assert.rejects(registry.run(person('owner'), 'security.draw', { what: 'architecture', architecture: { services: [] } }), (e) => e.status === 422)
  // From files: what an agent or CI sends from a checkout.
  const files = Object.entries(ACME_FILES).map(([path, text]) => ({ path, text }))
  const fromFiles = await registry.run(person('owner'), 'security.draw', { what: 'architecture', files, repo: ACME_REPO, sha: ACME_SHA })
  const drawn = world.byShareId(fromFiles.body.shareId)
  assert.equal(drawn.options.name, `Component architecture: ${ACME_REPO}`)
  assert.ok(Object.values(drawn.security.lines).some((p) => p.protocol === 'sql'))
  await assert.rejects(registry.run(person('owner'), 'security.draw', { what: 'architecture', files, architecture: model }), (e) => e.status === 400)
  await assert.rejects(registry.run(person('owner'), 'security.draw', { what: 'architecture', files: [{ path: 'README.md', text: 'hi' }] }), (e) => e.status === 422)
  await assert.rejects(registry.run(person('owner'), 'security.draw', { what: 'threat-model', repo: 'a/b' }), (e) => e.status === 400)
})

test('files are read only for someone who may draw there, and the slate and the rights count as they are after the reading', async () => {
  const files = [{ path: 'docker-compose.yml', text: 'services:\n  api: { image: api }\n  db: { image: postgres }\n' }]
  const registry = world.build()
  const { deps } = world
  let read = 0
  let meanwhile = () => {}
  deps.readComponents = async (list, { repo }) => { read += 1; meanwhile(); return modelOfFiles(list, { repo }) }
  deps.placeSlate = async (user, projectId) => {
    if (projectId !== 'projectOurs000001') throw problem(404, 'not_found', 'no')
    return { projectId, orgId: null }
  }
  // (a guest is refused by the registry already; the action refuses one itself too, before anything is read)
  const as = (userId) => ({ ...person('owner'), userId })
  const draw = (who, more = {}) => registry.run(who, 'security.draw', { what: 'architecture', files, ...more })
  const slates = world.slates.length
  for (const [who, more, status] of [
    [person('guest'), {}, 403], [as('guest'), {}, 403], [as('guest'), { mode: 'preview' }, 403], [as('nobody'), {}, 403], [person('reader'), { shareId: 'demo' }, 404],
    [person('owner'), { shareId: 'missing' }, 404], [person('owner'), { shareId: 'gallery' }, 400], [person('owner'), { projectId: 'projectTheirs0001' }, 404],
  ]) await assert.rejects(draw(who, more), (e) => { assert.equal(e.status, status, `${who.kind} ${who.userId} ${JSON.stringify(more)}: ${e.message}`); return true })
  assert.equal(read, 0, 'none of them had a file read')
  // what changed while the files were read counts
  const demo = world.byShareId('demo')
  meanwhile = () => { demo.userId = 'someone' }
  await assert.rejects(draw(person('owner'), { shareId: 'demo' }), (e) => e.status === 404)
  demo.userId = 'owner'
  meanwhile = () => { deps.placeSlate = async () => { throw problem(403, 'forbidden', 'no') } }
  await assert.rejects(draw(person('owner'), { projectId: 'projectOurs000001' }), (e) => e.status === 403)
  assert.deepEqual([read, world.slates.length, world.runs.length], [2, slates, 0], 'and nothing was drawn')
  meanwhile = () => {}
  const drawn = await draw(person('owner'), { shareId: 'demo' })
  assert.deepEqual([drawn.body.lines, world.byShareId('demo').revision], [0, 1])
})

// ─── Copies, forks and the library ─────────────────────────────────────

test('a copy and a library version (what a fork is made from) carry the security properties, without the revision they changed at', () => {
  const security = { v: 1, changed: 57, notes: { api: { element: 'process' } }, lines: { 'api->db': { protocol: 'sql', inTransit: 'tls' } } }
  const source = { _id: 's', shareId: 'x', userId: 'owner', revision: 57, ...sample(), security }
  const { changed: _changed, ...kept } = security
  const copy = copyDocument(source, { id: 'c', shareId: 'y', user: { _id: 'other' }, now: 1 })
  assert.deepEqual(copy.security, kept)
  assert.deepEqual(snapshotSlate(source).security, kept)
  assert.equal(source.security.changed, 57, 'the source is left as it is')
})

test('a copy of a slate whose properties changed at revision 57 takes security.set with the revision security.get answers', async () => {
  world.slates[0].security = { v: 1, changed: 57, notes: { api: { element: 'process' } }, lines: {} }
  world.slates[0].revision = 57
  const registry = world.build()
  const made = await registry.run(person('owner'), 'slates.copy', { shareId: 'demo', name: 'Copy' })
  const { shareId } = made.body
  assert.equal(world.byShareId(shareId).revision, 1)
  assert.equal(world.byShareId(shareId).security.changed, undefined)
  const read = await registry.run(person('owner'), 'security.get', { shareId })
  const set = await registry.run(person('owner'), 'security.set', { shareId, notes: { api: { auth: 'token' } }, expectedRevision: read.body.revision })
  assert.equal(set.status, 200)
  assert.deepEqual(set.body.security.notes.api, { auth: 'token', element: 'process' })
})

test('a slate that still holds a copied revision above its own is never refused for it', async () => {
  // A copy made before copies dropped it: changed 57 on a slate at revision 3.
  world.slates[0].security = { v: 1, changed: 57, notes: { api: { element: 'process' } }, lines: {} }
  world.slates[0].revision = 3
  const registry = world.build()
  const ok = await registry.run(person('owner'), 'security.set', { shareId: 'demo', notes: { api: { auth: 'token' } }, expectedRevision: 3 })
  assert.equal(ok.status, 200)
  // A real change after the read is still refused.
  await assert.rejects(registry.run(person('owner'), 'security.set', { shareId: 'demo', notes: { api: { auth: 'none' } }, expectedRevision: 3 }), (e) => e.status === 409 && e.code === 'security_changed')
})

test('two parts whose keys share their first 40 characters are two notes with two lines', () => {
  const spec = {
    name: 'Long repo',
    parts: [
      { key: 'svc:mycompany/platform:compose:payments-api', text: 'payments-api', element: 'process', auth: 'token' },
      { key: 'svc:mycompany/platform:compose:payments-worker', text: 'payments-worker', element: 'process', auth: 'none' },
      { key: 'svc:mycompany/platform:compose:postgres', text: 'postgres', element: 'datastore' },
    ],
    flows: [
      { from: 'svc:mycompany/platform:compose:payments-api', to: 'svc:mycompany/platform:compose:postgres', protocol: 'sql', inTransit: 'tls' },
      { from: 'svc:mycompany/platform:compose:payments-worker', to: 'svc:mycompany/platform:compose:postgres', protocol: 'sql', inTransit: 'none' },
    ],
    boundaries: [{ key: 'svc:mycompany/platform:compose:payments-zone', title: 'Payments', members: ['svc:mycompany/platform:compose:payments-api', 'svc:mycompany/platform:compose:payments-worker'] }],
  }
  const drawn = drawSpec(spec, { nodes: [], options: {} }, apply)
  const texts = drawn.slate.nodes.map((n) => n.options.text)
  assert.ok(texts.includes('payments-api') && texts.includes('payments-worker'), texts.join(', '))
  const ids = drawn.slate.nodes.map((n) => n.options.id)
  assert.equal(new Set(ids).size, ids.length, 'every note its own id')
  const lines = drawn.slate.nodes.flatMap((n) => n.relationships?.associations || []).filter((a) => a.parentId === n_id(drawn, 'payments-api') || a.parentId === n_id(drawn, 'payments-worker'))
  assert.equal(new Set(lines.map((l) => l.id)).size, 2, 'two lines to postgres')
  const typed = Object.entries(drawn.security.lines)
  assert.equal(typed.length, 2, 'two typed lines')
  assert.deepEqual(typed.map(([, p]) => p.inTransit).sort(), ['none', 'tls'])
  assert.equal(drawn.security.notes[n_id(drawn, 'payments-api')].auth, 'token')
  assert.equal(drawn.security.notes[n_id(drawn, 'payments-worker')].auth, 'none')
  // The same spec draws with the same ids every time.
  assert.deepEqual(drawSpec(spec, { nodes: [], options: {} }, apply).slate.nodes.map((n) => n.options.id), ids)
})
const n_id = (drawn, text) => drawn.slate.nodes.find((n) => n.options.text === text)?.options.id

function memoryCollection() {
  const docs = []
  const matches = (doc, selector) => Object.entries(selector).every(([k, v]) => doc[k] === v)
  return {
    docs,
    findOne: async (selector) => docs.find((d) => matches(d, selector)) ?? null,
    find: (selector) => ({ toArray: async () => docs.filter((d) => matches(d, selector)) }),
    insertOne: async (doc) => { docs.push(structuredClone(doc)) },
    updateOne: async (selector, { $set }) => { const d = docs.find((x) => matches(x, selector)); Object.assign(d, $set) },
  }
}

test('the templates are published library slates, typed, refreshed only when they change', async () => {
  const items = memoryCollection()
  const versions = memoryCollection()
  const events = memoryCollection()
  let n = 0
  const deps = { items, versions, events, newId: () => `e${(n += 1)}`, apply: applyPlanToJSON, now: () => 1000 }
  const first = await seedSecurityTemplates(deps)
  assert.equal(first.created.length, 3)
  for (const item of items.docs) {
    assert.equal(item.kind, 'slate')
    assert.equal(item.origin, 'builtin')
    assert.equal(item.status, 'published')
    assert.equal(item.category, 'map')
    assert.ok(item._id.startsWith(SECURITY_PREFIX))
    assert.ok(item.description.length <= 2000)
  }
  const cra = versions.docs.find((v) => v.itemId === `${SECURITY_PREFIX}eu-cyber-resilience-act-annex-vii`)
  assert.equal(cra.content.kind, 'slate')
  assert.ok(Object.keys(cra.content.slate.security.notes).length > 5)
  assert.ok(cra.content.slate.nodes.some((n) => /Annex VII 2\(a\)/.test(n.options.text)))
  const again = await seedSecurityTemplates(deps)
  assert.deepEqual([again.created.length, again.updated.length, again.unchanged.length], [0, 0, 3])
  const fewer = await seedSecurityTemplates({ ...deps, templates: SECURITY_TEMPLATES.slice(0, 2) })
  assert.deepEqual(fewer.unpublished, [`${SECURITY_PREFIX}fda-premarket-security-architecture-views`])
})

test('a signed-off version binds the security properties: a changed encryption changes its hash; the revision they changed at does not', () => {
  const base = { _id: 's', shareId: 'x', ...sample() }
  const plain = canonicalSlate(base).hash
  assert.equal(canonicalSlate({ ...base, security: { v: 1, notes: {}, lines: {} } }).hash, plain, 'no properties: the hash a slate had before they were covered')
  const typed = { ...base, security: { v: 1, changed: 4, notes: { db: { element: 'datastore', atRest: 'provider' } }, lines: { 'api->db': { protocol: 'sql', inTransit: 'tls' } } } }
  const hash = canonicalSlate(typed).hash
  assert.notEqual(hash, plain)
  assert.equal(canonicalSlate({ ...typed, security: { ...typed.security, changed: 99 } }).hash, hash, 'only changed: the same hash')
  const downgraded = structuredClone(typed)
  downgraded.security.lines['api->db'].inTransit = 'none'
  assert.notEqual(canonicalSlate(downgraded).hash, hash, 'TLS to none: a different hash')
  const atRest = structuredClone(typed)
  atRest.security.notes.db.atRest = 'none'
  assert.notEqual(canonicalSlate(atRest).hash, hash)
  // A copy's properties are its source's (a copy drops changed).
  const copied = copyDocument(typed, { id: 'c', shareId: 'y', user: { _id: 'u' }, now: 1 })
  assert.deepEqual(JSON.parse(canonicalSlate(copied).text).slate.security, JSON.parse(canonicalSlate(typed).text).slate.security)
  // Restore brings the properties back.
  const doc = JSON.parse(canonicalSlate(typed).text)
  assert.deepEqual(slateFromCanonical(doc).security.lines['api->db'], { inTransit: 'tls', protocol: 'sql' })
  assert.equal(slateFromCanonical(JSON.parse(canonicalSlate(base).text)).security, undefined)
})

test('Restore writes the signed-off version\'s security properties through the save core, for an editor', async () => {
  world.slates[0].security = { v: 1, changed: 0, notes: { db: { element: 'datastore', atRest: 'none' } }, lines: {} }
  const kept = { v: 1, notes: { db: { element: 'datastore', atRest: 'provider' } }, lines: { 'api->db': { protocol: 'sql', inTransit: 'tls' } } }
  const version = canonicalSlate({ ...world.slates[0], security: kept })
  world.deps.attestations = {
    contentFor: async (principal, id) => {
      if (id !== 'att000000000000000001') throw Object.assign(new Error('nope'), { status: 404, code: 'not_found' })
      return { json: version.text, shareId: 'demo', contentHash: version.hash }
    },
  }
  const registry = world.build()
  const out = await registry.run(person('owner'), 'attestations.restoreSecurity', { attestationId: 'att000000000000000001' })
  assert.equal(out.body.ok, true)
  const stored = world.byShareId('demo')
  assert.deepEqual({ notes: stored.security.notes, lines: stored.security.lines }, { notes: kept.notes, lines: kept.lines })
  assert.equal(stored.security.changed, stored.revision, 'changed at this save')
  assert.equal(canonicalSlate(stored).hash, version.hash, 'the slate is the signed-off version again')
  // A reader cannot.
  await assert.rejects(registry.run(person('reader'), 'attestations.restoreSecurity', { attestationId: 'att000000000000000001' }), (e) => e.status === 404)
  // A version without properties clears them.
  const bare = canonicalSlate({ ...world.slates[0], security: undefined })
  world.deps.attestations.contentFor = async () => ({ json: bare.text, shareId: 'demo', contentHash: bare.hash })
  await world.build().run(person('owner'), 'attestations.restoreSecurity', { attestationId: 'att000000000000000001' })
  assert.deepEqual(world.byShareId('demo').security.notes, {})
})
