// svgo through web/app/server/common/svgo.cjs (Dependabot #81). svgo 4 publishes only "exports"; the Meteor
// server resolver reads "main" only, so `import { optimize } from 'svgo'` in app code builds and then dies at
// boot ("Cannot find module 'svgo'", small train 5, 2026-12-04). The loader resolves svgo with Node's own
// resolver from the bundle's programs/server/npm. These tests keep every server import on the loader, load it
// the way a Meteor bundle does (serverDir set, svgo only under <serverDir>/npm/node_modules), and pin the
// svgo 4 default that changes user SVGs (utils.optimizeSVG keeps viewBox and <title>).
import assert from 'node:assert/strict'
import test from 'node:test'
import { globSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')
const LOADER = join(app, 'server/common/svgo.cjs')
const require = createRequire(import.meta.url)

// A fresh copy of the loader, so each test sees its own __meteor_bootstrap__.
function loadFresh() {
  delete require.cache[require.resolve(LOADER)]
  return require(LOADER)
}

test('server code takes svgo only from server/common/svgo.cjs', () => {
  const files = globSync('{server,imports,both}/**/*.{js,mjs,cjs,jsx,ts,tsx}', { cwd: app })
    .concat(globSync('enterprise/**/*.{js,mjs,cjs,jsx,ts,tsx}', { cwd: root }).map(f => relative(app, join(root, f))))
    .filter(f => !f.includes('node_modules'))
  assert.ok(files.length > 100, 'the scan found the app sources')
  const direct = /^\s*import\s[^'"]*['"]svgo(\/[^'"]*)?['"]|require\(\s*['"]svgo(\/[^'"]*)?['"]\s*\)|import\(\s*['"]svgo/m
  const offenders = files.filter(f => join(app, f) !== LOADER && direct.test(readFileSync(join(app, f), 'utf8')))
  assert.deepEqual(offenders, [], 'import optimize from server/common/svgo.cjs instead (Meteor cannot resolve svgo 4)')
  for (const f of ['server/methods/utils.js', 'server/methods/nounProject.js', 'server/shapes/icon-search.mjs']) {
    assert.match(readFileSync(join(app, f), 'utf8'), /import \{ optimize \} from '\.\.\/common\/svgo\.cjs'/, f)
  }
})

test('in a Meteor bundle the loader reads svgo from <serverDir>/npm/node_modules', (t) => {
  const appSvgo = dirname(createRequire(join(app, 'package.json')).resolve('svgo'))
  const svgoDir = appSvgo.slice(0, appSvgo.lastIndexOf('/node_modules/svgo/') + '/node_modules/svgo'.length)
  const serverDir = mkdtempSync(join(tmpdir(), 'svgo-bundle-'))
  const bare = mkdtempSync(join(tmpdir(), 'svgo-bare-'))
  t.after(() => {
    delete globalThis.__meteor_bootstrap__
    rmSync(serverDir, { recursive: true, force: true })
    rmSync(bare, { recursive: true, force: true })
  })
  mkdirSync(join(serverDir, 'npm/node_modules'), { recursive: true })
  symlinkSync(svgoDir, join(serverDir, 'npm/node_modules/svgo'), 'dir')

  globalThis.__meteor_bootstrap__ = { serverDir }
  const { optimize } = loadFresh()
  assert.equal(typeof optimize, 'function')
  assert.match(optimize('<svg xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="2" height="2"/></svg>').data, /^<svg/)

  // A bundle without svgo fails at load, so a broken bundle stops at boot, not at the first SVG.
  globalThis.__meteor_bootstrap__ = { serverDir: bare }
  assert.throws(() => loadFresh(), /Cannot find module 'svgo'/)
})

test('svgo 4 keeps a user SVG\'s viewBox and <title> (utils.optimizeSVG)', () => {
  delete globalThis.__meteor_bootstrap__
  const { optimize } = loadFresh()
  const out = optimize('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 10 10"><title>Logo</title><rect x="1" y="1" width="2" height="2"/></svg>').data
  assert.match(out, /viewBox="0 0 10 10"/)
  assert.match(out, /<title>Logo<\/title>/)
})

test('the icon outline options are svgo 4 plugin options (preset-default overrides, mergePaths force)', () => {
  const { optimize } = loadFresh()
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/><rect x="10" y="10" width="5" height="5"/></svg>'
  const icon = optimize(svg, {
    multipass: true,
    floatPrecision: 2,
    plugins: [{ name: 'preset-default', params: { overrides: { convertShapeToPath: { convertArcs: true }, convertPathData: { floatPrecision: 2 } } } }],
  }).data
  assert.match(icon, /<path d="[^"]+"/, 'shapes become paths')
  assert.doesNotMatch(icon, /<circle|<rect/)
  const noun = optimize(svg, { multipass: true, plugins: ['preset-default', { name: 'mergePaths', params: { force: true } }] }).data
  assert.match(noun, /<svg/)
})

// Dependabot alerts #201-#203 (css-what < 8.1.0: deep selectors overflow parse() and stringify(); stringify()
// re-emits raw delimiters). svgo 4.1 asks for css-what ^7, so web/app overrides it to ^8.1.0. css-what 8 is
// ESM-only; svgo's CJS build require()s it, which works on Node 20.19+/22.12+ (the images run Node 26).
test('svgo runs on the patched css-what (8.1+), which parses deeply nested selectors', () => {
  const atLeast = (v, min) => {
    const [a, b, c] = v.split('.').map(Number)
    const [x, y, z] = min.split('.').map(Number)
    return a !== x ? a > x : b !== y ? b > y : c >= z
  }
  const lock = JSON.parse(readFileSync(join(app, 'package-lock.json'), 'utf8'))
  const locked = Object.entries(lock.packages).filter(([k]) => /(^|\/)node_modules\/css-what$/.test(k))
  assert.ok(locked.length > 0, 'web/app locks css-what (through svgo)')
  for (const [k, v] of locked) assert.ok(atLeast(v.version, '8.1.0'), `${k} is ${v.version}, needs 8.1.0 or later`)

  const svgoRequire = createRequire(createRequire(join(app, 'package.json')).resolve('svgo'))
  const cssWhatPkg = JSON.parse(readFileSync(svgoRequire.resolve('css-what/package.json'), 'utf8'))
  assert.ok(atLeast(cssWhatPkg.version, '8.1.0'), `svgo loads css-what ${cssWhatPkg.version}`)
  const { parse, stringify } = svgoRequire('css-what')
  const deep = ':is('.repeat(20000) + 'rect' + ')'.repeat(20000)
  const ast = parse(deep)
  assert.equal(typeof stringify(ast), 'string')

  // A <style> rule still inlines through css-select + css-what (svgo's inlineStyles).
  delete globalThis.__meteor_bootstrap__
  const { optimize } = loadFresh()
  const out = optimize('<svg xmlns="http://www.w3.org/2000/svg"><style>.a{fill:red}</style><rect class="a" width="2" height="2"/></svg>').data
  assert.match(out, /fill:red|fill="red"|fill="#f00"/)
  assert.doesNotMatch(out, /<style>/)
})
