// The architecture spec with no agent (owner 2026-12-01, Living architecture redesign S2): a tree
// from System context down to each container's components, every code file owned once, every flow
// with evidence, at most 9 / 12 / 5-12 boxes per level, plain names (never a file's), the same spec
// for the same code in any order, and SPEC.md for people to read. The last tests read a frozen copy
// of this repository's facts (scripts/fixtures/architecture/slatebox-main.facts.json).
// Run: node --test scripts/architecture-spec.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildModel, scanFiles } from '../web/app/imports/api/common/architecture/model.mjs'
import { globsFor, humanize, MIN_COMPONENT_FILES, rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { fileLike, ownsFile, SPEC_LIMITS, validateSpec } from '../web/app/imports/api/common/architecture/spec.mjs'
import { renderSpecMd } from '../web/app/imports/api/common/architecture/spec-md.mjs'

const codeFiles = (model) => model.modules.flatMap((m) => m.files).sort()
const byKey = (spec) => new Map(spec.elements.map((e) => [e.key, e]))

// a monorepo: a web app and an API (each with folders), a worker, a CLI package, scripts and assets
function monorepo() {
  const files = {
    'package.json': JSON.stringify({ name: 'acme', private: true, workspaces: ['packages/*'] }),
    'packages/cli/package.json': JSON.stringify({ name: 'acme-cli', bin: { acme: 'bin/acme.mjs' } }),
    'packages/cli/bin/acme.mjs': "import { run } from '../src/run.mjs'\nrun(process.env.ACME_TOKEN)\n",
    'packages/cli/src/run.mjs': 'export const run = () => 1\n',
    'compose.yaml': 'services:\n  api:\n    build: ./api\n    environment:\n      DATABASE_URL: postgres://db:5432/acme\n      STRIPE_SECRET_KEY: x\n    depends_on: [db]\n  proxy:\n    image: caddy:2\n    depends_on: [api]\n    ports: ["443:443"]\n  db:\n    image: postgres:16\n',
    'scripts/release.mjs': "import '../api/server.js'\n",
    'web/public/sw.js': 'self.x = 1\n',
  }
  const areas = ['billing', 'accounts', 'boards', 'search', 'files', 'teams']
  for (const a of areas) {
    for (let k = 0; k < 4; k++) files[`api/${a}/${a}-${k}.js`] = `import '../db/client.js'\n${k ? `import './${a}-0.js'\n` : ''}${a === 'billing' && !k ? "import Stripe from 'stripe'\n" : ''}`
    for (let k = 0; k < 3; k++) files[`web/${a}/${a}-view-${k}.jsx`] = `import '../shared/ui.jsx'\n`
  }
  files['api/db/client.js'] = 'export const db = 1\n'
  files['api/server.js'] = areas.map((a) => `import './${a}/${a}-0.js'`).join('\n')
  files['api/health.js'] = "import './db/client.js'\n"
  files['web/shared/ui.jsx'] = 'export const ui = 1\n'
  return new Map(Object.entries(files))
}
const modelOf = (files, repo = 'acme/platform') => {
  const { facts, context } = scanFiles(files)
  return { model: buildModel({ repo, sha: 'a'.repeat(40), facts, context }), context }
}

test('a monorepo: people, the system and outside systems; containers from deploy units and packages; components from folders; every file owned once', () => {
  const { model, context } = modelOf(monorepo())
  const spec = rulesSpec(model, { context })
  assert.deepEqual(validateSpec(spec, { files: codeFiles(model) }), [])
  const el = byKey(spec)
  const names = (list) => list.map((k) => el.get(k).name)
  assert.deepEqual(names(spec.views.context), ['Users', 'Admins', 'Platform', 'Stripe'])
  assert.deepEqual(names(spec.views.containers).sort(), ['API', 'Acme CLI', 'PostgreSQL', 'Proxy', 'Web'])
  // the API (24 + 3 files) has components by folder, none named after a file
  const api = spec.elements.find((e) => e.kind === 'container' && e.name === 'API')
  const parts = spec.views.components[api.key].map((k) => el.get(k))
  assert.ok(parts.length >= SPEC_LIMITS.componentsMin && parts.length <= SPEC_LIMITS.componentsMax, `${parts.length} components`)
  for (const p of parts) assert.ok(!fileLike(p.name) && !/\.(m?js|jsx)$/.test(p.name), p.name)
  assert.ok(parts.some((p) => p.name === 'Billing'))
  // tooling and assets are counted, not drawn
  assert.deepEqual(spec.notDrawn.globs, ['scripts/**', 'web/public/**'])
  assert.equal(spec.notDrawn.files, 2)
  // flows only with evidence: compose references, imports, the Stripe SDK
  const flows = spec.flows.map((f) => `${el.get(f.from).name} -> ${el.get(f.to).name}: ${f.intent} [${f.protocol}] ${f.evidence[0].kind}`)
  assert.ok(flows.includes('Proxy -> API: routes requests to [HTTPS] compose'), flows.join('\n'))
  assert.ok(flows.includes('API -> PostgreSQL: reads and writes [SQL] compose'))
  assert.ok(flows.includes('Billing -> Stripe: charges and meters [HTTPS] sdk'))
  assert.ok(flows.includes('Users -> Proxy: works in the browser [HTTPS] compose'))
  assert.ok(spec.flows.every((f) => f.evidence.length > 0))
})

test('the same code in any order gives the same spec, byte for byte', () => {
  const { model, context } = modelOf(monorepo())
  const first = JSON.stringify(rulesSpec(model, { context }))
  const shuffle = (list) => [...list].reverse()
  const ev = model.evidence
  const mixed = {
    ...model,
    modules: shuffle(model.modules).map((m) => ({ ...m, files: shuffle(m.files) })),
    fileEdges: shuffle(model.fileEdges),
    evidence: { ...ev, services: shuffle(ev.services), packages: shuffle(ev.packages), dockerfiles: shuffle(ev.dockerfiles), vendors: shuffle(ev.vendors), env: Object.fromEntries(shuffle(Object.entries(ev.env))) },
  }
  assert.equal(JSON.stringify(rulesSpec(mixed, { context })), first)
  // and the files read in another order build the same model
  const files = monorepo()
  const reversed = new Map([...files].reverse())
  const again = modelOf(reversed)
  assert.equal(JSON.stringify(rulesSpec(again.model, { context: again.context })), first)
})

test('past 12 parts, the smallest code is shown together; globs name exactly the files owned', () => {
  const files = new Map([['package.json', '{"name":"many"}']])
  for (let k = 0; k < 16; k++) files.set(`part${String(k).padStart(2, '0')}/index.js`, k ? `import '../part00/index.js'\n` : '')
  const { model, context } = modelOf(files, 'acme/many')
  const spec = rulesSpec(model, { context })
  assert.ok(spec.views.containers.length <= SPEC_LIMITS.containers, `${spec.views.containers.length} containers`)
  assert.deepEqual(validateSpec(spec, { files: codeFiles(model) }), [])
  assert.ok(spec.elements.some((e) => e.name === 'Other code'))
  // globsFor: a folder all mine is one glob; a folder shared is its files
  assert.deepEqual(globsFor(['a/x.js', 'a/y.js', 'b/z.js'], ['a/x.js', 'a/y.js', 'b/z.js', 'b/w.js']), ['a/**', 'b/z.js'])
  assert.equal(humanize('ai-control'), 'Agent control')
  assert.equal(humanize('oauth'), 'OAuth')
})

const snapshot = () => {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  return { model, spec: rulesSpec(model, { context: snap.context }) }
}

test('this repository (frozen facts): a valid spec within every cap; App server has 5 to 12 components with plain names; tooling is not drawn', () => {
  const { model, spec } = snapshot()
  const files = codeFiles(model)
  assert.deepEqual(validateSpec(spec, { files }), [])
  const el = byKey(spec)
  assert.ok(spec.views.context.length <= SPEC_LIMITS.context)
  assert.ok(spec.views.containers.length <= SPEC_LIMITS.containers)
  const l2 = spec.views.containers.map((k) => el.get(k).name)
  for (const n of ['Proxy', 'Browser app', 'App server', 'Collab relay', 'MongoDB', 'Database setup', 'MCP server']) assert.ok(l2.includes(n), `${n} in ${l2.join(', ')}`)
  const l1 = spec.views.context.map((k) => el.get(k).name)
  for (const n of ['Users', 'Outside agents', 'Slatebox', 'Model providers', 'Stripe']) assert.ok(l1.includes(n), `${n} in ${l1.join(', ')}`)
  const server = spec.elements.find((e) => e.name === 'App server')
  const parts = spec.views.components[server.key]
  assert.ok(parts.length >= 5 && parts.length <= 12, `${parts.length} components`)
  // every code container big enough has its components, within 5 to 12
  for (const c of spec.elements.filter((e) => e.kind === 'container' && e.files >= MIN_COMPONENT_FILES)) {
    const list = spec.views.components[c.key] || []
    assert.ok(list.length >= 5 && list.length <= 12, `${c.name}: ${list.length}`)
  }
  for (const e of spec.elements) {
    assert.ok(!fileLike(e.name), `${e.name} is not a file`)
    assert.match(e.name, /^[A-Z][\w' -]*$/, `"${e.name}" reads as a plain name`)
    assert.ok(e.name.split(/\s+/).length <= 4)
  }
  // tooling, test support, build files and assets: counted, owned by nothing drawn
  assert.ok(spec.notDrawn.files > 100, `${spec.notDrawn.files} files not drawn`)
  const owners = spec.elements.filter((e) => e.kind === 'component' || (e.kind === 'container' && !spec.views.components[e.key]))
  for (const f of files.filter((x) => /^(scripts|self-host)\//.test(x) || /^web\/app\/(scripts|public|private)\//.test(x))) assert.ok(!owners.some((o) => ownsFile(o, f)), `${f} is not drawn`)
  // (restated 2026-12-01, redesign S8: the words carry no count, so a tooling file added changes no slate;
  // the count is spec.notDrawn.files, asserted above)
  assert.equal(spec.legend[0], 'Not drawn: tooling, test support, build files and assets.')
  // the flows between deploy units, each shown by the code or the compose file
  const upper = spec.flows.filter((f) => el.get(f.from).kind !== 'component' && el.get(f.to).kind !== 'component').map((f) => `${el.get(f.from).name} -> ${el.get(f.to).name}`)
  for (const f of ['Users -> Proxy', 'Proxy -> App server', 'Browser app -> App server', 'App server -> MongoDB', 'Collab relay -> MongoDB', 'Database setup -> MongoDB', 'Outside agents -> MCP server']) assert.ok(upper.includes(f), f)
})

test('SPEC.md reads top to bottom in plain words: the same spec gives the same file', () => {
  const { spec } = snapshot()
  const md = renderSpecMd(spec)
  assert.equal(renderSpecMd(spec), md)
  for (const h of ['# Slatebox architecture', '## System context', '## Containers', '### App server', '## How the parts talk', '## Not drawn']) assert.ok(md.includes(`\n${h}\n`) || md.startsWith(`${h}\n`), h)
  for (const k of spec.views.containers) assert.ok(md.includes(spec.elements.find((e) => e.key === k).name))
  assert.doesNotMatch(md, /\bAI\b/, 'says agent, not AI')
  assert.doesNotMatch(md, /\b(colour|behaviour|organisation|licence|favourite|analyse)\b/i, 'US spelling')
  assert.match(md, /- Browser app → App server: calls methods and subscribes \(DDP\)/)
  const linked = renderSpecMd(spec, { slateUrl: (k) => (k === spec.views.containers[0] ? 'https://app.slatebox.com/canvas/x' : null) })
  assert.match(linked, /\| \[Proxy\]\(https:\/\/app\.slatebox\.com\/canvas\/x\) \|/)
})
