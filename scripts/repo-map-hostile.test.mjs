// Repositories made to hurt the server that reads them, or to speak through it: each of these did, before its fix.
import assert from 'node:assert/strict'
import test from 'node:test'
import { performance } from 'node:perf_hooks'
import { deflateSync } from 'node:zlib'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { planMap } from '../web/app/imports/api/common/repo-map/map.mjs'
import { cardOf } from '../web/app/imports/api/common/repo-map/layout.mjs'
import { holdsSecret, pathHoldsSecret } from '../web/app/imports/api/common/repo-map/secrets.mjs'
import { slateContent } from '../web/app/imports/api/common/repo-map/slate.mjs'
import { GIT_LIMITS, listFiles, openRepo, readPack } from '../web/app/server/repo-map/git-source.mjs'
import { embedPage, mapPage } from '../web/app/server/repo-map/page.mjs'
import { readMap } from '../web/app/server/repo-map/worker.mjs'
import { GRAPH_LIMITS, mentions } from '../web/app/imports/api/common/repo-map/graph.mjs'
import { FILE_IMPORTS, readCode } from '../web/app/imports/api/common/repo-map/read-code.mjs'
import { fakeGitHub, oid, pack, repository, treeOf } from './lib/fake-git.mjs'
import { LARGE } from './lib/repo-map-large.mjs'

const mapOf = (files) => planMap({ repo: 'a/b', sha: 'a'.repeat(40), branch: 'main', paths: Object.keys(files) }).finish(new Map(Object.entries(files)))

test('a great many very small folders take the memory of small things', () => {
  // zlib keeps 16 KB for each object it is not told the size of: 60,000 one-file folders (1.5 MB) took 1.8 GB
  const id = 'a'.repeat(40)
  const many = pack(Array.from({ length: 20000 }, (_, i) => ({ type: 'tree', data: treeOf([['100644', `f${i}`, id]]) })))
  const objects = readPack(many, { maxObject: GIT_LIMITS.treeBytes })
  assert.equal(objects.size, 20000)
  let held = 0
  for (const buffer of new Set([...objects.values()].map((o) => o.data.buffer))) held += buffer.byteLength
  assert.ok(held < 20 * 1024 * 1024, `${held} bytes held`)
  assert.equal(readPack(many, { maxObjects: 100 }).size, 100, 'and no more of them than the limit')
})

test('a large folder of things that are no files, under a great many names, ends at its limit', () => {
  const id = 'a'.repeat(40)
  const big = treeOf(Array.from({ length: 5000 }, (_, i) => ['160000', `m${i}`, id]))
  const objects = new Map([[oid('tree', big), { type: 'tree', data: big }]])
  const root = treeOf(Array.from({ length: 5000 }, (_, i) => ['40000', `d${i}`, oid('tree', big)]))
  objects.set(oid('tree', root), { type: 'tree', data: root })
  const t = performance.now()
  assert.equal(listFiles(objects, oid('tree', root)).truncated, true)
  assert.ok(performance.now() - t < 3000)
})

test('half a million blank lines, quotes or brackets in any file take no pattern long', () => {
  const names = ['setup.py', 'Dockerfile', 'Procfile', 'src/foo.py', 'package.json', 'tsconfig.json', 'go.mod', 'composer.json', 'pom.xml', 'k8s/a.yaml', 'docker-compose.yml', 'README.md', 'AGENTS.md', 'src/main.py', 'src/main.ex', 'src/main.ts', 'src/main.c', 'src/Main.java']
  for (const name of names) for (const unit of ['\n', ' \n', ' ', '\r', '{', '"', '<!--', '/*', '#\n']) {
    const files = { 'src/a.js': 'x', 'src/b.go': 'package a\n', [name]: unit.repeat(500000 / unit.length) }
    const t = performance.now()
    mapOf(files)
    assert.ok(performance.now() - t < 4000, `${name} of ${JSON.stringify(unit)}: ${Math.round(performance.now() - t)} ms`)
  }
})

