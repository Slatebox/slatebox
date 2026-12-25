// A browser that refuses a page its session storage, its local storage or both (all cookies blocked, a frame on another
// site): every page opens and works, and what it keeps lasts as long as the page (web/app/imports/api/client/page-storage.mjs).
// One storage read in Main.jsx ended slates and the library there (2026-12-24). In a real app: storage-refused.spec.mjs.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { pageStorage, standInForStorage } from '../web/app/imports/api/client/page-storage.mjs'
import { answerCookieNotice, cookieNoticeAnswered } from '../web/app/imports/api/common/cookie-notice.mjs'
import { readRemembered, remember } from '../web/app/imports/api/common/growth.mjs'
import { dismissOwnSlate, ownSlateDismissed } from '../web/app/imports/api/common/own-slate-step.mjs'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BOTH = ['localStorage', 'sessionStorage']
const denied = () => { throw new DOMException('The operation is insecure.', 'SecurityError') }

/** A window as a browser makes it: each storage a getter of its own, which throws where the browser refuses it. */
function browserWindow(refused, how = denied) {
  const win = {}
  const real = {}
  for (const name of BOTH) {
    real[name] = pageStorage()
    Object.defineProperty(win, name, { get: refused.includes(name) ? how : () => real[name], configurable: true, enumerable: true })
  }
  return { win, real }
}

test('a refused storage gets a stand-in that keeps things while the page is open; one that works is left alone', () => {
  for (const refused of [BOTH, ['sessionStorage'], ['localStorage'], []]) {
    for (const how of [denied, () => null]) {
      const { win, real } = browserWindow(refused, how)
      assert.deepEqual(standInForStorage(win), refused)
      for (const name of BOTH) {
        assert.equal(win[name].getItem('a'), null)
        win[name].setItem('a', 1)
        assert.equal(win[name].getItem('a'), '1', `${name} keeps it`)
        assert.equal(win[name], win[name], 'the same one at every read')
        assert.equal(real[name].getItem('a'), refused.includes(name) ? null : '1', `${name}: ${refused.includes(name) ? 'the stand-in' : 'the browser\'s own'}`)
        win[name].removeItem('a')
        assert.equal(win[name].getItem('a'), null)
      }
      // they are two storages, not one
      win.localStorage.setItem('b', 'local')
      assert.equal(win.sessionStorage.getItem('b'), null)
    }
  }
})

test('the stand-in answers as a browser\'s storage does', () => {
  const storage = pageStorage()
  storage.setItem('one', null)
  storage.setItem('two', { toString: () => 'text' })
  assert.equal(storage.length, 2)
  assert.deepEqual([storage.getItem('one'), storage.getItem('two'), storage.key(0), storage.key(1), storage.key(2)], ['null', 'text', 'one', 'two', null])
  assert.equal(storage.getItem('three'), null)
  storage.clear()
  assert.equal(storage.length, 0)
})

test('a full storage is left alone: what it holds is still read', () => {
  const { win, real } = browserWindow([])
  real.localStorage.setItem('Meteor.userId', 'me')
  real.localStorage.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
  assert.deepEqual(standInForStorage(win), [])
  assert.equal(win.localStorage.getItem('Meteor.userId'), 'me')
})

test('a window that lets nothing be put in its place is no reason to stop', () => {
  const win = {}
  for (const name of BOTH) Object.defineProperty(win, name, { get: denied, configurable: false })
  assert.deepEqual(standInForStorage(win), [])
})

test('the app\'s entry puts it in place before any module of the app but the build pin runs', () => {
  const { win } = browserWindow(BOTH)
  const loaded = []
  const module = { exports: {} }
  const slices = { runInSlices: (steps, main) => { steps.forEach((step) => step()); main() }, browserPause: () => null, asMainModule: (start) => start }
  const load = (id) => {
    let storage = 'refused'
    try { storage = win.localStorage && win.sessionStorage ? 'there' : 'refused' } catch { /* refused */ }
    loaded.push([id, storage])
    if (id.endsWith('/page-storage.mjs')) return { standInForStorage }
    if (id.endsWith('/boot-slices.mjs')) return slices
    if (id.endsWith('/boot-warm.mjs')) return { BOOT_WARM: ['/imports/a.js'] }
    return {}
  }
  new Function('require', 'module', 'exports', 'window', readFileSync(join(repo, 'web/app/client/boot.js'), 'utf8'))(load, module, module.exports, win) // eslint-disable-line no-new-func
  assert.deepEqual(loaded.slice(0, 2), [['./arch-pin', 'refused'], ['../imports/api/client/page-storage.mjs', 'refused']])
  assert.ok(loaded.length > 5 && loaded.some(([id]) => id === './main.jsx') && loaded.some(([id]) => id === '/imports/a.js'))
  assert.deepEqual(loaded.slice(2).filter(([, storage]) => storage !== 'there'), [], 'everything after it finds both')
})

test('rules that read the page\'s own storage by default stop a page without it, and work with it', () => {
  const before = BOTH.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  const rules = [() => cookieNoticeAnswered(null), () => answerCookieNotice({}), () => readRemembered(), () => ownSlateDismissed('abc123'), () => dismissOwnSlate('abc123')]
  try {
    for (const name of BOTH) Object.defineProperty(globalThis, name, { get: denied, configurable: true })
    for (const rule of rules) assert.throws(rule, { name: 'SecurityError' })
    assert.deepEqual(standInForStorage(globalThis), BOTH)
    assert.equal(cookieNoticeAnswered(null), false)
    answerCookieNotice({})
    assert.equal(cookieNoticeAnswered(null), true, 'answered for as long as the page is open')
    dismissOwnSlate('abc123')
    assert.equal(ownSlateDismissed('abc123'), true)
    assert.doesNotThrow(() => { remember({}); readRemembered() })
  } finally {
    for (const [name, was] of before) { if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name] }
  }
})

// A storage that is full refuses the write alone. (Reads need no guard: a storage is always there, above.)
// legacy-workshop-entry.mjs is handed a storage, and its caller (NewCreativeSlate.jsx) has the try.
const HANDED = ['web/app/imports/api/common/legacy-workshop-entry.mjs']
test('every write to a storage in the browser\'s code is in a try, so a full one never stops a page or a button', () => {
  const files = execFileSync('git', ['ls-files', 'web/app/imports', 'web/app/client', 'enterprise/client'], { cwd: repo, encoding: 'utf8', maxBuffer: 1e8 })
    .split('\n').filter((file) => /\.(m?js|jsx)$/.test(file) && !/\.(test|spec)\./.test(file) && !HANDED.includes(file))
  let writes = 0
  const bare = []
  for (const file of files) {
    const text = readFileSync(join(repo, file), 'utf8')
    if (!text.includes('setItem')) continue
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX)
    const visit = (node, guarded) => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'setItem') {
        writes += 1
        if (!guarded) bare.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`)
      }
      ts.forEachChild(node, (child) => visit(child, guarded || (ts.isTryStatement(node) && child === node.tryBlock && Boolean(node.catchClause))))
    }
    visit(source, false)
  }
  assert.ok(writes > 60, `the browser's code writes to its storages (${writes} places found)`)
  assert.deepEqual(bare, [])
})
