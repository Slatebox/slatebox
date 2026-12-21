// What makes a map of a well-known repository right to the people who keep it: the parts they would name are on it, what
// only checks, builds or hands on is not in their place, and nothing is said to be used that is not. General rules, each
// shown on a small made-up repository.
import assert from 'node:assert/strict'
import test from 'node:test'
import { planMap, isAside, keepsIn, onlyPasses } from '../web/app/imports/api/common/repo-map/map.mjs'
import { choose } from '../web/app/imports/api/common/repo-map/select.mjs'
import { partsOf } from '../web/app/imports/api/common/repo-map/parts.mjs'
import { classWords, firstWords } from '../web/app/imports/api/common/repo-map/read-code.mjs'
import { csharpUse } from '../web/app/imports/api/common/repo-map/graph.mjs'
import { cardOf, layoutOf } from '../web/app/imports/api/common/repo-map/layout.mjs'
import { startLine } from '../web/app/imports/api/common/repo-map/story.mjs'
import { factsOf, mapPage } from '../web/app/server/repo-map/page.mjs'
import { pictureSvg } from '../web/app/server/repo-map/picture.mjs'

const mapOf = (files) => {
  const all = new Map(Object.entries(files))
  const plan = planMap({ repo: 'acme/shop', sha: 'a'.repeat(40), branch: 'main', paths: [...all.keys()] })
  return plan.finish(new Map([...all].filter(([p]) => plan.read.includes(p))))
}
const many = (dir, n, ext = 'ts') => Array.from({ length: n }, (_, i) => `${dir}/f${i}.${ext}`)
const names = (map) => map.boxes.filter((b) => b.kind === 'part').map((b) => b.name)

test('tools beside a program\'s own code are part of it; build tools at the top are not', () => {
  const agent = [...many('src/core', 20), ...many('src/core/tools', 6), ...many('packages/web/lib', 9), ...many('packages/web/tools', 3)]
  const { code, left } = choose(agent)
  assert.equal(code.filter((p) => p.startsWith('src/core/tools/')).length, 6)
  assert.equal(left.tooling, 3, 'a package\'s own tools folder beside no code is tooling')
  assert.equal(choose([...many('src', 200), ...many('tools', 12)]).left.tooling, 12)
  assert.equal(choose([...many('core', 60, 'go'), ...many('tools/router', 30, 'go')]).left.tooling, undefined, 'a good share of the code')
})

test('a build folder within src is source; elsewhere it is output', () => {
  const { code } = choose([...many('packages/next/src/build', 5), ...many('packages/next/src/server', 5), ...many('packages/next/build', 5), ...many('src/lib/dist', 5)])
  assert.ok(code.some((p) => p.startsWith('packages/next/src/build/')))
  assert.ok(!code.some((p) => p.startsWith('packages/next/build/') || p.includes('/dist/')))
})

test('"integration" at the top is tests only when tests are in it', () => {
  assert.ok(!choose([...many('packages/core', 20), ...many('integration/hello/src', 8), 'integration/hello/e2e/a.spec.ts']).code.some((p) => p.startsWith('integration/')))
  assert.ok(choose([...many('packages/core', 20), ...many('integration/hello/src', 8)]).code.some((p) => p.startsWith('integration/')))
})

test('a package\'s absolute import is not its own folder: django/db/sqlite3 imports Python\'s sqlite3', () => {
  const map = mapOf({ 'pyproject.toml': '[project]\nname = "web"\n', 'web/__init__.py': '', 'web/db/__init__.py': '', 'web/db/sqlite3/__init__.py': '', 'web/db/sqlite3/base.py': 'from sqlite3 import dbapi2 as Database\n', 'web/http/__init__.py': 'from web.db import x\n' })
  assert.ok(map.boxes.some((b) => b.name === 'SQLite' && b.at[0].file === 'web/db/sqlite3/base.py'))
})

