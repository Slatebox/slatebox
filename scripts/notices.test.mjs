// The one notice at the top of the page: one that holds the only copy of someone's words is not replaced by another
// (ui/jotai/notices.mjs), whoever sets it, and every notice that stays says whether it holds any.
// Run: node --import ./scripts/one-engine.mjs --test scripts/notices.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import './meteor-stubs.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { createStore } = await import(pathToFileURL(appRequire.resolve('jotai')).href)
const { globalMessage } = await import('../web/app/imports/ui/jotai/atoms.js')
const { followAccounts } = await import('../web/app/imports/ui/jotai/notices-of.mjs')
const { leavesHere } = await import('../web/app/imports/api/common/left-here.mjs')

const plain = (text, more) => ({ visible: true, text, autoHide: 8000, ...more })
const words = (text, more) => ({ visible: true, stay: true, holds: true, text, ...more })
function page() {
  const store = createStore()
  const now = () => { const { visible, text } = store.get(globalMessage); return visible ? text : null }
  return { say: (...all) => all.forEach((one) => store.set(globalMessage, one)), close: () => store.set(globalMessage, { visible: false, closed: store.get(globalMessage) }), now, all() { const seen = []; while (now()) { seen.push(now()); this.close() } return seen }, store }
}

test('a notice that holds words stays until its person closes it; the others are said after it, in their order', () => {
  const p = page()
  p.say(words('your words'), plain('one'), plain('two'))
  assert.equal(p.now(), 'your words')
  assert.deepEqual(p.all(), ['your words', 'one', 'two'])
})
test('notices without words take each other\'s place as before, and nothing waits', () => {
  const p = page()
  p.say(plain('one'), plain('two'), { visible: false })
  assert.equal(p.now(), null)
  p.say(plain('one'), plain('two'))
  assert.deepEqual(p.all(), ['two'])
})
test('the same said again waits once, as it was said last; at most three wait, those that stay the longest', () => {
  const p = page()
  p.say(words('mine'), plain('b', { stay: true }), plain('a', { line2: 'old' }), plain('c'), plain('a', { line2: 'new' }), plain('d'))
  p.close()
  assert.deepEqual(p.all(), ['b', 'c', 'd'])
  p.say(words('mine'), plain('a', { line2: 'old' }), plain('a', { line2: 'new' })); p.close()
  assert.equal(p.store.get(globalMessage).line2, 'new')
})
test('two notices with words are two, also when they say the same; none of them is ever left out', () => {
  const p = page()
  p.say(...Array.from({ length: 6 }, () => words('An earlier version was restored.')))
  assert.equal(p.all().length, 6)
})
test('what is about the same takes its place, whether it is up or waits', () => {
  const p = page()
  p.say(words('view only', { about: 'right k' }), plain('other'), plain('edit again', { about: 'right k' }))
  assert.equal(p.now(), 'edit again')
  p.close(); p.say(words('mine'), plain('not saved yet', { about: 'save k' }), plain('x'), plain('all saved', { about: 'save k' }))
  assert.deepEqual(p.all(), ['mine', 'other', 'all saved', 'x'])
})
test('a question that is no longer one goes by itself, up or waiting, and nothing else does', () => {
  const p = page()
  p.say(words('replaced', { about: 'words 1' }), words('also mine', { about: 'words 2' }), plain('other'), { visible: false, takesBack: 'words 2' })
  assert.deepEqual([p.now(), p.all()], ['replaced', ['replaced', 'other']])
  p.say(words('replaced', { about: 'words 1' }), plain('next'), { visible: false, takesBack: 'words 1' })
  assert.equal(p.now(), 'next')
  p.say({ visible: false, takesBack: 'words 1' })
  assert.equal(p.now(), 'next')
})
test('words over a notice that stays: that one is said again after them, and so is one that had waited', () => {
  const p = page()
  p.say(plain('Ana restored', { stay: true }), words('mine'))
  assert.deepEqual(p.all(), ['mine', 'Ana restored'])
  p.say(words('mine'), plain('waited')); p.close(); p.say(plain('Your words are in a new slate'))
  assert.deepEqual(p.all(), ['Your words are in a new slate', 'waited'])
})
test('taking a notice down never takes words down, but what was said last', () => {
  const p = page()
  p.say(words('mine'), plain('a'), plain('Drawing…'), { visible: false })
  assert.deepEqual(p.all(), ['mine', 'a'])
})
test('one that waited is drawn anew, so its time starts when it is seen', () => {
  const p = page()
  p.say(words('mine'), plain('a'), plain('b')); p.close(); const first = p.store.get(globalMessage).turn
  p.close(); const second = p.store.get(globalMessage).turn
  assert.ok(first && second && first !== second)
})
test('the next person who signs in here does not get them; the same person, and a guest who signs in, keep them', () => {
  const p = page()
  p.say(words('of ana', { of: 'ana' }), words('of a guest', { of: null }), plain('a'))
  p.say({ by: null }, { by: 'ana' })
  assert.equal(p.now(), 'of ana')
  p.say({ by: 'ben' })
  assert.deepEqual(p.all(), ['of a guest', 'a'])
})
test('words told once somebody else is signed in here are not shown to them', () => {
  const p = page()
  p.say({ by: 'ana' }, words('of ana', { of: 'ana' }), { by: 'ben' }, words('of ana, late', { of: 'ana' }), words('of ben', { of: 'ben' }))
  assert.deepEqual(p.all(), ['of ben'])
})
test('a notice whose time is up, or that is closed, just as words took its place: they stay', () => {
  const p = page(), one = plain('one'), stays = plain('two', { stay: true })
  p.say(one, words('mine'), { visible: false, closed: one })
  assert.equal(p.now(), 'mine')
  const q = page()
  q.say(stays, words('mine'), { visible: false, closed: stays })
  assert.deepEqual(q.all(), ['mine'], 'and it is not said again')
})
test('at their own sign-out the words go from the screen before anybody else is here; when a session only ends they stay', (t) => {
  const had = globalThis.window
  t.after(() => { globalThis.window = had })
  for (const [how, seen] of [['their own', []], ['ended', ['up', 'told after it']]]) {
    const kept = new Map([['Meteor.userId', 'ana'], ['Meteor.loginToken', 'x']])
    globalThis.window = { localStorage: { get length() { return kept.size }, key: (i) => [...kept.keys()][i], getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) } }
    const p = page(), hooks = { in: [], out: [] }
    let user = { _id: 'ana', isAnonymous: false }
    const on = (list) => (run) => { list.push(run); return { stop: () => list.splice(list.indexOf(run), 1) } }
    const stop = followAccounts({ Accounts: { onLogin: on(hooks.in), onLogout: on(hooks.out) }, Meteor: { user: () => user, userId: () => user?._id ?? null }, set: p.say })
    hooks.in.forEach((run) => run())
    p.say(words('up', { of: 'ana' }))
    if (how === 'their own') leavesHere('ana')
    // (Meteor runs these while the person is still known)
    hooks.out.forEach((run) => run())
    user = null
    p.say(words('told after it', { of: 'ana', about: 'told' }))
    assert.deepEqual(p.all(), seen, how)
    p.say(words('a guest\'s', { of: null }))
    assert.equal(p.now(), 'a guest\'s')
    user = { _id: 'ben', isAnonymous: false }
    hooks.in.forEach((run) => run())
    p.say({ visible: false, closed: p.store.get(globalMessage) }, words('of ana', { of: 'ana' }), words('of ben', { of: 'ben' }))
    assert.deepEqual(p.all(), ['of ben'])
    stop()
    assert.deepEqual([hooks.in.length, hooks.out.length], [0, 0])
  }
})
test('setting it by what is up works as before', () => {
  const p = page()
  p.say(words('mine'), (shown) => (shown.visible ? shown : plain('x')))
  assert.deepEqual(p.all(), ['mine'])
})

