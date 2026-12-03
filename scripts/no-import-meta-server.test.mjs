// Meteor compiles server and shared modules to CommonJS, where `import` + `.meta` is a syntax error that
// stops the whole server at boot (2026-12-03: education/domains.mjs read its data files with it, and the
// Learn train's candidate container never came up). No server or shared module may use it; read files
// through a Meteor import or Assets instead. Browser-only files (*.browser.js) and tests are left out.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const DIRS = ['web/app/server', 'web/app/imports', 'enterprise/server', 'enterprise/common']
const CODE = /\.(m?js|jsx|cjs|ts|tsx)$/
const SKIP = /(\.test\.|\.spec\.|\.browser\.|\/node_modules\/|\/__tests__\/)/
const TOKEN = new RegExp(['import', 'meta'].join('\\.'))

function* files(dir) {
  let names = []
  try { names = readdirSync(dir) } catch { return }
  for (const name of names) {
    const path = join(dir, name)
    const stat = statSync(path)
    if (stat.isDirectory()) { if (name !== 'node_modules') yield* files(path) } else if (CODE.test(name) && !SKIP.test(path)) yield path
  }
}

// a line that is only a comment does not reach the compiler as code
const codeLines = (text) => text.split('\n').map((line, i) => [i + 1, line]).filter(([, line]) => !/^\s*(\/\/|\*|\/\*)/.test(line))

export function serverUses(root = ROOT) {
  const found = []
  for (const dir of DIRS) for (const path of files(join(root, dir))) {
    for (const [n, line] of codeLines(readFileSync(path, 'utf8'))) if (TOKEN.test(line)) found.push(`${relative(root, path)}:${n}`)
  }
  return found
}

test('no server or shared module reads import-dot-meta (Meteor compiles them to CommonJS)', () => {
  assert.deepEqual(serverUses(), [])
})

test('the check finds the 2026-12-03 case', () => {
  const line = "  const read = (name) => JSON.parse(readFileSync(new URL(`./data/${name}`, " + ['import', 'meta', 'url'].join('.') + "), 'utf8'))"
  assert.equal(codeLines(line).filter(([, l]) => TOKEN.test(l)).length, 1)
  assert.equal(codeLines('// a comment about ' + ['import', 'meta'].join('.')).filter(([, l]) => TOKEN.test(l)).length, 0)
})