test('what the guide names comes before what only builds, checks or releases', () => {
  const files = [...many('core', 7), ...many('clients', 300), ...many('streams', 300), ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'].flatMap((d) => many(d, 12)), ...many('benchmarks', 14), ...many('release', 14)]
  const shown = (told) => partsOf(files, { told: (d) => told.includes(d), aside: isAside }).parts.filter((p) => p.kind === 'folder').map((p) => p.dir)
  assert.ok(!shown([]).includes('core'))
  assert.ok(shown(['core']).includes('core'))
  for (const d of ['benchmarks', 'release']) assert.ok(!shown([]).includes(d), d)
})

test('one large layer among several stays beside them', () => {
  const files = [...many('src/vs/workbench/contrib', 500), ...many('src/vs/workbench/api', 100), ...many('src/vs/base', 60), ...many('src/vs/platform', 60), ...many('src/vs/editor', 60), ...many('cli', 60), ...many('ext', 60)]
  const dirs = partsOf(files).parts.map((p) => p.dir)
  for (const d of ['src/vs/base', 'src/vs/platform', 'src/vs/editor']) assert.ok(dirs.includes(d), d)
})

test('loose files that much of the code leans on are parts, not "other files"', () => {
  const loose = ['applications', 'routing', 'params', 'encoders', 'responses', 'requests', 'exceptions', '__init__'].map((n) => `api/${n}.py`)
  const files = [...loose, ...['security', 'openapi', 'middleware', 'telemetry', 'deps', 'compat'].flatMap((d) => many(`api/${d}`, 3, 'py'))]
  const parts = partsOf(files, { sizeOf: () => 100, aside: (p) => isAside(p) }).parts
  assert.ok(parts.some((p) => p.lead === 'api/routing.py'))
  assert.ok(!parts.some((p) => p.kind === 'files'))
})

test('files that only hand on names are known, and a door to a built file is not code', () => {
  assert.ok(onlyPasses("export * from './a'\nexport { b } from './b'\n"))
  assert.ok(onlyPasses('from .app import App as App\nfrom .b import c\n__all__ = ["App"]\n'))
  assert.ok(!onlyPasses("import a from './a'\nexport const b = () => a()\n"))
  assert.ok(!onlyPasses(''))
  const map = mapOf({ 'package.json': '{"name":"shop"}', 'lines/index.js': "module.exports = require('../dist/lines.cjs')\n", 'src/core/a.ts': "import '../lines/b'\nexport const a = 1\n", 'src/lines/b.ts': 'export const b = 1\n', 'src/index.ts': "export * from './core/a'\n" })
  assert.equal(map.left.generated, 1)
  assert.ok(!map.boxes.some((b) => b.dir === 'lines'))
})

test('no pattern here is slow on text made to be', () => {
  const t = Date.now()
  for (const s of ['/*'.repeat(9000), 'import '.repeat(2800), ' \n'.repeat(9000), 'module.exports = require('.repeat(15), '('.repeat(19000)]) onlyPasses(s)
  classWords('a.py', `class A(${'x, '.repeat(90000)}`)
  firstWords(':py:'.repeat(500))
  assert.ok(Date.now() - t < 1500)
})

test('a service that one file of a large repository calls is said, not drawn', () => {
  const built = (searchers, size) => {
    const files = { 'package.json': '{"name":"shop","workspaces":["packages/*"]}' }
    for (const d of ['core', 'dom', 'search', 'a', 'b', 'c', 'd', 'e']) for (const p of many(`packages/${d}`, size)) files[p] = 'export const a = 1\n'
    for (const p of many('packages/search', searchers)) files[p] = "import { algoliasearch } from 'algoliasearch'\n"
    return mapOf(files)
  }
  const drawn = (map) => map.boxes.filter((b) => b.kind === 'service').map((b) => b.name)
  assert.deepEqual(drawn(built(2, 40)), ['Algolia'], 'two files that call it: drawn')
  assert.deepEqual(drawn(built(1, 10)), ['Algolia'], 'a small repository: drawn')
  const map = built(1, 40)
  assert.ok(!map.boxes.some((b) => b.kind === 'service'))
  assert.ok(map.also.services.includes('Algolia'))
})

test('a Python file is described by the class it is named for, at its line', () => {
  const text = 'import os\n\n\nclass ConfigAttribute:\n    """Makes an attribute forward."""\n\n\nclass Config(dict):\n    """Works like a dict but can be filled from :meth:`from_file` files.\n\n    More.\n    """\n'
  assert.deepEqual(classWords('app/config.py', text), { text: 'Works like a dict but can be filled from from_file files', line: 9 })
  assert.equal(classWords('app/other.py', text), null, 'two classes and neither is its name')
})

test('folders with one name are told apart in "also here"', () => {
  const files = { 'package.json': '{"name":"shop"}' }
  for (const d of ['task', 'sync', 'io', 'net', 'fs', 'runtime/a', 'runtime/b', 'runtime/c', 'runtime/d']) for (const p of many(`src/${d}`, d.startsWith('runtime') ? 60 : 20)) files[p] = 'export const a = 1\n'
  for (const p of many('src/runtime/task', 1)) files[p] = 'export const a = 1\n'
  const map = mapOf(files)
  const more = map.boxes.filter((b) => b.kind === 'more').flatMap((b) => b.names)
  assert.ok(!more.some((n) => names(map).includes(n)), `${more} | ${names(map)}`)
})

test('on the share picture the lines are short, and the main path keeps its order', () => {
  const box = (id, x = {}) => ({ id, kind: 'part', role: 'library', name: id, files: 3, language: 'Go', dir: id, frame: null, at: [{ file: 'a', line: 1 }], ...x })
  const line = (from, to, way) => ({ from, to, kind: 'uses', weight: 9, at: [], ...(way && { way }) })
  const map = { boxes: ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => box(x)), frames: [], way: [], lines: [line('a', 'f'), line('b', 'f'), line('c', 'd'), line('e', 'f')] }
  const card = cardOf(map)
  const at = new Map(card.boxes.map((b) => [b.id, b]))
  const far = card.lines.filter((l) => Math.abs(at.get(l.from).x - at.get(l.to).x) > 500).length
  assert.equal(far, 0)
  const walked = cardOf({ ...map, way: ['a', 'f', 'c'], lines: [line('a', 'f', 1), line('f', 'c', 2), line('b', 'e')] })
  assert.deepEqual(['a', 'f', 'c'].map((id) => walked.boxes.find((b) => b.id === id).x).map((x, i, all) => !i || x > all[i - 1]), [true, true, true])
})

test('a map\'s page has its link to copy', () => {
  const map = mapOf({ 'package.json': '{"name":"shop"}', 'src/a/x.js': "import '../b/y.js'\n", 'src/b/y.js': 'export const y = 1\n', 'src/c/z.js': "import '../b/y.js'\n" })
  const html = mapPage({ map, layouts: { wide: layoutOf(map, 'wide'), tall: layoutOf(map, 'tall') }, madeAt: 1 }, { origin: 'https://x.example' })
  assert.match(html, /<code id="link" hidden>https:\/\/x\.example\/map\/acme\/shop<\/code><button type="button" class="second" data-copy="link">Copy link<\/button>/)
})

test('an example in a comment starts no program', () => {
  assert.equal(startLine('a/app.ts', '/**\n * await app.listen(3000)\n */\nexport interface App {}\n'), 0)
  assert.equal(startLine('a/app.ts', "export const a = 1\nlog('call it BEFORE app.listen()')\n"), 0)
  assert.equal(startLine('a/app.ts', '// app.listen(1)\nconst app = make()\napp.listen(3000)\n'), 3)
})

test('the repository\'s own name says nothing of one package of it', () => {
  const pkg = (name) => `[project]\nname = "${name}"\n`
  const files = { 'libs/splitters/pyproject.toml': pkg('shop-splitters'), 'libs/billing/pyproject.toml': pkg('shop-billing'), 'libs/core/pyproject.toml': pkg('shop-core') }
  for (const d of ['splitters', 'billing', 'core']) for (const p of many(`libs/${d}/shop_${d}`, 4, 'py')) files[p] = 'x = 1\n'
  const plan = (repo) => { const p = planMap({ repo, sha: 'a'.repeat(40), paths: Object.keys(files) }); return p.finish(new Map(Object.entries(files))) }
  assert.equal(plan('acme/shop').boxes.find((b) => b.dir.startsWith('libs/splitters')).role, 'library')
})

test('what only another store needs is not drawn', () => {
  const map = mapOf({ 'package.json': '{"name":"shop","dependencies":{"kafkajs":"1"}}', 'docker-compose.yml': 'services:\n  zookeeper:\n    image: zookeeper\n  kafka:\n    image: cp-kafka\n    depends_on:\n      - zookeeper\n', 'src/a/x.js': "import { Kafka } from 'kafkajs'\n", 'src/b/y.js': "import '../a/x.js'\n", 'src/c/z.js': "import '../a/x.js'\n" })
  assert.deepEqual(map.boxes.filter((b) => b.kind === 'store').map((b) => b.name), ['Kafka'])
})

