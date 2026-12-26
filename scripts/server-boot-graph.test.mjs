// The server's action graph boots whole, in plain Node, and nothing at boot can leave it half-made (MIT, test).
//
// 2026-12-05: under the modern build (Rspack) the server died at boot with "ReferenceError: Cannot access 'et'
// before initialization" at server/actions/index.mjs, the `actions` list. The cause was not an import cycle: the
// enterprise code failed to load half-way (one npm package it needs, opentype.js, was left out of the server's module
// tree), the loader took that for "this build carries no enterprise code" and went on, and the app's own modules that
// had started loading under it (the actions among them) stayed half-made. server/actions/index.mjs then read them.
//
// So this pins four things:
// 1. server/actions/index.mjs loads on its own in a fresh Node process, every action whole (no TDZ, no hole);
// 2. no import cycle runs through server/actions/index.mjs, from the server's entry with the enterprise code
//    loaded where server/enterprise.js loads it (a cycle there is the other way to get the same error);
// 3. the enterprise loader says "missing" only when the enterprise entry itself is absent; any other missing module
//    stops the boot with its own name;
// 4. the design starters (hundreds of KB of drawings, off by default) load only when the server is asked for them, and
//    are in no browser file.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { isMissingModule, loadEnterprise, createEnterpriseHost } from '../web/app/server/enterprise-loader.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const app = join(root, 'web/app')
const INDEX = join(app, 'server/actions/index.mjs')

test('server/actions/index.mjs loads alone in a fresh Node process: every action is whole', () => {
  const probe = `
    const { actions, createAppRegistry } = await import(${JSON.stringify(INDEX)})
    const holes = actions.map((a, i) => (a && typeof a === 'object' && typeof a.id === 'string' ? null : i)).filter((i) => i !== null)
    console.log(JSON.stringify({ count: actions.length, holes, registry: typeof createAppRegistry }))
  `
  const out = execFileSync(process.execPath, ['--import', join(root, 'scripts/one-engine.mjs'), '--input-type=module', '-e', probe], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const { count, holes, registry } = JSON.parse(out.trim().split('\n').pop())
  assert.ok(count > 100, `expected the whole action list, got ${count}`)
  assert.deepEqual(holes, [], 'actions missing from the list (a module read before it finished loading)')
  assert.equal(registry, 'function')
})

// --- the server's import graph, as the bundlers walk it ---------------------------------------------------------

const parse = createRequire(join(app, 'package.json'))('@babel/parser').parse
const EXT = ['', '.js', '.mjs', '.jsx', '.ts', '.tsx', '.cjs', '.json']
// Meteor's root paths ('/server/…', '/enterprise/…') are the app's folder; enterprise/ is staged there in builds
// (scripts/enterprise-stage.mjs) and is the repository's enterprise/ otherwise.
const enterpriseDir = existsSync(join(app, 'enterprise/server')) ? join(app, 'enterprise') : join(root, 'enterprise')
function resolveFrom(from, spec) {
  let base
  if (spec.startsWith('.')) base = resolve(dirname(from), spec)
  else if (spec.startsWith('/enterprise/') || spec === '/enterprise') base = join(enterpriseDir, spec.slice('/enterprise'.length))
  else if (spec.startsWith('/')) base = join(app, spec)
  else return null // a package or meteor/…: outside the app's own graph
  for (const ext of EXT) if (existsSync(base + ext) && statSync(base + ext).isFile()) return base + ext
  for (const ext of EXT.slice(1)) if (existsSync(join(base, `index${ext}`))) return join(base, `index${ext}`)
  return null
}
// Requires the server runs while it loads, though they sit in a function: server/enterprise.js calls its load()
// at import time.
const EAGER_REQUIRES = new Set(['/enterprise/server'])
const graph = new Map()
function edges(file) {
  if (graph.has(file)) return graph.get(file)
  const out = []
  graph.set(file, out)
  if (file.endsWith('.json')) return out
  const ast = parse(readFileSync(file, 'utf8'), {
    sourceType: 'unambiguous',
    plugins: ['jsx', 'typescript', 'topLevelAwait', 'importAttributes'],
    allowReturnOutsideFunction: true,
    errorRecovery: true,
  })
  for (const node of ast.program.body) {
    const typeOnly = node.importKind === 'type' || node.exportKind === 'type'
    if (!typeOnly && node.source && /^(ImportDeclaration|ExportNamedDeclaration|ExportAllDeclaration)$/.test(node.type)) {
      const to = resolveFrom(file, node.source.value)
      if (to) out.push(to)
    }
  }
  const walk = (node, inFunction) => {
    if (!node || typeof node.type !== 'string') return
    const fn = /Function|ClassMethod|ObjectMethod/.test(node.type)
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require') {
      const [arg] = node.arguments
      if (arg?.type === 'StringLiteral' && (!inFunction || EAGER_REQUIRES.has(arg.value))) {
        const to = resolveFrom(file, arg.value)
        if (to) out.push(to)
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key.endsWith('Comments')) continue
      const value = node[key]
      if (Array.isArray(value)) value.forEach((child) => walk(child, inFunction || fn))
      else if (value && typeof value === 'object') walk(value, inFunction || fn)
    }
  }
  walk(ast.program, false)
  return out
}