// Every notice that stays, in the sources: it holds words, or it is here with what makes it none.
const NO_WORDS = [
  ['offlineCanvas.js', '...UNREAD.broken', 'it could not be opened: nothing of theirs is in it'],
  ['offlineCanvas.js', 'about, text }', 'they wrote nothing'],
  ['putBack.mjs', 'line2: KEPT_IN_VERSIONS', 'what was replaced is in Versions'],
  ['restoredAway.mjs', 'restored an earlier version of this slate on', 'it names who to ask'],
  ['Main.jsx', 'deletingWords = words', 'the deletion of their team or account goes on: its end says so in the same place'],
  ['putBack.mjs', 'failedWords(error)', 'why a version was not restored: the slate is as they left it'],
]
test('a notice that holds words moves out of the way of the keyboard without being said twice; two of them are both said', () => {
  const store = createStore(), seen = []
  const one = words('Ana and you wrote in the same note.', { about: 'apart 1', ids: ['a'] }), two = words('Ben and you wrote in the same note.', { about: 'apart 2', ids: ['a'] })
  store.set(globalMessage, one); store.set(globalMessage, two)
  store.set(globalMessage, (now) => ({ ...now, at: { bottom: 300 } }))
  assert.equal(store.get(globalMessage).at.bottom, 300)
  while (store.get(globalMessage).visible) { seen.push(store.get(globalMessage).about); store.set(globalMessage, { visible: false, closed: store.get(globalMessage) }) }
  assert.deepEqual(seen, ['apart 1', 'apart 2'])
})
test('every notice that stays says that it holds words, or is listed as holding none', () => {
  const root = new URL('../', import.meta.url)
  const files = ['web/app/imports', 'web/app/client', 'enterprise/client'].flatMap((dir) => {
    try { return readdirSync(new URL(dir, root), { recursive: true }).filter((name) => /\.(m?js|jsx)$/.test(name)).map((name) => `${dir}/${name}`) } catch { return [] }
  })
  assert.ok(files.length > 500, `the sources were read (${files.length} files)`)
  const wrong = [], used = new Set(), closes = []
  for (const name of files) {
    const lines = readFileSync(new URL(name, root), 'utf8').split('\n')
    lines.forEach((line, i) => {
      if (/visible: ?true/.test(line) && /\bstay: ?true/.test(line)) {
        const none = NO_WORDS.find(([file, part]) => name.endsWith(file) && line.includes(part))
        if (none) used.add(none)
        else if (!/\.\.\.holds\b|\bholds: ?true/.test(line)) wrong.push(`${name}:${i + 1} ${line.trim().slice(0, 120)}`)
      }
      if (/\bclosed: ?\w/.test(line) && /visible: ?false|globalMessage|GlobalMessage/i.test(lines.slice(Math.max(0, i - 3), i + 1).join())) closes.push(name)
    })
  }
  assert.deepEqual(wrong, [])
  assert.equal(used.size, NO_WORDS.length, 'every listed one is still there')
  assert.deepEqual(closes, ['web/app/client/main.jsx'], 'only the notice\'s own buttons close one that holds words')
})
test('a slow paste beside words: its notice goes when the paste is over, also from behind them, and comes back after them while it still runs', async () => {
  const { nextNotice } = await import('../web/app/imports/ui/jotai/notices.mjs')
  const [mine, waits, over, none] = [words('mine'), plain('Pasting', { waits: true, about: 'paste' }), { visible: false, takesBack: 'paste' }, { shown: { visible: false }, line: [] }]
  const after = (...said) => said.reduce(nextNotice, none), seen = ({ shown, line }) => [shown.visible ? shown.text : null, line.map((one) => one.text)]
  // the words were there first
  assert.deepEqual(seen(after(mine, waits)), ['mine', ['Pasting']])
  assert.deepEqual(seen(after(mine, waits, over)), ['mine', []])
  assert.deepEqual(seen(after(mine, waits, over, { visible: false, closed: mine })), [null, []])
  // the paste was: its Cancel is not lost while it runs
  assert.deepEqual(seen(after(waits, mine)), ['mine', ['Pasting']])
  assert.deepEqual(seen(after(waits, mine, { visible: false, closed: mine })), ['Pasting', []])
  assert.deepEqual(seen(after(waits, mine, over)), ['mine', []])
  // nothing of it is there: nothing else goes
  assert.deepEqual(seen(after(mine, over)), ['mine', []])
  assert.deepEqual([seen(after(waits, over)), seen(after(plain('Saved'), over))], [[null, []], ['Saved', []]])
  const page = readFileSync(new URL('../web/app/imports/ui/components/clipboard/NotesClipboard.jsx', import.meta.url), 'utf8')
  assert.match(page, /action, waits: true, about: 'paste'/); assert.match(page, /hush: \(\) => setMessage\(\{ visible: false, takesBack: 'paste' \}\)/)
})
test('a notice that stays is closed by its buttons, or after its while, which counts only while the window is in front', async () => {
  const { closesFor, nextNotice } = await import('../web/app/imports/ui/jotai/notices.mjs')
  const [stays, leaves] = [words('mine'), words('mine', { leaves: 20000 })]
  const closes = (one) => [[undefined, false], ['timeout', true], ['timeout', false], ['clickaway', true], ['escapeKeyDown', true]].map(([reason, inFront]) => closesFor(one, reason, inFront))
  assert.deepEqual([closes(plain('a')), closes(stays), closes(leaves)], [[true, true, true, true, true], [true, false, false, false, false], [true, true, false, false, false]])
  // one that speaks of something still going on: its button, or whoever said it
  const waits = plain('Pasting', { waits: true })
  assert.deepEqual(closes(waits), [true, false, false, false, false])
  assert.equal(nextNotice({ shown: waits, line: [] }, { ...waits, visible: false }).shown.visible, false)
  assert.match(readFileSync(new URL('../web/app/client/main.jsx', import.meta.url), 'utf8'), /if \(closesFor\(message, reason, document\.hasFocus\(\)\)\) handleClose\(\)/)
})
