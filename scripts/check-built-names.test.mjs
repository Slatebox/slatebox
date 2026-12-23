// The check that no name loses its declaration when Meteor builds the app (check-built-names.mjs). What it finds is tested
// with a compiler that is broken on purpose; the app's own compiler too, where Meteor is on this machine.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { appCompiler, lostNames, scriptsOf, wordsFor } from './check-built-names.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const fromApp = createRequire(new URL('../web/app/package.json', import.meta.url))
const babel = fromApp('@babel/core')
const lost = lostNames({ parse: fromApp('@babel/parser').parse, traverse: fromApp('@babel/traverse').default })

/** A compiler that does nothing but lose every parameter with this name. */
const loses = (name) => (code) => babel.transformSync(code, {
  ast: true, babelrc: false, configFile: false,
  plugins: [() => ({ visitor: { Function(path) { path.node.params = path.node.params.filter((one) => one.name !== name) } } })],
}).ast
const found = (code, built) => lost(code, built(code)).map(({ line, inside, name, kind }) => `${line} ${inside} ${name} ${kind}`)

test('a parameter that is gone is found, with its line and function', () => {
  const code = 'import x from "y"\n\nexport async function draw(a, callback) {\n  const more = () => callback(a)\n  callback(x)\n  return more\n}\n'
  assert.deepEqual(found(code, loses('callback')), ['3 draw callback lost'])
  assert.deepEqual(found(code, loses('nothing')), [])
  assert.deepEqual(found('class Desk {\n  open(cb) { cb() }\n}\nconst go = (cb) => cb()\n', loses('cb')), ['2 open cb lost', '4 go cb lost'])
})

test('one with the name of something every browser has is found too, and that thing itself is left alone', () => {
  assert.deepEqual(found('const a = () => event.type\nfunction b(event) { return event.type }\n', loses('event')), ['2 b event lost'])
  assert.deepEqual(found('export const a = () => [event, window.name, fetch, Array, notDeclaredAnywhere]\n', loses('event')), [])
})

test('one that means another of the same name further out is found: a wrong value, and nothing fails', () => {
  const uses = 'export function f(a, cb) {\n  return cb\n}\n'
  for (const outer of ['const cb = 1', 'function cb() {}', 'import cb from "y"', 'import { cb } from "y"'])
    assert.deepEqual(found(`${outer}\n${uses}`, loses('cb')), ['2 f cb other'], outer)
  assert.deepEqual(found('function outer() {\n  const cb = 1\n  return [cb, function inner(cb) { return cb }]\n}\n', loses('cb')), ['3 inner cb other'])
  // (the outer one itself, one of the same name that is still there, and a block's own)
  assert.deepEqual(found(`const cb = 1\nexport const g = () => cb\n${uses}`, loses('nothing')), [])
  assert.deepEqual(found('{\n  const cb = 1\n  go(() => cb)\n}\n', loses('cb')), [])
})

test('an arrow that reads the arguments of the function around it is found; what was written that way is not', () => {
  const reads = (code) => babel.transformSync(code, {
    ast: true, babelrc: false, configFile: false,
    plugins: [({ types: t }) => ({ visitor: { ArrowFunctionExpression(path) { path.node.body = t.identifier('arguments') } } })],
  }).ast
  assert.deepEqual(found('function outer() {\n  const pick = (a) => a\n  return pick\n}\n', reads), ['2 pick arguments arguments'])
  assert.deepEqual(found('function outer() { return () => arguments[0] }\n', loses('nothing')), [])
})

test('the words name the file, the line, the function and the builds', () => {
  assert.equal(wordsFor({ file: 'web/app/x.mjs', line: 4, inside: 'draw', name: 'callback', kind: 'lost', targets: ['server', 'browser'] }), 'web/app/x.mjs:4  draw(): "callback" has no declaration once built (server, browser)')
})

test('it reads the app\'s scripts and enterprise\'s, and no test or package', () => {
  const files = scriptsOf(root)
  assert.ok(files.length > 1000, `${files.length} files`)
  for (const start of ['web/app/server/', 'web/app/client/', 'web/app/imports/', 'enterprise/']) assert.ok(files.some((file) => file.startsWith(start)), start)
  assert.deepEqual(files.filter((file) => /node_modules|\/public\/|\/private\//.test(file)), [])
})

test('with no compiler on the machine it says so, and does not pass', () => {
  const { status, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL('check-built-names.mjs', import.meta.url))], { encoding: 'utf8', env: { ...process.env, METEOR_WAREHOUSE_DIR: '/nowhere' } })
  assert.equal(status, 2)
  assert.match(stderr, /^Built names: NOT CHECKED\. Meteor's compiler, babel-compiler \S+, is not on this machine/)
})

test('called through a linked folder it still checks, and a missing folder name is said', () => {
  const linked = join(mkdtempSync(join(tmpdir(), 'built-names-')), 'repo')
  symlinkSync(root, linked)
  const run = (...args) => spawnSync(process.execPath, [join(linked, 'scripts/check-built-names.mjs'), ...args], { encoding: 'utf8' })
  assert.deepEqual([run('--root', '/nowhere'), run('--root')].map((one) => [one.status, one.stderr.slice(0, 25)]), [[2, 'Built names: NOT CHECKED.'], [2, 'Built names: NOT CHECKED.']])
  rmSync(dirname(linked), { recursive: true })
})

let compile = null
let missing = false
try { compile = appCompiler(root) } catch (error) { missing = error.message }
test('the app\'s own compiler: code it builds rightly passes, for every target', { skip: missing }, () => {
  const code = '{ const who = 1; go(() => who) }\nimport more from "y"\nfor (const one of [more]) { const { a, ...more } = one; go(a, more) }\ntry { const { b, ...more } = go(); go(b, () => more) } catch { go() }\nexport const Card = async ({ who, ...rest }, cb = null) => { for await (const one of who ?? []) cb?.(one); return <b {...rest}>{who}</b> }\nexport function sum() { return [...arguments].reduce((a, b) => a + b) }\n'
  for (const target of ['server', 'browser', 'older browsers']) assert.deepEqual(lost(`import React from 'react'\n${code}`, compile(`import React from 'react'\n${code}`, target)), [], target)
})

// (the shape this compiler breaks today; the day it no longer does, this test goes, and the check stays)
test('the app\'s own compiler: a parameter it loses is found, also behind an import or a constant of the same name', { skip: missing }, () => {
  const broken = 'export function f(a, { w = 5, ...o } = {}, cb, { p = [w] } = {}) {\n  return [cb, o, p]\n}\n'
  for (const target of ['server', 'browser', 'older browsers']) {
    const kinds = ['', 'import cb from "node:os"\n', 'const cb = 1\n'].map((outer) => lost(outer + broken, compile(outer + broken, target)).map((one) => `${one.inside} ${one.name} ${one.kind}`))
    assert.deepEqual(kinds, [['f cb lost'], ['f cb other'], ['f cb other']], target)
  }
})
