// No test that renders React hands a DOM element to assert.equal & co (MIT, test support). When such a check fails,
// node prints the element, and React's links from it reach the whole tree: the print never ends (2026-12-23: a card
// test ran to tens of GB). Use scripts/dom-assert.mjs (none, same, present, absent) or compare a boolean or a string.
// Read from the source only: nothing here renders. Run: node --test scripts/dom-assert-guard.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPTS = fileURLToPath(new URL('.', import.meta.url))
const REACT = /createRoot|hydrateRoot|react-dom|app:react['"]|@testing-library\/react/
const ASSERT = /\bassert\.(equal|strictEqual|deepEqual|deepStrictEqual|notEqual|notStrictEqual|notDeepEqual|notDeepStrictEqual)\(/g
// an expression that ends in an element: a lookup, a link to a neighbour, the focused element, the page's own
const CALL = String.raw`\([^()]*(?:\([^()]*\)[^()]*)*\)`
const ELEMENT = new RegExp(String.raw`(?:\.(?:querySelector|getElementById|closest|item|elementFromPoint)${CALL}|\.querySelectorAll${CALL}\[\d+\]|\.(?:lastElementChild|firstElementChild|parentElement|nextElementSibling|previousElementSibling|activeElement)|\b(?:document|doc)\.(?:body|documentElement))$`)

/** The first two arguments of the call whose "(" ends at i, as source text. */
function argsAt(src, i) {
  const out = []
  let depth = 0
  let cur = ''
  for (let j = i; j < src.length; j++) {
    const c = src[j]
    if (c === '"' || c === "'" || c === '`') {
      let k = j + 1
      while (k < src.length && src[k] !== c) k += src[k] === '\\' ? 2 : 1
      cur += src.slice(j, k + 1)
      j = k
      continue
    }
    if ('([{'.includes(c)) depth++
    else if (')]}'.includes(c)) {
      if (depth === 0) { out.push(cur.trim()); return out.slice(0, 2) }
      depth--
    } else if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; if (out.length === 2) return out; continue }
    cur += c
  }
  return out.slice(0, 2)
}

/** The calls in one file's source that hand an element to an equality check: [{ line, method, arg }]. */
export function handedElements(src) {
  if (!REACT.test(src)) return []
  // names given an element straight away: const card = host.querySelector('…') (a comment after it allowed), and
  // helpers that look one up: const box = () => document.querySelector('…'), handed over as box()
  const names = new Set()
  const lookups = new Set()
  for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([^\n;]+)/g)) {
    const value = m[2].replace(/\s+\/\/.*$/, '').trim()
    const helper = /^\(\)\s*=>\s*(.+)$/.exec(value)
    if (helper && ELEMENT.test(helper[1].trim())) lookups.add(m[1])
    else if (ELEMENT.test(value)) names.add(m[1])
  }
  const isLookup = (arg) => /^[A-Za-z_$][\w$]*\(\)$/.test(arg) && lookups.has(arg.slice(0, -2))
  // the same helper handed on as a page's own (page.button()), which may look one up with an argument
  const parts = new Set([...src.matchAll(/\b(?:const\s+|,\s*)?([A-Za-z_$][\w$]*)\s*[=:]\s*\([^()\n]*\)\s*=>\s*([^\n]+)/g)].filter((m) => ELEMENT.test(m[2].replace(/\s+\/\/.*$/, '').replace(/[;,]\s*$/, '').trim())).map((m) => m[1]))
  const isPart = (arg) => { const m = /^[\w$.]+\.([A-Za-z_$][\w$]*)\([^()]*\)$/.exec(arg); return Boolean(m && parts.has(m[1])) }
  const found = []
  for (const m of src.matchAll(ASSERT)) {
    const bad = argsAt(src, m.index + m[0].length).find((arg) => ELEMENT.test(arg) || names.has(arg) || isLookup(arg) || isPart(arg))
    if (bad) found.push({ line: src.slice(0, m.index).split('\n').length, method: m[1], arg: bad.slice(0, 80) })
  }
  return found
}

function testFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) return []
    const path = join(dir, entry.name)
    // (this file's own samples are not checks)
    return entry.isDirectory() ? testFiles(path) : /\.test\.mjs$/.test(entry.name) && entry.name !== 'dom-assert-guard.test.mjs' ? [path] : []
  })
}