// each of these took 7 to 30 seconds, or 4 on the reader before it
test('no line made to be long, no crowd of files or folders keeps a reading busy', async (t) => {
  const rest = { 'src/a.js': 'x', 'src/b.go': 'package a\n' }
  const crowd = (n, make) => Object.fromEntries(Array.from({ length: n }, (_, i) => make(i)).flat())
  const cases = {
    'blank lines before setup(': { 'setup.py': '\n'.repeat(200000) },
    'a class that never opens': { 'src/foo.py': `class Foo(\n${':#'.repeat(190000)}\rx\n` },
    'long lines of spaces': crowd(100, (i) => [[`src/p${i}.js`, `${' '.repeat(19900)}x${i}`]]),
    'comments that never end': crowd(100, (i) => [[`src/p${i}.js`, `${'/*'.repeat(9900)}x${i}`]]),
    'twenty thousand folders of tools': crowd(20000, (i) => [[`d${i}/a.js`, 'x'], [`d${i}/tools/b.js`, 'x']]),
    'tools within tools': crowd(3000, (i) => [[`${'tools/'.repeat(60)}d${i}/tools/a.js`, 'x']]),
    'apps that are never mounted': { 'src/foo.js': 'createApp('.repeat(40000) },
    'a kernel\'s start, again and again': { 'src/main.c': `asmlinkage ${'void '.repeat(80000)}` },
    'start commands without end': crowd(900, (i) => [[`d${i}/Dockerfile`, `CMD ["python", "${'a/'.repeat(80)}server.py"]\n`.repeat(400)], [`d${i}/server.py`, 'x = 1\n']]),
  }
  for (const [name, files] of Object.entries(cases)) await t.test(name, () => {
    const from = performance.now()
    mapOf({ ...rest, ...files })
    assert.ok(performance.now() - from < 2500, `${name}: ${Math.round(performance.now() - from)} ms`)
  })
})

test('a file whose ending is the name of something every object has', () => {
  for (const ext of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    const map = mapOf({ [`src/a.${ext}`]: 'x', 'src/b.js': 'export default 1\n', 'src/c.js': "import './b.js'\n" })
    assert.deepEqual(map, structuredClone(map))
    assert.ok(map.languages.every((l) => typeof l.name === 'string'))
  }
})

test('a reading GitHub turns away part way is no map: half a repository is never kept', async () => {
  const git = repository(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`src/a${i}.js`, `export const a${i} = 1\n`])))
  const whole = fakeGitHub({ 'a/b': git })
  let n = 0
  const post = async (at, body, options) => (++n > 1 ? { status: 429, retryAfter: 30, location: null, body: Buffer.alloc(0), cut: false } : whole(at, body, options))
  await assert.rejects(readMap({ owner: 'a', name: 'b', repo: 'a/b', sha: git.sha, branch: 'main' }, { open: (a, o) => openRepo(a, { ...o, post }), deadline: Date.now() + 5000 }), (e) => e.code === 'busy' && e.retryAfter === 30)
})

test('a folder of screens is an interface, whatever its name says', () => {
  const roleIn = (ext) => {
    const files = {}
    for (const n of ['a', 'b', 'c', 'd', 'e']) for (const d of ['metrics', 'store', 'forms', 'cards']) files[`src/${d}/${n}.${ext}`] = `import x from '../forms/a'\nexport const ${n} = 1\n`
    return mapOf(files).boxes.find((b) => b.name === 'metrics')?.role
  }
  assert.equal(roleIn('tsx'), 'ui')
  assert.equal(roleIn('ts'), 'observability')
})

test('with no path, the share picture still joins its boxes', () => {
  const files = {}
  for (const d of ['alpha', 'beta', 'gamma', 'delta']) for (const n of ['a', 'b', 'c']) files[`src/${d}/${n}.js`] = d === 'alpha' ? 'export const x = 1\n' : `import { x } from '../alpha/${n}.js'\nexport const y = x\n`
  const map = mapOf(files)
  assert.deepEqual(map.way, [])
  assert.ok(cardOf(map).lines.length >= 3, String(cardOf(map).lines.length))
})

test('a list of databases to look for is not a use of them', () => {
  const names = (files) => mapOf(files).boxes.filter((b) => b.kind === 'store').map((b) => b.name).sort()
  const rest = { 'src/b.js': "import './a.js'\n", 'src/c.js': "import './b.js'\n" }
  assert.deepEqual(names({ 'src/a.js': "const KINDS = [/jdbc:postgresql:/, /jdbc:mysql:/, /jdbc:sqlite:/, /jdbc:sqlserver:/]\n", ...rest }), [])
  assert.deepEqual(names({ 'src/a.js': "connect('jdbc:postgresql:' + host)\n", ...rest }), ['PostgreSQL'])
})

