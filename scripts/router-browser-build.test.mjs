// React Router 7 in the Meteor client (security: Dependabot #180, #179, #64, #63 have no v6 fix).
// The app imports React Router only through web/app/imports/ui/router.js. In the browser,
// web/app/package.json "browser" swaps in router.browser.js, which loads router.vendor.mjs: the package's
// production ESM build cut down to the names the app imports (scripts/router-vendor.mjs; Meteor does not
// tree-shake, and the whole package was about 56 KB brotli of every first load), its import.meta.hot, a
// syntax error in a Meteor client bundle (every page went blank on 2026-11-30, train 33b), set to undefined.
// This checks that wiring against the installed package and the app's imports, so a React Router update or a
// newly imported name fails here, not in the browser. scripts/router-vendor.test.mjs renders routes with both.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { importedNames, inputs, recorded } from './router-vendor.mjs'

const root = new URL('..', import.meta.url).pathname
const app = join(root, 'web/app')
const pkg = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'))
const appRequire = createRequire(join(app, 'package.json'))
const browserSource = readFileSync(join(app, 'imports/ui/router.browser.js'), 'utf8')
const target = browserSource.match(/^export \* from '([^']+)'$/m)?.[1]
const vendorPath = join(app, 'imports/ui/router.vendor.mjs')
const vendorSource = readFileSync(vendorPath, 'utf8')

// Every file that imports the router, and the names it takes (named imports only).
const importers = execFileSync('git', ['grep', '--untracked', '-l', '-E', "from '[./]*(imports/ui/|ui/|/imports/ui/)?router'", '--', 'web/app', 'enterprise'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter((f) => f && !/(^|\/)router(\.browser)?\.js$/.test(f))
const names = new Set()
for (const file of importers) {
  const source = readFileSync(join(root, file), 'utf8')
  for (const [, list] of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'[./]*(?:imports\/ui\/|ui\/|\/imports\/ui\/)?router'/g)) {
    for (const part of list.split(',')) { const name = part.trim().split(/\s+as\s+/)[0]; if (name) names.add(name) }
  }
}

test('the browser build of the app uses router.browser.js in place of router.js', () => {
  // the whole list, by name: the other one is the server's own reads, empty in a browser (scripts/first-load-server-parts.test.mjs)
  assert.deepEqual(pkg.browser, {
    './imports/ui/router.js': './imports/ui/router.browser.js',
    './imports/api/common/hidden-reads.mjs': './imports/api/common/hidden-reads.browser.mjs',
  })
  assert.match(readFileSync(join(app, 'imports/ui/router.js'), 'utf8'), /^export \* from 'react-router'$/m)
  assert.equal(target, './router.vendor.mjs', 'router.browser.js re-exports the cut-down copy')
})

test('React Router is v7 or later with the advisories fixed (7.18.3+), and react-router-dom is gone', () => {
  const [major, minor, patch] = appRequire('react-router/package.json').version.split('.').map(Number)
  assert.ok(major > 7 || (major === 7 && (minor > 18 || (minor === 18 && patch >= 3))), 'react-router >= 7.18.3')
  assert.equal(pkg.dependencies['react-router-dom'], undefined)
  const direct = execFileSync('git', ['grep', '--untracked', '-l', '-E', "from 'react-router(-dom)?'|require\\('react-router(-dom)?'\\)", '--', 'web/app/client', 'web/app/imports', 'enterprise'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
  assert.deepEqual(direct, ['web/app/imports/ui/router.js'], 'only router.js imports the package')
})

test('the cut-down copy is up to date with the installed React Router and the names the app imports', () => {
  const want = inputs()
  assert.equal(recorded(), want, 'remake it: node scripts/router-vendor.mjs --write')
  assert.equal(importedNames().join(','), [...names].sort().join(','))
})

test('the cut-down copy holds no import.meta, and imports nothing but React', () => {
  assert.doesNotMatch(vendorSource, /import\.meta/)
  const specs = [...vendorSource.matchAll(/^\s*(?:import|export)\s[^'";]*?from\s+["']([^"']+)["']/gm)].map(([, spec]) => spec)
  assert.ok(specs.length > 0)
  assert.deepEqual([...new Set(specs)].filter((spec) => spec !== 'react' && spec !== 'react-dom'), [])
  assert.doesNotMatch(vendorSource, /\brequire\(/)
})

test('the browser build exports every name the app imports from the router', async () => {
  const browser = await import(pathToFileURL(vendorPath).href)
  assert.ok(names.size >= 8, `found the app's router imports (${names.size})`)
  const missing = [...names].filter((name) => browser[name] === undefined)
  assert.deepEqual(missing, [])
  for (const name of ['BrowserRouter', 'Routes', 'Route', 'Navigate', 'Link', 'useNavigate']) assert.ok(browser[name], name)
})