// Tarjan's strongly connected components over everything the entry reaches.
function componentOf(entry, target) {
  const index = new Map(), low = new Map(), onStack = new Set(), stack = []
  let next = 0, found = null
  const visit = (v) => {
    index.set(v, next); low.set(v, next); next += 1
    stack.push(v); onStack.add(v)
    for (const w of edges(v)) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))) }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v), index.get(w)))
    }
    if (low.get(v) === index.get(v)) {
      const component = []
      let w
      do { w = stack.pop(); onStack.delete(w); component.push(w) } while (w !== v)
      if (component.includes(target)) found = component
    }
  }
  visit(entry)
  return { found, reached: index.size }
}

test('no import cycle runs through server/actions/index.mjs (server entry, enterprise code loaded)', () => {
  const { found, reached } = componentOf(join(app, 'server/main.js'), INDEX)
  assert.ok(reached > 500, `expected the whole server graph from server/main.js, reached ${reached} modules`)
  assert.ok(found, 'server/main.js no longer reaches server/actions/index.mjs: update this test')
  assert.ok(graph.has(join(enterpriseDir, 'server/index.js')) || !existsSync(join(enterpriseDir, 'server')),
    'the walk did not follow server/enterprise.js into the enterprise code')
  assert.deepEqual(found.map((file) => relative(root, file)).sort(), [relative(root, INDEX)],
    'these modules import each other with server/actions/index.mjs, so one of them can be read before it finishes loading')
})

// --- the design starters, loaded only when asked for --------------------------------------------------------------

