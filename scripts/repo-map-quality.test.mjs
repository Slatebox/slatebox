// What makes a map of a well-known repository right to the people who keep it: the parts they would name are on it, what
// only checks, builds or hands on is not in their place, and nothing is said to be used that is not. General rules, each
// shown on a small made-up repository.
import assert from 'node:assert/strict'
import test from 'node:test'
import { planMap, isAside, onlyPasses } from '../web/app/imports/api/common/repo-map/map.mjs'
import { choose } from '../web/app/imports/api/common/repo-map/select.mjs'
import { partsOf } from '../web/app/imports/api/common/repo-map/parts.mjs'
import { classWords, firstWords } from '../web/app/imports/api/common/repo-map/read-code.mjs'
import { cardOf, layoutOf } from '../web/app/imports/api/common/repo-map/layout.mjs'
import { startLine } from '../web/app/imports/api/common/repo-map/story.mjs'
import { mapPage } from '../web/app/server/repo-map/page.mjs'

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
  const files = { 'package.json': '{"name":"shop","workspaces":["packages/*"]}', 'packages/mcp/search.ts': "import { algoliasearch } from 'algoliasearch'\n" }
  for (const p of [...many('packages/core', 150), ...many('packages/dom', 150)]) files[p] = 'export const a = 1\n'
  const map = mapOf(files)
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
