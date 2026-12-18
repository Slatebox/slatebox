// What a map says of each part: the repository's own words with the place they were read from, what shows a part's role,
// what it is called, and which of its files speak for it. Nothing made up: no good source, no line.
import assert from 'node:assert/strict'
import test from 'node:test'
import { planMap } from '../web/app/imports/api/common/repo-map/map.mjs'
import { firstWords } from '../web/app/imports/api/common/repo-map/read-code.mjs'
import { roleOfCode, roleOfName, roleOfWords } from '../web/app/imports/api/common/repo-map/part-role.mjs'
import { readGuide, readKconfig, readMaintainers, readSynopses, tells } from '../web/app/imports/api/common/repo-map/words.mjs'

const mapOf = (files, at = {}) => {
  const all = new Map(Object.entries(files))
  const plan = planMap({ repo: 'acme/shop', sha: 'a'.repeat(40), branch: 'main', paths: [...all.keys()], ...at })
  return plan.finish(new Map([...all].filter(([p]) => plan.read.includes(p))))
}
const fill = (dir, n, ext, text = 'x = 1\n') => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${dir}/f${i}.${ext}`, text]))
// folders enough that none of them is opened into its files
const beside = (ext, text) => Object.assign({}, ...['one', 'two', 'three', 'four', 'five'].map((d) => fill(d, 20, ext, text)))
const named = (map, name) => map.boxes.find((b) => b.name === name)

test('each source of words: what it says, and the line it says it on', () => {
  const files = {
    'README.md': '# Shop\n\nA shop for small makers and their customers.\n',
    'AGENTS.md': '# Guide\n\n- `packages/cart`: Holds what a customer picked until they pay\n- `packages/pages` - see the docs\n\n| Path | Purpose |\n|---|---|\n| `packages/tax` | Works out duty for each country |\n',
    'packages/till/package.json': JSON.stringify({ name: 'till', description: 'Takes card payments at the counter' }, null, 1),
    ...fill('packages/till/src', 3, 'js'), ...fill('packages/cart/src', 3, 'js'), ...fill('packages/tax/src', 3, 'js'), ...fill('packages/pages/src', 3, 'js'),
    'packages/stock/README.md': '# stock\n\n[![ci](https://x.test/a.svg)](https://x.test)\n\nCounts the boxes on every shelf.\n', ...fill('packages/stock/src', 3, 'js'),
    ...fill('packages/blank/src', 3, 'js'),
    'ledger/doc.go': '// Package ledger records money in and money out.\npackage ledger\n', ...fill('ledger', 3, 'go', 'package ledger\n'),
  }
  const map = mapOf(files)
  const say = (name) => named(map, name)?.about
  assert.deepEqual(say('till'), { text: 'Takes card payments at the counter', file: 'packages/till/package.json', line: 3 })
  assert.deepEqual(say('cart'), { text: 'Holds what a customer picked until they pay', file: 'AGENTS.md', line: 3 })
  assert.deepEqual(say('tax'), { text: 'Works out duty for each country', file: 'AGENTS.md', line: 8 })
  assert.deepEqual(say('stock'), { text: 'Counts the boxes on every shelf', file: 'packages/stock/README.md', line: 5 })
  assert.deepEqual(say('ledger'), { text: 'Records money in and money out', file: 'ledger/doc.go', line: 1 })
  assert.equal(say('pages'), null, 'where to look is not what it is')
  assert.equal(say('blank'), null, 'nobody described it')
  for (const b of map.boxes) if (b.about) assert.deepEqual([b.at[0].file, b.at[0].line, b.at[0].why], [b.about.file, b.about.line, 'In its own words'], 'the words are their own first proof')
})

test('a kernel\'s menus and maintainers, a reference\'s synopsis', () => {
  assert.deepEqual(readKconfig('# SPDX\nmenu "Memory Management options"\n\nconfig X\n'), { text: 'Memory Management options', line: 2 })
  assert.deepEqual(readKconfig('menuconfig NET\n\tbool "Networking support"\n'), { text: 'Networking support', line: 1 })
  assert.deepEqual(readMaintainers('CRYPTO API\nM:\tA <a@b.c>\nF:\tcrypto/\n\nTHE REST\nF:\t*\n').get('crypto'), { text: 'Crypto api', line: 1, files: 1 })
  assert.deepEqual(readSynopses('.. module:: shop.tax\n   :synopsis: Duty for every\n        country.\n'), [{ module: 'shop.tax', text: 'Duty for every country.', line: 2 }])
})

test('a README\'s sentence that a list goes on with stops before the list', () => {
  assert.equal(mapOf({ 'README.md': '# x\n\nShop is an open source backend for stalls that includes:\n\n- a till\n', 'a.go': 'package a\n' }).about.text, 'Shop is an open source backend for stalls')
  assert.equal(mapOf({ 'README.md': '# x\n\nThe packages here implement the stall features.\n', 'a.go': 'package a\n' }).about.text, 'The packages here implement the stall features')
})

test('words that only repeat the name, or tell the reader what to do, are no words', () => {
  assert.equal(firstWords('Brings rich text content to \\Rails'), 'Brings rich text content to Rails', 'a mark that only keeps a link off is not a word')
  assert.equal(tells('The cart package', ['cart', 'shop']), false)
  assert.equal(tells('Holds what a customer picked', ['cart', 'shop']), true)
  const guide = (line) => readGuide('AGENTS.md', `- \`a/cart\`: ${line}\n`, new Set(['a', 'a/cart']), new Map([['cart', ['a/cart']]])).get('a/cart')?.text
  for (const line of ['Run npm install before anything else', 'See the wiki for what this does', 'View changelog', '<img src=x onerror=alert(1)>', 'https://x.test/about the cart']) assert.equal(guide(line), undefined, line)
  assert.equal(guide('Address book and notebook of customers'), 'Address book and notebook of customers')
})

