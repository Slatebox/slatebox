// React Router 7 in the Meteor client (security: Dependabot #180, #179, #64, #63 have no v6 fix).
// The app imports React Router only through web/app/imports/ui/router.js. In the browser,
// web/app/package.json "browser" swaps in router.browser.js, which loads the package's CommonJS
// production build: its ESM build holds import.meta, a syntax error in a Meteor client bundle
// (every page went blank on 2026-11-30, train 33b). This checks that wiring against the installed
// package, so a React Router update that moves or changes that build fails here, not in the browser.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { execFileSync } from 'node:child_process'

const root = new URL('..', import.meta.url).pathname
const app = join(root, 'web/app')
const pkg = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'))
const appRequire = createRequire(join(app, 'package.json'))
const browserSource = readFileSync(join(app, 'imports/ui/router.browser.js'), 'utf8')
const target = browserSource.match(/^export \* from '([^']+)'$/m)?.[1]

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
  assert.deepEqual(pkg.browser, { './imports/ui/router.js': './imports/ui/router.browser.js' })
  assert.match(readFileSync(join(app, 'imports/ui/router.js'), 'utf8'), /^export \* from 'react-router'$/m)
  assert.ok(target, 'router.browser.js re-exports one file')
})

test('React Router is v7 or later with the advisories fixed (7.18.3+), and react-router-dom is gone', () => {
  const [major, minor, patch] = appRequire('react-router/package.json').version.split('.').map(Number)
  assert.ok(major > 7 || (major === 7 && (minor > 18 || (minor === 18 && patch >= 3))), 'react-router >= 7.18.3')
  assert.equal(pkg.dependencies['react-router-dom'], undefined)
  const direct = execFileSync('git', ['grep', '--untracked', '-l', '-E', "from 'react-router(-dom)?'|require\\('react-router(-dom)?'\\)", '--', 'web/app/client', 'web/app/imports', 'enterprise'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
  assert.deepEqual(direct, ['web/app/imports/ui/router.js'], 'only router.js imports the package')
})

test('the file router.browser.js loads, and every file it pulls in, holds no import.meta', () => {
  const entry = join(app, 'node_modules', target)
  const seen = new Set()
  const walk = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    const source = readFileSync(file, 'utf8')
    assert.doesNotMatch(source, /import\.meta/, file)
    for (const [, spec] of source.matchAll(/require\(['"](\.[^'"]+)['"]\)/g)) walk(join(dirname(file), spec))
  }
  walk(entry)
  assert.ok(seen.size > 1, 'the production build is split into chunks the walk followed')
})

test('the browser build exports every name the app imports from the router', () => {
  const browser = appRequire(join(app, 'node_modules', target))
  assert.ok(names.size >= 8, `found the app's router imports (${names.size})`)
  const missing = [...names].filter((name) => browser[name] === undefined)
  assert.deepEqual(missing, [])
  for (const name of ['BrowserRouter', 'Routes', 'Route', 'Navigate', 'Link', 'useNavigate', 'MemoryRouter']) assert.ok(browser[name], name)
})