// made here from pieces, so no scanner takes this file for a leak
const KEYS = {
  aws: `AKIA${'IOSFODNN7EXAMPLE'}`, github: `gh${'p_'}${'aB3dE6gH9jK2mN5pQ8sT1vW4yZ7xC0eF2hJ4'}`, db: `postgres://${'admin:hunter2secret'}@db.internal/shop`,
  stripe: `sk_${'live_'}${'4eC39HqLyjWDarjtT1zdp7dc'}`, slack: `xox${'b-'}${'123456789012-abcdefghijkl'}`, random: 'q7Rt2LmX9vBn4KzP1wYc8DsF3gHj6',
}
test('what looks like a key, a password or a connection string is not said anywhere', async () => {
  const k = KEYS
  const files = {
    'README.md': `# Shop\n\nA shop whose default database is ${k.db} and is good.\n`,
    'package.json': JSON.stringify({ name: 'shop', workspaces: ['packages/*'], description: `The shop, with the key ${k.aws} for uploads` }),
    'packages/api/package.json': JSON.stringify({ name: '@shop/api', description: `Answers pages, sign in as admin with password hunter22 for now`, dependencies: { pg: '8', express: '4' } }),
    'packages/api/src/server.js': `// The server. Uses token ${k.github} to call the API.\nimport express from 'express'\nimport pg from 'pg'\nimport '@shop/core'\nexpress().listen(3)\n`,
    [`packages/${k.stripe}/package.json`]: JSON.stringify({ name: k.stripe }),
    [`packages/${k.stripe}/index.js`]: "import '@shop/core'\n",
    'packages/core/package.json': JSON.stringify({ name: '@shop/core', description: `Core parts of the shop ${k.slack}` }),
    'packages/core/index.js': 'export default 1\n',
    [`packages/core/${k.random}.js`]: "import './index.js'\n",
    'docker-compose.yml': `services:\n  api:\n    build: packages/api\n    environment:\n      DB: ${k.db}\n    depends_on: ["${k.aws}"]\n  "${k.aws}":\n    image: redis\n  "store ${k.github}":\n    image: own/${k.random}\n`,
    'AGENTS.md': `# Guide\n\n- \`packages/core\`: keeps the bearer token ${k.random} and prices\n`,
  }
  const git = repository(files)
  const value = await readMap({ owner: 'a', name: 'b', repo: 'a/b', sha: git.sha, branch: k.github }, { open: (a, o) => openRepo(a, { ...o, post: fakeGitHub({ 'a/b': git }) }), deadline: Date.now() + 5000 })
  assert.ok(value.map.boxes.length >= 2 && value.layouts)
  const slate = slateContent(value.map, { apply: applyPlanToJSON, origin: 'https://box.test', layout: value.layouts.wide })
  for (const [where, out] of Object.entries({ map: value, page: mapPage(value, { origin: 'https://box.test' }), embed: embedPage(value, { origin: 'https://box.test' }), slate })) {
    const text = typeof out === 'string' ? out : JSON.stringify(out)
    for (const [kind, key] of Object.entries({ ...k, word: 'hunter2' })) assert.ok(!text.includes(key) && !text.includes(key.slice(0, 20)), `${kind} in the ${where}`)
  }
})

test('ordinary words about keys and passwords are still said', () => {
  for (const said of ['Password hashing with bcrypt', 'Handles OAuth2 token refresh for users', 'Auth tokens, sessions and API keys', 'Token parser and lexer', 'Implements login for the web app', 'Kubernetes v1beta1 secrets controller']) assert.equal(holdsSecret(said), false, said)
  for (const path of ['src/password-reset/token1.ts', 'db/migrations/1762177736257-AddWorkflowDescriptionColumn.ts', 'fonts/Inter-20cc1bbf50e7efb442756cb605672c1f.woff2', 'pkg/storage/key_path_reconciliation_test.go']) assert.equal(pathHoldsSecret(path), false, path)
  for (const said of ['The key is ' + KEYS.aws, 'Bearer abcdef123456', 'Server=db;User=sa;Password=Passw0rd!', 'Login is `root` / `toor123`', 'API key: abcdefgh']) assert.equal(holdsSecret(said), true, said)
})