test('a role comes with what showed it; a part nothing speaks for is a plain library', () => {
  for (const [name, role] of [['activestorage', 'storage'], ['kube-proxy', 'proxy'], ['checkout', 'billing'], ['kubectl', 'interaction'], ['client-go', null], ['fractional-indexing', null], ['mm', null], ['apimachinery', null]]) assert.equal(roleOfName(name, { language: 'Go' }), role, name)
  assert.equal(roleOfName('controllers', { language: 'Ruby' }), 'api')
  assert.equal(roleOfName('controller', { language: 'Go' }), 'worker')
  assert.equal(roleOfName('components', { language: 'Python' }), null, 'a piece of a screen only where screens are written')
  assert.equal(roleOfName('components', { language: 'TypeScript' }), 'ui')
  assert.equal(roleOfWords('Job framework with pluggable queues'), 'worker')
  assert.equal(roleOfWords('Implements the logic for the core of the API server'), null, 'what it is for is not what it is')
  const files = ['a.py', 'b.py', 'c.py', 'd.py', 'e.py']
  const uses = (n) => new Map(files.slice(0, n).map((f) => [f, [{ name: 'sqlalchemy', line: 2 }]]))
  assert.deepEqual(roleOfCode(files, uses(3)), { role: 'model', file: 'a.py', line: 2, words: '3 of its 5 files import a database library' })
  assert.equal(roleOfCode(files, uses(1)), null, 'one file of many is no proof')
  const map = mapOf({ ...fill('alpha', 20, 'py'), ...fill('storage', 20, 'py'), ...beside('py') })
  assert.deepEqual([named(map, 'alpha').role, named(map, 'alpha').by], ['library', undefined])
  assert.deepEqual([named(map, 'storage').role, named(map, 'storage').by.words], ['storage', 'its name'])
})

test('loose files are called something a person would say', () => {
  const map = mapOf({ 'shop/__init__.py': '', 'shop/__main__.py': 'x = 1\n', ...fill('shop/tax', 20, 'py'), ...fill('shop/cart', 20, 'py'), ...fill('shop/till', 20, 'py'), ...fill('shop', 4, 'py') })
  assert.ok(named(map, 'shop (other files)'), map.boxes.map((b) => b.name).join())
  const go = mapOf({ 'go.mod': 'module x.test/shop\n', 'main.go': 'package main\n\nfunc main() {}\n', 'util.go': 'package main\n', ...fill('tax', 30, 'go', 'package tax\n'), ...fill('cart', 30, 'go', 'package cart\n') })
  assert.ok(named(go, 'main.go'), 'the one that starts the program')
  for (const b of [...map.boxes, ...go.boxes]) assert.doesNotMatch(b.name, /\*/)
})

test('the proof of a part: where it starts and what the rest uses most, not what comes first in the alphabet', () => {
  const body = (name) => `package main\n\nfunc main() { ${name}() }\n`
  const uses = 'package tax\n\nimport "x.test/shop/pkg/money"\n\nvar _ = money.One\n'
  const map = mapOf({
    'go.mod': 'module x.test/shop\n', ...beside('go', 'package x\n'),
    'cmd/check-links/main.go': body('check'), 'cmd/server/main.go': body('serve'), ...fill('cmd/server/app', 6, 'go', 'package app\n'), 'cmd/gen-docs/main.go': body('gen'),
    'pkg/money/aaa.go': 'package money\n', 'pkg/money/money.go': 'package money\n\nconst One = 1\n', 'pkg/money/zzz.go': 'package money\n',
    ...fill('pkg/tax', 25, 'go', uses), ...fill('pkg/cart', 25, 'go', uses.replace('tax', 'cart')), ...fill('pkg/money', 20, 'go', 'package money\n'),
  })
  const cmd = named(map, 'cmd')
  assert.deepEqual(cmd.at[0], { file: 'cmd/server/main.go', line: 3, why: 'Starts here' })
  assert.deepEqual(named(map, 'money').at[0], { file: 'pkg/money/money.go', line: 1, why: 'Used by 50 files' })
  assert.ok(named(map, 'money').users >= 2)
})

test('in C, the names a file hands out say who calls whom', () => {
  const files = { 'kernel/main.c': `int start_kernel(void)\n{\n\treturn give_page0();\n}\n`, 'kernel/fork.c': 'int fork(void)\n{\n\treturn give_page1();\n}\n', ...beside('c', 'int z;\n'), ...fill('kernel', 12, 'c', 'int x;\n'), ...fill('mm', 12, 'c', 'int y;\n'), ...fill('drivers', 24, 'c', 'int go(void)\n{\n\treturn give_page2();\n}\n') }
  files['mm/pages.c'] = Array.from({ length: 60 }, (_, i) => `int give_page${i}(void) { return ${i}; }\nEXPORT_SYMBOL(give_page${i});\n`).join('')
  const map = mapOf(files)
  const line = map.lines.find((l) => named(map, 'kernel')?.id === l.from && l.to === named(map, 'mm')?.id)
  assert.ok(line, map.boxes.map((b) => b.name).join())
  assert.deepEqual(line.at[0], { file: 'kernel/fork.c', line: 3 })
})
