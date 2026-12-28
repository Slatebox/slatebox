// Meteor's compiler loses a parameter in one shape: f(a, { wait, ...opts }, callback, { pictures = make({ wait }) }). When an
// object is taken apart with a ...rest among the parameters and a later parameter's default uses one of its names, the plain
// parameter between them is gone from the built code: "callback is not defined" at every download of a PNG or PDF, on a build
// only (2026-12-22, before it was released). Unit tests run the code as written and cannot see it, so the shape itself is
// refused: take the object apart inside the function.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const { parse } = createRequire(join(root, 'web/app/package.json'))('@babel/parser')

const children = (node) => Object.entries(node).flatMap(([key, value]) => (/^(loc|start|end|extra|.*[cC]omments)$/.test(key) ? [] : [value].flat())).filter((one) => typeof one?.type === 'string')
const walk = (node, visit) => { visit(node); children(node).forEach((child) => walk(child, visit)) }
const namesIn = (node) => { const names = new Set(); walk(node, (one) => { if (one.type === 'Identifier' || one.type === 'JSXIdentifier') names.add(one.name) }); return names }

/** The lines where a function has that shape. */
function lostParameters(code) {
  const found = []
  walk(parse(code, { sourceType: 'module', errorRecovery: true, plugins: ['jsx'] }).program, (node) => {
    for (const [i, param] of (node.params ?? []).entries()) {
      const object = param.type === 'AssignmentPattern' ? param.left : param
      if (object.type !== 'ObjectPattern' || !object.properties.some((one) => one.type === 'RestElement')) continue
      const own = namesIn(object)
      const later = node.params.slice(i + 1)
      const uses = later.findIndex((one) => [...namesIn(one)].some((name) => own.has(name)))
      if (uses > 0) found.push(node.loc.start.line)
    }
  })
  return found
}

test('the shape is found, and its neighbors are left alone', () => {
  assert.deepEqual(lostParameters('async function f(a, { w = null, ...o } = {}, cb, { p = g({ w }) } = {}) { cb(o, p) }'), [1])
  assert.deepEqual(lostParameters('const f = (a, { w, ...o }, cb, { p = w } = {}) => cb(o, p)'), [1])
  for (const code of [
    'function f(a, o = {}, cb, { p } = {}) { const { w = null, ...rest } = o; cb(rest, p ?? w) }',
    'function f(a, { w = null, ...o } = {}, cb) { cb(w, o) }',
    'function f(a, { w = null, ...o } = {}, cb, { p = 1 } = {}) { cb(w, o, p) }',
    'function f(a, { w = null } = {}, cb, { p = w } = {}) { cb(p) }',
  ]) assert.deepEqual(lostParameters(code), [], code)
})

test('no function of the app has it', () => {
  const files = []
  const look = (dir) => {
    if (existsSync(dir)) for (const name of readdirSync(dir)) {
      if (/^(node_modules|public|private|tests)$|^\./.test(name)) continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) look(path)
      else if (/\.m?jsx?$/.test(name)) files.push(path)
    }
  }
  for (const dir of ['web/app/imports', 'web/app/client', 'web/app/server', 'enterprise']) look(join(root, dir))
  assert.ok(files.length > 1000, `the app's code is read (${files.length} files)`)
  assert.deepEqual(files.filter((path) => { const code = readFileSync(path, 'utf8'); return /\.\.\.\w+,?\s*\}/.test(code) && lostParameters(code).length }).map((path) => relative(root, path)), [])
})