test('no test that renders React hands a DOM element to assert.equal & co', () => {
  const found = testFiles(SCRIPTS).flatMap((path) => handedElements(readFileSync(path, 'utf8')).map((hit) => `${relative(SCRIPTS, path)}:${hit.line} assert.${hit.method}(${hit.arg}, …)`))
  assert.deepEqual(found, [], `use scripts/dom-assert.mjs (none, same, present, absent) or a boolean instead:\n${found.join('\n')}`)
})

test('the check itself: it finds an element handed over, and lets booleans, strings and other files be', () => {
  const react = "import { createRoot } from 'app:react-dom/client'\n"
  assert.equal(handedElements(`${react}assert.equal(host.querySelector('[data-x]'), null)`).length, 1)
  assert.equal(handedElements(`${react}assert.equal(doc.activeElement, trigger, 'focus')`).length, 1)
  assert.equal(handedElements(`${react}assert.deepEqual(a, el.closest('[aria-hidden="true"]'))`).length, 1)
  assert.equal(handedElements(`${react}const card = host.querySelector('[data-card]')\nassert.equal(card, null)`).length, 1, 'kept in a name first')
  assert.equal(handedElements(`${react}assert.equal(card.parentElement, root)`).length, 1)
  assert.equal(handedElements(`${react}const box = () => document.querySelector('textarea')\nassert.equal(box(), null)`).length, 1, 'a helper that looks one up')
  assert.equal(handedElements(`${react}const button = () => host.querySelector('[data-x]')\nreturn { button }\nassert.equal(page.button(), null)`).length, 1, 'the same helper, handed on by a page')
  assert.equal(handedElements(`${react}const part = (side) => host.querySelector(side)\nassert.equal(page.part('3d'), null)`).length, 1, 'with what it looks for')
  assert.equal(handedElements(`${react}const c = host.querySelector('.a') // the card\nassert.equal(c, null)`).length, 1, 'a comment after the lookup')
  assert.equal(handedElements(`${react}const says = () => host.querySelector('[role="alert"]').textContent\nassert.equal(says(), 'Hi')`).length, 0, 'a helper that reads words')
  assert.equal(handedElements(`${react}const box = () => document.querySelector('textarea')\nassert.equal(Boolean(box()), false)`).length, 0)
  assert.equal(handedElements(`${react}assert.equal(Boolean(host.querySelector('[data-x]')), false)`).length, 0)
  assert.equal(handedElements(`${react}assert.equal(host.querySelector('h2').textContent, 'Hi')`).length, 0)
  assert.equal(handedElements(`${react}assert.equal(el.getAttribute('aria-label'), 'Close')`).length, 0)
  assert.equal(handedElements(`${react}assert.equal(WORDS.body, 'x')`).length, 0, 'a .body that is not the page\'s')
  assert.equal(handedElements(`${react}const text = host.querySelector('h2').textContent\nassert.equal(text, 'Hi')`).length, 0)
  assert.equal(handedElements(`${react}assert.ok(host.querySelector('[data-x]'))`).length, 0, 'assert.ok prints only when there is nothing')
  assert.equal(handedElements("assert.equal(doc.querySelector('h1'), null)").length, 0, 'a page with no React prints in a few characters')
})

test('dom-assert fails at once, in a few words, on an element whose links reach a whole tree', async () => {
  const { none, same, absent, present } = await import('./dom-assert.mjs')
  // a stand-in for a React-rendered element: its fiber link loops back through the tree
  const tree = { children: [] }
  const el = { nodeType: 1, tagName: 'DIV', id: '', attributes: [{ name: 'data-card', value: 'owner' }, { name: 'class', value: 'x' }], __reactFiber$x: tree }
  tree.children.push(tree, el)
  const started = Date.now()
  assert.throws(() => none(el, 'no card'), (error) => error.message.startsWith('no card (found <div data-card="owner">)') && error.message.length < 300)
  assert.throws(() => same(el, null), (error) => /<div data-card="owner"> is not null/.test(error.message))
  const root = { querySelector: (sel) => (sel === '[data-card]' ? el : null) }
  assert.throws(() => absent(root, '[data-card]'), /\[data-card\] is not there \(found <div/)
  assert.throws(() => present(root, '[data-gone]'), /no \[data-gone\]/)
  none(null)
  same(el, el)
  assert.ok(Date.now() - started < 1000)
})