test('a guide lifts a folder of some size, not a package of one file, nor one that only builds', () => {
  const files = [...many('packages/next/src/build', 200), ...many('packages/next/src/server', 200), ...many('packages/next/src/client', 100), ...many('packages/next/src/shared', 100), ...many('packages/tiny', 1), ...many('packages/font', 12), ...many('docker', 20), ...many('crates', 100), ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n'].flatMap((d) => many(d, 15))]
  const dirs = partsOf(files, { told: (d) => ['packages/tiny', 'packages/font', 'docker'].includes(d), aside: isAside, marked: (f) => f === 'docker/f0.ts' }).parts.filter((p) => p.kind === 'folder').map((p) => p.dir)
  assert.ok(!dirs.includes('packages/tiny') && !dirs.includes('docker'), String(dirs))
})

test('a small library shows what it is built on, from the part that uses it most', () => {
  const files = { 'pyproject.toml': '[project]\nname = "web"\ndependencies = ["werkzeug", "rare"]\n', 'web/__init__.py': 'import werkzeug\n' }
  for (let i = 0; i < 14; i++) files[`web/m${i}.py`] = `${i < 6 ? `from werkzeug.${['http', 'urls', 'routing'][i % 3]} import z\n` : ''}${i === 7 ? 'import rare\n' : ''}from web.m${(i + 1) % 14} import x\n${'y = 1\n'.repeat(60 - i)}`
  const map = mapOf(files)
  const box = map.boxes.find((b) => b.name === 'werkzeug')
  assert.ok(box && !map.boxes.some((b) => b.name === 'rare'))
  const line = map.lines.find((l) => l.to === box.id)
  assert.equal(map.boxes.find((b) => b.id === line.from).kind, 'part')
  assert.ok(line.at.every((a) => a.file !== 'web/__init__.py'))
})

test('a script beside a library of another language does not make the library a program', () => {
  const files = { 'Cargo.toml': '[workspace]\nmembers = ["crates/*"]\n', 'crates/semantic/run.py': 'if __name__ == "__main__":\n    go()\n' }
  for (const d of ['semantic', 'parser', 'ast']) for (const p of many(`crates/${d}/src`, 6, 'rs')) files[p] = 'pub fn a() {}\n'
  const box = mapOf(files).boxes.find((b) => b.dir?.startsWith('crates/semantic'))
  assert.equal(box.role, 'library')
})

test('samples a program is tried on are test data, a package called corpus is not', () => {
  const { code, left } = choose([...many('crates/a/src', 5, 'rs'), ...many('crates/a/resources/corpus', 30, 'py'), ...many('nltk/corpus', 4, 'py')])
  assert.equal(left.tests, 30)
  assert.equal(code.length, 9)
})

test('what a repository says of itself is not what its workspace or its setup commands say', () => {
  const code = { 'src/a/x.js': "import '../b/y.js'\n", 'src/b/y.js': 'export const y = 1\n' }
  const readme = '# Shop\n\nShop is a store front for small sellers.\n'
  assert.match(mapOf({ ...code, 'README.md': readme, 'package.json': '{"name":"shop-monorepo","private":true,"description":"Tools for repo-wide maintenance."}' }).about.text, /store front/)
  assert.match(mapOf({ ...code, 'README.md': readme, 'package.json': '{"name":"shop","description":"Sells things to people."}' }).about.text, /Sells/)
  const setup = 'class Table(Command):\n    description = "build runtime dependency table"\n\nsetup(\n    name="shop",\n    description="Sells things to people",\n)\n'
  assert.match(mapOf({ 'setup.py': setup, 'shop/a.py': 'x = 1\n', 'shop/b.py': 'x = 1\n' }).about.text, /Sells/)
})

test('a program written out by another is not one that starts, and a long scope leaves the name', () => {
  assert.equal(startLine('src/ops/new.rs', 'let s = "\nfn main() {}\n"'), 0)
  assert.equal(startLine('src/main.rs', 'use a;\nfn main() {}\n'), 2)
  assert.equal(startLine('src/bin/shop/cli.rs', 'pub fn main() {}\n'), 1)
  const files = {}
  for (const d of ['server-memory', 'server-fetch', 'server-files', 'one', 'two', 'three', 'four', 'five']) { files[`src/${d}/package.json`] = `{"name":"@averylongscopename/${d}"}`; for (const p of many(`src/${d}`, 25)) files[p] = 'export const a = 1\n' }
  assert.deepEqual(names(mapOf(files)).filter((n) => /server/.test(n)).sort(), ['server-fetch', 'server-files', 'server-memory'])
})

test('"import time" is Python\'s, whatever folder is called time', () => {
  const files = { 'src/fetch/pyproject.toml': '[project]\nname = "fetch"\n', 'src/time/pyproject.toml': '[project]\nname = "time"\n', 'src/fetch/src/mcp_fetch/__init__.py': 'import time\n', 'src/time/src/mcp_time/__init__.py': 'x = 1\n' }
  assert.deepEqual(mapOf(files).lines, [])
})

test('emphasis marks around a sentence are not its words', () => {
  assert.equal(firstWords('_Build agents that run anywhere with the kit._'), 'Build agents that run anywhere with the kit')
  assert.equal(firstWords('Reads from_file and to_file for you'), 'Reads from_file and to_file for you')
})

test('two boxes of one name are told apart on the share picture', () => {
  const box = (id) => ({ id, kind: 'part', role: 'library', name: 'lib', files: 3, language: 'Ruby', dir: id, frame: null, at: [{ file: 'a', line: 1 }] })
  const card = cardOf({ boxes: [box('lib'), box('app/lib')], frames: [], way: [], lines: [] })
  assert.deepEqual(card.boxes.map((b) => b.title.lines.join('')).sort(), ['app/lib', 'lib'])
})

test('a terminal interface or a client that depends on a web framework is not a server', () => {
  const files = { 'Cargo.toml': '[workspace]\nmembers = ["crates/*"]\n' }
  for (const d of ['tui', 'rpc-client', 'gateway-app']) { files[`crates/${d}/Cargo.toml`] = `[package]\nname = "${d}"\n\n[dependencies]\naxum = "0.8"\n`; for (const p of many(`crates/${d}/src`, 25, 'rs')) files[p] = 'pub fn a() {}\n' }
  const role = Object.fromEntries(mapOf(files).boxes.map((b) => [b.name, b.role]))
  assert.equal(role.tui, 'ui')
  assert.notEqual(role['rpc-client'], 'server')
  assert.equal(role['gateway-app'], 'server')
})

test('hundreds of packages that are most of the repository are opened, a thousand add-ons are not', () => {
  const crates = Array.from({ length: 200 }, (_, i) => `crates/c${i}`)
  const files = [...crates.flatMap((d, i) => many(`${d}/src`, i < 8 ? 40 : 4, 'rs')), ...many('tooling/lints', 12, 'rs'), ...many('tooling/perf', 12, 'rs')]
  const dirs = (owned) => partsOf(files, { owned, aside: isAside }).parts.filter((p) => p.kind === 'folder').map((p) => p.dir)
  assert.ok(dirs((d) => crates.includes(d)).filter((d) => d.startsWith('crates/')).length >= 7)
  assert.ok(dirs(() => false).includes('crates'))
})

test('an announcement or an instruction is not what a repository is', () => {
  const says = (first) => mapOf({ 'README.md': `# Shop\n\n${first}\n\nShop is a store front for small sellers.\n`, 'src/a/x.js': "import '../b/y.js'\n", 'src/b/y.js': 'export const y = 1\n' }).about.text
  for (const first of ['🚀 We’re launching Storefronts on Product Hunt!', "We're hiring people who like shops!", 'This project uses uv, so be sure to install it first.']) assert.match(says(first), /store front/, first)
})

// ── what the review of 2026-12-21 found, each as a rule ──
const partAt = (map, dir) => map.boxes.find((b) => b.kind === 'part' && b.dir === dir)
const startOf = (box) => box.at.filter((a) => /starts here/i.test(a.why || '')).map((a) => a.file)
const MAIN = 'if __name__ == "__main__":\n    go()\n'

test('a part starts where its Dockerfile says, not at the client that tries it', () => {
  const files = { 'mail/Dockerfile': 'FROM python:3\nHEALTHCHECK \\\n  CMD ["python", "mail_client.py"]\nENTRYPOINT [ "python", "-u", "post_office.py" ]\n', 'mail/mail_client.py': MAIN, 'mail/post_office.py': `import os\n${MAIN}`, 'mail/other.py': MAIN }
  for (const d of ['cart', 'web', 'ads', 'tax', 'geo', 'img', 'pdf', 'log']) for (const p of many(d, 6, 'py')) files[p] = 'x = 1\n'
  const box = partAt(mapOf(files), 'mail')
  assert.deepEqual(startOf(box), ['mail/post_office.py'])
  assert.deepEqual(box.at.find((a) => a.file === 'mail/Dockerfile'), { file: 'mail/Dockerfile', line: 4, why: 'Its start command' })
  delete files['mail/Dockerfile']
  assert.ok(!startOf(partAt(mapOf(files), 'mail')).includes('mail/mail_client.py'), 'and never at the client')
})

test('a setting that a start command is given is not what starts', () => {
  const files = { Procfile: 'web: bundle exec puma -C config/puma.rb\n', 'config/puma.rb': 'port 3000\n' }
  for (const d of ['config', 'app/models', 'app/jobs', 'lib']) for (const p of many(d, 4, 'rb')) files[p] = 'X = 1\n'
  assert.deepEqual(startOf(partAt(mapOf(files), 'config')), [])
})

test('a library full of conversion scripts is said to start nowhere', () => {
  const files = {}
  for (const d of ['models', 'pipelines', 'data', 'a', 'b', 'c', 'd', 'e']) for (const p of many(`lib/${d}`, 12, 'py')) files[p] = 'x = 1\n'
  for (const n of ['aim', 'bert', 'gpt']) files[`lib/models/${n}/convert_${n}_to_hub.py`] = MAIN
  files['lib/pipelines/one.py'] = files['lib/pipelines/two.py'] = MAIN
  const map = mapOf(files)
  for (const d of ['lib/models', 'lib/pipelines']) assert.deepEqual(startOf(partAt(map, d)), [], d)
  assert.ok(!partAt(map, 'lib/models').entry)
})

test('data is said to be kept in a store only on more than one corner\'s word', () => {
  const at = (n, x = {}) => Array.from({ length: n }, (_, i) => ({ file: `f${i}`, line: 1, ...x }))
  const box = { role: 'server', files: 100 }
  assert.equal(keepsIn(box, at(1)), false, 'one file may read another program\'s database')
  assert.equal(keepsIn(box, at(2)), false)
  assert.equal(keepsIn(box, at(3)), true)
  assert.equal(keepsIn({ role: 'server', files: 9 }, at(2)), true)
  assert.equal(keepsIn(box, at(1, { setting: true })), true, 'a framework\'s setting says so')
  assert.equal(keepsIn({ ...box, role: 'plugin' }, at(9)), false, 'a plugin connects to somebody else\'s')
  assert.equal(keepsIn(box, at(9, { address: true })), false, 'addresses shown as examples')
  assert.equal(keepsIn(box, at(5), new Map([['a', new Set(at(5))], ['b', new Set(at(5))]]), 'a'), false, 'adapters for several')
  assert.equal(keepsIn(box, at(9), new Map([['a', new Set(at(9))], ['b', new Set(at(2))]]), 'a'), true, 'one far ahead')
  const files = { 'go.mod': 'module x.test/shop\n\nrequire github.com/mattn/go-sqlite3 v1.0.0\n', 'cmd/launch/editor.go': 'package launch\n\nimport _ "github.com/mattn/go-sqlite3"\n' }
  for (const d of ['cmd', 'server', 'model', 'api']) for (const p of many(d, 12, 'go')) files[p] = `package ${d}\n`
  const map = mapOf(files)
  const line = map.lines.find((l) => l.to === 's:sqlite')
  assert.equal(line.kind, 'client')
  const said = Object.values(factsOf(map, layoutOf(map, 'wide')).lines).map((l) => l.t)
  assert.ok(said.includes('launch uses SQLite') && !said.some((t) => /keeps its data/.test(t)), String(said))
})

test('the main path begins at one program the source shows, or there is none', () => {
  const shop = (programs) => {
    const files = { 'go.mod': 'module x.test/shop\n\nrequire github.com/lib/pq v1.0.0\n' }
    for (const [name, n] of Object.entries(programs)) {
      files[`cmd/${name}/main.go`] = 'package main\n\nfunc main() {}\n'
      for (let i = 0; i < n; i++) files[`cmd/${name}/app/f${i}.go`] = 'package app\n\nimport "x.test/shop/orders"\n'
    }
    for (let i = 0; i < 6; i++) files[`orders/f${i}.go`] = 'package orders\n\nimport _ "github.com/lib/pq"\n'
    for (const d of ['log', 'mail', 'tax', 'web', 'geo', 'img', 'pdf']) for (const p of many(d, 6, 'go')) files[p] = `package ${d}\n`
    return mapOf(files)
  }
  const named = shop({ 'cloud-manager': 0, 'shop-orders': 4, 'shop-other': 6 })
  assert.deepEqual(named.way.map((id) => named.boxes.find((b) => b.id === id).name), ['cmd', 'orders', 'PostgreSQL'])
  assert.deepEqual(startOf(named.boxes.find((b) => b.id === named.way[0])), ['cmd/shop-orders/main.go'])
  assert.ok(named.lines.find((l) => l.way === 1).at.every((a) => a.file.startsWith('cmd/shop-orders/')), 'the first step is shown in that program')
  assert.deepEqual(shop({ 'cloud-manager': 0, alpha: 5, beta: 6 }).way, [], 'two programs that use it alike')
})

test('one file called views or hooks is a screen only where it draws one', () => {
  const files = { 'pyproject.toml': '[project]\nname = "web"\n', 'web/views.py': 'class View:\n    pass\n' }
  for (const n of ['app', 'cli', 'ctx', 'globals', 'json', 'sessions']) files[`web/${n}.py`] = 'from web.views import View\n'
  assert.equal(mapOf(files).boxes.find((b) => b.name === 'views.py').role, 'library')
  const screens = {}
  for (const n of ['panel', 'app', 'store', 'b', 'c', 'd']) screens[`src/${n}.${n === 'panel' ? 'tsx' : 'ts'}`] = "import './b'\n"
  assert.equal(mapOf(screens).boxes.find((b) => b.name === 'panel.tsx').role, 'ui')
})

test('two boxes of one name are told apart on the map, in a frame or out of one', () => {
  const files = {}
  for (const d of ['lib/web/utils', 'lib/web/models', 'lib/web/http', 'lib/web/forms', 'utils']) for (const p of many(d, d === 'utils' ? 8 : 30, 'py')) files[p] = 'x = 1\n'
  const all = names(mapOf(files))
  assert.equal(new Set(all).size, all.length, String(all))
  assert.ok(all.includes('utils') && all.includes('web/utils'), String(all))
})

test('a line says how many places its own part has, not the repository\'s or a weight', () => {
  const files = { 'pyproject.toml': '[project]\nname = "web"\ndependencies = ["werkzeug"]\n' }
  for (let i = 0; i < 6; i++) files[`web/core/m${i}.py`] = i < 3 ? 'from werkzeug.http import a\nfrom werkzeug.http import b\nfrom werkzeug import urls\nfrom werkzeug.urls import c\n' : 'x = 1\n'
  for (const d of ['json', 'cli', 'forms', 'http', 'text', 'time', 'math']) for (let i = 0; i < 6; i++) files[`web/${d}/m${i}.py`] = i < 2 ? 'import werkzeug\n' : 'from web.core.m1 import z\n'
  const map = mapOf(files)
  const line = map.lines.find((l) => l.to === 'o:werkzeug')
  assert.equal(partAt(map, 'web/core').id, line.from)
  assert.equal(line.places, 12)
  const said = (m) => Object.values(factsOf(m, layoutOf(m, 'wide')).lines)
  assert.equal(said(map).find((l) => /werkzeug/.test(l.t)).n, '12 places in the code')
  const net = mapOf({ 'src/A/A.csproj': '<Project>\n  <ProjectReference Include="..\\B\\B.csproj" />\n</Project>\n', 'src/A/X.cs': 'x\n', 'src/B/B.csproj': '<Project>\n</Project>\n', 'src/B/Y.cs': 'y\n', 'src/C/Z.cs': 'z\n' })
  assert.equal(said(net)[0].n, '1 place in the code', 'a manifest that names another is one place')
})

test('a Python file on the map is described by its class', () => {
  const files = { 'pyproject.toml': '[project]\nname = "web"\n', 'web/config.py': 'import os\n\n\nclass Config(dict):\n    """Holds what an application is told when it begins."""\n' }
  for (const n of ['app', 'cli', 'ctx', 'globals', 'json', 'sessions']) files[`web/${n}.py`] = 'from web.config import Config\n'
  assert.deepEqual(mapOf(files).boxes.find((b) => b.name === 'config.py').about, { text: 'Holds what an application is told when it begins', file: 'web/config.py', line: 5 })
})

test('MongoDB is found by the package Meteor reads it through', () => {
  const files = { 'package.json': '{"name":"shop"}' }
  for (const d of ['orders', 'people', 'pages']) for (const p of many(`imports/${d}`, 5, 'js')) files[p] = d === 'orders' ? "import { Mongo } from 'meteor/mongo'\nimport { Meteor } from 'meteor/meteor'\n" : "import '../orders/f1.js'\n"
  assert.deepEqual(mapOf(files).boxes.filter((b) => b.kind === 'store').map((b) => b.name), ['MongoDB'])
})

const project = (...refs) => `<Project Sdk="Microsoft.NET.Sdk">\n${refs.map((r) => `  <ProjectReference Include="..\\${r}\\${r}.csproj" />\n`).join('')}</Project>\n`
test('a C# project uses only what it refers to: a property of the same name is no use of another project', () => {
  const files = { 'src/Domain/Domain.csproj': project(), 'src/Api/Api.csproj': project('Infra'), 'src/Infra/Infra.csproj': project('Domain'), 'src/Client/Client.csproj': project() }
  for (const d of ['Domain', 'Api', 'Infra', 'Client']) for (let i = 0; i < 5; i++) files[`src/${d}/${d}${i}.cs`] = `namespace Shop.${d};\npublic class ${d}Thing${i} { }\n`
  files['src/Domain/OrderStatus.cs'] = 'namespace Shop.Domain;\npublic enum OrderStatus { Paid }\n'
  files['src/Client/Order.cs'] = 'namespace Shop.Client;\npublic class Order\n{\n  public string OrderStatus { get; set; }\n}\n'
  files['src/Api/Orders.cs'] = 'namespace Shop.Api;\npublic class Orders\n{\n  OrderStatus last;\n}\n'
  const map = mapOf(files)
  const to = map.lines.filter((l) => l.to === partAt(map, 'src/Domain').id).map((l) => map.boxes.find((b) => b.id === l.from).name).sort()
  assert.deepEqual(to, ['Api', 'Infra'], 'through what it refers to, and not the client')
})

test('a Swift module\'s types are not another module\'s without its import', () => {
  const files = {}
  for (const d of ['Core', 'App', 'Net', 'Log']) for (let i = 0; i < 5; i++) files[`Sources/${d}/${d}${i}.swift`] = `struct ${d}Thing${i} {}\n`
  files['Sources/Core/Session.swift'] = 'final class Session {}\n'
  files['Sources/App/Use.swift'] = 'let Session = 1\n'
  assert.deepEqual(mapOf(files).lines, [])
})

test('a byte order mark hides no start', () => {
  const files = { 'src/Api/Api.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web">\n</Project>\n', 'src/Api/Program.cs': '\ufeffvar builder = WebApplication.CreateBuilder(args);\n' }
  for (const d of ['Api', 'Web', 'Jobs']) for (let i = 0; i < 6; i++) files[`src/${d}/${d}${i}.cs`] = `namespace ${d};\npublic class ${d}${i} { }\n`
  assert.deepEqual(startOf(partAt(mapOf(files), 'src/Api')), ['src/Api/Program.cs'])
})

test('a README titled for one matter of a part does not say what the part is', () => {
  const files = { 'tools/app-server/README.md': '# Managed checkpoints\n\nManaged prefix rules with a prompt are stable in the interactive Shop CLI.\n' }
  for (const d of ['tools/app-server', 'tools/tui', 'tools/exec', 'a', 'b', 'c', 'd', 'e']) for (const p of many(d, 6, 'rs')) files[p] = 'pub fn a() {}\n'
  assert.equal(partAt(mapOf(files), 'tools/app-server').about, null)
  files['tools/app-server/README.md'] = files['tools/app-server/README.md'].replace('Managed checkpoints', 'App server')
  assert.match(partAt(mapOf(files), 'tools/app-server').about.text, /^Managed prefix rules/)
})

test('a setting for each of two databases says neither holds the data', () => {
  const one = new Map([['mysql', new Set(['src/main/resources/application-mysql.properties'])]])
  const at = [{ file: 'src/main/resources/application-mysql.properties', line: 3, setting: true }]
  assert.equal(keepsIn({ files: 5 }, at, one, 'mysql'), true)
  assert.equal(keepsIn({ files: 5 }, at, new Map([...one, ['postgres', new Set(['src/main/resources/application-postgres.properties'])]]), 'mysql'), false)
})

test('a wire is shown at the setting that names the other service, not at a message about it', () => {
  const run = (name, more = '') => `apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: ${name}\nspec:\n  template:\n    metadata:\n      labels:\n        app: ${name}\n    spec:\n      containers:\n      - name: main\n        image: ${name}\n${more}---\napiVersion: v1\nkind: Service\nmetadata:\n  name: ${name}\nspec:\n  selector:\n    app: ${name}\n`
  const files = { 'kubernetes-manifests/load.yaml': run('load', '        command: ["echo", "Pinging web: now"]\n        env:\n        - name: WEB\n          value: "web:80"\n'), 'kubernetes-manifests/web.yaml': run('web') }
  for (const d of ['src/load', 'src/web', 'src/cart', 'src/ads', 'src/mail', 'src/tax', 'src/geo', 'src/img']) for (const p of many(d, 4, 'py')) files[p] = 'x = 1\n'
  const line = mapOf(files).lines.find((l) => l.kind === 'connects')
  assert.equal(files[line.at[0].file].split('\n')[line.at[0].line - 1].trim(), 'value: "web:80"')
})

test('the picture to share draws no emoji: its fonts have none', () => {
  const map = { ...mapOf({ 'package.json': '{"name":"shop"}', 'src/a.js': "import './b.js'\n", 'src/b.js': 'x\n', 'src/c.js': 'x\n' }), about: { text: '\u{1f50d} A fast search \u2728 engine \u26a1\ufe0f' } }
  const svg = pictureSvg({ map, layouts: {} }, {})
  assert.ok(svg.includes('>A fast search engine<'), 'the words stay')
  assert.doesNotMatch(svg, /[\u2600-\u27bf\ufe0f]|[\u{1f000}-\u{1faff}]/u)
})

// ─── A Meteor app, packages in a small folder, and what runs beside the code ─────────────────────────────────────────
const meteorApp = (more = {}) => ({
  'package.json': '{"name":"shop","dependencies":{"react-dom":"19"},"meteor":{"mainModule":{"client":"client/boot.js","server":"server/main.js"}}}',
  'client/boot.js': "import '../imports/ui/App.jsx'",
  'server/main.js': "import '../imports/api/items.js'\nimport './a.js'\nimport './b.js'",
  'server/a.js': "import { Mongo } from 'meteor/mongo'", 'server/b.js': "import { Mongo } from 'meteor/mongo'", 'server/c.js': "import { Mongo } from 'meteor/mongo'",
  'imports/api/items.js': "import { Mongo } from 'meteor/mongo'",
  'imports/ui/App.jsx': "import './Joined.jsx'\nimport './Bar.jsx'\nimport './Room.jsx'\nimport '../api/items.js'",
  ...Object.fromEntries(['Joined', 'Bar', 'Room'].map((n) => [`imports/ui/${n}.jsx`, "import { Mongo } from 'meteor/mongo'\nconst copy = new Mongo.Collection(null)"])),
  'enterprise/client/rows.js': "import { Mongo } from 'meteor/mongo'",
  ...Object.fromEntries(['cart', 'mail', 'jobs', 'auth', 'files', 'tax'].flatMap((d) => many(`lib/${d}`, 8, 'js').map((f) => [f, 'export const a = 1']))),
  ...more,
})

test('meteor/mongo in browser code is a copy in the page, not a client of the database', () => {
  const map = mapOf(meteorApp())
  const store = map.boxes.find((b) => b.name === 'MongoDB')
  const from = map.lines.filter((l) => l.to === store.id).map((l) => map.boxes.find((b) => b.id === l.from))
  assert.ok(from.length > 0, 'the server does use it')
  for (const b of from) for (const a of map.lines.find((l) => l.from === b.id && l.to === store.id).at) assert.doesNotMatch(a.file, /^imports\/ui\/|\/client\//)
  assert.ok(!store.at.some((a) => /^imports\/ui\/|\/client\//.test(a.file)))
  assert.ok(store.at.some((a) => a.file === 'imports/api/items.js'), 'what both sides load runs on the server too')
  // an app whose code only ever runs in the browser has no database at all
  const page = mapOf({ ...meteorApp(), 'server/main.js': '', 'server/a.js': '', 'server/b.js': '', 'server/c.js': '' })
  assert.ok(!page.boxes.some((b) => b.name === 'MongoDB'))
})

test('a Meteor app starts where its package.json says, not at a dialog that draws its own root', () => {
  const map = mapOf(meteorApp({ 'imports/ui/Confirm.jsx': 'const root = createRoot(box)\nroot.render(null)' }))
  const at = map.boxes.flatMap((b) => b.at)
  assert.ok(at.some((a) => a.file === 'server/main.js' && a.why === 'Starts here'))
  assert.ok(at.some((a) => a.file === 'package.json' && a.why === 'Names where its server starts'))
  assert.ok(!at.some((a) => a.file === 'imports/ui/Confirm.jsx' && /start/i.test(a.why || '')))
})

const packaged = (guide) => mapOf({
  'README.md': `# Shop\n\nA store for small teams.\n\n${guide}`,
  ...Object.fromEntries(['cart', 'mail', 'jobs', 'auth', 'files', 'tax'].flatMap((d) => many(`${d}`, 70, 'js').map((f) => [f, 'export const a = 1']))),
  ...Object.fromEntries(['shop-cli', 'shop-agent'].flatMap((d) => [[`packages/${d}/package.json`, `{"name":"${d}","description":"Shop is a store for small teams, with carts and invoices","bin":{"${d}":"f0.js"}}`], ...many(`packages/${d}`, 7, 'js').map((f) => [f, 'export const a = 1'])])),
})
const TABLE = '| Path | What it is |\n| --- | --- |\n| `packages/shop-cli` | `npx shop-cli`: the installer and command line |\n| `packages/shop-agent` | **shop-agent**, the agents\' server for orders |\n'

test('packages the guide describes stand in place of the small folder that only holds them', () => {
  assert.ok(names(packaged(TABLE)).includes('shop-agent'))
  assert.ok(names(packaged(TABLE)).includes('shop-cli'))
  assert.ok(names(packaged('')).includes('packages'), 'with no word of them, the folder is one part')
})

test('a package described by what the whole product is takes the guide\'s words for it, as they are written', () => {
  const said = new Map(packaged(TABLE).boxes.map((b) => [b.name, b.about?.text]))
  assert.equal(said.get('shop-cli'), 'npx shop-cli: the installer and command line')
  assert.equal(said.get('shop-agent'), 'The agents\' server for orders')
})

const beside = (relay) => mapOf(meteorApp({ 'compose.yaml': `services:\n  db:\n    image: mongo:8\n  proxy:\n    image: caddy:2\n    depends_on: [web]\n  web:\n    image: acme/shop:1\n    environment:\n      MONGO_URL: mongodb://db:27017/shop\n${relay}` }))

test('a service whose code is elsewhere is drawn when its settings name a store on the map, in its comment\'s words', () => {
  const live = '  # Live editing: passes changes between the people on a page.\n  live:\n    image: ${LIVE_IMAGE}\n    environment:\n      MONGO_URL: mongodb://db:27017/shop\n'
  const map = beside(live)
  const box = map.boxes.find((b) => b.name === 'live')
  assert.equal(box.about.text, 'Live editing: passes changes between the people on a page')
  assert.deepEqual([box.about.file, box.about.line, box.at[0].line], ['compose.yaml', 11, 12])
  assert.ok(map.lines.some((l) => l.from === box.id && l.kind === 'connects'), 'joined to the store')
  for (const n of ['proxy', 'web', 'db']) assert.ok(!map.boxes.some((b) => b.name === n), `${n} is not: a proxy names no store, and shop's own image is this code`)
  assert.ok(!beside(live.replace('    environment:\n      MONGO_URL: mongodb://db:27017/shop\n', '')).boxes.some((b) => b.name === 'live'), 'nothing ties it to the map')
  assert.ok(!beside(live.replace('    environment', '    restart: "no"\n    environment')).boxes.some((b) => b.name === 'live'), 'what runs once is no service')
  assert.equal(beside(live.replace('Live editing: passes changes between the people on a page.', 'TODO: say what this is.')).boxes.find((b) => b.name === 'live')?.about ?? null, null)
})

const WITH_DB = '    environment:\n      DATABASE_URL: postgres://db:5432/x\n'
const shop = (more) => mapOf({
  'README.md': '# Shop\n\nA store for small teams.\n', 'web/package.json': '{"name":"web"}', 'web/db.js': "import pg from 'pg'",
  'backend/package.json': '{"name":"backend"}', 'backend/server.js': "import pg from 'pg'\napp.listen(3000)", 'backend/worker.js': 'work()',
  ...Object.fromEntries([...many('web', 12, 'js'), ...many('backend', 12, 'js')].map((f) => [f, 'export const a = 1'])), ...more,
})
const composed = (services) => shop({ 'compose.yaml': `services:\n  db:\n    image: postgres:16\n${services}` })
const named = (map, name) => map.boxes.find((b) => b.name === name)
const pods = (name, image, more = '') => shop({
  'k8s/db.yaml': 'apiVersion: apps/v1\nkind: StatefulSet\nmetadata:\n  name: db\nspec:\n  template:\n    metadata:\n      labels:\n        app: db\n    spec:\n      containers:\n      - name: main\n        image: postgres:16\n---\napiVersion: v1\nkind: Service\nmetadata:\n  name: db\nspec:\n  selector:\n    app: db\n',
  'k8s/run.yaml': `apiVersion: v1\nkind: Service\nmetadata:\n  name: ${name}\nspec:\n  selector:\n    app: ${name}\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: ${name}\nspec:\n  template:\n    metadata:\n      labels:\n        app: ${name}\n    spec:\n      containers:\n      - name: main\n        image: ${image}\n${more}        env:\n        - name: DB\n          value: "db:5432"\n`,
})

test('a service that may be this repository\'s own code is no box of its own, and no card says where code is kept', () => {
  for (const [said, map] of [
    ['an image named for a folder', composed(`  api:\n    image: ghcr.io/acme/backend:latest\n${WITH_DB}`)],
    ['by its digest, on a registry with a port', composed(`  api:\n    image: reg.test:5000/acme/backend@sha256:abc\n${WITH_DB}`)],
    ['a variable with a default', composed(`  api:\n    image: \${API_IMAGE:-ghcr.io/acme/backend:1}\n${WITH_DB}`)],
    ['a command that runs a file of a folder', composed(`  api:\n    image: ghcr.io/acme/platform\n    command: node backend/worker.js\n${WITH_DB}`)],
    ['where the image keeps it', composed(`  api:\n    image: ghcr.io/acme/platform\n    command: ["node", "/usr/src/app/backend/worker.js"]\n${WITH_DB}`)],
    ['a command as a list', composed(`  api:\n    image: ghcr.io/acme/platform\n    command:\n    - node\n    - ./backend/worker.js\n${WITH_DB}`)],
    ['a Python module', composed(`  api:\n    image: ghcr.io/acme/platform\n    entrypoint: python -m backend.worker\n${WITH_DB}`)],
    ['a Deployment', pods('api', 'gcr.io/acme/backend')],
    ['a Deployment\'s command', pods('api', 'gcr.io/acme/platform', '        command: ["node"]\n        args:\n        - backend/worker.js\n')],
  ]) assert.equal(named(map, 'api'), undefined, said)
  for (const map of [
    composed(`  api:\n    image: \${API_IMAGE}\n${WITH_DB}`),
    composed(`  api:\n    image: supabase/gotrue:v2\n    command: /bin/auth serve --url http://backend/x\n${WITH_DB}  other:\n    image: x/y\n    command: node backend/worker.js\n`),
    pods('api', 'supabase/gotrue:v2', '        command: ["/bin/auth"]\n'),
    shop({ 'bin/tool.js': 'x', 'compose.yaml': `services:\n  db:\n    image: postgres:16\n  api:\n    image: supabase/gotrue:v2\n    command: /bin/auth serve\n${WITH_DB}` }),
  ]) {
    assert.equal(named(map, 'api')?.words, 'Runs from an image')
    assert.doesNotMatch(JSON.stringify(map), /not in this repository/)
  }
})

test('a service is drawn only when its settings name a store, not just another service', () => {
  const two = (of) => composed(`  web:\n    build: ./web\n  auth:\n    image: supabase/gotrue:v2\n${WITH_DB}  mailer:\n    image: axllent/mailpit\n    environment:\n      NEXT: ${of}\n`)
  assert.ok(named(two('http://auth:9999'), 'auth'))
  assert.equal(named(two('http://auth:9999'), 'mailer'), undefined)
  assert.equal(named(two('http://web:3000'), 'mailer'), undefined, 'a part of the program is no store')
  assert.ok(named(two('postgres://db:5432/mail'), 'mailer'))
  assert.equal(named(composed('  auth:\n    image: supabase/gotrue:v2\n    depends_on: [db]\n'), 'auth'), undefined, 'waiting for a store is no setting that names it')
})

test('a comment over a service speaks for it only when it is a plain sentence about it', () => {
  const about = (comment) => named(composed(`${comment.split('\n').map((l) => `  # ${l}\n`).join('')}  auth:\n    image: supabase/gotrue:v2\n${WITH_DB}`), 'auth').about?.text ?? null
  for (const no of ['---- Application services that need the database ----', '-----\nSigns people in and keeps their sessions.\n-----', '# Signs people in and keeps their sessions.', 'Application services that need the database.',
    'Uncomment the next lines to enable backups', 'Uncomment the next lines to enable backups.', 'Change this address before you go live.', 'TODO: move sessions to another store.', 'Set the address people sign in at.',
    ' redis:\n   image: redis:7\n   ports: 6379', 'image: supabase/gotrue:v1', '- "9999:9999"', 'DEBUG=true', 'Signs people in and keeps their sessions.\nports:\n  - 9999',
    `Password is changed from hunter2secret, key ${'sk_' + 'live_'}abcdefghij1234567890AB`, 'Old search engine, replaced by the auth service below in 2023', 'Old search engine, replaced by the auth service below.', 'Optional metrics for Prometheus users', 'Optional metrics for Prometheus users.', 'Sessions and sign-in for the people of a team',
    Array.from({ length: 14 }, () => 'Signs people in and keeps their sessions.').join('\n')]) assert.equal(about(no), null, no)
  assert.equal(about('Signs people in and keeps their sessions.'), 'Signs people in and keeps their sessions')
  assert.equal(about('Signing in: checks a link and\nkeeps the session. Its code is in https://github.com/x/y.'), 'Signing in: checks a link and keeps the session')
})

test('a compose service begins at its own name, and what it names is looked for in its own lines', () => {
  const map = composed(`  proxy:\n    image: caddy:2\n    depends_on:\n      web:\n        condition: service_healthy\n  live:\n    image: x/live\n${WITH_DB}  web:\n    build: ./web\n    depends_on:\n      live:\n        condition: service_healthy\n`)
  const [from, to] = [named(map, 'web'), named(map, 'live')]
  assert.deepEqual(map.lines.find((l) => l.from === from.id && l.to === to.id).at.map((a) => a.line), [16])
})

const older = (more) => mapOf({ ...Object.fromEntries(['cart', 'mail', 'tax'].flatMap((d) => many(`lib/${d}`, 9, 'js').map((f) => [f, 'export const a = 1']))), ...more })
const mongoAt = (map) => map.lines.filter((l) => l.to === named(map, 'MongoDB')?.id).flatMap((l) => l.at.map((a) => a.file)).concat(named(map, 'MongoDB')?.at.map((a) => a.file) || [])
test('an older Meteor app, which names no start: its pages keep nothing in MongoDB, its shared code does', () => {
  const M = "import { Mongo } from 'meteor/mongo'\n"
  const app = { '.meteor/packages': 'mongo', 'package.json': '{"name":"shop"}', 'server/main.js': "import '/imports/api/items.js'\n", 'both/routes.js': "import '../imports/ui/A.jsx'", 'client/main.js': M, ...Object.fromEntries(['A', 'B', 'C', 'D', 'E'].map((n) => [`imports/ui/${n}.jsx`, M])) }
  const map = older({ ...app, 'imports/api/items.js': M, 'both/lists.js': M, 'imports/api/late.js': M })
  const at = mongoAt(map)
  assert.ok(at.length)
  assert.ok(!at.some((f) => /ui\/|client\//.test(f)), at.join(' '))
  for (const f of ['imports/api/items.js', 'both/lists.js']) assert.ok(at.includes(f), f)
  assert.deepEqual(mongoAt(older(app)), [], 'only pages: no database')
  // only the browser's start is named: Meteor loads the server folder by itself
  const half = older({ 'package.json': '{"name":"shop","meteor":{"mainModule":{"client":"client/main.js"}}}', 'client/main.js': "import '../imports/api/items.js'", 'server/main.js': "import '../imports/api/items.js'", 'imports/api/items.js': M })
  assert.ok(mongoAt(half).includes('imports/api/items.js'))
})

test('programs beside a Meteor app at the root still say where they start', () => {
  const map = mapOf(meteorApp({
    ...Object.fromEntries([...many('worker', 9, 'go').map((f) => [f, 'package main\n']), ...many('report', 9, 'py').map((f) => [f, 'a = 1']), ...many('mailer', 9, 'js').map((f) => [f, 'export const a = 1'])]),
    'worker/main.go': 'package main\nfunc main() {\n}\n', 'report/main.py': "if __name__ == '__main__':\n  run()\n", 'mailer/server.js': 'app.listen(3000)', 'imports/ui/Confirm.jsx': 'const root = createRoot(box)',
  }))
  const starts = map.boxes.flatMap((b) => b.at).filter((a) => /starts here/i.test(a.why || '')).map((a) => a.file)
  for (const f of ['worker/main.go', 'report/main.py', 'mailer/server.js', 'server/main.js']) assert.ok(starts.includes(f), `${f} of ${starts}`)
  assert.ok(!starts.includes('imports/ui/Confirm.jsx'))
})

test('a C# name counts only where a type stands, and that is the line shown', () => {
  const where = (line, word = 'Buyer') => csharpUse(line, line.indexOf(word), line.indexOf(word) + word.length)
  for (const line of ['Buyer buyer;', 'public Buyer Buyer { get; }', 'var b = new Buyer(1);', 'List<Buyer> all;', 'IHandler<Order, Buyer> one;', 'class Order : Entity, Buyer', 'if (x is Buyer)', 'var b = (Buyer)x;', 'typeof(Buyer)', 'typeof(Buyer<,>)', 'Buyer? b = null;', 'Buyer[] all = [];', '    Buyer<Order>', 'int count) : Buyer, IDisposable', 'Task Add(Models.Buyer buyer);', 'List<Models.Buyer> all;', 'catch (Buyer)']) assert.equal(where(line).type, true, line)
  for (const line of ['string Buyer,', 'public string Buyer { get; set; }', 'List<Order> Buyer;', 'int? Buyer;', 'int[] Buyer;']) assert.equal(where(line).name, true, line)
  for (const line of ['o => o.Buyer)', 'event.Buyer.Id;', 'Buyer = "x",', 'Buyer: 1', 'return Buyer;', 'Add(1, Buyer);', 'Buyer();', 'Buyer<Order>();']) assert.deepEqual(where(line), {}, line)
  const refer = '<ProjectReference Include="..\\domain\\x.csproj" />'
  const files = (use) => ({ 'api/x.csproj': refer, 'domain/x.csproj': 'x', 'api/Api.cs': `class Api {}\nrecord Request(\n  string Buyer,\n  int Count);\n${use}\n`, 'domain/Buyer.cs': 'class Buyer {}\nclass Order {}\n' })
  const at = (use) => mapOf(files(use)).lines.flatMap((l) => l.at).filter((a) => a.file === 'api/Api.cs')
  assert.deepEqual(at(''), [])
  assert.deepEqual(at('var name = Buyer.Trim();'), [], 'its own property')
  assert.deepEqual(at('var one = new Buyer();'), [{ file: 'api/Api.cs', line: 5 }])
})

test('loose files go by the name of one of them only when that one is what the others use', () => {
  const files = (used) => ({
    ...Object.fromEntries([...'abcdefghij'].flatMap((d) => Array.from({ length: 9 }, (_, i) => [`src/${d}/m${i}.js`, i ? `import './m0.js'\n` : `import '../${used}.js'\n`]))),
    'src/server.js': "import './nls.js'\napp.listen(3000)\n", 'src/nls.js': 'export const x = 1\n', 'src/more.js': 'export const y = 1\n',
  })
  const names = (used) => mapOf(files(used)).boxes.map((b) => b.name)
  assert.ok(names('nls').includes('src (other files)') && !names('nls').some((n) => /server/.test(n)), names('nls').join())
  assert.ok(names('server').some((n) => /^server/.test(n)), names('server').join())
})

test('a package that is described as some other thing keeps its words, however long the repository\'s name is', () => {
  const map = mapOf({ 'package.json': '{"name":"shop","workspaces":["packages/*"]}', ...Object.fromEntries(['cart', 'mail', 'stock', 'tax', 'bank', 'shelf', 'price', 'staff'].flatMap((n) => [[`packages/${n}/package.json`, JSON.stringify({ name: n, description: n === 'mail' ? 'Mail is the queue that sends receipts to buyers' : 'Shop is a store for small towns' })], [`packages/${n}/index.js`, 'x'], [`packages/${n}/more.js`, 'x']])) })
  const about = (n) => map.boxes.find((b) => b.name === n)?.about?.text || null
  assert.match(about('mail') || '', /sends receipts/)
  assert.equal(about('cart'), null)
})