test('keys in the shapes they leak in, and the words people write beside them', () => {
  const hex = '3f9a1c5e7b2d4f6081a3c5e7f9b1d3f5'
  const j = (...parts) => parts.join('')
  for (const said of [
    j('uses wJalrXUtnFEMI/', 'K7MDENG/bPxRfiCYEXAMPLEKEY for uploads'), 'DB_PASSWORD=hunter2', 'the default password is letmein', 'Log in with admin/admin123', 'Passwort: geheim123',
    'postgres://admin:pa/ss@db/x', 'https://abcdef0123456789@sentry.test/123', 'https://x.test/?token=zzz', 'https://a.blob.test/c?sv=2020&sig=Zm9vYmFyYmF6', 'Authorization: Basic YWRtaW46aHVudGVyMg==',
    'API key 3f9a1c5e-7b2d-4f60-81a3-c5e7f9b1d3f5', j('dapi', hex), j('dckr', '_pat_', 'aBcDeFgHiJkLmNoPqRsTuVwXyZ0'), 'password 123abc456',
  ]) assert.equal(holdsSecret(said), true, said)
  for (const said of [
    'Tokens: counting and limits for GPT-4 and Claude3', 'Handles login: OAuth2, SAML, passkeys', 'Login with GitHub, Google or Microsoft365', 'Bearer authentication middleware for HTTP/2', 'Support for ERC-721 tokens and ERC1155',
    'Token and lexer for ES2022 syntax', 'JSON Web Tokens (RFC7519)', 'pass: runs each pass of the compiler', 'Passwords hashed using argon2id', 'secrets: Kubernetes secret store', 'Stores tokens in Redis6 or Postgres15',
    'Code for token metadata in Uint8Array form', 'The password is hashed', 'Two-factor login with a 6-digit token', 'AbstractSingletonProxyFactoryBeanV2Impl3Test4x', 'See http://localhost:3000/@vite/client', 'Basic authentication for the API',
  ]) assert.equal(holdsSecret(said), false, said)
  for (const path of [j('src/key-', hex, '/x.js'), j('src/dapi', hex, '.py')]) assert.equal(pathHoldsSecret(path), true, path)
  assert.equal(pathHoldsSecret(`dist/app-${hex}.js`), false)
  const t = performance.now()
  for (const unit of ['a:', '://a:', 'password: ', 'log in with a/', 'aA1', 'f0', '?token=']) holdsSecret(unit.repeat(2000))
  assert.ok(performance.now() - t < 500)
})

test('deltas of deltas, a delta of itself and a delta that grows end inside the budget', () => {
  const base = Buffer.alloc(1000, 7)
  const size = (n) => { const out = []; do { out.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7 } while (n); return out }
  // each copies its base a thousand times over
  const grow = (from) => Buffer.from([...size(from), ...size(from * 1000), ...Array.from({ length: 1000 }, () => [0x80 | 0x10 | 0x20, from & 255, from >> 8]).flat()])
  const budget = { left: 20e6 }
  const got = readPack(pack([{ type: 'blob', data: base }, ...Array.from({ length: 200 }, () => ({ base: oid('blob', base), delta: grow(1000) }))]), { budget, maxObject: 2e6 })
  assert.ok(budget.left >= 0 && got.size === 2)
  // an offset delta that names itself, and one that points before the pack
  const raw = (back) => ({ raw: Buffer.concat([Buffer.from([(6 << 4) | 4, back]), deflateSync(Buffer.from([1, 1, 1, 65]))]) })
  assert.equal(readPack(pack([raw(0), raw(127)])).size, 0)
})

// Each of these ran out of 256 MB, or took from 3 to more than the 32 seconds a reading has. Read here with the memory
// that the server's reader has; the times allowed are several times what they take.
test('a repository at the limits of a reading is read in its memory and its time', { concurrency: 3 }, async (t) => {
  const file = fileURLToPath(new URL('./lib/repo-map-large.mjs', import.meta.url))
  await Promise.all(Object.keys(LARGE).map((name) => t.test(name, async () => {
    const { stdout } = await promisify(execFile)(process.execPath, ['--max-old-space-size=256', '--max-semi-space-size=16', file, name], { timeout: 30000 })
    const said = JSON.parse(stdout)
    assert.ok(said.ms < (/compose/.test(name) ? 2000 : 6000), `${Math.round(said.ms)} ms`)
    assert.ok(said.boxes > 0)
  })))
})

