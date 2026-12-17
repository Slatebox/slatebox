// No tracker in the browser code gives back a promise. useTracker(async ...) only ever returns a
// promise, never the reactive data: PROD v2.59.0's priority messages never opened (MessageListener),
// and the comment drawer's "@" list stayed empty (CommentDrawer). A Tracker.autorun(async ...) stops
// tracking at its first await. A tracker reads minimongo synchronously; async work goes in an effect
// with state, or runs after the tracker has stopped.
//
// Every .js/.jsx/.mjs/.ts/.tsx file under web/app/imports, web/app/client and enterprise/client is
// parsed (the app's own @babel/parser): a useTracker, withTracker or Tracker.autorun whose function is
// async, or that returns a promise (a ...Async(...) call, Meteor.callAsync, new Promise, .then), fails.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))
const appRequire = createRequire(join(root, 'web/app/package.json'))
const { parse } = appRequire('@babel/parser')

const DIRS = ['web/app/imports', 'web/app/client', 'enterprise/client'].map((d) => join(root, d))
const EXT = /\.(m?jsx?|tsx?)$/

function sources(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) sources(p, out)
    else if (EXT.test(name)) out.push(p)
  }
  return out
}

const isFn = (n) => n && /^(ArrowFunctionExpression|FunctionExpression)$/.test(n.type)
const name = (n) => (n?.type === 'Identifier' ? n.name : n?.type === 'MemberExpression' && !n.computed ? `${name(n.object)}.${n.property.name}` : '')
const TRACKERS = /^(useTracker|withTracker|Tracker\.autorun)$/

function walk(node, visit, enterFns = true) {
  if (!node || typeof node.type !== 'string') return
  visit(node)
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra') continue
    const v = node[key]
    for (const child of Array.isArray(v) ? v : [v]) {
      if (!child || typeof child.type !== 'string') continue
      if (!enterFns && /Function|ClassMethod|ObjectMethod/.test(child.type)) continue
      walk(child, visit, enterFns)
    }
  }
}

// An expression that is a promise: x.somethingAsync(...), Meteor.callAsync(...), new Promise(...), p.then(...)
function promiseExpr(e) {
  if (!e) return false
  if (e.type === 'NewExpression' && name(e.callee) === 'Promise') return true
  if (e.type === 'CallExpression' || e.type === 'OptionalCallExpression') {
    const callee = name(e.callee) || (e.callee?.property?.name ?? '')
    const last = callee.split('.').pop()
    if (/Async$/.test(last) || last === 'then' || /^Promise\./.test(callee)) return true
  }
  return false
}

/** The promise-returning trackers in a source text: [{ line, why }]. */
export function asyncTrackers(code, filename = 'x.jsx') {
  const ast = parse(code, { sourceType: 'module', errorRecovery: true, plugins: ['jsx', ...(/\.tsx?$/.test(filename) ? ['typescript'] : [])] })
  const found = []
  walk(ast.program, (n) => {
    if (n.type !== 'CallExpression' || !TRACKERS.test(name(n.callee))) return
    const fn = n.arguments.find(isFn)
    if (!fn) return
    const line = n.loc.start.line
    if (fn.async) return found.push({ line, why: `${name(n.callee)}(async ...)` })
    if (fn.body.type !== 'BlockStatement') {
      if (promiseExpr(fn.body)) found.push({ line, why: `${name(n.callee)} returns a promise` })
      return
    }
    walk(fn.body, (s) => {
      if (s.type === 'ReturnStatement' && promiseExpr(s.argument)) found.push({ line, why: `${name(n.callee)} returns a promise` })
    }, false)
  })
  return found
}

test('the guard sees the broken patterns, and passes the right ones', () => {
  const bad = [
    'const m = useTracker(async () => { return Meteor.users.find().fetch() })',
    'const m = useTracker(async function () { return 1 })',
    'const m = useTracker(() => Comments.findOneAsync({}))',
    'const m = useTracker(() => { return Meteor.callAsync("x") })',
    'const m = useTracker(() => new Promise((r) => r(1)), [])',
    'export default withTracker(async () => ({ a: 1 }))(X)',
    'Tracker.autorun(async (c) => { const u = Meteor.user(); await go(u) })',
  ]
  for (const code of bad) assert.equal(asyncTrackers(code).length, 1, code)
  const good = [
    'const m = useTracker(() => Meteor.users.find().fetch(), [a])',
    'useTracker(() => { const h = C.find().observe({ async added(d) { await Meteor.callAsync("y") } }) })',
    'useTracker(() => { const go = async () => { return Meteor.callAsync("y") }; return C.find().fetch() })',
    'Tracker.autorun((c) => { if (!Meteor.user()) return; c.stop(); go().then(show) })',
  ]
  for (const code of good) assert.deepEqual(asyncTrackers(code), [], code)
})

test('no tracker in the browser code gives back a promise', () => {
  const files = DIRS.flatMap((d) => sources(d))
  assert.ok(files.length > 200, `the browser code is read (${files.length} files)`)
  const found = files.flatMap((f) => asyncTrackers(readFileSync(f, 'utf8'), f).map((x) => `${relative(root, f)}:${x.line} ${x.why}`))
  assert.deepEqual(found, [], 'a tracker must give back its data synchronously; async work goes in an effect with state')
})

test('the lint rule says the same in the editor', () => {
  const eslintrc = readFileSync(join(root, 'web/app/.eslintrc.js'), 'utf8')
  assert.match(eslintrc, /CallExpression\[callee\.name='useTracker'\] > :function\[async=true\]/)
})
