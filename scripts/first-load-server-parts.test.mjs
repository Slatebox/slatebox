// What stays out of every page's first load. Meteor does not shake trees: one name taken from a file brings the whole file, and
// scripts/check-client-bundle.mjs only says so after a whole build. Each file here holds rules that the first load does not
// ask for; what it does ask has a small file of its own, which the large one takes in, so every other reader is as before.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { test } from 'node:test'

const app = new URL('../web/app/', import.meta.url).pathname
const pkg = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'))
const inBrowser = new Map(Object.entries(pkg.browser).map(([from, to]) => [join(app, from), join(app, to)]))
const real = (path) => ['', '.js', '.mjs', '.jsx', '/index.js', '/index.mjs'].map((end) => path + end).find((file) => /\.\w+$/.test(file) && existsSync(file))

// every file the page's first script holds: what boot.js takes in, and what those take in, import() left out
function firstLoad() {
  const seen = new Map(), next = [[join(app, 'client/boot.js'), null]]
  while (next.length) {
    const [asked, by] = next.pop(), file = inBrowser.get(asked) ?? asked
    if (seen.has(file)) continue
    seen.set(file, by)
    if (!/\.(m?js|jsx)$/.test(file)) continue
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const [, from] of code.matchAll(/(?:^|[;\n])\s*(?:import|export)\s(?:[^'"();]*?\sfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]|\brequire\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g).map((m) => [m[0], m[1] ?? m[2]])) {
      const at = real(resolve(dirname(file), from))
      if (at) next.push([at, file])
    }
  }
  return seen
}
const seen = firstLoad()
const way = (file) => { const steps = []; for (let at = file; at; at = seen.get(at)) steps.push(relative(app, at)); return steps.join(' <- ') }

// large file: the small one that the first load has in its place
const APART = {
  'imports/api/common/presentation-private.mjs': 'imports/api/common/hidden-reads.browser.mjs',
  'imports/api/education/entitlement.mjs': 'imports/api/education/active.mjs',
  'imports/api/common/creation-brief.mjs': 'imports/api/common/creation-sources.mjs',
  'imports/api/common/auth-hand-off.mjs': 'imports/api/common/auth-shell-here.mjs',
  'imports/api/common/guest-handover.mjs': 'imports/api/common/guest-handover-words.mjs',
}

test('the walk sees the first load: the app, its routes and its lists of rows', () => {
  for (const file of ['client/main.jsx', 'imports/ui/Main.jsx', 'imports/ui/SBRoutes.jsx', 'imports/api/common/models.js', 'imports/ui/router.browser.js']) assert.ok(seen.has(join(app, file)), file)
  assert.ok(seen.size > 150, `${seen.size} files`)
})

for (const [large, small] of Object.entries(APART)) {
  test(`${large} is not in the first load, ${small.split('/').at(-1)} is`, () => {
    assert.ok(existsSync(join(app, large)), 'the file is where it was')
    assert.ok(!seen.has(join(app, large)), way(join(app, large)))
    assert.ok(seen.has(join(app, small)))
  })
}

test('the video and the sound of a presentation, its scenes and its player are not in the first load', () => {
  const early = [...seen.keys()].filter((file) => /presentations\/(video|timed|sound)\/|presentations\/(Scene|scene|LiveStage|styleRecord)|slate\/(SlateExport|ExportCards|slatePdf)|chat-(cards|intents)\//.test(file))
  assert.deepEqual(early.map(way), [])
})

test('on the server every read still leaves the hidden fields out: only a browser gets the empty stand-in', async () => {
  const [server, page, own] = await Promise.all(['hidden-reads.mjs', 'hidden-reads.browser.mjs', 'presentation-private.mjs'].map((name) => import(`../web/app/imports/api/common/${name}`)))
  assert.equal(server.presentationReadOptions, own.presentationReadOptions)
  assert.equal(server.slateReadOptions, own.slateReadOptions)
  assert.deepEqual(Object.keys(page).sort(), Object.keys(server).sort())
  assert.ok(Object.values(page).every((one) => one === null), 'a page that called one stops, it never reads more')
  assert.equal(pkg.browser['./imports/api/common/hidden-reads.mjs'], './imports/api/common/hidden-reads.browser.mjs')
  const models = readFileSync(join(app, 'imports/api/common/models.js'), 'utf8')
  assert.match(models, /import \{ presentationReadOptions, slateReadOptions \} from '\.\/hidden-reads\.mjs'/)
  // the page's own code never names them
  assert.equal(models.slice(models.indexOf('if (Meteor.isServer) {')).split(/\n\}\n/)[0].match(/ReadOptions\(args\[1\]\)/g).length, 2)
  assert.equal(models.match(/ReadOptions\(/g).length, 2)
})

test('the large files give what they gave before, so nobody else has to know', async () => {
  const [entitlement, brief, auth, guest] = await Promise.all(['education/entitlement', 'common/creation-brief', 'common/auth-hand-off', 'common/guest-handover'].map((name) => import(`../web/app/imports/api/${name}.mjs`)))
  for (const name of ['DAY_MS', 'EDUCATION_DEFAULTS', 'EDUCATION_SOURCES', 'EDUCATION_STATUSES', 'EDUCATION_TRACKS', 'educationActive', 'educationEndsAt', 'educationInGrace', 'educatorSummary', 'legacyEducationWord', 'planSource']) assert.ok(entitlement[name] !== undefined, name)
  for (const name of ['nativeDiagramSources', 'normalizeBrief', 'readCreationBrief']) assert.ok(brief[name] !== undefined, name)
  for (const name of ['APP_TARGETS', 'AUTH_SHELL_ID', 'READY_WAIT_MS', 'WANT_WAIT_MS', 'authShell', 'authShellLost', 'dropAuthShell', 'onEarlyPasskey', 'setAsideAuthShell', 'takeOverAuthShell']) assert.ok(auth[name] !== undefined, name)
  for (const name of ['attributionToCarry', 'handOverGuest', 'handedOverText']) assert.equal(typeof guest[name], 'function', name)
})