test('at a limit a map claims less, and says that some of it is missing', () => {
  // two projects declare Order, and a third refers to one of them among more than are kept: neither is guessed
  const refer = (dirs) => dirs.map((d) => `<ProjectReference Include="..\\${d}\\x.csproj" />\n`).join('')
  const files = (n) => ({ 'app/x.csproj': refer(['sales', ...Array.from({ length: n }, (_, i) => `none${i}`), 'stock']), 'sales/x.csproj': 'x', 'stock/x.csproj': 'x', 'app/Use.cs': 'class Use {}\nOrder order;\n', 'sales/Order.cs': 'class Order {}\nclass Sale {}\n', 'stock/Order.cs': 'class Order {}\nclass Stock {}\n' })
  const code = (map) => map.lines.flatMap((l) => l.at).filter((a) => a.file.endsWith('.cs'))
  assert.deepEqual(code(mapOf(files(0))), [])
  assert.deepEqual(code(mapOf(files(500))), [])
  const many = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`src/d${i % 4}/m${i}.js`, Array.from({ length: 4100 }, (_, k) => `import 'p${i}_${k}'\n`).join('')]))
  assert.equal(mapOf({ ...many, 'package.json': '{"name":"x"}' }).truncated, true)
  assert.equal(mapOf(files(0)).truncated, false)
  assert.equal(mapOf(files(500)).truncated, true, 'references')
  const small = (more) => mapOf({ 'package.json': '{"name":"x"}', 'src/a.js': 'x', 'src/b.js': 'x', ...more }).truncated
  const imports = (n) => ({ 'src/a.js': Array.from({ length: n }, (_, i) => `import 'p${i}'\n`).join('') })
  assert.deepEqual([small(imports(FILE_IMPORTS)), small(imports(FILE_IMPORTS + 1))], [false, true], 'imports of one file')
  const needs = (n, key) => JSON.stringify({ name: 'x', [key]: Object.fromEntries(Array.from({ length: n }, (_, i) => [`a/p${i}`, '1'])) })
  for (const [file, key] of [['package.json', 'dependencies'], ['php/composer.json', 'require']]) assert.deepEqual([400, 401].map((n) => small({ [file]: needs(n, key) })), [false, true], file)
  assert.deepEqual([2000, 2001].map((n) => small({ 'go.mod': `module x.test/x\n${Array.from({ length: n }, (_, i) => `require x.test/p${i} v1.0.0\n`).join('')}` })), [false, true], 'go.mod')
  const chain = (n) => mapOf({ ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}/x.csproj`, i + 1 < n ? refer([`p${i + 1}`]) : 'x'])), 'p0/A.cs': 'class First {}\nLast one;\n', [`p${n - 1}/L.cs`]: 'class Last {}\n' }).truncated
  assert.deepEqual([chain(GRAPH_LIMITS.projects), chain(GRAPH_LIMITS.projects + 1)], [false, true], 'a chain of projects')
})

test('one file, one long chain of projects and one crowd of names each end at their own limit', () => {
  const lines = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join('\n')
  assert.equal(readCode('a.js', lines(FILE_IMPORTS + 500, (i) => `import 'p${i}'`)).imports.length, FILE_IMPORTS)

  // the first of a chain of projects names a type of the last: said while every project between them is known
  const named = (n) => {
    const manifests = Array.from({ length: n }, (_, i) => ({ kind: 'dotnet', dir: `p${i}`, refs: i + 1 < n ? [{ dir: `p${i + 1}` }] : [] }))
    const texts = new Map([['p0/A.cs', 'class First {}\nLast one;\n'], [`p${n - 1}/Last.cs`, 'class Last {}\n']])
    return mentions([...texts.keys()], texts, new Map(), manifests).length
  }
  assert.equal(named(GRAPH_LIMITS.projects), 1)
  assert.equal(named(GRAPH_LIMITS.projects + 50), 0)

  const use = lines(4000, () => 'Order order;')
  const crowd = (n) => new Map([['Order.cs', 'class Order {}\nclass Sale {}\n'], ...Array.from({ length: n }, (_, i) => [`U${i}.cs`, use])])
  const full = (texts) => Boolean(mentions([...texts.keys()], texts, new Map()).full)
  assert.equal(full(crowd(10)), false)
  assert.equal(full(crowd(Math.ceil(GRAPH_LIMITS.mentions / 4 / 4000) + 5)), true)
})