const DESIGNS = join(app, 'imports/api/common/library-designs')
const FLAG = join(DESIGNS, 'flag.mjs')
const inDesigns = (file) => file.startsWith(DESIGNS + sep)
// Every module a file names in any way: as edges() does, and with import() and the requires inside functions.
const everyEdge = new Map()
function allEdges(file) {
  if (everyEdge.has(file)) return everyEdge.get(file)
  if (!/\.(?:[cm]?js|jsx|tsx?)$/.test(file)) { everyEdge.set(file, []); return [] } // a stylesheet or a picture
  const out = [...edges(file)]
  everyEdge.set(file, out)
  const source = readFileSync(file, 'utf8')
  for (const [, spec] of source.matchAll(/\b(?:import|require)\s*\(\s*(?:\/\*[^]*?\*\/\s*)*['"`]([^'"`]+)['"`]/g)) {
    const to = resolveFrom(file, spec)
    if (to) out.push(to)
  }
  return out
}
function reachedFrom(entries, next) {
  const seen = new Set(entries)
  for (const file of seen) for (const to of next(file)) seen.add(to)
  return seen
}

// "What should we make?" (make/starters.mjs) shows finished designs in a person's words, on the page and in the slate made of
// one: it names each with import() and the server asks for it with import() too (2026-12-22).
const PICKS = join(app, 'imports/api/common/make/starters.mjs')
// the looks made of nothing but a person's own words (2026-12-23) are drawn with the designs' kit, and with no design
const OWN = join(app, 'imports/api/common/make/your-words.mjs')
const SWAPS = join(app, 'server/design/our-drawings.mjs')
test('the server loads no design starter at boot: only the setting that turns them on, and import() behind it', () => {
  const boot = reachedFrom([join(app, 'server/main.js')], edges)
  const pack = join(app, 'server/library/slate-pack.mjs')
  assert.ok(boot.has(pack), 'server/main.js no longer reaches server/library/slate-pack.mjs: update this test')
  assert.deepEqual([...boot].filter(inDesigns).map((file) => relative(root, file)), [relative(root, FLAG)])
  const studio = join(app, 'imports/api/common/design/flag.mjs')
  assert.deepEqual([edges(FLAG), edges(studio)], [[studio], []], 'the setting brings nothing with it but the studio\'s own')
  const index = join(DESIGNS, 'index.mjs')
  const everything = reachedFrom([join(app, 'server/main.js')], allEdges)
  assert.deepEqual([...everything].filter((file) => !inDesigns(file) && allEdges(file).some((to) => inDesigns(to) && to !== FLAG)).sort(), [OWN, PICKS, pack, SWAPS].sort())
  assert.ok(!boot.has(PICKS) && !boot.has(OWN) && !boot.has(SWAPS), 'the picks wait for one to be picked, and the drawings to swap in for a press on Swap')
  assert.deepEqual(allEdges(OWN).filter(inDesigns), [join(DESIGNS, 'kit.mjs')], 'the looks of their own words bring no design')
  assert.deepEqual([...everything].filter((file) => allEdges(file).includes(OWN)), [PICKS], 'and only the picks have them')
  assert.deepEqual(edges(PICKS).filter(inDesigns), [join(DESIGNS, 'kit.mjs')], 'and each design in them waits for its own turn')
  assert.ok(allEdges(pack).includes(index) && !edges(pack).includes(index), 'slate-pack.mjs asks for them with import()')
})

test('no design starter is in a file a browser loads at once, and later each comes alone, when it is shown', () => {
  const { browser = {}, meteor } = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'))
  const swap = new Map(Object.entries(browser).filter(([, to]) => typeof to === 'string').map(([from, to]) => [resolve(app, from), resolve(app, to)]))
  const client = reachedFrom([join(app, meteor.mainModule.client)], (file) => allEdges(file).map((to) => swap.get(to) || to))
  assert.ok(client.size > 300, `expected the whole browser graph, reached ${client.size} modules`)
  assert.ok([...client].some((file) => file.startsWith(join(app, 'imports/ui/pages') + sep)), 'the walk followed the pages, which load with import()')
  const door = join(app, 'imports/ui/components/make')
  const others = reachedFrom([join(app, meteor.mainModule.client)], (file) => (file === PICKS || file.startsWith(door + sep) ? [] : allEdges(file).map((to) => swap.get(to) || to)))
  assert.deepEqual([...others].filter(inDesigns), [], 'only What should we make? shows them')
  const first = reachedFrom([join(app, meteor.mainModule.client)], (file) => edges(file).map((to) => swap.get(to) || to))
  assert.deepEqual([...first].filter((file) => inDesigns(file) || file === PICKS || file === OWN), [], 'none with the page itself')
  assert.ok(![...client].some((file) => file === join(DESIGNS, 'index.mjs')), 'never all of them together')
})

test('asked for the library with the starters off, Node loads no design; turned on, it loads all of them', () => {
  const probe = `
    import { registerHooks } from 'node:module'
    const loaded = []
    registerHooks({ load(url, context, next) { if (url.includes('/library-designs/')) loaded.push(url.split('/').pop()); return next(url, context) } })
    const { librarySlatesFor } = await import(${JSON.stringify(join(app, 'server/library/slate-pack.mjs'))})
    const off = await librarySlatesFor({}, {})
    const before = [...loaded]
    const on = await librarySlatesFor({}, { design: { on: true } })
    console.log(JSON.stringify({ before, after: loaded.length - before.length, more: on.length - off.length }))
  `
  const out = execFileSync(process.execPath, ['--import', join(root, 'scripts/one-engine.mjs'), '--input-type=module', '-e', probe], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const { before, after, more } = JSON.parse(out.trim().split('\n').pop())
  assert.deepEqual(before, ['flag.mjs'])
  // fourteen for a screen and the fourteen people ask for by name
  assert.ok(more === 28 && after > more, `turned on: ${after} files for ${more} designs`)
})

// --- the enterprise loader ---------------------------------------------------------------------------------------

const notFound = (name) => Object.assign(new Error(`Cannot find module '${name}'\nRequire stack:\n- /app/programs/server/boot.js`), { code: 'MODULE_NOT_FOUND' })
const selfHost = { public: {} }

test('the enterprise loader says "missing" only for the enterprise entry itself', () => {
  assert.equal(isMissingModule(notFound('/enterprise/server')), true)
  assert.equal(isMissingModule(notFound('/built_app/programs/server/app/enterprise/server/index.js')), true)
  assert.equal(isMissingModule(notFound('./enterprise/server/index.js')), true)
  for (const name of ['opentype.js', 'lodash.omit', './connect-hub/index.mjs', '/enterprise/server/recipes/run.mjs', 'acme-enterprise/server'])
    assert.equal(isMissingModule(notFound(name)), false, name)
  assert.equal(isMissingModule(new TypeError('x is not a function')), false)

  const logs = []
  const bare = loadEnterprise({ settings: selfHost, host: createEnterpriseHost(), load: () => { throw notFound('/enterprise/server') }, log: (text) => logs.push(text) })
  assert.deepEqual([bare.loaded, bare.reason], [false, 'missing'])
  assert.match(logs.join('\n'), /carries no enterprise code/)
})

test('a module missing under the enterprise code stops the boot with its name, not a quiet "no enterprise code"', () => {
  const logs = []
  assert.throws(
    () => loadEnterprise({ settings: selfHost, host: createEnterpriseHost(), load: () => { throw notFound('opentype.js') }, log: (text) => logs.push(text) }),
    /Cannot find module 'opentype\.js'/,
  )
  assert.doesNotMatch(logs.join('\n'), /carries no enterprise code/)
  assert.match(logs.join('\n'), /cannot load: opentype\.js is missing/)
})
